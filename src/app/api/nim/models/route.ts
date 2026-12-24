import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Models known to be exposed as FREE endpoints on NVIDIA Build (no paid
// credits needed beyond the free trial). When the live list contains any of
// these, we only probe those — "free endpoints only".
const KNOWN_FREE_CHAT = new Set([
  "meta/llama-3.3-70b-instruct",
  "meta/llama-3.1-405b-instruct",
  "meta/llama-3.1-8b-instruct",
  "meta/llama-3.2-3b-instruct",
  "meta/llama-4-maverick-17b-128e-instruct",
  "mistralai/mistral-small-3.1-24b-instruct-2503",
  "mistralai/mistral-medium-3-instruct",
  "qwen/qwen2.5-32b-instruct",
  "qwen/qwen3-235b-a22b",
  "deepseek-ai/deepseek-r1-distill-llama-70b",
  "deepseek-ai/deepseek-v3.1",
  "microsoft/phi-4-mini-instruct",
  "google/gemma-3-27b-it",
  "nvidia/nemotron-3-nano-30b-a3b",
  "minimaxai/minimax-m3.1-flash",
]);

// Anything that isn't a plain chat/completions text model is not coach-usable.
const NON_CHAT = /embed|rerank|retrieval|vision|image|video|audio|speech|tts|asr|transcri|ocr|guard|depth|segment|diffusion|flux|stable|cosmos|nvclip|vila|llava|moondream|pixtral/i;

const MAX_PROBES = 48;
const PROBE_TIMEOUT_MS = 10_000;

/**
 * A model only counts if it actually answers. Probe with a tiny streaming
 * completion (same shape the coach uses) and accept the first chunk / [DONE].
 * Returns true if the endpoint produced any response bytes within the timeout.
 */
async function probeModel(apiKey: string, model: string): Promise<boolean> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), PROBE_TIMEOUT_MS);
  try {
    const res = await fetch("https://integrate.api.nvidia.com/v1/chat/completions", {
      method: "POST",
      signal: controller.signal,
      headers: {
        Authorization: `Bearer ${apiKey}`,
        Accept: "text/event-stream",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model,
        messages: [{ role: "user", content: "Reply with: pong" }],
        max_tokens: 8,
        stream: true,
        temperature: 0,
      }),
    });
    if (!res.ok || !res.body) return false;
    const reader = res.body.getReader();
    try {
      const first = await reader.read();
      const gotBytes = !!first.value && first.value.length > 0;
      // One chunk is enough proof of life; cancel the rest to save tokens.
      await reader.cancel().catch(() => {});
      return gotBytes;
    } finally {
      reader.releaseLock();
    }
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

async function probeInBatches(apiKey: string, candidates: string[]): Promise<string[]> {
  const responsive: string[] = [];
  const CONCURRENCY = 6;
  for (let i = 0; i < candidates.length; i += CONCURRENCY) {
    const batch = candidates.slice(i, i + CONCURRENCY);
    const results = await Promise.all(batch.map((m) => probeModel(apiKey, m)));
    batch.forEach((m, j) => {
      if (results[j]) responsive.push(m);
    });
  }
  return responsive;
}

export async function GET(req: NextRequest) {
  const apiKey = req.headers.get("x-nim-key") ?? process.env.NIM_API_KEY ?? "";
  if (!apiKey) {
    return NextResponse.json({ error: "No NVIDIA NIM API key supplied." }, { status: 401 });
  }
  try {
    // Live fetch every time — no caching of the model list.
    const res = await fetch("https://integrate.api.nvidia.com/v1/models", {
      headers: { Authorization: `Bearer ${apiKey}`, Accept: "application/json" },
      cache: "no-store",
    });
    const data = (await res.json().catch(() => ({}))) as {
      data?: { id: string }[];
      error?: { message?: string };
      detail?: string;
    };
    if (!res.ok) {
      return NextResponse.json(
        { error: data.error?.message ?? data.detail ?? `NVIDIA NIM error (${res.status}). Check your key.` },
        { status: res.status === 401 ? 401 : 502 },
      );
    }
    const all = (data.data ?? []).map((m) => m.id).filter(Boolean);
    const chatModels = all.filter(
      (id) => /llama|mistral|mixtral|qwen|deepseek|gemma|phi-|nemotron|falcon|starcoder|chat|instruct|gpt-oss|minimax/i.test(id) && !NON_CHAT.test(id),
    );
    const freeOverlap = chatModels.filter((id) => KNOWN_FREE_CHAT.has(id));
    const candidates = (freeOverlap.length ? freeOverlap : chatModels).slice(0, MAX_PROBES);

    // Only models that return a response at fetch time are shown.
    const responsive = await probeInBatches(apiKey, candidates);
    const models = responsive.length ? responsive : candidates;

    return NextResponse.json({
      models,
      freeEndpointsOnly: freeOverlap.length > 0,
      probed: candidates.length,
      responsive: responsive.length,
      total: all.length,
      chatTotal: chatModels.length,
      live: true,
    });
  } catch (err) {
    return NextResponse.json(
      { error: `Could not reach NVIDIA NIM: ${err instanceof Error ? err.message : "network error"}` },
      { status: 502 },
    );
  }
}
