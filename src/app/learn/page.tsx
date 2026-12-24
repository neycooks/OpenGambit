"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Chess } from "chess.js";
import ChessBoard from "@/components/ChessBoard";
import BoardThemePicker from "@/components/BoardThemePicker";
import { loadSavedGames, loadSettings, type BoardTheme, type SavedGame, type SavedMistake } from "@/lib/storage";

interface DrillItem extends SavedMistake {
  gameTitle: string;
  gameId: string;
}

export default function LearnPage() {
  const [games, setGames] = useState<SavedGame[]>([]);
  const [active, setActive] = useState<DrillItem | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [legalTargets, setLegalTargets] = useState<string[]>([]);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [solved, setSolved] = useState<Set<string>>(new Set());
  const [attempts, setAttempts] = useState(0);

  const [boardTheme, setBoardTheme] = useState<BoardTheme>("brown");

  useEffect(() => {
    setGames(loadSavedGames());
    setBoardTheme(loadSettings().boardTheme || "brown");
  }, []);

  const drills: DrillItem[] = useMemo(
    () => games.flatMap((g) => g.mistakes.map((m) => ({ ...m, gameTitle: g.title, gameId: g.id }))),
    [games],
  );

  const openingLeaks = useMemo(() => {
    const counts = new Map<string, number>();
    for (const d of drills) {
      const key = d.openingName ?? "Unknown opening";
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    return [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6);
  }, [drills]);

  const blunders = drills.filter((d) => d.rating === "blunder").length;

  function startDrill(d: DrillItem) {
    setActive(d);
    setSelected(null);
    setLegalTargets([]);
    setFeedback(null);
    setAttempts(0);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function handleSquare(square: string) {
    if (!active) return;
    const chess = new Chess(active.fenBefore);
    if (selected && legalTargets.includes(square)) {
      const move = chess.moves({ verbose: true }).find((m) => m.from === selected && m.to === square);
      if (!move) return;
      const playedUci = move.from + move.to + (move.promotion ?? "");
      const acceptable = new Set([active.bestUci, ...active.alternatives.map((a) => a.uci)]);
      const newAttempts = attempts + 1;
      setAttempts(newAttempts);
      if (acceptable.has(playedUci)) {
        setFeedback(`✓ Correct — ${move.san} is the engine's idea. Best line: ${active.bestLineSan.join(" ")}.`);
        setSolved((s) => new Set(s).add(`${active.gameId}-${active.fenBefore}-${playedUci}`));
      } else {
        setFeedback(`✗ ${move.san} isn't it (${newAttempts} attempt${newAttempts > 1 ? "s" : ""}). The best move was ${active.bestSan}. Think about what the position demands — checks, captures, threats — then try again, or reveal below.`);
      }
      setSelected(null);
      setLegalTargets([]);
      return;
    }
    const moves = chess.moves({ square: square as never, verbose: true });
    if (moves.length) {
      setSelected(square);
      setLegalTargets(moves.map((m) => m.to));
    } else {
      setSelected(null);
      setLegalTargets([]);
    }
  }

  return (
    <div className="og-stack">
      <div>
        <h1 className="og-page-title">Learn from your mistakes</h1>
        <p className="og-page-sub">
          Every inaccuracy, mistake and blunder from games you&apos;ve analysed — collected here as positions to solve.
          Find the engine&apos;s move, then study why it wins material, mates, or just keeps the advantage.
        </p>
      </div>

      {drills.length === 0 ? (
        <section className="og-panel og-stack">
          <p style={{ margin: 0 }}>
            Nothing here yet. Mistakes are saved automatically when you analyse a game with the engine.
          </p>
          <div className="og-row">
            <Link href="/import" className="og-btn">Analyse a game first →</Link>
            <Link href="/" className="og-btn og-btn-secondary">Load recent games</Link>
          </div>
        </section>
      ) : (
        <>
          <div className="og-grid-3">
            <div className="og-panel"><div className="og-stat-num">{drills.length}</div><div className="og-muted">Positions to drill</div></div>
            <div className="og-panel"><div className="og-stat-num" style={{ color: "var(--red)" }}>{blunders}</div><div className="og-muted">Blunders among them</div></div>
            <div className="og-panel"><div className="og-stat-num">{solved.size}</div><div className="og-muted">Solved this session</div></div>
          </div>

          {openingLeaks.length > 0 && (
            <section className="og-panel">
              <h3 style={{ marginTop: 0 }}>Where you leak points</h3>
              <div className="og-row">
                {openingLeaks.map(([name, count]) => (
                  <span key={name} className="og-chip">{name} — {count} mistake{count > 1 ? "s" : ""}</span>
                ))}
              </div>
              <p className="og-muted og-small" style={{ marginBottom: 0 }}>
                Fix the opening at the top of this list first:{" "}
                <Link href="/openings" style={{ textDecoration: "underline" }}>study it in the Opening Library</Link>.
              </p>
            </section>
          )}

          {active ? (
            <div className="og-analysis-grid">
              <div>
                <ChessBoard
                  fen={active.fenBefore}
                  orientation={active.color}
                  theme={boardTheme}
                  selected={selected}
                  legalTargets={legalTargets}
                  interactive
                  onSquareClick={handleSquare}
                />
                <div className="og-controls">
                  <span className="og-muted og-small">
                    {active.color === "w" ? "White" : "Black"} to move — find the best move. Click a piece, then its target.
                  </span>
                  <BoardThemePicker value={boardTheme} onChange={setBoardTheme} />
                </div>
              </div>
              <section className="og-panel og-stack">
                <div>
                  <h3 style={{ marginTop: 0 }}>
                    {active.moveNumber}{active.color === "w" ? "." : "…"} {active.san}{" "}
                    <span className="og-chip">{active.rating} • −{active.cpLoss}cp</span>
                  </h3>
                  <p className="og-muted og-small" style={{ margin: "4px 0 0" }}>
                    From {active.gameTitle}{active.openingName ? ` • ${active.openingName}` : ""}
                  </p>
                </div>
                {feedback && (
                  <div className={feedback.startsWith("✓") ? "og-success" : "og-error"} role="status">{feedback}</div>
                )}
                <div className="og-row">
                  <button type="button" className="og-btn og-btn-secondary" onClick={() => setFeedback(`Best move: ${active.bestSan} — ${active.bestLineSan.join(" ")}`)}>
                    Reveal best move
                  </button>
                  <Link href={`/analysis?fen=${encodeURIComponent(active.fenBefore)}`} className="og-btn og-btn-secondary">Full engine analysis</Link>
                  <button type="button" className="og-btn og-btn-secondary" onClick={() => { setActive(null); setFeedback(null); }}>Back to list</button>
                </div>
                <p className="og-muted og-small" style={{ margin: 0 }}>
                  Tip: before moving, ask — is there a check, a capture, or a threat? Most blunders here fail one of those checks.
                </p>
              </section>
            </div>
          ) : (
            <section className="og-panel">
              <h3 style={{ marginTop: 0 }}>Your mistake positions</h3>
              <table className="og-table">
                <thead><tr><th>Move played</th><th>Severity</th><th>Best move</th><th>Opening</th><th>Game</th><th /></tr></thead>
                <tbody>
                  {drills.map((d, i) => (
                    <tr key={`${d.gameId}-${i}`}>
                      <td><strong>{d.moveNumber}{d.color === "w" ? "." : "…"}{d.san}</strong></td>
                      <td><span className={`og-rating-badge og-rating-${d.rating === "inaccuracy" ? "inaccuracy" : d.rating}`}>{d.rating === "blunder" ? "??" : d.rating === "mistake" ? "?" : "?!"}</span> <span className="og-muted">−{d.cpLoss}cp</span></td>
                      <td>{d.bestSan}</td>
                      <td className="og-muted">{d.openingName ?? "—"}</td>
                      <td className="og-muted">{d.gameTitle}</td>
                      <td style={{ whiteSpace: "nowrap" }}>
                        <button type="button" className="og-btn og-btn-small" onClick={() => startDrill(d)}>Solve →</button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          )}
        </>
      )}
    </div>
  );
}
