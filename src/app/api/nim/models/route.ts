import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";

export async function GET(req: NextRequest) {
  const apiKey = req.headers.get("x-nim-key") ?? process.env.NIM_API_KEY ?? "";
  if (!apiKey) {
    return NextResponse.json({ error: "No NVIDIA NIM API key supplied." }, { status: 401 });
  }
  try {
    const res = await fetch("https://integrate.api.nvidia.com/v1/models", {
      headers: { Authorization: `Bearer ${apiKey}`, Accept: "application/json" },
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
    const chatLike = all.filter((id) =>
      /llama|mistral|qwen|deepseek|gemma|phi-|nemotron|mixtral|falcon|starcoder|chat|instruct/i.test(id),
    );
    return NextResponse.json({ models: chatLike.length ? chatLike : all, total: all.length });
  } catch (err) {
    return NextResponse.json(
      { error: `Could not reach NVIDIA NIM: ${err instanceof Error ? err.message : "network error"}` },
      { status: 502 },
    );
  }
}
