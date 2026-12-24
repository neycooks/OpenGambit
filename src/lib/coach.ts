import type { AnalyzedMove, GameSummary, ParsedGame } from "./chess";
import { loadSettings } from "./storage";

export interface CoachContext {
  title: string;
  result: string;
  openingName?: string;
  summary?: GameSummary;
  move?: AnalyzedMove;
  wholeGame?: boolean;
}

export async function askCoach(ctx: CoachContext): Promise<string> {
  const settings = loadSettings();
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
      pgnExcerpt: ctx.wholeGame ? undefined : undefined,
    }),
  });
  const data = (await res.json().catch(() => ({}))) as { text?: string; error?: string };
  if (!res.ok) throw new Error(data.error ?? `Coach request failed (${res.status}). Check your NIM key and model in Settings.`);
  return data.text ?? "The coach returned no text.";
}

export function describeGameForChat(game: ParsedGame): string {
  return game.pgn;
}
