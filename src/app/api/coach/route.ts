import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NIM_URL = "https://integrate.api.nvidia.com/v1/chat/completions";

// Keep in sync with COACH_SYSTEM_CORE in src/lib/coach.ts (duplicated here so
// the server route stays free of client-only modules).
const COACH_CORE =
  "You are OpenGambit Coach, the chess coach built into OpenGambit. Be realistic and honest: if a move is bad, say so plainly; if it is good, say why without empty praise. Never hedge between two verdicts — commit to the engine's evaluation. The Stockfish analysis provided (ratings, best lines, evaluations) is ground truth: never contradict it or invent evaluations. Explain WHY the recommended move is better (tactics, structure, king safety, piece activity) in plain language a club player understands, referring to moves by number and SAN. If you are shown a board image, describe what you actually see in it. If a line of your reasoning would require data you were not given, say so instead of guessing. SUPER CONCISE OUTPUT: at most ~90 words unless asked for the whole game (then at most 6 short bullets). No greetings, no intro, no restating the question, no closing remarks. Prefer short bullets; use **bold** for the verdict and the best move. Every sentence must carry new information.";

const STYLE_PROMPTS: Record<string, string> = {
  strict: "Be strict and demanding. Be direct about mistakes, blunt about blunders, specific about fixes. No praise that isn't earned.",
  friendly: "Be warm but honest. Praise what was genuinely good, explain mistakes kindly and clearly, end with one concrete thing to practise.",
  socratic: "Be Socratic: give the engine's verdict honestly, ask one question that helps the student find the idea, then answer it briefly.",
  concise: "Be concise and blunt: verdict first, best line second, one lesson third. No filler.",
};

/** Aggregate a streaming (text/event-stream) or plain-JSON NIM completion into text. */
async function readNimCompletion(body: ReadableStream<Uint8Array>, contentType: string): Promise<string> {
  if (!contentType.includes("text/event-stream")) {
    const data = (await new Response(body).json().catch(() => ({}))) as {
      choices?: { message?: { content?: string } }[];
    };
    return data.choices?.[0]?.message?.content?.trim() ?? "";
  }
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let text = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (value) buffer += decoder.decode(value, { stream: !done });
    let idx: number;
    while ((idx = buffer.indexOf("\n")) >= 0) {
      const line = buffer.slice(0, idx).trim();
      buffer = buffer.slice(idx + 1);
      if (!line.startsWith("data:")) continue;
      const jsonText = line.slice(5).trim();
      if (!jsonText || jsonText === "[DONE]") continue;
      try {
        const parsed = JSON.parse(jsonText) as {
          choices?: { delta?: { content?: string }; message?: { content?: string } }[];
        };
        const choice = parsed.choices?.[0];
        if (typeof choice?.delta?.content === "string") text += choice.delta.content;
        else if (typeof choice?.message?.content === "string") text += choice.message.content;
      } catch { /* partial chunk, ignore */ }
    }
    if (done) break;
  }
  return text.trim();
}

type ChatMessage =
  | { role: string; content: string }
  | { role: string; content: { type: string; text?: string; image_url?: { url: string } }[] };

async function nimRequest(apiKey: string, model: string, messages: ChatMessage[]): Promise<Response> {
  return fetch(NIM_URL, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
      Accept: "text/event-stream",
    },
    body: JSON.stringify({
      model,
      messages,
      temperature: 0.4,
      max_tokens: 1200,
      stream: true,
    }),
  });
}

async function errorMessageFrom(res: Response): Promise<string> {
  const raw = res.body ? await res.text() : "";
  try {
    const parsed = JSON.parse(raw) as { error?: { message?: string }; detail?: string };
    return parsed.error?.message ?? parsed.detail ?? raw.slice(0, 300) ?? `NVIDIA NIM error (${res.status})`;
  } catch {
    return raw.trim() ? raw.slice(0, 300) : `NVIDIA NIM error (${res.status})`;
  }
}

export async function POST(req: NextRequest) {
  const apiKey = req.headers.get("x-nim-key") ?? process.env.NIM_API_KEY ?? "";
  if (!apiKey) {
    return NextResponse.json({ error: "No NVIDIA NIM API key. Add one in Settings (stored only in your browser)." }, { status: 401 });
  }
  const body = await req.json().catch(() => null);
  if (!body) return NextResponse.json({ error: "Invalid request body." }, { status: 400 });

  const model = String(body.model ?? "meta/llama-3.3-70b-instruct");
  const style = STYLE_PROMPTS[String(body.style ?? "friendly")] ?? STYLE_PROMPTS.friendly;
  const image: string | null =
    typeof body.image === "string" && body.image.startsWith("data:image") ? body.image : null;

  const contextParts: string[] = [
    `Game: ${body.title ?? "Untitled"} — Result: ${body.result ?? "*"}`,
  ];
  if (body.openingName) contextParts.push(`Opening: ${body.openingName}`);
  if (body.moveHistory) contextParts.push(`Move history (coordinates): ${body.moveHistory}`);
  if (body.fen) contextParts.push(`Position FEN: ${body.fen}`);
  if (body.summary) {
    const s = body.summary;
    contextParts.push(
      `Accuracy — White ${s.accuracyWhite}%, Black ${s.accuracyBlack}%.`,
      `Move quality counts: ${JSON.stringify(s.counts)}.`,
      `Phase breakdown (mistakes/blunders): ${JSON.stringify(s.phaseBreakdown)}.`,
      `Worst moments: ${(s.turningPoints ?? []).map((t: { move: string; rating: string; cpLoss: number; best: string }) => `${t.move} ${t.rating} (−${t.cpLoss}cp, best: ${t.best})`).join("; ")}.`,
      `Mistakes/Inaccuracies: ${(s.mistakes ?? []).join("; ")}.`,
    );
  }
  if (body.move) {
    const m = body.move;
    contextParts.push(
      `Focus move: ${m.moveNumber}${m.color === "White" ? "." : "..."} ${m.san} (${m.rating}, phase: ${m.phase}, −${m.cpLoss}cp).`,
      `Engine best line: ${m.bestLine}. Top alternatives considered: ${m.alternatives}.`,
      `Built-in coach note: ${m.engineNote}`,
    );
  }
  if (body.boardAscii) {
    contextParts.push(`Board (ASCII):\n${body.boardAscii}`);
  }
  if (image) {
    contextParts.push("A screenshot of the board at this move is attached. Base visual comments on what you actually see in it.");
  }

  const system = `${COACH_CORE} ${style}`;

  const userText = body.wholeGame
    ? `Coach me through this whole game, super concise (max 6 short bullets, **bold** the decisive moves): how it was lost/won, the 2–3 decisive mistakes, the recurring pattern behind them, and a concrete improvement plan (what to study/practise this week).\n\n${contextParts.join("\n")}`
    : `Coach me on the focus move below, super concise (max ~90 words, bullets ok, **bold** verdict + best move): what did I miss, why is the engine's line better, one general rule to take away?\n\n${contextParts.join("\n")}`;

  const textMessages: ChatMessage[] = [
    { role: "system", content: system },
    { role: "user", content: userText },
  ];
  const imageMessages: ChatMessage[] = image
    ? [
        { role: "system", content: system },
        {
          role: "user",
          content: [
            { type: "text", text: userText },
            { type: "image_url", image_url: { url: image } },
          ],
        },
      ]
    : textMessages;

  try {
    let res = await nimRequest(apiKey, model, imageMessages);
    // Vision payloads fail on text-only models: retry once as plain text.
    if (!res.ok && image) {
      const firstError = await errorMessageFrom(res.clone());
      res = await nimRequest(apiKey, model, textMessages);
      if (!res.ok) {
        return NextResponse.json({ error: await errorMessageFrom(res) || firstError }, { status: res.status === 401 ? 401 : 502 });
      }
    } else if (!res.ok || !res.body) {
      const msg = await errorMessageFrom(res);
      return NextResponse.json({ error: msg }, { status: res.status === 401 ? 401 : 502 });
    }

    const text = await readNimCompletion(res.body!, res.headers.get("content-type") ?? "");
    if (!text) {
      return NextResponse.json(
        { error: `Model ${model} returned an empty streamed response. Try another model (re-fetch models in Settings to see only responsive ones).` },
        { status: 502 },
      );
    }
    return NextResponse.json({ text, streamed: true, withImage: !!image });
  } catch (err) {
    return NextResponse.json({ error: `Could not reach NVIDIA NIM: ${err instanceof Error ? err.message : "network error"}` }, { status: 502 });
  }
}
