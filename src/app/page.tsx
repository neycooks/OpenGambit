"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { fetchChessComGames, fetchLichessGames, SAMPLE_GAMES, type RemoteGame } from "@/lib/sources";
import { loadSavedGames, loadSettings, saveSettings, type SavedGame } from "@/lib/storage";

export default function DashboardPage() {
  const [saved, setSaved] = useState<SavedGame[]>([]);
  const [ccUser, setCcUser] = useState("");
  const [liUser, setLiUser] = useState("");
  const [games, setGames] = useState<RemoteGame[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sourceFilter, setSourceFilter] = useState<"all" | "chess.com" | "lichess">("all");

  useEffect(() => {
    setSaved(loadSavedGames());
    const s = loadSettings();
    setCcUser(s.chesscomUsername);
    setLiUser(s.lichessUsername);
  }, []);

  async function loadRecent() {
    setError(null);
    setLoading(true);
    const s = loadSettings();
    s.chesscomUsername = ccUser.trim();
    s.lichessUsername = liUser.trim();
    saveSettings(s);
    const results: RemoteGame[] = [];
    const errors: string[] = [];
    if (ccUser.trim()) {
      try { results.push(...(await fetchChessComGames(ccUser.trim())).slice(0, 12)); }
      catch (e) { errors.push(e instanceof Error ? e.message : "Chess.com fetch failed"); }
    }
    if (liUser.trim()) {
      try { results.push(...(await fetchLichessGames(liUser.trim(), 12))); }
      catch (e) { errors.push(e instanceof Error ? e.message : "Lichess fetch failed"); }
    }
    if (!ccUser.trim() && !liUser.trim()) errors.push("Enter a Chess.com or Lichess username to load your recent games.");
    setGames(results);
    setError(errors.join(" ") || null);
    setLoading(false);
  }

  const filtered = games.filter((g) => sourceFilter === "all" || g.source === sourceFilter);
  const totalMistakes = saved.reduce((a, g) => a + g.mistakes.length, 0);
  const avgAcc = saved.length
    ? Math.round(saved.reduce((a, g) => a + Math.max(g.accuracyWhite, g.accuracyBlack) + Math.min(g.accuracyWhite, g.accuracyBlack), 0) / (saved.length * 2))
    : null;

  const openGame = (g: RemoteGame) =>
    `/analysis?source=${encodeURIComponent(g.source)}&pgn=${encodeURIComponent(g.pgn)}`;

  return (
    <div className="og-stack">
      <div className="og-hero">
        <h1 className="og-page-title">Your chess coach</h1>
        <p className="og-page-sub" style={{ marginBottom: 14 }}>
          OpenGambit imports your Chess.com and Lichess games, rates every move with Stockfish,
          shows the move you should have played, and drills your real mistakes. Not here to sell you puzzles —
          here to fix <em>your</em> games.
        </p>
        <div className="og-row">
          <Link href="/import" className="og-btn">⇓ Import a game</Link>
          <Link href="/analysis" className="og-btn og-btn-secondary">Open analysis board</Link>
          <Link href="/openings" className="og-btn og-btn-secondary">Opening library</Link>
        </div>
      </div>

      {saved.length > 0 && (
        <div className="og-grid-3">
          <div className="og-panel"><div className="og-stat-num">{saved.length}</div><div className="og-muted">Games analysed</div></div>
          <div className="og-panel"><div className="og-stat-num">{avgAcc !== null ? `${avgAcc}%` : "—"}</div><div className="og-muted">Average accuracy (both colours)</div></div>
          <div className="og-panel">
            <div className="og-stat-num">{totalMistakes}</div>
            <div className="og-muted">Mistakes saved for drilling</div>
            <Link href="/learn" className="og-btn og-btn-small" style={{ marginTop: 8 }}>Drill them →</Link>
          </div>
        </div>
      )}

      <section className="og-panel">
        <h2 style={{ marginBottom: 4 }}>Recent games</h2>
        <p className="og-muted og-small" style={{ marginTop: 0 }}>
          Connect Chess.com and/or Lichess. We read your public recent games straight from their APIs in your browser — no login, nothing stored on a server.
        </p>
        <div className="og-grid-2">
          <div>
            <label htmlFor="cc-user">Chess.com username</label>
            <input id="cc-user" value={ccUser} onChange={(e) => setCcUser(e.target.value)} placeholder="e.g. magnuscarlsen" autoComplete="off" />
          </div>
          <div>
            <label htmlFor="li-user">Lichess username</label>
            <input id="li-user" value={liUser} onChange={(e) => setLiUser(e.target.value)} placeholder="e.g. thibault" autoComplete="off" />
          </div>
        </div>
        <div className="og-row" style={{ marginTop: 12 }}>
          <button type="button" className="og-btn" onClick={loadRecent} disabled={loading}>
            {loading ? "Loading…" : "Load recent games"}
          </button>
          {(["all", "chess.com", "lichess"] as const).map((f) => (
            <button key={f} type="button" className="og-chip" onClick={() => setSourceFilter(f)} style={sourceFilter === f ? { background: "var(--green)", color: "#fff", borderColor: "var(--green)" } : undefined}>
              {f === "all" ? "All" : f}
            </button>
          ))}
        </div>
        {error && <div className="og-error" style={{ marginTop: 12 }} role="alert">{error}</div>}
        {filtered.length > 0 && (
          <div className="og-grid-2" style={{ marginTop: 16 }}>
            {filtered.map((g) => (
              <div key={g.id} className="og-game-card">
                <div className="og-row" style={{ justifyContent: "space-between" }}>
                  <span className="og-game-title">{g.title}</span>
                  <span className="og-chip">{g.source}{g.timeClass ? ` • ${g.timeClass}` : ""}</span>
                </div>
                <div className="og-muted og-small">
                  {g.result} {g.date ? `• ${g.date}` : ""}
                </div>
                <div className="og-row">
                  {g.pgn ? <Link href={openGame(g)} className="og-btn og-btn-small">Analyse with coach →</Link> : null}
                  {g.url && <a href={g.url} target="_blank" rel="noreferrer" className="og-btn og-btn-small og-btn-secondary">Original game</a>}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="og-panel">
        <h2 style={{ marginBottom: 4 }}>Try a classic</h2>
        <p className="og-muted og-small" style={{ marginTop: 0 }}>No account handy? Run the coach on a famous game and see move ratings, best lines and accuracy.</p>
        <div className="og-row">
          {SAMPLE_GAMES.map((s) => (
            <Link key={s.label} href={`/analysis?pgn=${encodeURIComponent(s.pgn)}&source=sample`} className="og-btn og-btn-secondary">{s.label}</Link>
          ))}
        </div>
      </section>

      {saved.length > 0 && (
        <section className="og-panel">
          <h2 style={{ marginBottom: 10 }}>Recently analysed</h2>
          <table className="og-table">
            <thead><tr><th>Game</th><th>Opening</th><th>Accuracy W / B</th><th>Mistakes</th><th /></tr></thead>
            <tbody>
              {saved.slice(0, 6).map((g) => (
                <tr key={g.id}>
                  <td>{g.title}</td>
                  <td className="og-muted">{g.openingName ?? "—"}</td>
                  <td>{Math.round(g.accuracyWhite)}% / {Math.round(g.accuracyBlack)}%</td>
                  <td>{g.mistakes.length}</td>
                  <td style={{ textAlign: "right" }}>
                    <Link href={`/analysis?pgn=${encodeURIComponent(g.pgn)}`} className="og-btn og-btn-small og-btn-secondary">Re-open</Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
    </div>
  );
}
