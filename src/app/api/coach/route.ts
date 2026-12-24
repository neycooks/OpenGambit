import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";

const NIM_URL = "https://integrate.api.nvidia.com/v1/chat/completions";

const STYLE_PROMPTS: Record<string, string> = {
  strict: "You are a strict, demanding chess coach. Be direct about mistakes, blunt about blunders, and specific about what to fix. No sugar-coating.",
  friendly: "You are a warm, encouraging chess coach. Praise what was good, explain mistakes kindly, and end with one concrete thing to practise.",
  socratic: "You are a Socratic chess coach. Explain the engine's verdict, then ask one question that makes the student find the idea themselves, then answer it briefly.",
  concise: "You are a concise chess coach. Short, dense answers: verdict first, best line second, one lesson third. No filler.",
};

export async function POST(req: NextRequest) {
  const apiKey = req.headers.get("x-nim-key") ?? process.env.NIM_API_KEY ?? "";
  if (!apiKey) {
    return NextResponse.json({ error: "No NVIDIA NIM API key. Add one in Settings (stored only in your browser)." }, { status: 401 });
  }
  const body = await req.json().catch(() => null);
  if (!body) return NextResponse.json({ error: "Invalid request body." }, { status: 400 });

  const model = String(body.model ?? "meta/llama-3.3-70b-instruct");
  const style = STYLE_PROMPTS[String(body.style ?? "friendly")] ?? STYLE_PROMPTS.friendly;

  const contextParts: string[] = [
    `Game: ${body.title ?? "Untitled"} — Result: ${body.result ?? "*"}`,
  ];
  if (body.openingName) contextParts.push(`Opening: ${body.openingName}`);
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

  const system = [
    style,
    "You coach ONE student about ONE analysed chess game. The engine (Stockfish) analysis below is ground truth — never contradict its evaluations, best lines, or move ratings.",
    "Explain WHY the recommended move is better (tactics, structure, king safety, piece activity) in plain language a club player understands.",
    "Refer to specific moves by number and SAN. If asked about the whole game, summarise the pattern of mistakes (e.g. opposite-side castling timing, pawn weaknesses, endgame technique) and give a short practice plan.",
    "Never invent engine evaluations that are not in the data. If data is missing, say so.",
  ].join("\n");

  const user = body.wholeGame
    ? `Coach me through this whole game. Summarise how it was lost/won, the 2–3 decisive mistakes, the recurring pattern behind them, and a concrete improvement plan (what to study/practise this week).\n\n${contextParts.join("\n")}`
    : `Coach me on the focus move below: what did I miss, why is the engine's line better, and what general rule should I take away? 3 short paragraphs max.\n\n${contextParts.join("\n")}`;

  try {
    const res = await fetch(NIM_URL, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({
        model,
        messages: [
          { role: "system", content: system },
          { role: "user", content: user },
        ],
        temperature: 0.4,
        max_tokens: 900,
        stream: false,
      }),
    });
    const data = (await res.json().catch(() => ({}))) as {
      choices?: { message?: { content?: string } }[];
      detail?: string;
      error?: { message?: string };
    };
    if (!res.ok) {
      const msg = data.error?.message ?? data.detail ?? `NVIDIA NIM error (${res.status})`;
      return NextResponse.json({ error: msg }, { status: res.status === 401 ? 401 : 502 });
    }
    const text = data.choices?.[0]?.message?.content?.trim() ?? "";
    if (!text) return NextResponse.json({ error: "The model returned an empty response. Try another model in Settings." }, { status: 502 });
    return NextResponse.json({ text });
  } catch (err) {
    return NextResponse.json({ error: `Could not reach NVIDIA NIM: ${err instanceof Error ? err.message : "network error"}` }, { status: 502 });
  }
}
