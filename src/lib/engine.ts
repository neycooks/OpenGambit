import { Chess } from "chess.js";
import { mateToScore, phaseOf, templateNote, classifyMove, type AnalyzedMove, type ParsedGame } from "./chess";
import { findOpening } from "./openings";

export interface EngineLine {
  multipv: number;
  depth: number;
  /** Score in centipawns from White's perspective (mate encoded near ±10000). */
  scoreWhite: number;
  pvUci: string[];
  pvSan: string[];
}

// Local builds shipped in public/stockfish/ (downloaded Stockfish 17.1 lite-single
// WASM: JS loader + sibling .wasm, loaded directly as a same-origin Worker so the
// WASM resolves next to the script).
const LOCAL_ENGINE_FILES = [
  "/stockfish/stockfish-17.1-lite-single-03e3232.js",
  "/stockfish/stockfish.js",
];
// Self-contained asm.js builds for the blob-worker CDN fallback (no sibling WASM needed).
const STOCKFISH_CDNS = [
  "https://cdn.jsdelivr.net/npm/stockfish@17.1.0/src/stockfish-17.1-asm-341ff22.js",
  "https://cdn.jsdelivr.net/npm/stockfish.js@10.0.2/stockfish.js",
  "https://cdnjs.cloudflare.com/ajax/libs/stockfish.js/10.0.2/stockfish.js",
];

async function loadWorkerSource(): Promise<{ url: string; source: string }> {
  // 1) Local downloaded build (direct Worker — WASM sits next to the JS).
  for (const localPath of LOCAL_ENGINE_FILES) {
    try {
      const local = await fetch(localPath, { method: "GET" });
      if (local.ok) {
        const text = await local.text();
        if (text.length > 10000 && !text.trimStart().startsWith("<")) return { url: localPath, source: "local" };
      }
    } catch { /* fall through */ }
  }
  // 2) CDN asm.js build, fetched as text and run from a same-origin blob.
  for (const cdn of STOCKFISH_CDNS) {
    try {
      const res = await fetch(cdn);
      if (!res.ok) continue;
      const text = await res.text();
      if (text.length < 10000) continue;
      const blob = new Blob([text], { type: "text/javascript" });
      return { url: URL.createObjectURL(blob), source: "cdn" };
    } catch { /* try next */ }
  }
  throw new Error("Stockfish unavailable");
}

const PIECE_VALUE: Record<string, number> = { p: 100, n: 320, b: 330, r: 500, q: 900, k: 20000 };
// Small piece-square encouragement toward the centre (kept tiny: this is only the fallback).
const PST_BONUS: Record<string, number> = {
  d4: 12, e4: 12, d5: 12, e5: 12, c4: 8, f4: 8, c5: 8, f5: 8,
  d3: 6, e3: 6, c3: 6, f3: 6, d6: 6, e6: 6, c6: 6, f6: 6,
  d2: 4, e2: 4, c2: 4, f2: 4, d7: 4, e7: 4, c7: 4, f7: 4,
};

export class StockfishEngine {
  private worker: Worker | null = null;
  private ready = false;
  private onLine: ((line: EngineLine) => void) | null = null;
  private onBestMove: (() => void) | null = null;
  source: "stockfish" | "lite" = "stockfish";
  private lineBuffer = new Map<number, EngineLine>();
  private currentFen = "";
  private currentDepth = 0;

  async init(): Promise<void> {
    try {
      const { url } = await loadWorkerSource();
      this.worker = new Worker(url);
      this.source = "stockfish";
      this.worker.onmessage = (e: MessageEvent) => this.handleMessage(String(e.data));
      // UCI handshake: "uci" -> "uciok", then "isready" -> "readyok".
      // (Waiting for readyok right after uci hangs forever — engines only
      // send readyok in reply to isready.)
      await this.sendAndWait("uci", "uciok");
      await this.sendAndWait("isready", "readyok");
      this.ready = true;
    } catch {
      this.source = "lite";
      this.ready = true; // lite evaluator needs no worker
    }
  }

  private sendAndWait(cmd: string, expect: string): Promise<void> {
    return new Promise((resolve, reject) => {
      if (!this.worker) return reject(new Error("no worker"));
      const timeout = setTimeout(() => reject(new Error("engine timeout")), 20000);
      const handler = (e: MessageEvent) => {
        if (String(e.data).includes(expect)) {
          clearTimeout(timeout);
          this.worker?.removeEventListener("message", handler);
          resolve();
        }
      };
      this.worker.addEventListener("message", handler);
      this.worker.postMessage(cmd);
    });
  }

  private handleMessage(msg: string) {
    if (msg.startsWith("bestmove")) {
      this.onBestMove?.();
      return;
    }
    if (!msg.startsWith("info depth") || !msg.includes(" pv ")) return;
    const depth = parseInt(msg.match(/depth (\d+)/)?.[1] ?? "0", 10);
    const multipv = parseInt(msg.match(/multipv (\d+)/)?.[1] ?? "1", 10);
    const cpMatch = msg.match(/score cp (-?\d+)/);
    const mateMatch = msg.match(/score mate (-?\d+)!?/);
    if (!cpMatch && !mateMatch) return;
    let stmScore: number;
    if (mateMatch) stmScore = mateToScore(parseInt(mateMatch[1], 10));
    else stmScore = parseInt(cpMatch![1], 10);
    const isBlackToMove = this.currentFen.split(" ")[1] === "b";
    const scoreWhite = isBlackToMove ? -stmScore : stmScore;
    const pvPart = msg.split(" pv ")[1].trim();
    const pvUci = pvPart.split(/\s+/);
    const pvSan = uciToSan(this.currentFen, pvUci);
    if (depth >= this.currentDepth) {
      this.lineBuffer.set(multipv, { multipv, depth, scoreWhite, pvUci, pvSan });
      this.onLine?.({ multipv, depth, scoreWhite, pvUci, pvSan });
    }
  }

  private searchChain: Promise<unknown> = Promise.resolve();

  async analyze(fen: string, opts: { depth: number; multipv?: number }): Promise<EngineLine[]> {
    if (this.source === "lite" || !this.worker) return liteAnalyze(fen, opts.multipv ?? 1);
    // Serialize searches: overlapping searches cross-contaminate info lines and
    // produce random-looking evals (especially on re-analyse / fast clicking).
    const task = this.searchChain.then(() => this.runAnalyze(fen, opts));
    this.searchChain = task.catch(() => {});
    return task;
  }

  private runAnalyze(fen: string, opts: { depth: number; multipv?: number }): Promise<EngineLine[]> {
    const multipv = opts.multipv ?? 3;
    this.currentFen = fen;
    this.currentDepth = opts.depth;
    this.lineBuffer = new Map();
    return new Promise((resolve) => {
      let settled = false;
      const fallback = () => liteAnalyzeSync(fen, multipv);
      const finish = (timedOut: boolean) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        const lines = sortLinesForMover([...this.lineBuffer.values()], fen);
        if (!timedOut) {
          this.onBestMove = null;
          resolve(lines.length ? lines : fallback());
          return;
        }
        // Timeout: stop the running search and wait for its bestmove before
        // resolving, so stale info lines cannot leak into the next search.
        this.worker!.postMessage("stop");
        const t2 = setTimeout(() => resolve(fallback()), 3000);
        this.onBestMove = () => {
          clearTimeout(t2);
          this.onBestMove = null;
          resolve(fallback());
        };
      };
      const timer = setTimeout(() => finish(true), 15000);
      this.onBestMove = () => finish(false);
      this.worker!.postMessage(`setoption name MultiPV value ${multipv}`);
      this.worker!.postMessage("setoption name Hash value 64");
      this.worker!.postMessage(`position fen ${fen}`);
      this.worker!.postMessage(`go depth ${opts.depth}`);
    });
  }

  stop() {
    this.worker?.postMessage("stop");
  }

  dispose() {
    this.worker?.terminate();
    this.worker = null;
  }
}

export function uciToSan(fen: string, ucis: string[]): string[] {
  const chess = new Chess(fen);
  const out: string[] = [];
  for (const uci of ucis) {
    try {
      const m = chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: (uci[4] as "q" | "r" | "b" | "n" | undefined) ?? undefined });
      out.push(m.san);
    } catch {
      break;
    }
  }
  return out;
}

/** Order engine lines the way chess.com does: best for the side to move first,
 * then by score (descending for that side), with a deterministic tie-break on
 * the first move. Keeps best move / alternatives stable and accurate. */
function sortLinesForMover(lines: EngineLine[], fen: string): EngineLine[] {
  const turn = fen.split(" ")[1];
  const sign = turn === "w" ? 1 : -1;
  return [...lines].sort((a, b) => {
    const av = sign * a.scoreWhite;
    const bv = sign * b.scoreWhite;
    if (av !== bv) return bv - av;
    const au = a.pvUci[0] ?? "";
    const bu = b.pvUci[0] ?? "";
    if (au !== bu) return au < bu ? -1 : 1;
    return a.multipv - b.multipv;
  });
}

/** Fallback 2-ply evaluation. Used only if Stockfish cannot load. */
function liteEvalWhite(fen: string): number {
  const chess = new Chess(fen);
  const board = chess.board();
  let score = 0;
  for (let r = 0; r < 8; r++) {
    for (let f = 0; f < 8; f++) {
      const sq = board[r][f];
      if (!sq) continue;
      const squareName = `${"abcdefgh"[f]}${8 - r}`;
      const sign = sq.color === "w" ? 1 : -1;
      score += sign * (PIECE_VALUE[sq.type] ?? 0);
      score += sign * (PST_BONUS[squareName] ?? 0);
    }
  }
  // Mobility (cheap): legal move counts.
  const moves = chess.moves().length;
  score += (fen.includes(" w ") ? 1 : -1) * moves * 2;
  if (chess.isCheckmate()) {
    // Side to move is mated: if White to move, White is mated → very negative for White.
    return fen.includes(" w ") ? -mateToScore(1) : mateToScore(1);
  }
  return score;
}

function liteAnalyzeSync(fen: string, multipv: number): EngineLine[] {
  const chess = new Chess(fen);
  const turn = chess.turn();
  const sign = turn === "w" ? 1 : -1; // mover sign: +1 White, -1 Black
  const valueForMover = (scoreWhite: number) => sign * scoreWhite;
  const scored = chess.moves({ verbose: true }).map((m) => {
    const after = new Chess(m.after);
    const replies = after.moves({ verbose: true });
    let scoreWhite: number;
    if (!replies.length) {
      // Mate or stalemate after our move: liteEvalWhite already returns White-POV mate scores.
      scoreWhite = liteEvalWhite(m.after);
    } else {
      // Opponent picks the reply that minimises the mover's value.
      let worstForMover = Infinity;
      for (const r of replies) {
        const v = valueForMover(liteEvalWhite(r.after));
        if (v < worstForMover) worstForMover = v;
      }
      scoreWhite = sign * worstForMover;
    }
    return { m, scoreWhite };
  });
  // Best first for the mover (highest mover-perspective value), MultiPV order.
  scored.sort((a, b) => valueForMover(b.scoreWhite) - valueForMover(a.scoreWhite));
  return scored.slice(0, multipv).map((s, i) => ({
    multipv: i + 1,
    depth: 2,
    scoreWhite: s.scoreWhite,
    pvUci: [s.m.from + s.m.to + (s.m.promotion ?? "")],
    pvSan: [s.m.san],
  }));
}

async function liteAnalyze(fen: string, multipv: number): Promise<EngineLine[]> {
  return liteAnalyzeSync(fen, multipv);
}

export interface AnalyzeOptions {
  depth: number;
  onProgress?: (done: number, total: number) => void;
  signal?: { cancelled: boolean };
}

export async function analyzeGame(
  engine: StockfishEngine,
  game: ParsedGame,
  opts: AnalyzeOptions,
): Promise<AnalyzedMove[]> {
  const results: AnalyzedMove[] = [];
  const allSans = game.plies.map((p) => p.san);
  const cache = new Map<string, EngineLine[]>();
  const getLines = async (fen: string, multipv: number) => {
    const key = `${fen}|${opts.depth}|${multipv}`;
    const hit = cache.get(key);
    if (hit) return hit;
    const lines = await engine.analyze(fen, { depth: opts.depth, multipv });
    cache.set(key, lines);
    return lines;
  };

  for (let i = 0; i < game.plies.length; i++) {
    if (opts.signal?.cancelled) break;
    const ply = game.plies[i];
    const opening = findOpening(allSans.slice(0, i + 1));
    const isBook = !!opening && opening.moves.split(/\s+/).length > i;
    const moverSign = ply.color === "w" ? 1 : -1;

    const linesBefore = await getLines(ply.fenBefore, 3);
    const bestLine = linesBefore[0];
    const played = ply.san;

    const alternatives: AnalyzedMove["alternatives"] = linesBefore.slice(0, 3).map((l) => ({
      uci: l.pvUci[0] ?? "",
      san: l.pvSan[0] ?? "",
      evalWhite: l.scoreWhite,
      pvSan: l.pvSan,
    }));

    // Same-search comparison (like chess.com): if the played move is one of the
    // engine's top lines, cp-loss comes from THAT search — no second-search
    // noise. Played == best therefore always yields exactly 0 loss.
    const playedAlt = alternatives.find((a) => a.uci === ply.uci);
    let evalAfter: number;
    if (playedAlt) {
      evalAfter = playedAlt.evalWhite;
    } else {
      const linesAfter = await getLines(ply.fenAfter, 1);
      evalAfter = linesAfter[0]?.scoreWhite ?? (bestLine?.scoreWhite ?? 0);
    }
    const bestEvalForMover = bestLine ? moverSign * bestLine.scoreWhite : moverSign * evalAfter;
    const afterForMover = moverSign * evalAfter;
    let cpLoss = bestEvalForMover - afterForMover;
    if (Math.abs(bestEvalForMover) > 9000 || Math.abs(afterForMover) > 9000) {
      cpLoss = Math.abs(afterForMover) >= 9000 && afterForMover < 0 ? 1000 : Math.max(0, cpLoss);
    }
    cpLoss = Math.max(0, Math.min(1000, cpLoss));

    const { rating, symbol, label } = classifyMove({
      cpLoss,
      isBook,
      playedUci: ply.uci,
      bestUci: bestLine?.pvUci[0] ?? ply.uci,
      evalBeforeForMover: bestEvalForMover,
      evalAfterForMover: afterForMover,
      secondBestEvalForMover: alternatives[1] ? moverSign * alternatives[1].evalWhite : null,
      fenBefore: ply.fenBefore,
      fenAfter: ply.fenAfter,
    });

    const move: AnalyzedMove = {
      ply: i,
      moveNumber: ply.moveNumber,
      color: ply.color,
      san: played,
      uci: ply.uci,
      fenBefore: ply.fenBefore,
      fenAfter: ply.fenAfter,
      evalBefore: bestLine?.scoreWhite ?? evalAfter,
      evalAfter,
      bestEvalWhite: bestLine?.scoreWhite ?? evalAfter,
      bestUci: bestLine?.pvUci[0] ?? ply.uci,
      bestSan: bestLine?.pvSan[0] ?? played,
      bestLineSan: bestLine?.pvSan ?? [played],
      alternatives,
      cpLoss,
      rating,
      symbol,
      label,
      isBook,
      openingName: opening?.name,
      phase: phaseOf(ply.fenAfter, i),
      note: "",
    };
    move.note = templateNote(move);
    results.push(move);
    opts.onProgress?.(results.length, game.plies.length);
  }
  return results;
}
