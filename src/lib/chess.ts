import { Chess } from "chess.js";
import { findOpening } from "./openings";

export type Rating =
  | "brilliant" | "great" | "best" | "excellent" | "good"
  | "inaccuracy" | "mistake" | "blunder" | "book";

export interface AlternativeMove {
  uci: string;
  san: string;
  /** Evaluation in centipawns from White's perspective after this move. */
  evalWhite: number;
  pvSan: string[];
}

export interface AnalyzedMove {
  ply: number; // 0-based
  moveNumber: number;
  color: "w" | "b";
  san: string;
  uci: string;
  fenBefore: string;
  fenAfter: string;
  /** Eval (cp, White POV) of the position before the move (engine's view). */
  evalBefore: number;
  /** Eval (cp, White POV) of the position after the played move. */
  evalAfter: number;
  /** Eval of the best move found for the mover, White POV. */
  bestEvalWhite: number;
  bestUci: string;
  bestSan: string;
  bestLineSan: string[];
  alternatives: AlternativeMove[];
  cpLoss: number;
  rating: Rating;
  symbol: string;
  label: string;
  isBook: boolean;
  openingName?: string;
  phase: "Opening" | "Middlegame" | "Endgame";
  note: string;
}

export interface ParsedGame {
  headers: Record<string, string>;
  startFen: string;
  plies: { san: string; uci: string; fenBefore: string; fenAfter: string; color: "w" | "b"; moveNumber: number }[];
  pgn: string;
  result: string;
}

export const MATE_SCORE = 10000;

export function mateToScore(mateIn: number): number {
  // mateIn > 0: side to move mates. Converted by caller to White POV.
  return mateIn > 0 ? MATE_SCORE - mateIn * 10 : -(MATE_SCORE + mateIn * 10);
}

export function scoreLabel(scoreWhite: number): string {
  if (Math.abs(scoreWhite) >= MATE_SCORE - 1000) {
    const mateIn = Math.round((MATE_SCORE - Math.abs(scoreWhite)) / 10);
    return scoreWhite > 0 ? `M${mateIn}` : `-M${mateIn}`;
  }
  const pawns = scoreWhite / 100;
  return `${scoreWhite > 0 ? "+" : ""}${pawns.toFixed(2)}`;
}

export function winPercent(scoreWhite: number): number {
  const clamped = Math.max(-1500, Math.min(1500, scoreWhite));
  return 50 + 50 * (2 / (1 + Math.exp(-0.004 * clamped)) - 1);
}

export function parsePgn(pgn: string): ParsedGame {
  const trimmed = pgn.trim();
  if (!trimmed) throw new Error("Empty PGN.");
  const chess = new Chess();
  // chess.js loadPgn reads headers (incl. FEN) and the movetext.
  chess.loadPgn(trimmed);
  const headers: Record<string, string> = {};
  try {
    const h = chess.header() as unknown as Record<string, string>;
    for (const [k, v] of Object.entries(h)) if (v) headers[k] = v;
  } catch { /* headers optional */ }
  const startFen = headers["FEN"] ?? new Chess().fen();
  const history = chess.history({ verbose: true });
  const plies = history.map((m, i) => ({
    san: m.san,
    uci: m.from + m.to + (m.promotion ? m.promotion : ""),
    fenBefore: m.before,
    fenAfter: m.after,
    color: m.color as "w" | "b",
    moveNumber: Math.floor(i / 2) + 1,
  }));
  return {
    headers,
    startFen,
    plies,
    pgn: trimmed,
    result: headers["Result"] ?? "*",
  };
}

export function isPgn(text: string): boolean {
  return /\[[A-Za-z]+ /.test(text) || (/\d+\./.test(text) && /[a-hKQRBNPO]/.test(text));
}

export function phaseOf(fen: string, ply: number): "Opening" | "Middlegame" | "Endgame" {
  if (ply < 16) return "Opening";
  const board = fen.split(" ")[0];
  const piece = (t: string) => (board.match(new RegExp(t, "g")) ?? []).length;
  const nonPawn = piece("[rnbqRNBQ]");
  const queens = piece("[qQ]");
  if (queens === 0 || nonPawn <= 6) return "Endgame";
  if (nonPawn <= 10 && queens <= 2) return "Endgame";
  return "Middlegame";
}

const PIECE_VALUES: Record<string, number> = { p: 100, n: 300, b: 320, r: 500, q: 900, k: 0 };

export function materialBalance(fen: string): number {
  let score = 0;
  for (const ch of fen.split(" ")[0]) {
    const lower = ch.toLowerCase();
    if (PIECE_VALUES[lower] !== undefined) {
      score += (ch === ch.toUpperCase() ? 1 : -1) * PIECE_VALUES[lower];
    }
  }
  return score;
}

export function classifyMove(args: {
  cpLoss: number;
  isBook: boolean;
  playedUci: string;
  bestUci: string;
  evalBeforeForMover: number;
  evalAfterForMover: number;
  /** Eval of the runner-up move for the mover (same search), null if only one line. */
  secondBestEvalForMover?: number | null;
  fenBefore: string;
  fenAfter: string;
}): { rating: Rating; symbol: string; label: string } {
  const { cpLoss, isBook, fenBefore, fenAfter } = args;
  if (isBook) return { rating: "book", symbol: "", label: "Book" };
  const loss = Math.max(0, Math.round(cpLoss));
  // Walking into mate is always a blunder (chess.com-style), whatever the cp math says.
  if (args.evalAfterForMover <= -9000) return { rating: "blunder", symbol: "??", label: "Blunder" };
  const materialDiffWhite = materialBalance(fenAfter) - materialBalance(fenBefore);
  const moverIsWhite = fenBefore.includes(" w ");
  const moverMaterialChange = moverIsWhite ? materialDiffWhite : -materialDiffWhite;
  const sacrificed = moverMaterialChange <= -300;
  // Only-move detection from the same search: runner-up is much worse.
  const gap = args.secondBestEvalForMover != null ? args.evalBeforeForMover - args.secondBestEvalForMover : null;
  const onlyMove = gap !== null && gap >= 100;
  if (loss <= 10 && sacrificed && Math.abs(args.evalAfterForMover) < 200)
    return { rating: "brilliant", symbol: "!!", label: "Brilliant" };
  if (loss <= 10 && onlyMove && gap !== null && gap >= 150)
    return { rating: "brilliant", symbol: "!!", label: "Brilliant" };
  if (loss <= 5) return { rating: "best", symbol: "!", label: "Best move" };
  if (loss <= 10 && onlyMove) return { rating: "great", symbol: "!", label: "Great move" };
  if (loss <= 25) return { rating: "excellent", symbol: "", label: "Excellent" };
  if (loss <= 50) return { rating: "good", symbol: "=", label: "Good" };
  if (loss <= 100) return { rating: "inaccuracy", symbol: "?!", label: "Inaccuracy" };
  if (loss <= 250) return { rating: "mistake", symbol: "?", label: "Mistake" };
  return { rating: "blunder", symbol: "??", label: "Blunder" };
}

export function accuracyFromLosses(losses: number[]): number {
  if (!losses.length) return 100;
  const avg = losses.reduce((a, b) => a + Math.min(1000, b), 0) / losses.length;
  const acc = 103.1668 * Math.exp(-0.04354 * avg) - 3.1668;
  return Math.max(0, Math.min(100, acc));
}

export interface GameSummary {
  accuracyWhite: number;
  accuracyBlack: number;
  counts: Record<Rating, number>;
  countsByColor: Record<"w" | "b", Partial<Record<Rating, number>>>;
  turningPoints: AnalyzedMove[];
  mistakes: AnalyzedMove[];
  openingName?: string;
  phaseBreakdown: { phase: string; mistakes: number; blunders: number }[];
}

export function summarizeGame(moves: AnalyzedMove[], allSans: string[]): GameSummary {
  const counts = {} as Record<Rating, number>;
  const countsByColor: GameSummary["countsByColor"] = { w: {}, b: {} };
  for (const m of moves) {
    counts[m.rating] = (counts[m.rating] ?? 0) + 1;
    countsByColor[m.color][m.rating] = (countsByColor[m.color][m.rating] ?? 0) + 1;
  }
  const whiteLosses = moves.filter((m) => m.color === "w" && !m.isBook).map((m) => m.cpLoss);
  const blackLosses = moves.filter((m) => m.color === "b" && !m.isBook).map((m) => m.cpLoss);
  const scored = moves.filter((m) => !m.isBook);
  const turning = [...scored]
    .sort((a, b) => Math.abs(b.cpLoss) - Math.abs(a.cpLoss))
    .slice(0, 5);
  const mistakes = scored.filter((m) => m.rating === "mistake" || m.rating === "blunder" || m.rating === "inaccuracy");
  const opening = findOpening(allSans);
  const phases = ["Opening", "Middlegame", "Endgame"].map((phase) => ({
    phase,
    mistakes: moves.filter((m) => m.phase === phase && m.rating === "mistake").length,
    blunders: moves.filter((m) => m.phase === phase && m.rating === "blunder").length,
  }));
  return {
    accuracyWhite: accuracyFromLosses(whiteLosses),
    accuracyBlack: accuracyFromLosses(blackLosses),
    counts,
    countsByColor,
    turningPoints: turning,
    mistakes,
    openingName: opening?.name,
    phaseBreakdown: phases,
  };
}

export function gameTitle(game: ParsedGame): string {
  const h = game.headers;
  const white = h["White"] ?? "White";
  const black = h["Black"] ?? "Black";
  const wr = h["WhiteElo"] ? ` (${h["WhiteElo"]})` : "";
  const br = h["BlackElo"] ? ` (${h["BlackElo"]})` : "";
  return `${white}${wr} vs ${black}${br}`;
}

export function uciToSquares(uci: string): { from: string; to: string } {
  return { from: uci.slice(0, 2), to: uci.slice(2, 4) };
}

/** Template coach note — deterministic, engine-grounded. The LLM coach augments this. */
export function templateNote(m: AnalyzedMove): string {
  if (m.isBook) {
    return m.openingName ? `Book move in the ${m.openingName}. Standard development — the fight starts when theory ends.` : "Book move. You're following known theory.";
  }
  const best = m.bestLineSan.slice(0, 4).join(" ");
  const swing = Math.round(m.cpLoss);
  switch (m.rating) {
    case "brilliant":
      return `Brilliant — ${m.san} gives up material but the engine says it holds: ${scoreLabel(m.bestEvalWhite)}. Few players find this. The point: ${best}.`;
    case "great":
    case "best":
      return `${m.san} is the engine's top choice. Best line: ${best} (${scoreLabel(m.bestEvalWhite)}).`;
    case "excellent":
      return `Excellent. ${m.san} costs almost nothing (${swing} cp). Best was ${m.bestSan}: ${best}.`;
    case "good":
      return `Good move — playable, slight inaccuracy of ${swing} cp. The engine preferred ${m.bestSan} (${best}).`;
    case "inaccuracy":
      return `Inaccuracy: ${m.san} loses ${swing} cp. Stronger was ${m.bestSan} — ${best}. ${scoreLabel(m.bestEvalWhite)} vs ${scoreLabel(m.evalAfter)}.`;
    case "mistake":
      return `Mistake: ${m.san} loses ${swing} cp (${scoreLabel(m.evalAfter)}). ${m.bestSan} was much better: ${best}. Look at what changed — a tactic, a hanging piece, or a missed defence? Study the best line in full.`;
    case "blunder":
      return `Blunder: ${m.san} loses ${swing} cp and the game swings to ${scoreLabel(m.evalAfter)}. The winning move was ${m.bestSan}: ${best}. This is the moment to drill — open /learn and replay this position.`;
    default:
      return `${m.san} (${scoreLabel(m.evalAfter)}). Best: ${m.bestSan} — ${best}.`;
  }
}

export { Chess };
