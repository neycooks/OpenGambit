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
  /** Identifies one analysis (game id). New key -> fresh DeepSeek session. */
  sessionKey?: string;
  /** Board screenshot (JPEG data URL) at the relevant move — vision models / DeepSeek fallback text. */
  image?: string;
  /** Concise coordinate history, UCI: "1.e2e4 e7e5 2.g1f3 ..." */
  moveHistory?: string;
  /** FEN of the position being discussed. */
  fen?: string;
  /** ASCII board diagram (used for DeepSeek, whose web API has no usable file-upload route). */
  boardAscii?: string;
}

const STYLE_INSTRUCTIONS: Record<string, string> = {
  strict: "Be strict and demanding. Be direct about mistakes, blunt about blunders, specific about fixes. No praise that isn't earned.",
  friendly: "Be warm but honest. Praise what was genuinely good, explain mistakes kindly and clearly, end with one concrete thing to practise.",
  socratic: "Be Socratic: give the engine's verdict honestly, ask one question that helps the student find the idea, then answer it briefly.",
  concise: "Be concise and blunt: verdict first, best line second, one lesson third. No filler.",
};

export const COACH_SYSTEM_CORE =
  "You are OpenGambit Coach, the chess coach built into OpenGambit. Be realistic and honest: if a move is bad, say so plainly; if it is good, say why without empty praise. Never hedge between two verdicts — commit to the engine's evaluation. The Stockfish analysis provided (ratings, best lines, evaluations) is ground truth: never contradict it or invent evaluations. Explain WHY the recommended move is better (tactics, structure, king safety, piece activity) in plain language a club player understands, referring to moves by number and SAN. If you are shown a board image, describe what you actually see in it. If a line of your reasoning would require data you were not given, say so instead of guessing. SUPER CONCISE OUTPUT: at most ~90 words unless asked for the whole game (then at most 6 short bullets). No greetings, no intro, no restating the question, no closing remarks. Prefer short bullets; use **bold** for the verdict and the best move. Every sentence must carry new information.";

/** Build {system, user} coach prompts with a shared core used by both providers. */
export function buildPromptParts(ctx: CoachContext, style: string): { system: string; user: string } {
  const system = `${COACH_SYSTEM_CORE} ${STYLE_INSTRUCTIONS[style] ?? STYLE_INSTRUCTIONS.friendly}`;
  const parts: string[] = [
    `Game: ${ctx.title} — Result: ${ctx.result}`,
  ];
  if (ctx.openingName) parts.push(`Opening: ${ctx.openingName}`);
  if (ctx.moveHistory) parts.push(`Move history (coordinates): ${ctx.moveHistory}`);
  if (ctx.fen) parts.push(`Position FEN: ${ctx.fen}`);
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
  if (ctx.boardAscii) {
    parts.push(`Board (ASCII, from the side to move's opponent perspective as labelled):\n${ctx.boardAscii}`);
  }
  if (ctx.image) {
    parts.push("A screenshot of the board at this move is attached (or shown above as ASCII). Base visual comments on it.");
  }
  parts.push("");
  parts.push(
    ctx.wholeGame
      ? "Coach me through this whole game, super concise (max 6 short bullets, **bold** the decisive moves): how it was won/lost, the 2–3 decisive mistakes, the recurring pattern, one concrete improvement plan."
      : "Coach me on the focus move, super concise (max ~90 words, bullets ok, **bold** verdict + best move): what I missed, why the engine line is better, one rule to take away.",
  );
  return { system, user: parts.join("\n") };
}

async function askDeepSeek(ctx: CoachContext, system: string, user: string): Promise<string> {
  const settings = loadSettings();
  if (!settings.deepseekToken) {
    throw new Error("NO_KEY: Add your DeepSeek account auth token (and Cookie) in Settings (coach provider: DeepSeek).");
  }
  let deviceId = settings.deepseekDeviceId;
  if (!deviceId) {
    deviceId = typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID()
      : `d6710000-0000-4000-8000-${Date.now().toString(16).padStart(12, "0").slice(-12)}`;
    saveSettings({ ...loadSettings(), deepseekDeviceId: deviceId });
  }
  // New analysis (sessionKey changed) → no session id sent; the server creates
  // a fresh session once, then immediately sends the completion in it.
  const freshSession = !!ctx.sessionKey && ctx.sessionKey !== settings.deepseekSessionKey;
  const hasSession = !freshSession && !!settings.deepseekSessionId;
  // DeepSeek web API has no system role: on the first turn of a session we send
  // the system prompt as a ChatML system block inside the prompt (verified live:
  // the model adopts the persona). Follow-ups in the same session go plain.
  const prompt = hasSession
    ? user
    : `<|im_start|>system\n${system}<|im_end|>\n<|im_start|>user\n${user}<|im_end|>\n<|im_start|>assistant\n`;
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
  const { system, user } = buildPromptParts(ctx, settings.coachStyle);

  if (settings.coachProvider === "deepseek") {
    return askDeepSeek(ctx, system, user);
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
      image: ctx.image,
      moveHistory: ctx.moveHistory,
      fen: ctx.fen,
      boardAscii: ctx.boardAscii,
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
      "You are OpenGambit Coach. Reply with exactly this sentence: Coach connection OK.",
      "Test: reply with exactly: Coach connection OK.",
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
