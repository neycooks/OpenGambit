"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { addPgnsToDatabase, exportDatabasePgn, loadDbGames, loadSavedGames, removeDbGame, type DbGame } from "@/lib/storage";
import { splitPgnGames } from "@/lib/database";

export default function DatabasePage() {
  const [games, setGames] = useState<DbGame[]>([]);
  const [puzzleCount, setPuzzleCount] = useState(0);
  const [query, setQuery] = useState("");
  const [resultFilter, setResultFilter] = useState<"all" | "1-0" | "0-1" | "1/2-1/2" | "*">("all");
  const [analysedFilter, setAnalysedFilter] = useState<"all" | "analysed" | "new">("all");
  const [importText, setImportText] = useState("");
  const [importMsg, setImportMsg] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  function refresh() {
    setGames(loadDbGames());
    setPuzzleCount(loadSavedGames().reduce((a, g) => a + g.mistakes.length, 0));
  }

  useEffect(() => {
    refresh();
  }, []);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return games.filter((g) => {
      if (resultFilter !== "all" && g.result !== resultFilter) return false;
      if (analysedFilter === "analysed" && !g.analysed) return false;
      if (analysedFilter === "new" && g.analysed) return false;
      if (!q) return true;
      return `${g.white} ${g.black} ${g.openingName ?? ""} ${g.event} ${g.date}`.toLowerCase().includes(q);
    });
  }, [games, query, resultFilter, analysedFilter]);

  function doImport(text: string, source?: string) {
    const pgns = splitPgnGames(text);
    if (!pgns.length) {
      setImportMsg("No games found in that text. Paste PGN (with [Event] headers) or a .pgn file.");
      return;
    }
    const added = addPgnsToDatabase(pgns, source);
    setImportMsg(added ? `Added ${added} game${added > 1 ? "s" : ""} to your database.` : "Those games are already in your database.");
    setImportText("");
    refresh();
  }

  function exportDb() {
    const pgn = exportDatabasePgn();
    if (!pgn) return;
    const blob = new Blob([pgn], { type: "application/x-chess-pgn" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "opengambit-database.pgn";
    a.click();
    URL.revokeObjectURL(url);
  }

  function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    file.text().then((text) => doImport(text, "file")).catch(() => setImportMsg("Could not read that file."));
    e.target.value = "";
  }

  const analysedCount = games.filter((g) => g.analysed).length;

  return (
    <div className="og-stack">
      <div>
        <h1 className="og-page-title">Game database</h1>
        <p className="og-page-sub">
          Your games, organised the En Croissant way: one browsable database that feeds the opening explorer
          (“My Games”) and puzzle generation. Stored only in this browser — export anytime as a plain .pgn
          file that En Croissant, ChessBase, or any database tool can open.
        </p>
      </div>

      <div className="og-grid-3">
        <div className="og-panel"><div className="og-stat-num">{games.length}</div><div className="og-muted">Games in database</div></div>
        <div className="og-panel"><div className="og-stat-num">{analysedCount}</div><div className="og-muted">Analysed by Stockfish</div></div>
        <div className="og-panel">
          <div className="og-stat-num">{puzzleCount}</div>
          <div className="og-muted">Puzzles generated from mistakes</div>
          <Link href="/learn" className="og-btn og-btn-small" style={{ marginTop: 8 }}>Solve puzzles →</Link>
        </div>
      </div>

      <section className="og-panel og-stack">
        <h3 style={{ margin: 0 }}>Import PGNs into the database</h3>
        <p className="og-muted og-small" style={{ margin: 0 }}>
          Paste one game or a whole .pgn file (hundreds of games is fine). Games land here unanalysed;
          the Analysis board runs Stockfish on them one click later via “Analyse”.
        </p>
        <textarea value={importText} onChange={(e) => setImportText(e.target.value)} placeholder={`[Event "Liechtenstein Open"]\n[White "You"]\n[Black "Opponent"]\n[Result "1-0"]\n\n1. e4 ... 1-0`} aria-label="PGN to import" />
        {importMsg && <div className="og-success" role="status">{importMsg}</div>}
        <div className="og-row">
          <button type="button" className="og-btn og-btn-small" disabled={!importText.trim()} onClick={() => doImport(importText)}>
            Add to database
          </button>
          <button type="button" className="og-btn og-btn-small og-btn-secondary" onClick={() => fileRef.current?.click()}>
            Import .pgn file…
          </button>
          <input ref={fileRef} type="file" accept=".pgn,text/plain" onChange={onFile} style={{ display: "none" }} aria-hidden tabIndex={-1} />
          <button type="button" className="og-btn og-btn-small og-btn-secondary" onClick={exportDb} disabled={!games.length}>
            Export database (.pgn) ↓
          </button>
        </div>
      </section>

      <section className="og-panel">
        <div className="og-row" style={{ justifyContent: "space-between" }}>
          <h3 style={{ margin: 0 }}>Database ({filtered.length})</h3>
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search player, opening, event…" style={{ maxWidth: 320 }} aria-label="Search database" />
        </div>
        <div className="og-row" style={{ margin: "10px 0" }}>
          {(["all", "analysed", "new"] as const).map((f) => (
            <button key={f} type="button" className="og-chip" onClick={() => setAnalysedFilter(f)} style={analysedFilter === f ? { background: "var(--green)", color: "#fff", borderColor: "var(--green)" } : undefined}>
              {f === "all" ? "All games" : f === "analysed" ? "Analysed" : "Not analysed yet"}
            </button>
          ))}
          <span className="og-muted">•</span>
          {(["all", "1-0", "0-1", "1/2-1/2", "*"] as const).map((f) => (
            <button key={f} type="button" className="og-chip" onClick={() => setResultFilter(f)} style={resultFilter === f ? { background: "var(--green)", color: "#fff", borderColor: "var(--green)" } : undefined}>
              {f === "all" ? "Any result" : f}
            </button>
          ))}
        </div>

        {games.length === 0 ? (
          <p className="og-muted" style={{ marginBottom: 0 }}>
            Empty database. Import games above, connect your Chess.com/Lichess username on the{" "}
            <Link href="/" style={{ textDecoration: "underline" }}>Dashboard</Link>, or just analyse a game —
            it lands here automatically.
          </p>
        ) : filtered.length === 0 ? (
          <p className="og-muted" style={{ marginBottom: 0 }}>No games match those filters.</p>
        ) : (
          <table className="og-table">
            <thead>
              <tr><th>White</th><th>Black</th><th>Result</th><th>Date</th><th>Opening</th><th>Status</th><th /></tr>
            </thead>
            <tbody>
              {filtered.map((g) => (
                <tr key={g.id}>
                  <td>{g.white}</td>
                  <td>{g.black}</td>
                  <td className="og-mono">{g.result}</td>
                  <td className="og-muted">{g.date}</td>
                  <td className="og-muted">{g.openingName ?? "—"}</td>
                  <td>
                    {g.analysed ? (
                      <span className="og-chip">✓ analysed{g.mistakeCount ? ` • ${g.mistakeCount} puzzles` : ""}</span>
                    ) : (
                      <span className="og-chip">new</span>
                    )}
                  </td>
                  <td style={{ whiteSpace: "nowrap" }}>
                    <Link href={`/analysis?source=${encodeURIComponent(g.source ?? "database")}&pgn=${encodeURIComponent(g.pgn)}`} className="og-btn og-btn-small">
                      {g.analysed ? "Re-open" : "Analyse →"}
                    </Link>{" "}
                    <button type="button" className="og-btn og-btn-small og-btn-danger" onClick={() => { setGames(removeDbGame(g.id)); }}
                      aria-label={`Remove ${g.title} from database`}>
                      Remove
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      <section className="og-panel">
        <h3 style={{ marginTop: 0 }}>About En Croissant</h3>
        <p className="og-muted" style={{ marginBottom: 0 }}>
          En Croissant is a free desktop chess GUI (database + engine analysis + puzzle harvesting).
          It can&apos;t run inside a website, so OpenGambit ports its workflow here: this database, the
          “My Games” explorer in <Link href="/openings" style={{ textDecoration: "underline" }}>Openings</Link>{" "}
          (move statistics from your own games), and puzzles in{" "}
          <Link href="/learn" style={{ textDecoration: "underline" }}>Learn</Link>. The exported .pgn opens
          in En Croissant itself if you ever want the desktop app alongside.
        </p>
      </section>
    </div>
  );
}
