"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { fetchChessComGames, fetchChessComGameByUrlOrId, fetchLichessGameByIdOrUrl, fetchLichessGames, type RemoteGame } from "@/lib/sources";
import { isPgn } from "@/lib/chess";

type Tab = "pgn" | "fen" | "chesscom" | "lichess" | "url";

export default function ImportPage() {
  const router = useRouter();
  const [tab, setTab] = useState<Tab>("pgn");
  const [pgn, setPgn] = useState("");
  const [fen, setFen] = useState("");
  const [username, setUsername] = useState("");
  const [gameUrl, setGameUrl] = useState("");
  const [games, setGames] = useState<RemoteGame[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function fail(e: unknown) {
    setError(e instanceof Error ? e.message : "Something went wrong.");
    setBusy(false);
  }

  function gotoPgn(p: string, source: string) {
    router.push(`/analysis?source=${encodeURIComponent(source)}&pgn=${encodeURIComponent(p)}`);
  }

  async function loadByUsername() {
    setBusy(true); setError(null); setGames([]);
    try {
      const list = tab === "chesscom" ? await fetchChessComGames(username) : await fetchLichessGames(username, 30);
      setGames(list);
      if (!list.length) setError("No games found for that username.");
    } catch (e) { fail(e); return; }
    setBusy(false);
  }

  async function loadByUrl() {
    setBusy(true); setError(null);
    try {
      const g = gameUrl.includes("lichess.org") ? await fetchLichessGameByIdOrUrl(gameUrl) : await fetchChessComGameByUrlOrId(gameUrl);
      gotoPgn(g.pgn, g.source);
    } catch (e) { fail(e); }
  }

  const tabs: { id: Tab; label: string }[] = [
    { id: "pgn", label: "Paste PGN" },
    { id: "fen", label: "Paste FEN" },
    { id: "chesscom", label: "Chess.com games" },
    { id: "lichess", label: "Lichess games" },
    { id: "url", label: "Game URL" },
  ];

  return (
    <div>
      <h1 className="og-page-title">Import a game</h1>
      <p className="og-page-sub">
        Paste a PGN from Chess.com or Lichess, a FEN for a single position, or pull games straight from a
        public profile. The extension button does this automatically after your games.
      </p>

      <div className="og-tabs" role="tablist">
        {tabs.map((t) => (
          <button key={t.id} role="tab" aria-selected={tab === t.id} className={`og-tab${tab === t.id ? " og-active" : ""}`} onClick={() => { setTab(t.id); setError(null); }}>
            {t.label}
          </button>
        ))}
      </div>

      {error && <div className="og-error" style={{ marginBottom: 14 }} role="alert">{error}</div>}

      {tab === "pgn" && (
        <section className="og-panel og-stack">
          <div>
            <label htmlFor="pgn">PGN</label>
            <textarea id="pgn" value={pgn} onChange={(e) => setPgn(e.target.value)} placeholder={`[Event "Live Chess"]\n[White "you"]\n[Black "opponent"]\n\n1. e4 e5 2. Nf3 Nc6 3. Bc4 ...`} />
            <p className="og-muted og-small">Chess.com: open a finished game → <strong>Download</strong> → PGN. Lichess: game page → <strong>…</strong> menu → Download PGN.</p>
          </div>
          <div className="og-row">
            <button type="button" className="og-btn" disabled={!pgn.trim() || busy} onClick={() => gotoPgn(pgn, "pgn")}>Analyse this game →</button>
            {pgn.trim() && !isPgn(pgn) && <span className="og-muted og-small">Tip: this looks like a FEN — use the “Paste FEN” tab instead.</span>}
          </div>
        </section>
      )}

      {tab === "fen" && (
        <section className="og-panel og-stack">
          <div>
            <label htmlFor="fen">FEN</label>
            <input id="fen" value={fen} onChange={(e) => setFen(e.target.value)} placeholder="rnbqkbnr/pppp1ppp/8/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R b KQkq - 1 2" className="og-mono" />
            <p className="og-muted og-small">Analyses a single position: best move, alternatives, and the engine line.</p>
          </div>
          <button type="button" className="og-btn" disabled={!fen.trim() || busy} onClick={() => router.push(`/analysis?fen=${encodeURIComponent(fen.trim())}`)}>Analyse position →</button>
        </section>
      )}

      {(tab === "chesscom" || tab === "lichess") && (
        <section className="og-panel og-stack">
          <div>
            <label htmlFor="imp-user">{tab === "chesscom" ? "Chess.com" : "Lichess"} username</label>
            <input id="imp-user" value={username} onChange={(e) => setUsername(e.target.value)} placeholder={tab === "chesscom" ? "Your Chess.com username" : "Your Lichess username"} autoComplete="off"
              onKeyDown={(e) => { if (e.key === "Enter" && username.trim()) loadByUsername(); }} />
          </div>
          <button type="button" className="og-btn" disabled={!username.trim() || busy} onClick={loadByUsername}>{busy ? "Loading…" : "Load games"}</button>
          {games.length > 0 && (
            <div className="og-grid-2">
              {games.map((g) => (
                <div key={g.id} className="og-game-card">
                  <div className="og-row" style={{ justifyContent: "space-between" }}>
                    <span className="og-game-title">{g.title}</span>
                    <span className="og-chip">{g.result}{g.timeClass ? ` • ${g.timeClass}` : ""}</span>
                  </div>
                  <div className="og-muted og-small">{g.date}</div>
                  <div>{g.pgn ? <button type="button" className="og-btn og-btn-small" onClick={() => gotoPgn(g.pgn, g.source)}>Analyse →</button> : null}</div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {tab === "url" && (
        <section className="og-panel og-stack">
          <div>
            <label htmlFor="game-url">Game URL (Lichess or Chess.com)</label>
            <input id="game-url" value={gameUrl} onChange={(e) => setGameUrl(e.target.value)} placeholder="https://lichess.org/xxxxxxxx or a chess.com game link" autoComplete="off"
              onKeyDown={(e) => { if (e.key === "Enter" && gameUrl.trim()) loadByUrl(); }} />
            <p className="og-muted og-small">
              Lichess URLs import directly. Chess.com needs the player&apos;s username to query the public archive —
              if that fails, paste the PGN instead, or use the extension button after the game.
            </p>
          </div>
          <div><button type="button" className="og-btn" disabled={!gameUrl.trim() || busy} onClick={loadByUrl}>{busy ? "Loading…" : "Fetch & analyse →"}</button></div>
        </section>
      )}

      <section className="og-panel" style={{ marginTop: 16 }}>
        <h3 style={{ marginTop: 0 }}>Easier: the browser extension</h3>
        <p className="og-muted" style={{ marginBottom: 0 }}>
          Install the folder in <span className="og-mono">extension/</span> from this repo (load unpacked in
          Chrome/Edge). After every game on Chess.com or Lichess you&apos;ll get an
          <strong> “Analyse with OpenGambit”</strong> button under the native analysis controls that captures the PGN and opens it here.
        </p>
      </section>
    </div>
  );
}
