"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Chess } from "chess.js";
import ChessBoard from "@/components/ChessBoard";
import BoardThemePicker from "@/components/BoardThemePicker";
import { OPENINGS, bookContinuations, findOpening } from "@/lib/openings";
import { buildOpeningTrie, trieContinuations, trieNodeAt, type TrieNode } from "@/lib/database";
import { loadDbGames, loadSavedGames, loadSettings, type BoardTheme } from "@/lib/storage";

type ExplorerMode = "book" | "mine";

export default function OpeningsPage() {
  const [lineSans, setLineSans] = useState<string[]>([]);
  const [query, setQuery] = useState("");
  const [selectedOpening, setSelectedOpening] = useState<string | null>(null);
  const [mode, setMode] = useState<ExplorerMode>("book");
  const [myTrie, setMyTrie] = useState<TrieNode | null>(null);
  const [myGameCount, setMyGameCount] = useState(0);
  const [boardTheme, setBoardTheme] = useState<BoardTheme>("brown");

  useEffect(() => {
    setBoardTheme(loadSettings().boardTheme || "brown");
    const pgns = new Map<string, string>();
    for (const g of loadDbGames()) pgns.set(g.pgn, g.pgn);
    for (const g of loadSavedGames()) pgns.set(g.pgn, g.pgn);
    setMyGameCount(pgns.size);
    setMyTrie(buildOpeningTrie([...pgns.values()]));
  }, []);

  const fen = useMemo(() => {
    const chess = new Chess();
    for (const san of lineSans) {
      try { chess.move(san); } catch { break; }
    }
    return chess.fen();
  }, [lineSans]);

  const currentOpening = useMemo(() => findOpening(lineSans), [lineSans]);
  const continuations = useMemo(() => bookContinuations(lineSans), [lineSans]);
  const myContinuations = useMemo(
    () => (myTrie ? trieContinuations(trieNodeAt(myTrie, lineSans)) : []),
    [myTrie, lineSans],
  );

  const filtered = OPENINGS.filter((o) => {
    if (!query.trim()) return true;
    const q = query.toLowerCase();
    return o.name.toLowerCase().includes(q) || o.eco.toLowerCase().includes(q) || o.moves.toLowerCase().includes(q);
  });

  const lastUci = useMemo(() => {
    if (!lineSans.length) return null;
    const chess = new Chess();
    let last: { from: string; to: string } | null = null;
    for (const san of lineSans) {
      const m = chess.move(san);
      last = { from: m.from, to: m.to };
    }
    return last;
  }, [lineSans]);

  function loadOpening(moves: string) {
    setLineSans(moves.split(/\s+/).filter(Boolean));
    setSelectedOpening(moves);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  return (
    <div className="og-stack">
      <div>
        <h1 className="og-page-title">Opening library</h1>
        <p className="og-page-sub">
          Two explorers in one: the <strong>Book</strong> follows main-line theory, and{" "}
          <strong>My Games</strong> (En Croissant-style) aggregates the moves and results from your own
          database — see which continuations you actually reach and how you score in them.
        </p>
        <div className="og-row" role="tablist" aria-label="Explorer mode">
          <button type="button" role="tab" aria-selected={mode === "book"} className={`og-tab${mode === "book" ? " og-active" : ""}`} onClick={() => setMode("book")}>📖 Book lines</button>
          <button type="button" role="tab" aria-selected={mode === "mine"} className={`og-tab${mode === "mine" ? " og-active" : ""}`} onClick={() => setMode("mine")}>♟ My games ({myGameCount})</button>
        </div>
      </div>

      <div className="og-analysis-grid">
        <div>
          <ChessBoard fen={fen} lastMove={lastUci} theme={boardTheme} />
          <div className="og-controls">
            <button type="button" className="og-ctrl-btn" onClick={() => setLineSans([])} disabled={!lineSans.length}>Reset</button>
            <button type="button" className="og-ctrl-btn" onClick={() => setLineSans((s) => s.slice(0, -1))} disabled={!lineSans.length}>← Undo</button>
            <BoardThemePicker value={boardTheme} onChange={setBoardTheme} />
            <span className="og-muted og-small">{lineSans.length ? lineSans.join(" ") : "Starting position — pick a continuation or an opening below."}</span>
          </div>
          {currentOpening && (
            <section className="og-panel" style={{ marginTop: 14 }} aria-label="Current opening">
              <div className="og-row" style={{ justifyContent: "space-between" }}>
                <h3 style={{ margin: 0 }}>{currentOpening.name}</h3>
                <span className="og-chip">{currentOpening.eco}</span>
              </div>
              <p style={{ marginBottom: 6 }}><strong>Key idea:</strong> {currentOpening.ideas}</p>
              <p className="og-muted" style={{ margin: 0 }}><strong>Plans:</strong> {currentOpening.plans}</p>
            </section>
          )}
          {!currentOpening && lineSans.length > 0 && (
            <div className="og-panel" style={{ marginTop: 14 }}>
              <p className="og-muted" style={{ margin: 0 }}>Out of book — you&apos;re on your own now. That&apos;s exactly where analysis takes over.</p>
            </div>
          )}
        </div>

        <div className="og-stack">
          <section className="og-panel">
            <h3 style={{ marginTop: 0 }}>Continuations from here</h3>
            {mode === "book" ? (
              continuations.length === 0 ? (
                <p className="og-muted" style={{ margin: 0 }}>No book moves from this position in our library.</p>
              ) : (
                <div className="og-stack" style={{ gap: 8 }}>
                  {continuations.map((c) => (
                    <button key={c.san} type="button" className="og-alt-row" onClick={() => setLineSans((s) => [...s, c.san])}>
                      <strong>{c.san}</strong>
                      {c.opening && <span className="og-muted og-small">{c.opening.name} ({c.opening.eco})</span>}
                      <span style={{ marginLeft: "auto" }}>→</span>
                    </button>
                  ))}
                </div>
              )
            ) : myGameCount === 0 ? (
              <p className="og-muted" style={{ margin: 0 }}>
                No games in your database yet.{" "}
                <Link href="/database" style={{ textDecoration: "underline" }}>Import games</Link> or{" "}
                <Link href="/" style={{ textDecoration: "underline" }}>load your recent Chess.com/Lichess games</Link>{" "}
                and this explorer fills with your own move statistics.
              </p>
            ) : myContinuations.length === 0 ? (
              <p className="og-muted" style={{ margin: 0 }}>You have no games reaching this position. The book tab shows what theory says here.</p>
            ) : (
              <div className="og-stack" style={{ gap: 8 }}>
                {myContinuations.map((c) => (
                  <button key={c.san} type="button" className="og-alt-row" onClick={() => setLineSans((s) => [...s, c.san])}>
                    <strong>{c.san}</strong>
                    <span className="og-muted og-small">{c.games} game{c.games > 1 ? "s" : ""} • {c.scorePct}% score for the mover</span>
                    <span style={{ marginLeft: "auto" }}>→</span>
                  </button>
                ))}
                <p className="og-muted og-small" style={{ margin: 0 }}>Score is from the perspective of the player who made each move.</p>
              </div>
            )}
            <div className="og-row" style={{ marginTop: 12 }}>
              <Link href={`/analysis?fen=${encodeURIComponent(fen)}`} className="og-btn og-btn-small og-btn-secondary">Analyse this position →</Link>
            </div>
          </section>

          <section className="og-panel">
            <h3 style={{ marginTop: 0 }}>Move sequence</h3>
            {lineSans.length === 0 ? <p className="og-muted" style={{ margin: 0 }}>No moves yet.</p> : (
              <div className="og-row">
                {lineSans.map((san, i) => (
                  <button key={i} type="button" className="og-chip" onClick={() => setLineSans(lineSans.slice(0, i + 1))} title="Jump here">
                    {Math.floor(i / 2) + 1}{i % 2 === 0 ? "." : "…"} {san}
                  </button>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>

      <section className="og-panel">
        <div className="og-row" style={{ justifyContent: "space-between" }}>
          <h3 style={{ margin: 0 }}>All openings ({filtered.length})</h3>
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search name, ECO, or moves (e.g. London, B20, Nf3)" style={{ maxWidth: 340 }} aria-label="Search openings" />
        </div>
        <table className="og-table" style={{ marginTop: 10 }}>
          <thead><tr><th>ECO</th><th>Opening</th><th>Moves</th><th>Key idea</th><th /></tr></thead>
          <tbody>
            {filtered.map((o) => (
              <tr key={o.name + o.eco + o.moves} style={selectedOpening === o.moves ? { background: "#2f3a22" } : undefined}>
                <td className="og-mono">{o.eco}</td>
                <td><strong>{o.name}</strong></td>
                <td className="og-mono og-muted">{o.moves}</td>
                <td className="og-muted">{o.ideas}</td>
                <td style={{ whiteSpace: "nowrap" }}>
                  <button type="button" className="og-btn og-btn-small og-btn-secondary" onClick={() => loadOpening(o.moves)}>Explore</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {filtered.length === 0 && <p className="og-muted">No openings match “{query}”.</p>}
      </section>
    </div>
  );
}
