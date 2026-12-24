"use client";

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Chess } from "chess.js";
import ChessBoard from "@/components/ChessBoard";
import BoardThemePicker from "@/components/BoardThemePicker";
import CoachMarkdown from "@/components/CoachMarkdown";
import EvalBar from "@/components/EvalBar";
import { parsePgn, summarizeGame, gameTitle, scoreLabel, winPercent, uciToSquares, type AnalyzedMove, type GameSummary, type ParsedGame } from "@/lib/chess";
import { StockfishEngine, analyzeGame, type EngineLine } from "@/lib/engine";
import { askCoach } from "@/lib/coach";
import { fenToAscii, renderBoardImage } from "@/lib/boardImage";
import { SAMPLE_GAMES } from "@/lib/sources";
import { gameIdFromPgn, loadProfiles, loadSettings, saveAnalyzedGame, type BoardTheme } from "@/lib/storage";

const RATING_BADGE: Record<string, string> = {
  brilliant: "!!", great: "!", best: "!", excellent: "✓", good: "=", inaccuracy: "?!", mistake: "?", blunder: "??", book: "▪",
};

function badgeText(m: AnalyzedMove): string {
  return m.symbol || RATING_BADGE[m.rating] || "";
}

function AnalysisInner() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const pgnParam = searchParams.get("pgn") ?? "";
  const fenParam = searchParams.get("fen") ?? "";
  const sourceParam = searchParams.get("source") ?? "";

  const [game, setGame] = useState<ParsedGame | null>(null);
  const [parseError, setParseError] = useState<string | null>(null);
  const [results, setResults] = useState<AnalyzedMove[]>([]);
  const [summary, setSummary] = useState<GameSummary | null>(null);
  const [plyIndex, setPlyIndex] = useState(-1);
  const [orientation, setOrientation] = useState<"w" | "b">("w");
  const [boardTheme, setBoardTheme] = useState<BoardTheme>("brown");
  const [depth, setDepth] = useState(14);
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [engineSource, setEngineSource] = useState<"stockfish" | "lite" | null>(null);
  const [engineError, setEngineError] = useState<string | null>(null);
  const [coachAnswers, setCoachAnswers] = useState<Record<string, string>>({});
  const [coachBusy, setCoachBusy] = useState<string | null>(null);
  const [coachErrors, setCoachErrors] = useState<Record<string, string>>({});
  const [arrowScope, setArrowScope] = useState<"yours" | "all" | "off">("yours");
  const [exploreFen, setExploreFen] = useState<string | null>(null);
  const [exploreLine, setExploreLine] = useState<string[]>([]);
  const [copied, setCopied] = useState(false);
  const [fenLines, setFenLines] = useState<EngineLine[] | null>(null);

  const engineRef = useRef<StockfishEngine | null>(null);
  const cancelRef = useRef({ cancelled: false });
  const savedRef = useRef<string>("");
  const moveListRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setDepth(loadSettings().depth || 14);
    setBoardTheme(loadSettings().boardTheme || "brown");
    try {
      const savedScope = localStorage.getItem("opengambit.arrowScope");
      if (savedScope === "yours" || savedScope === "all" || savedScope === "off") setArrowScope(savedScope);
    } catch { /* ignore */ }
  }, []);

  useEffect(() => {
    if (!pgnParam) { setGame(null); return; }
    try {
      const parsed = parsePgn(pgnParam);
      setGame(parsed);
      setParseError(null);
      setPlyIndex(parsed.plies.length ? 0 : -1);
      setResults([]);
      setSummary(null);
      setExploreFen(null);
      setExploreLine([]);
      savedRef.current = "";
    } catch (e) {
      setParseError(e instanceof Error ? `Could not parse that PGN: ${e.message}` : "Could not parse that PGN.");
      setGame(null);
    }
  }, [pgnParam]);

  const startFen = game?.startFen ?? "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
  const displayFen = exploreFen ?? (plyIndex < 0 ? startFen : game?.plies[plyIndex]?.fenAfter ?? startFen);
  const currentMove: AnalyzedMove | null = plyIndex >= 0 ? results[plyIndex] ?? null : null;
  const currentEvalWhite = currentMove ? currentMove.evalAfter : null;

  const lastMoveSquares = useMemo(() => {
    if (exploreFen) return null;
    const uci = game?.plies[plyIndex]?.uci;
    return uci ? uciToSquares(uci) : null;
  }, [game, plyIndex, exploreFen]);

  // Which colour is "you" in this game? Match your connected Chess.com/Lichess
  // usernames (Settings/profiles) against the PGN White/Black headers.
  const detectUserColor = (g: ParsedGame): "w" | "b" | null => {
    const settings = loadSettings();
    const names = [
      settings.chesscomUsername,
      settings.lichessUsername,
      ...loadProfiles().map((p) => p.username),
      ...loadProfiles().map((p) => p.displayName),
    ].map((n) => n.trim().toLowerCase()).filter(Boolean);
    const white = (g.headers["White"] ?? "").trim().toLowerCase();
    const black = (g.headers["Black"] ?? "").trim().toLowerCase();
    if (white && names.includes(white)) return "w";
    if (black && names.includes(black)) return "b";
    return null;
  };
  const userColor = useMemo(() => (game ? detectUserColor(game) : null), [game]);
  const yourColor: "w" | "b" = userColor ?? "w";

  // Arrow = best move FROM the displayed position (side to move), so it always
  // originates on the piece actually sitting on that square in the shown board.
  // (Previously it drew the previous move's best move on the after-move board,
  // which lands on the wrong piece after captures/castling/promotions.)
  const bestArrow = useMemo(() => {
    if (arrowScope === "off" || exploreFen) return null;
    const nextMove = results[plyIndex + 1];
    if (!nextMove) return null;
    if (nextMove.fenBefore !== displayFen) return null; // safety: arrow must belong to this board
    // Default: arrows only when it's YOUR turn, never the opponent's.
    if (arrowScope === "yours" && nextMove.color !== yourColor) return null;
    return uciToSquares(nextMove.bestUci);
  }, [arrowScope, exploreFen, results, plyIndex, displayFen, yourColor]);

  const beginAnalysis = useCallback(async () => {
    if (!game || running) return;
    cancelRef.current = { cancelled: false };
    setRunning(true);
    setEngineError(null);
    setProgress({ done: 0, total: game.plies.length });
    try {
      if (!engineRef.current) {
        const engine = new StockfishEngine();
        await engine.init();
        engineRef.current = engine;
        setEngineSource(engine.source);
      }
      const engine = engineRef.current;
      const moves = await analyzeGame(engine, game, {
        depth,
        signal: cancelRef.current,
        onProgress: (done, total) => setProgress({ done, total }),
      });
      const sortedMoves = [...moves].sort((a, b) => a.ply - b.ply);
      setResults(sortedMoves);
      const allSans = game.plies.map((p) => p.san);
      const sum = summarizeGame(sortedMoves, allSans);
      setSummary(sum);
      if (moves.length) setPlyIndex(0);
      const id = gameIdFromPgn(game.pgn);
      if (savedRef.current !== id + depth) {
        savedRef.current = id + depth;
        saveAnalyzedGame({
          id: `${id}-d${depth}`,
          title: gameTitle(game),
          pgn: game.pgn,
          source: sourceParam || undefined,
          accuracyWhite: sum.accuracyWhite,
          accuracyBlack: sum.accuracyBlack,
          moves: sortedMoves,
          openingName: sum.openingName,
        });
      }
    } catch (e) {
      setEngineError(e instanceof Error ? e.message : "Engine failed. Try again or lower the depth.");
    } finally {
      setRunning(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [game, depth, running]);

  // Auto-start when arriving from the extension / a game link.
  useEffect(() => {
    if (game && game.plies.length > 0 && results.length === 0 && !running) {
      const t = setTimeout(() => void beginAnalysis(), 350);
      return () => clearTimeout(t);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [game]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.tagName === "INPUT" || (e.target as HTMLElement)?.tagName === "TEXTAREA") return;
      if (!game) return;
      if (e.key === "ArrowRight") { exitExplore(); setPlyIndex((p) => Math.min(game.plies.length - 1, p + 1)); }
      if (e.key === "ArrowLeft") { exitExplore(); setPlyIndex((p) => Math.max(-1, p - 1)); }
      if (e.key === "Home") { exitExplore(); setPlyIndex(-1); }
      if (e.key === "End") { exitExplore(); setPlyIndex(game.plies.length - 1); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [game]);

  useEffect(() => {
    // Scroll ONLY the move-list container (never the page): scrollIntoView also
    // scrolls the window, which yanked the whole page on every move step.
    const container = moveListRef.current;
    const current = container?.querySelector<HTMLElement>(".og-current");
    if (!container || !current) return;
    const cRect = container.getBoundingClientRect();
    const eRect = current.getBoundingClientRect();
    const delta = eRect.top - cRect.top - (container.clientHeight - eRect.height) / 2;
    if (Math.abs(delta) > 4) container.scrollTop += delta;
  }, [plyIndex]);

  function stopAnalysis() {
    cancelRef.current = { cancelled: true };
    engineRef.current?.stop();
    setRunning(false);
  }

  const [selectedSquare, setSelectedSquare] = useState<string | null>(null);
  const [legalTargets, setLegalTargets] = useState<string[]>([]);

  function handleSquareClick(square: string) {
    const chess = new Chess(displayFen);
    if (selectedSquare && legalTargets.includes(square)) {
      const move = chess.moves({ verbose: true }).find((m) => m.from === selectedSquare && m.to === square);
      if (move) {
        const promo = move.promotion ? "q" : undefined;
        const played = chess.move({ from: selectedSquare, to: square, promotion: promo });
        setExploreFen(chess.fen());
        setExploreLine((prev) => [...prev, played.san]);
      }
      setSelectedSquare(null);
      setLegalTargets([]);
      return;
    }
    const moves = chess.moves({ square: square as never, verbose: true });
    if (moves.length) {
      setSelectedSquare(square);
      setLegalTargets(moves.map((m) => m.to));
    } else {
      setSelectedSquare(null);
      setLegalTargets([]);
    }
  }

  function exitExplore() {
    setExploreFen(null);
    setExploreLine([]);
    setSelectedSquare(null);
    setLegalTargets([]);
  }

  async function askAI(key: string, move?: AnalyzedMove) {
    if (!game) return;
    setCoachBusy(key);
    setCoachErrors((p) => ({ ...p, [key]: "" }));
    try {
      // Screenshot at the decision point (position BEFORE the focus move, with the
      // best-move arrow drawn on the piece that actually stood there) + coordinates.
      const focusFen = move?.fenAfter ?? currentMove?.fenAfter ?? game.plies[game.plies.length - 1]?.fenAfter ?? game.startFen;
      const imageFen = move ? move.fenBefore : focusFen;
      const historyEnd = move ? move.ply + 1 : game.plies.length;
      const moveHistory = game.plies
        .slice(0, historyEnd)
        .map((p, i) => (i % 2 === 0 ? `${i / 2 + 1}.${p.uci}` : p.uci))
        .join(" ");
      let image: string | undefined;
      try {
        image = await renderBoardImage({
          fen: imageFen,
          orientation,
          theme: boardTheme,
          lastMove: move ? null : lastMoveSquares,
          arrow: move && move.bestUci !== move.uci ? uciToSquares(move.bestUci) : null,
        });
      } catch { /* screenshot is best-effort; ASCII board below still reaches the coach */ }
      const common = {
        title: gameTitle(game),
        result: game.result,
        summary: summary ?? undefined,
        sessionKey: gameIdFromPgn(game.pgn),
        image,
        moveHistory,
        fen: imageFen,
        boardAscii: fenToAscii(imageFen, orientation),
      };
      if (move) {
        const text = await askCoach({ ...common, openingName: move.openingName ?? summary?.openingName, move });
        setCoachAnswers((p) => ({ ...p, [key]: text }));
      } else {
        const text = await askCoach({ ...common, openingName: summary?.openingName, wholeGame: true });
        setCoachAnswers((p) => ({ ...p, [key]: text }));
      }
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Coach failed.";
      if (msg.startsWith("NO_KEY")) {
        setCoachErrors((p) => ({ ...p, [key]: "no-key" }));
      } else setCoachErrors((p) => ({ ...p, [key]: msg }));
    } finally {
      setCoachBusy(null);
    }
  }

  async function analyzeFenPosition() {
    if (!fenParam) return;
    setEngineError(null);
    try {
      if (!engineRef.current) {
        const engine = new StockfishEngine();
        await engine.init();
        engineRef.current = engine;
        setEngineSource(engine.source);
      }
      const lines = await engineRef.current.analyze(fenParam, { depth, multipv: 3 });
      setFenLines(lines);
    } catch (e) {
      setEngineError(e instanceof Error ? e.message : "Engine failed.");
    }
  }

  // ---- FEN-only mode ----
  if (fenParam && !pgnParam) {
    const fenChess = (() => { try { return new Chess(fenParam); } catch { return null; } })();
    return (
      <div className="og-stack">
        <h1 className="og-page-title">Position analysis</h1>
        <p className="og-page-sub">Single FEN position. Engine best moves below the board; click alternatives to play them.</p>
        {!fenChess ? (
          <div className="og-error">That FEN is not valid. <Link href="/import" style={{ textDecoration: "underline" }}>Import a correct FEN</Link></div>
        ) : (
          <div className="og-analysis-grid">
            <div>
              <div className="og-board-col">
                <EvalBar scoreWhite={fenLines?.[0]?.scoreWhite ?? null} orientation={orientation} />
                <ChessBoard fen={fenParam} orientation={orientation} theme={boardTheme} />
              </div>
              <div className="og-controls">
                <button type="button" className="og-ctrl-btn" onClick={() => setOrientation((o) => (o === "w" ? "b" : "w"))}>Flip board</button>
                <BoardThemePicker value={boardTheme} onChange={setBoardTheme} />
                <label style={{ margin: 0 }}>Depth
                  <select value={depth} onChange={(e) => setDepth(Number(e.target.value))} style={{ width: 90, marginLeft: 8 }}>
                    {[10, 12, 14, 16, 18].map((d) => <option key={d} value={d}>{d}</option>)}
                  </select>
                </label>
                <button type="button" className="og-btn og-btn-small" onClick={analyzeFenPosition}>Run engine</button>
                {engineSource && <span className="og-chip">{engineSource === "lite" ? "Lite eval" : "Stockfish"}</span>}
              </div>
            </div>
            <section className="og-panel">
              <h2>Engine lines</h2>
              {engineError && <div className="og-error">{engineError}</div>}
              {!fenLines && <p className="og-muted">Press “Run engine”.</p>}
              {fenLines?.map((l, i) => (
                <div key={i} className="og-alt-row" style={{ marginBottom: 8 }}>
                  <span className="og-rating-badge og-rating-best">{i + 1}</span>
                  <strong>{l.pvSan[0]}</strong>
                  <span className="og-muted">{l.pvSan.join(" ")}</span>
                  <span style={{ marginLeft: "auto", fontWeight: 800 }}>{scoreLabel(l.scoreWhite)}</span>
                </div>
              ))}
              <p className="og-muted og-small">Turn: {fenChess.turn() === "w" ? "White" : "Black"} • Legal moves: {fenChess.moves().length}</p>
            </section>
          </div>
        )}
      </div>
    );
  }

  // ---- Empty state ----
  if (!game) {
    return (
      <div className="og-stack">
        <h1 className="og-page-title">Analysis board</h1>
        <p className="og-page-sub">No game loaded. Paste a PGN below, import from Chess.com/Lichess, or pick a classic.</p>
        {parseError && <div className="og-error" role="alert">{parseError}</div>}
        <EmptyImport onSubmit={(pgn) => router.push(`/analysis?pgn=${encodeURIComponent(pgn)}`)} />
        <section className="og-panel">
          <h3 style={{ marginTop: 0 }}>Or load a sample game</h3>
          <div className="og-row">
            {SAMPLE_GAMES.map((s) => (
              <button key={s.label} type="button" className="og-btn og-btn-secondary" onClick={() => router.push(`/analysis?pgn=${encodeURIComponent(s.pgn)}&source=sample`)}>{s.label}</button>
            ))}
          </div>
        </section>
      </div>
    );
  }

  const whiteName = game.headers["White"] ?? "White";
  const blackName = game.headers["Black"] ?? "Black";
  const progressPct = progress && progress.total ? Math.round((progress.done / progress.total) * 100) : 0;

  return (
    <div className="og-stack">
      <div>
        <h1 className="og-page-title" style={{ marginBottom: 2 }}>{gameTitle(game)}</h1>
        <div className="og-row og-small og-muted">
          <span>{game.headers["Event"] ?? "Casual game"}</span>
          {game.headers["Date"] && <span>• {game.headers["Date"]}</span>}
          <span>• Result: <strong style={{ color: "var(--text)" }}>{game.result}</strong></span>
          {sourceParam && <span className="og-chip">via {sourceParam}</span>}
          {summary?.openingName && <span className="og-chip">{summary.openingName}</span>}
          {engineSource && <span className="og-chip">{engineSource === "lite" ? "Lite eval (Stockfish unavailable)" : `Stockfish • depth ${depth}`}</span>}
        </div>
      </div>

      {running && (
        <div className="og-panel" role="status">
          <div className="og-row" style={{ justifyContent: "space-between" }}>
            <strong>Analysing with Stockfish (depth {depth})… {progress?.done ?? 0}/{progress?.total ?? game.plies.length} moves</strong>
            <button type="button" className="og-btn og-btn-small og-btn-danger" onClick={stopAnalysis}>Stop</button>
          </div>
          <div className="og-progress" style={{ marginTop: 10 }}><div className="og-progress-bar" style={{ width: `${progressPct}%` }} /></div>
          <p className="og-muted og-small" style={{ marginBottom: 0 }}>Long games take a little while at depth {depth}. Lower it in Settings for speed.</p>
        </div>
      )}
      {engineError && <div className="og-error" role="alert">{engineError}</div>}

      <div className="og-analysis-grid">
        <div>
          <div className="og-playerbar">
            <span>
              <span className="og-color-chip" style={{ background: orientation === "w" ? "#222" : "#f4f1ea" }} aria-hidden />
              <strong>{orientation === "w" ? blackName : whiteName}</strong>
              {userColor && (orientation === "w" ? "b" : "w") === userColor ? <span className="og-chip" style={{ marginLeft: 8 }}>You</span> : null}
            </span>
            <span className="og-muted">{exploreFen ? `Exploring: ${exploreLine.join(" ")}` : currentMove ? `${currentMove.label}${currentMove.symbol ? ` ${currentMove.symbol}` : ""} • after ${game.plies[plyIndex]?.san ?? ""}` : "Starting position"}</span>
          </div>
          <div className="og-board-col" style={{ marginTop: 6 }}>
            <EvalBar scoreWhite={currentEvalWhite} orientation={orientation} />
            <ChessBoard
              fen={displayFen}
              orientation={orientation}
              theme={boardTheme}
              lastMove={lastMoveSquares}
              arrow={bestArrow}
              selected={selectedSquare}
              legalTargets={legalTargets}
              interactive
              onSquareClick={handleSquareClick}
            />
          </div>
          <div className="og-playerbar" style={{ marginTop: 4 }}>
            <span>
              <span className="og-color-chip" style={{ background: orientation === "w" ? "#f4f1ea" : "#222" }} aria-hidden />
              <strong>{orientation === "w" ? whiteName : blackName}</strong>
              {userColor && orientation === userColor ? <span className="og-chip" style={{ marginLeft: 8 }}>You</span> : null}
            </span>
            <span className="og-muted">{currentEvalWhite !== null ? `Eval ${scoreLabel(currentEvalWhite)} • White wins ${Math.round(winPercent(currentEvalWhite))}%` : ""}</span>
          </div>

          <div className="og-transport" role="toolbar" aria-label="Move navigation">
            <button type="button" className="og-ctrl-btn" aria-label="Start position" onClick={() => { setPlyIndex(-1); exitExplore(); }} disabled={plyIndex < 0}>⏮</button>
            <button type="button" className="og-ctrl-btn" aria-label="Previous move" onClick={() => { setPlyIndex((p) => Math.max(-1, p - 1)); exitExplore(); }} disabled={plyIndex < 0}>◀</button>
            <span className="og-transport-counter" aria-live="polite">
              {plyIndex < 0 ? "Start" : `${Math.floor(plyIndex / 2) + 1}${plyIndex % 2 === 1 ? "…" : "."} ${game.plies[plyIndex]?.san ?? ""}`}
              <span className="og-muted"> · {plyIndex + 1}/{game.plies.length}</span>
            </span>
            <button type="button" className="og-ctrl-btn" aria-label="Next move" onClick={() => { setPlyIndex((p) => Math.min(game.plies.length - 1, p + 1)); exitExplore(); }} disabled={plyIndex >= game.plies.length - 1}>▶</button>
            <button type="button" className="og-ctrl-btn" aria-label="Final position" onClick={() => { setPlyIndex(game.plies.length - 1); exitExplore(); }} disabled={plyIndex >= game.plies.length - 1}>⏭</button>
            <span className="og-transport-sep" aria-hidden />
            <button type="button" className="og-ctrl-btn" onClick={() => setOrientation((o) => (o === "w" ? "b" : "w"))} title="Flip board">⇅ Flip</button>
            {exploreFen && <button type="button" className="og-btn og-btn-small" onClick={exitExplore}>Exit exploration</button>}
          </div>
          <p className="og-muted og-small" style={{ maxWidth: 640, marginTop: 6 }}>
            <span className="og-kbd">←</span> <span className="og-kbd">→</span> step moves • Click pieces to explore alternatives • Blue arrow = best move from this position{arrowScope === "yours" ? " (your turn only)" : ""}
          </p>

          <div className="og-viewbar" aria-label="Engine and view controls">
            <label style={{ margin: 0 }}>Depth
              <select value={depth} onChange={(e) => setDepth(Number(e.target.value))} style={{ width: 92, marginLeft: 8 }} disabled={running}>
                {[10, 12, 14, 16, 18].map((d) => <option key={d} value={d}>{d}</option>)}
              </select>
            </label>
            <button type="button" className="og-btn og-btn-small og-btn-secondary" onClick={() => void beginAnalysis()} disabled={running || !game.plies.length}>
              {results.length ? "Re-analyse" : "Analyse game"}
            </button>
            <label style={{ margin: 0 }}>Best-move arrow
              <select
                value={arrowScope}
                onChange={(e) => {
                  const v = e.target.value as "yours" | "all" | "off";
                  setArrowScope(v);
                  try { localStorage.setItem("opengambit.arrowScope", v); } catch { /* ignore */ }
                }}
                style={{ width: 150, marginLeft: 8 }}
                title={userColor ? `Detected you as ${userColor === "w" ? "White" : "Black"} from your connected profile` : "No profile match in this game — arrows default to White's moves. Connect your Chess.com/Lichess username in Settings so we know your colour."}
              >
                <option value="yours">Your moves only ({yourColor === "w" ? "White" : "Black"})</option>
                <option value="all">All moves</option>
                <option value="off">Off</option>
              </select>
            </label>
            <button type="button" className="og-btn og-btn-small og-btn-secondary" onClick={() => { navigator.clipboard?.writeText(game.pgn).then(() => setCopied(true)).catch(() => {}); }}>
              {copied ? "PGN copied ✓" : "Copy PGN"}
            </button>
            <BoardThemePicker value={boardTheme} onChange={setBoardTheme} />
            <Link href="/import" className="og-btn og-btn-small og-btn-secondary">Import another</Link>
          </div>
        </div>

        <div className="og-stack">
          {summary && (
            <section className="og-panel" aria-label="Game summary">
              <h3 style={{ marginBottom: 8 }}>Accuracy</h3>
              <div className="og-accuracy-row">
                <span className="og-accuracy-label">♔ {whiteName}</span>
                <div className="og-accuracy-bar"><div className="og-accuracy-fill" style={{ width: `${summary.accuracyWhite}%`, background: summary.accuracyWhite >= 80 ? "var(--green)" : summary.accuracyWhite >= 60 ? "var(--yellow)" : "var(--red)" }} /></div>
                <span className="og-accuracy-val">{Math.round(summary.accuracyWhite)}%</span>
              </div>
              <div className="og-accuracy-row">
                <span className="og-accuracy-label">♚ {blackName}</span>
                <div className="og-accuracy-bar"><div className="og-accuracy-fill" style={{ width: `${summary.accuracyBlack}%`, background: summary.accuracyBlack >= 80 ? "var(--green)" : summary.accuracyBlack >= 60 ? "var(--yellow)" : "var(--red)" }} /></div>
                <span className="og-accuracy-val">{Math.round(summary.accuracyBlack)}%</span>
              </div>
              <div className="og-row" style={{ marginTop: 10 }}>
                {summary.openingName && <span className="og-chip">Opening: {summary.openingName}</span>}
                <span className="og-chip">?? {summary.counts.blunder ?? 0}</span>
                <span className="og-chip">? {summary.counts.mistake ?? 0}</span>
                <span className="og-chip">?! {summary.counts.inaccuracy ?? 0}</span>
                <span className="og-chip">!! {summary.counts.brilliant ?? 0}</span>
              </div>
              {summary.turningPoints.length > 0 && (
                <div style={{ marginTop: 12 }}>
                  <strong className="og-small">Turning points — click to jump:</strong>
                  <div className="og-row" style={{ marginTop: 6 }}>
                    {summary.turningPoints.map((m) => (
                      <button key={m.ply} type="button" className="og-chip" onClick={() => { setPlyIndex(m.ply); exitExplore(); }}>
                        {m.moveNumber}{m.color === "w" ? "." : "…"} {m.san} <span className={`og-rating-badge og-rating-${m.rating}`}>{badgeText(m)}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
              <div className="og-row" style={{ marginTop: 14 }}>
                <button type="button" className="og-btn og-btn-small" onClick={() => void askAI("whole-game")} disabled={coachBusy === "whole-game"}>
                  {coachBusy === "whole-game" ? "Coach is thinking…" : "Ask AI coach about this game"}
                </button>
                <Link href="/learn" className="og-btn og-btn-small og-btn-secondary">Drill my mistakes →</Link>
              </div>
            </section>
          )}

          <section className="og-coach-note" aria-label="Current move coach">
            {currentMove ? (
              <>
                <div className="og-row" style={{ justifyContent: "space-between" }}>
                  <strong>
                    {currentMove.moveNumber}{currentMove.color === "w" ? "." : "…"} {currentMove.san}
                    <span className={`og-rating-badge og-rating-${currentMove.rating}`} style={{ marginLeft: 8 }}>{badgeText(currentMove) || currentMove.label}</span>
                  </strong>
                  <span className="og-muted og-small">
                    {currentMove.phase} • {scoreLabel(currentMove.evalAfter)} • −{Math.round(currentMove.cpLoss)}cp
                    {currentMove.openingName ? ` • ${currentMove.openingName}` : ""}
                  </span>
                </div>
                <p style={{ margin: "8px 0" }}>{currentMove.note}</p>
                {currentMove.alternatives.length > 0 && (
                  <div className="og-stack" style={{ gap: 6, marginBottom: 10 }}>
                    {currentMove.alternatives.map((a, i) => (
                      <div key={a.uci} className="og-alt-row">
                        <span className={`og-rating-badge ${i === 0 ? "og-rating-best" : "og-rating-book"}`}>{i + 1}</span>
                        <strong>{a.san}</strong>
                        <span className="og-muted og-small">{a.pvSan.slice(0, 5).join(" ")}</span>
                        <span style={{ marginLeft: "auto", fontWeight: 800 }}>{scoreLabel(a.evalWhite)}</span>
                      </div>
                    ))}
                  </div>
                )}
                <div className="og-row">
                  <button type="button" className="og-btn og-btn-small" onClick={() => void askAI(`move-${currentMove.ply}`, currentMove)} disabled={coachBusy === `move-${currentMove.ply}`}>
                    {coachBusy === `move-${currentMove.ply}` ? "Coach is thinking…" : "Ask AI coach about this move"}
                  </button>
                  {currentMove.bestUci !== currentMove.uci && (
                    <span className="og-muted og-small">Best was <strong style={{ color: "var(--text)" }}>{currentMove.bestSan}</strong>: {currentMove.bestLineSan.slice(0, 5).join(" ")}</span>
                  )}
                </div>
              </>
            ) : (
              <p style={{ margin: 0 }} className="og-muted">
                {running ? "Analysis running — move notes appear as the engine works." : "Select a move to see its rating, best line and coach notes."}
              </p>
            )}
          </section>

          {coachAnswers["whole-game"] && (
            <section className="og-panel" aria-label="AI coach — whole game">
              <h3 style={{ marginTop: 0 }}>AI coach — whole game</h3>
              <CoachMarkdown text={coachAnswers["whole-game"]} />
            </section>
          )}
          {coachErrors["whole-game"] === "no-key" && (
            <div className="og-error">
              No coach provider configured yet. <Link href="/settings" style={{ textDecoration: "underline" }}>Add a NIM key or DeepSeek token in Settings</Link> — the built-in coach above works without one.
            </div>
          )}
          {coachErrors["whole-game"] && coachErrors["whole-game"] !== "no-key" && <div className="og-error" role="alert">{coachErrors["whole-game"]}</div>}

          {currentMove && coachAnswers[`move-${currentMove.ply}`] && (
            <section className="og-panel" aria-label="AI coach — move">
              <h3 style={{ marginTop: 0 }}>AI coach — {currentMove.san}</h3>
              <CoachMarkdown text={coachAnswers[`move-${currentMove.ply}`]} />
            </section>
          )}
          {currentMove && coachErrors[`move-${currentMove.ply}`] === "no-key" && (
            <div className="og-error">
              No coach provider configured yet. <Link href="/settings" style={{ textDecoration: "underline" }}>Add a NIM key or DeepSeek token in Settings</Link> to get LLM coaching on this move.
            </div>
          )}
          {currentMove && coachErrors[`move-${currentMove.ply}`] && coachErrors[`move-${currentMove.ply}`] !== "no-key" && (
            <div className="og-error" role="alert">{coachErrors[`move-${currentMove.ply}`]}</div>
          )}

          <div className="og-movetable" aria-label="Moves">
            <div className="og-movetable-head"><span>#</span><span>{whiteName}</span><span>{blackName}</span></div>
            <div className="og-moves-scroll" ref={moveListRef}>
              {Array.from({ length: Math.ceil(game.plies.length / 2) }, (_, i) => {
                const wPly = i * 2;
                const bPly = i * 2 + 1;
                const wMove = results[wPly];
                const bMove = results[bPly];
                const wSan = game.plies[wPly]?.san ?? "";
                const bSan = game.plies[bPly]?.san ?? "";
                return (
                  <div key={i} className="og-move-row">
                    <span className="og-move-num">{i + 1}.</span>
                    <button type="button" className={`og-move-cell${plyIndex === wPly ? " og-current" : ""}`} onClick={() => { setPlyIndex(wPly); exitExplore(); }}>
                      {wSan}
                      {wMove && <span className={`og-rating-badge og-rating-${wMove.rating}`} title={wMove.label}>{badgeText(wMove)}</span>}
                    </button>
                    {bSan ? (
                      <button type="button" className={`og-move-cell${plyIndex === bPly ? " og-current" : ""}`} onClick={() => { setPlyIndex(bPly); exitExplore(); }}>
                        {bSan}
                        {bMove && <span className={`og-rating-badge og-rating-${bMove.rating}`} title={bMove.label}>{badgeText(bMove)}</span>}
                      </button>
                    ) : <span />}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function EmptyImport({ onSubmit }: { onSubmit: (pgn: string) => void }) {
  const [text, setText] = useState("");
  const [err, setErr] = useState<string | null>(null);
  return (
    <section className="og-panel og-stack">
      <div>
        <label htmlFor="empty-pgn">Paste PGN</label>
        <textarea id="empty-pgn" value={text} onChange={(e) => setText(e.target.value)} placeholder={`[Event "Live Chess"]\n[White "you"]\n[Black "opponent"]\n\n1. e4 c5 2. Nf3 d6 ...`} />
      </div>
      {err && <div className="og-error" role="alert">{err}</div>}
      <div className="og-row">
        <button type="button" className="og-btn" disabled={!text.trim()} onClick={() => {
          try { parsePgn(text); } catch (e) { setErr(e instanceof Error ? e.message : "Invalid PGN"); return; }
          onSubmit(text);
        }}>Analyse →</button>
        <Link href="/import" className="og-btn og-btn-secondary">More import options</Link>
      </div>
    </section>
  );
}

export default function AnalysisPage() {
  return (
    <Suspense fallback={<div className="og-panel">Loading analysis…</div>}>
      <AnalysisInner />
    </Suspense>
  );
}
