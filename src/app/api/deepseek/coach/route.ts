import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const BASE = "https://chat.deepseek.com/api/v0";
const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36";

function upstreamHeaders(token: string, cookie: string, accept: string): Record<string, string> {
  const headers: Record<string, string> = {
    Authorization: `Bearer ${token}`,
    "Content-Type": "application/json",
    Accept: accept,
    "User-Agent": UA,
    Origin: "https://chat.deepseek.com",
    Referer: "https://chat.deepseek.com/",
  };
  if (cookie) headers.Cookie = cookie;
  return headers;
}

/** DeepSeek web returns biz_data wrappers; dig the session id out of any known shape. */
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

async function createSession(token: string, cookie: string): Promise<string> {
  const res = await fetch(`${BASE}/chat_session/create`, {
    method: "POST",
    headers: upstreamHeaders(token, cookie, "application/json"),
    body: JSON.stringify({}),
  });
  const text = await res.text();
  if (!res.ok) {
    throw new Error(`DeepSeek session create failed (${res.status}): ${text.slice(0, 300)}`);
  }
  let id = "";
  try {
    id = findSessionId(JSON.parse(text));
  } catch { /* fall through */ }
  if (!id) throw new Error(`DeepSeek session create returned no session id: ${text.slice(0, 300)}`);
  return id;
}

interface ParsedStream {
  text: string;
  responseMessageId: number | null;
  rawPreview: string;
}

/**
 * DeepSeek SSE uses a JSON-patch-ish protocol:
 *  - first chunk: {"v":{"response":{...,"fragments":[{"content":"Hi"}]}}}
 *    (also seen wrapped as {"p":"response","o":"SET","v":{...fragments...}})
 *  - then {"p":"response/fragments/-1/content","o":"APPEND","v":"!"}
 *  - then bare {"v":" How"} continuations of the last fragment
 *  - {"p":"response","o":"BATCH","v":[...subpatches...]} for usage/status
 * We maintain the fragment list as state (SET replaces, APPEND extends) so
 * full-state snapshots never double-count.
 */
async function parseCompletionStream(body: ReadableStream<Uint8Array>): Promise<ParsedStream> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let rawAll = "";
  const fragments: string[] = [];
  let responseMessageId: number | null = null;

  const appendToLast = (chunk: string) => {
    if (!chunk) return;
    if (!fragments.length) fragments.push("");
    fragments[fragments.length - 1] += chunk;
  };

  const setFragmentsFrom = (node: unknown): boolean => {
    if (!node || typeof node !== "object") return false;
    const frags = (node as Record<string, unknown>).fragments;
    if (Array.isArray(frags)) {
      const contents = frags
        .map((f) => (f && typeof f === "object" ? String((f as Record<string, unknown>).content ?? "") : ""))
        .filter((c) => c.length > 0 || frags.length === 1);
      if (contents.length) {
        fragments.length = 0;
        fragments.push(...contents);
        return true;
      }
    }
    return false;
  };

  const deepFindFragments = (node: unknown, depth: number): boolean => {
    if (!node || typeof node !== "object" || depth > 5) return false;
    if (setFragmentsFrom(node)) return true;
    return Object.values(node as Record<string, unknown>).some((v) => deepFindFragments(v, depth + 1));
  };

  const applyPatch = (patch: Record<string, unknown>) => {
    if (typeof patch.response_message_id === "number") {
      responseMessageId = patch.response_message_id;
    }
    const p = typeof patch.p === "string" ? patch.p : undefined;
    const o = typeof patch.o === "string" ? patch.o : undefined;
    const v = patch.v;

    // Full-response snapshots (bare or under response.*).
    if (v && typeof v === "object" && !Array.isArray(v)) {
      const resp = (v as Record<string, unknown>).response;
      if (resp && typeof resp === "object") {
        deepFindFragments(resp, 0);
        return;
      }
      if (setFragmentsFrom(v)) return;
    }

    if (p && o === "BATCH" && Array.isArray(v)) {
      for (const sub of v as Record<string, unknown>[]) {
        if (sub && typeof sub === "object") applyPatch(sub);
      }
      return;
    }

    if (typeof v === "string") {
      if (!p) {
        // Bare {"v": "…"} — continuation of the last fragment.
        appendToLast(v);
      } else if (o === "APPEND" && p.includes("/content")) {
        if (p.includes("fragments/-1")) appendToLast(v);
        else appendToLast(v);
      } else if (o === "SET" && p.includes("/content")) {
        fragments[fragments.length - 1] = v;
      }
      // SET/BATCH status & usage patches carry non-content strings: ignore.
    }
  };

  const handleDataLine = (line: string) => {
    const jsonText = line.slice(5).trim();
    if (!jsonText || jsonText === "[DONE]") return;
    let parsed: Record<string, unknown>;
    try {
      parsed = JSON.parse(jsonText) as Record<string, unknown>;
    } catch {
      return;
    }
    applyPatch(parsed);
  };

  for (;;) {
    const { done, value } = await reader.read();
    if (value) {
      const chunk = decoder.decode(value, { stream: !done });
      rawAll += chunk;
      buffer += chunk;
    }
    let idx: number;
    while ((idx = buffer.indexOf("\n")) >= 0) {
      const line = buffer.slice(0, idx).trim();
      buffer = buffer.slice(idx + 1);
      if (line.startsWith("data:")) handleDataLine(line);
    }
    if (done) break;
  }
  if (buffer.trim().startsWith("data:")) handleDataLine(buffer.trim());

  return {
    text: fragments.join(""),
    responseMessageId,
    rawPreview: rawAll.slice(0, 600),
  };
}

export async function POST(req: NextRequest) {
  const token = req.headers.get("x-deepseek-token") ?? process.env.DEEPSEEK_AUTH_TOKEN ?? "";
  const cookie = req.headers.get("x-deepseek-cookie") ?? process.env.DEEPSEEK_COOKIE ?? "";
  if (!token) {
    return NextResponse.json(
      { error: "No DeepSeek auth token. Paste your chat.deepseek.com Bearer token (and ideally the Cookie) in Settings." },
      { status: 401 },
    );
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
  const hadSession = !!chatSessionId;

  try {
    // First turn of a session: create it (only when none was supplied).
    if (!chatSessionId) {
      chatSessionId = await createSession(token, cookie);
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 120_000);
    let upstream: Response;
    try {
      upstream = await fetch(`${BASE}/chat/completion`, {
        method: "POST",
        signal: controller.signal,
        headers: upstreamHeaders(token, cookie, "text/event-stream"),
        body: JSON.stringify({
          action: null,
          chat_session_id: chatSessionId,
          // Media turns (with ref files) send model_type null and continue from
          // the previous assistant message; plain turns use "default".
          model_type: mediaTurn ? null : "default",
          parent_message_id: parentMessageId,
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
      const detail = upstream.body ? (await upstream.text()).slice(0, 400) : "";
      return NextResponse.json(
        {
          error:
            `DeepSeek completion failed (${upstream.status}). ` +
            (upstream.status === 401 || upstream.status === 403
              ? "Token/cookie rejected — copy a fresh Bearer token AND the full Cookie header from a chat.deepseek.com request (DevTools → Network → Headers). "
              : "") +
            detail,
        },
        { status: upstream.status === 401 || upstream.status === 403 ? 401 : 502 },
      );
    }

    const { text, responseMessageId, rawPreview } = await parseCompletionStream(upstream.body);
    if (!text.trim()) {
      return NextResponse.json(
        {
          error:
            "DeepSeek returned an empty response (no text fragments parsed). " +
            "This usually means the Cookie is missing/expired or the token lacks access from this server IP. " +
            `Upstream preview: ${rawPreview || "(empty stream)"}`,
        },
        { status: 502 },
      );
    }
    return NextResponse.json({
      text: text.trim(),
      chatSessionId,
      parentMessageId: responseMessageId,
      newSession: !hadSession,
    });
  } catch (err) {
    return NextResponse.json(
      { error: `DeepSeek request failed: ${err instanceof Error ? err.message : "network error"}` },
      { status: 502 },
    );
  }
}
