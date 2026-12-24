import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Models known to be exposed as FREE endpoints on NVIDIA Build (no paid
// credits needed beyond the free trial). When the live list contains any of
// these, we return only the overlap — "free endpoints only".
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
]);

// Anything that isn't a plain chat/completions text model is not coach-usable.
const NON_CHAT = /embed|rerank|retrieval|vision|image|video|audio|speech|tts|asr|transcri|ocr|guard|depth|segment|diffusion|flux|stable|cosmos|nvclip|vila|llava|moondream|pixtral/i;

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
      (id) => /llama|mistral|mixtral|qwen|deepseek|gemma|phi-|nemotron|falcon|starcoder|chat|instruct|gpt-oss/i.test(id) && !NON_CHAT.test(id),
    );
    const freeOverlap = chatModels.filter((id) => KNOWN_FREE_CHAT.has(id));
    // Free endpoints only: if the live list contains known-free models, return
    // just those; otherwise fall back to the live chat list.
    const models = freeOverlap.length ? freeOverlap : chatModels;
    return NextResponse.json({
      models,
      freeEndpointsOnly: freeOverlap.length > 0,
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
