import type { AnalyzedMove, GameSummary, ParsedGame } from "./chess";
import { loadSettings, saveSettings } from "./storage";

export interface CoachContext {
  title: string;
  result: string;
  openingName?: string;
  summary?: GameSummary;
  move?: AnalyzedMove;
  wholeGame?: boolean;
  /** DeepSeek media turns: attached file ids (sent as ref_file_ids). */
  refFileIds?: string[];
  /**
   * Identifies one analysis (e.g. the game id). When this changes, DeepSeek
   * gets a brand-new session (created once at the first question of the new
   * analysis, then completion continues in it).
   */
  sessionKey?: string;
}

const STYLE_INSTRUCTIONS: Record<string, string> = {
  strict: "Be a strict, demanding chess coach. Be direct about mistakes, blunt about blunders, specific about fixes.",
  friendly: "Be a warm, encouraging chess coach. Praise the good moves, explain mistakes kindly, end with one concrete thing to practise.",
  socratic: "Be a Socratic chess coach. Explain the engine's verdict, ask one question that helps find the idea, then answer it briefly.",
  concise: "Be a concise coach. Short and dense: verdict first, best line second, one lesson third.",
};

function buildPrompt(ctx: CoachContext, style: string): string {
  const parts: string[] = [
    `You are my chess coach. ${STYLE_INSTRUCTIONS[style] ?? STYLE_INSTRUCTIONS.friendly}`,
    "The Stockfish engine analysis below is ground truth — never contradict its evaluations, best lines or ratings. Explain WHY the recommended move is better (tactics, structure, king safety, activity) for a club player. Refer to moves by number and SAN.",
    "",
    `Game: ${ctx.title} — Result: ${ctx.result}`,
  ];
  if (ctx.openingName) parts.push(`Opening: ${ctx.openingName}`);
  if (ctx.summary) {
    const s = ctx.summary;
    parts.push(`Accuracy — White ${Math.round(s.accuracyWhite)}%, Black ${Math.round(s.accuracyBlack)}%.`);
    parts.push(`Move quality counts: ${JSON.stringify(s.counts)}.`);
    parts.push(`Phase breakdown (mistakes/blunders): ${JSON.stringify(s.phaseBreakdown)}.`);
    parts.push(`Worst moments: ${s.turningPoints.map((m) => `${m.moveNumber}${m.color === "w" ? "." : "..."} ${m.san} ${m.label} (−${Math.round(m.cpLoss)}cp, best: ${m.bestLineSan.slice(0, 4).join(" ")})`).join("; ")}.`);
    parts.push(`Mistakes/Inaccuracies: ${s.mistakes.slice(0, 8).map((m) => `${m.moveNumber}${m.color === "w" ? "." : "..."}${m.san} (${m.label}, −${Math.round(m.cpLoss)}cp, best ${m.bestSan})`).join("; ")}.`);
  }
  if (ctx.move) {
    const m = ctx.move;
    parts.push(`Focus move: ${m.moveNumber}${m.color === "w" ? "." : "..."} ${m.san} (${m.label}, phase: ${m.phase}, −${Math.round(m.cpLoss)}cp).`);
    parts.push(`Engine best line: ${m.bestLineSan.slice(0, 6).join(" ")}. Top alternatives: ${m.alternatives.map((a) => a.san).join(", ")}.`);
    parts.push(`Built-in coach note: ${m.note}`);
  }
  parts.push("");
  parts.push(
    ctx.wholeGame
      ? "Coach me through this whole game: how it was won/lost, the 2–3 decisive mistakes, the recurring pattern behind them, and a concrete improvement plan for this week."
      : "Coach me on the focus move: what did I miss, why is the engine's line better, and what general rule should I take away? 3 short paragraphs max.",
  );
  return parts.join("\n");
}

async function askDeepSeek(ctx: CoachContext, prompt: string): Promise<string> {
  const settings = loadSettings();
  if (!settings.deepseekToken) {
    throw new Error("NO_KEY: Add your DeepSeek account auth token (and Cookie) in Settings (coach provider: DeepSeek).");
  }
  // New analysis (sessionKey changed) → no session id sent; the server creates
  // a fresh session once, then immediately sends the completion in it.
  const freshSession = !!ctx.sessionKey && ctx.sessionKey !== settings.deepseekSessionKey;
  // Stable per-user device id (matches the browser's x-device-id header shape).
  let deviceId = settings.deepseekDeviceId;
  if (!deviceId) {
    deviceId = typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID()
      : `d6710000-0000-4000-8000-${Date.now().toString(16).padStart(12, "0").slice(-12)}`;
    saveSettings({ ...loadSettings(), deepseekDeviceId: deviceId });
  }
  const res = await fetch("/api/deepseek/coach", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-deepseek-token": settings.deepseekToken,
      "x-deepseek-cookie": settings.deepseekCookie,
      "x-deepseek-device-id": deviceId,
      "x-deepseek-tz": String(-new Date().getTimezoneOffset() * 60),
    },
    body: JSON.stringify({
      prompt,
      chatSessionId: freshSession ? undefined : settings.deepseekSessionId || undefined,
      parentMessageId: freshSession ? null : settings.deepseekParentMessageId,
      refFileIds: ctx.refFileIds ?? [],
      searchEnabled: true,
      thinkingEnabled: false,
    }),
  });
  const data = (await res.json().catch(() => ({}))) as {
    text?: string; error?: string; chatSessionId?: string; parentMessageId?: number | null;
  };
  if (!res.ok) throw new Error(data.error ?? `DeepSeek coach failed (${res.status}).`);
  // Persist the session so the conversation continues where it left off.
  if (data.chatSessionId || data.parentMessageId !== undefined) {
    const s = loadSettings();
    saveSettings({
      ...s,
      deepseekSessionId: data.chatSessionId ?? s.deepseekSessionId,
      deepseekParentMessageId: data.parentMessageId !== undefined ? data.parentMessageId : s.deepseekParentMessageId,
      deepseekSessionKey: ctx.sessionKey ?? s.deepseekSessionKey,
    });
  }
  return data.text ?? "DeepSeek returned no text.";
}

export async function askCoach(ctx: CoachContext): Promise<string> {
  const settings = loadSettings();

  if (settings.coachProvider === "deepseek") {
    return askDeepSeek(ctx, buildPrompt(ctx, settings.coachStyle));
  }

  if (!settings.nimApiKey) {
    throw new Error("NO_KEY: Add your NVIDIA NIM API key in Settings first (it's stored only in your browser).");
  }
  const res = await fetch("/api/coach", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-nim-key": settings.nimApiKey,
    },
    body: JSON.stringify({
      model: settings.nimModel,
      style: settings.coachStyle,
      title: ctx.title,
      result: ctx.result,
      openingName: ctx.openingName,
      wholeGame: !!ctx.wholeGame,
      summary: ctx.summary
        ? {
            accuracyWhite: Math.round(ctx.summary.accuracyWhite),
            accuracyBlack: Math.round(ctx.summary.accuracyBlack),
            openingName: ctx.summary.openingName,
            counts: ctx.summary.counts,
            turningPoints: ctx.summary.turningPoints.map((m) => ({
              move: `${m.moveNumber}${m.color === "w" ? "." : "..."} ${m.san}`,
              rating: m.label,
              cpLoss: Math.round(m.cpLoss),
              best: m.bestLineSan.slice(0, 4).join(" "),
            })),
            mistakes: ctx.summary.mistakes.slice(0, 8).map((m) => `${m.moveNumber}${m.color === "w" ? "." : "..."}${m.san} (${m.label}, −${Math.round(m.cpLoss)}cp, best ${m.bestSan})`),
            phaseBreakdown: ctx.summary.phaseBreakdown,
          }
        : undefined,
      move: ctx.move
        ? {
            san: ctx.move.san,
            moveNumber: ctx.move.moveNumber,
            color: ctx.move.color === "w" ? "White" : "Black",
            rating: ctx.move.label,
            cpLoss: Math.round(ctx.move.cpLoss),
            bestLine: ctx.move.bestLineSan.slice(0, 6).join(" "),
            alternatives: ctx.move.alternatives.map((a) => a.san).join(", "),
            phase: ctx.move.phase,
            engineNote: ctx.move.note,
          }
        : undefined,
    }),
  });
  const data = (await res.json().catch(() => ({}))) as { text?: string; error?: string };
  if (!res.ok) throw new Error(data.error ?? `Coach request failed (${res.status}). Check your NIM key and model in Settings.`);
  return data.text ?? "The coach returned no text.";
}

/** Test whichever provider is selected, with a tiny prompt. */
export async function testCoachProvider(): Promise<string> {
  const settings = loadSettings();
  if (settings.coachProvider === "deepseek") {
    return askDeepSeek(
      { title: "Connection test", result: "*" },
      "You are a chess coach. Reply with exactly this sentence: Coach connection OK.",
    );
  }
  return askCoach({
    title: "Test position",
    result: "*",
    move: {
      san: "Nf3", moveNumber: 1, color: "w", rating: "good", label: "Good", phase: "Opening",
      cpLoss: 40, bestLineSan: ["d4", "d5", "c4", "Nf6"], bestSan: "d4", alternatives: [{ uci: "d2d4", san: "d4", evalWhite: 20, pvSan: ["d4"] }],
      note: "Nf3 is playable (−40cp); the engine prefers d4 first.",
      fenBefore: "", fenAfter: "", uci: "g1f3", ply: 0, evalBefore: 20, evalAfter: 0, bestEvalWhite: 20,
      bestUci: "d2d4", symbol: "=", isBook: false, openingName: undefined,
    } as AnalyzedMove,
  });
}

export function describeGameForChat(game: ParsedGame): string {
  return game.pgn;
}
