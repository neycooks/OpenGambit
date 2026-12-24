import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const BASE = "https://chat.deepseek.com/api/v0";

/** DeepSeek web (chat.deepseek.com) returns biz_data wrappers; dig the session id out of any known shape. */
function findSessionId(payload: unknown): string {
  const seen = new Set<object>();
  const search = (node: unknown, depth: number): string => {
    if (!node || typeof node !== "object" || depth > 6 || seen.has(node as object)) return "";
    seen.add(node as object);
    const obj = node as Record<string, unknown>;
    if (typeof obj.id === "string" && obj.id.length >= 8 && ("title" in obj || "updated_at" in obj || "created_at" in obj || depth > 1)) {
      return obj.id;
    }
    for (const key of ["biz_data", "data", "result"]) {
      const hit = search(obj[key], depth + 1);
      if (hit) return hit;
    }
    for (const value of Object.values(obj)) {
      const hit = search(value, depth + 1);
      if (hit) return hit;
    }
    return "";
  };
  return search(payload, 0);
}

async function createSession(token: string): Promise<string> {
  const res = await fetch(`${BASE}/chat_session/create`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify({}),
  });
  const text = await res.text();
  if (!res.ok) {
    throw new Error(`DeepSeek session create failed (${res.status}): ${text.slice(0, 200)}`);
  }
  let id = "";
  try {
    id = findSessionId(JSON.parse(text));
  } catch { /* fall through */ }
  if (!id) throw new Error(`DeepSeek session create returned no session id: ${text.slice(0, 200)}`);
  return id;
}

interface ParsedStream {
  text: string;
  responseMessageId: number | null;
}

async function parseCompletionStream(body: ReadableStream<Uint8Array>): Promise<ParsedStream> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let text = "";
  let responseMessageId: number | null = null;

  const handleDataLine = (line: string) => {
    const jsonText = line.slice(5).trim(); // strip "data:"
    if (!jsonText || jsonText === "[DONE]") return;
    let parsed: Record<string, never>;
    try {
      parsed = JSON.parse(jsonText) as Record<string, never>;
    } catch {
      return;
    }
    const anyParsed = parsed as unknown as Record<string, unknown>;
    if (typeof anyParsed.response_message_id === "number") {
      responseMessageId = anyParsed.response_message_id;
    }
    const v = anyParsed.v as Record<string, unknown> | string | undefined;
    // First chunk carries the full response object with fragments.
    if (v && typeof v === "object") {
      const response = (v as Record<string, unknown>).response as Record<string, unknown> | undefined;
      const fragments = response?.fragments as { content?: string }[] | undefined;
      if (Array.isArray(fragments)) {
        for (const frag of fragments) if (typeof frag?.content === "string") text += frag.content;
      }
      // BATCH / SET updates (usage, status) are ignored on purpose.
      return;
    }
    if (typeof v === "string") {
      const p = anyParsed.p as string | undefined;
      const o = anyParsed.o as string | undefined;
      // APPEND patches to response/fragments/-1/content, and bare {"v": "…"} chunks.
      if (!p || (o === "APPEND" && p.includes("/content"))) text += v;
    }
  };

  for (;;) {
    const { done, value } = await reader.read();
    if (value) buffer += decoder.decode(value, { stream: !done });
    let idx: number;
    while ((idx = buffer.indexOf("\n")) >= 0) {
      const line = buffer.slice(0, idx).trim();
      buffer = buffer.slice(idx + 1);
      if (line.startsWith("data:")) handleDataLine(line);
    }
    if (done) break;
  }
  if (buffer.trim().startsWith("data:")) handleDataLine(buffer.trim());
  return { text, responseMessageId };
}

export async function POST(req: NextRequest) {
  const token = req.headers.get("x-deepseek-token") ?? process.env.DEEPSEEK_AUTH_TOKEN ?? "";
  if (!token) {
    return NextResponse.json({ error: "No DeepSeek auth token. Paste your chat.deepseek.com Bearer token in Settings." }, { status: 401 });
  }
  const body = await req.json().catch(() => null);
  if (!body || typeof body.prompt !== "string" || !body.prompt.trim()) {
    return NextResponse.json({ error: "Missing prompt." }, { status: 400 });
  }

  const refFileIds: string[] = Array.isArray(body.refFileIds)
    ? body.refFileIds.filter((x: unknown) => typeof x === "string")
    : [];
  const mediaTurn = refFileIds.length > 0;

  let chatSessionId = typeof body.chatSessionId === "string" ? body.chatSessionId : "";
  const parentMessageId: number | null =
    typeof body.parentMessageId === "number" ? body.parentMessageId : null;

  try {
    // First turn ever: create the session (only when we have none stored).
    if (!chatSessionId) {
      chatSessionId = await createSession(token);
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 120_000);
    let upstream: Response;
    try {
      upstream = await fetch(`${BASE}/chat/completion`, {
        method: "POST",
        signal: controller.signal,
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
          Accept: "text/event-stream",
        },
        body: JSON.stringify({
          action: null,
          chat_session_id: chatSessionId,
          // Media turns (with ref files) send model_type null and continue from
          // the previous assistant message; plain turns use "default".
          model_type: mediaTurn ? null : "default",
          parent_message_id: mediaTurn ? parentMessageId : (chatSessionId && parentMessageId !== null ? parentMessageId : null),
          preempt: false,
          prompt: body.prompt,
          ref_file_ids: refFileIds,
          search_enabled: body.searchEnabled !== false,
          thinking_enabled: !!body.thinkingEnabled,
          shumei_device_id: null,
        }),
      });
    } finally {
      clearTimeout(timer);
    }

    if (!upstream.ok || !upstream.body) {
      const detail = upstream.body ? (await upstream.text()).slice(0, 300) : "";
      return NextResponse.json(
        { error: `DeepSeek completion failed (${upstream.status}). Your token may have expired — copy a fresh Bearer token from chat.deepseek.com DevTools → Network. ${detail}` },
        { status: upstream.status === 401 || upstream.status === 403 ? 401 : 502 },
      );
    }

    const { text, responseMessageId } = await parseCompletionStream(upstream.body);
    if (!text.trim()) {
      return NextResponse.json({ error: "DeepSeek returned an empty response. Try again or start a new DeepSeek session in Settings." }, { status: 502 });
    }
    return NextResponse.json({
      text: text.trim(),
      chatSessionId,
      parentMessageId: responseMessageId,
      newSession: !body.chatSessionId,
    });
  } catch (err) {
    return NextResponse.json(
      { error: `DeepSeek request failed: ${err instanceof Error ? err.message : "network error"}` },
      { status: 502 },
    );
  }
}
