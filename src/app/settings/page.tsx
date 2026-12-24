"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { DEFAULT_SETTINGS, clearSavedData, loadSettings, saveSettings, type Settings } from "@/lib/storage";

const CURATED_MODELS = [
  "meta/llama-3.3-70b-instruct",
  "meta/llama-3.1-405b-instruct",
  "meta/llama-3.1-8b-instruct",
  "qwen/qwen2.5-72b-instruct",
  "deepseek-ai/deepseek-r1",
  "mistralai/mistral-large-2-instruct",
  "mistralai/mixtral-8x22b-instruct-v0.1",
  "google/gemma-2-27b-it",
  "microsoft/phi-3-medium-128k-instruct",
  "nvidia/neva-22b",
];

export default function SettingsPage() {
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [showKey, setShowKey] = useState(false);
  const [savedMsg, setSavedMsg] = useState(false);
  const [models, setModels] = useState<string[]>(CURATED_MODELS);
  const [fetchingModels, setFetchingModels] = useState(false);
  const [modelMsg, setModelMsg] = useState<{ type: "ok" | "err"; text: string } | null>(null);
  const [testResult, setTestResult] = useState<string | null>(null);
  const [testing, setTesting] = useState(false);

  useEffect(() => {
    setSettings(loadSettings());
  }, []);

  function update(patch: Partial<Settings>) {
    setSettings((s) => {
      const next = { ...s, ...patch };
      saveSettings(next);
      return next;
    });
    setSavedMsg(true);
    window.setTimeout(() => setSavedMsg(false), 1600);
  }

  async function fetchModels() {
    setFetchingModels(true);
    setModelMsg(null);
    try {
      const res = await fetch("/api/nim/models", { headers: { "x-nim-key": settings.nimApiKey } });
      const data = (await res.json().catch(() => ({}))) as { models?: string[]; total?: number; error?: string };
      if (!res.ok) throw new Error(data.error ?? `Failed (${res.status})`);
      if (data.models?.length) {
        setModels(data.models);
        setModelMsg({ type: "ok", text: `Fetched ${data.models.length} chat models available to your key (${data.total ?? data.models.length} total). Pick one below.` });
      } else {
        setModelMsg({ type: "err", text: "NVIDIA returned no models for this key. Check the key, then try again — the curated list below still works." });
      }
    } catch (e) {
      setModelMsg({ type: "err", text: e instanceof Error ? e.message : "Could not fetch models." });
    } finally {
      setFetchingModels(false);
    }
  }

  async function testCoach() {
    if (!settings.nimApiKey) {
      setTestResult("Add your NIM API key first (field above), then test.");
      return;
    }
    setTesting(true);
    setTestResult(null);
    try {
      const res = await fetch("/api/coach", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-nim-key": settings.nimApiKey },
        body: JSON.stringify({
          model: settings.nimModel,
          style: settings.coachStyle,
          title: "Test position",
          result: "*",
          wholeGame: false,
          move: {
            san: "Nf3", moveNumber: 1, color: "White", rating: "Good", cpLoss: 40,
            bestLine: "d4 d5 c4 Nf6 Nc3 e6", alternatives: "d4, c4, Bc4", phase: "Opening",
            engineNote: "Nf3 is playable (−40cp); the engine prefers d4 to fight for the centre first.",
          },
        }),
      });
      const data = (await res.json().catch(() => ({}))) as { text?: string; error?: string };
      setTestResult(res.ok ? data.text ?? "Coach replied (empty)." : `Error: ${data.error ?? res.status}`);
    } catch (e) {
      setTestResult(`Network error: ${e instanceof Error ? e.message : "unknown"}`);
    } finally {
      setTesting(false);
    }
  }

  return (
    <div className="og-stack">
      <div>
        <h1 className="og-page-title">Settings</h1>
        <p className="og-page-sub">Everything is stored only in this browser (localStorage). Your NIM key is sent only to NVIDIA, via this app&apos;s own proxy route, when you ask the coach something.</p>
      </div>
      {savedMsg && <div className="og-success" role="status">Saved ✓</div>}

      <section className="og-panel og-stack" aria-label="NVIDIA NIM">
        <h2 style={{ margin: 0 }}>NVIDIA NIM — AI coach</h2>
        <p className="og-muted" style={{ margin: 0 }}>
          Get a key at <a href="https://build.nvidia.com" target="_blank" rel="noreferrer" style={{ textDecoration: "underline" }}>build.nvidia.com</a> →
          your project → <em>Generate API Key</em>. Paste it below, fetch your model list, pick a model, and the
          coach on the Analysis page starts answering with your game&apos;s engine analysis as context.
        </p>
        <div>
          <label htmlFor="nim-key">NVIDIA NIM API key</label>
          <div className="og-row">
            <input id="nim-key" type={showKey ? "text" : "password"} value={settings.nimApiKey} autoComplete="off"
              placeholder="nvapi-…" className="og-mono" onChange={(e) => update({ nimApiKey: e.target.value.trim() })} style={{ flex: 1 }} />
            <button type="button" className="og-chip" onClick={() => setShowKey((v) => !v)}>{showKey ? "Hide" : "Show"}</button>
          </div>
          <p className="og-muted og-small">Stored in localStorage as <span className="og-mono">opengambit.settings.v1</span>. Never sent anywhere except NVIDIA&apos;s API when you use the coach or fetch models.</p>
        </div>

        <div className="og-row">
          <button type="button" className="og-btn og-btn-secondary" onClick={fetchModels} disabled={fetchingModels || !settings.nimApiKey}>
            {fetchingModels ? "Fetching…" : "Fetch models from NVIDIA"}
          </button>
          {!settings.nimApiKey && <span className="og-muted og-small">Enter a key first.</span>}
        </div>
        {modelMsg && (
          <div className={modelMsg.type === "ok" ? "og-success" : "og-error"} role="status">{modelMsg.text}</div>
        )}

        <div className="og-grid-2">
          <div>
            <label htmlFor="nim-model">Coach model</label>
            <select id="nim-model" value={settings.nimModel} onChange={(e) => update({ nimModel: e.target.value })}>
              {models.map((m) => <option key={m} value={m}>{m}</option>)}
              {!models.includes(settings.nimModel) && <option value={settings.nimModel}>{settings.nimModel}</option>}
            </select>
            <p className="og-muted og-small">Curated defaults shown until you fetch your own list. Bigger models coach better; 8B models are faster.</p>
          </div>
          <div>
            <label htmlFor="coach-style">Coach style</label>
            <select id="coach-style" value={settings.coachStyle} onChange={(e) => update({ coachStyle: e.target.value as Settings["coachStyle"] })}>
              <option value="friendly">Friendly — encouraging, explains kindly</option>
              <option value="strict">Strict — blunt about mistakes</option>
              <option value="socratic">Socratic — asks, then answers</option>
              <option value="concise">Concise — verdict, line, lesson</option>
            </select>
          </div>
        </div>

        <div className="og-row">
          <button type="button" className="og-btn" onClick={testCoach} disabled={testing}>
            {testing ? "Testing…" : "Test coach connection"}
          </button>
          <Link href="/analysis" className="og-btn og-btn-secondary">Go to analysis →</Link>
        </div>
        {testResult && (
          <div className="og-coach-note" role="status">
            <strong>Coach reply</strong>
            <p style={{ whiteSpace: "pre-wrap", marginBottom: 0 }}>{testResult}</p>
          </div>
        )}
      </section>

      <section className="og-panel og-stack" aria-label="Engine">
        <h2 style={{ margin: 0 }}>Engine</h2>
        <div className="og-grid-2">
          <div>
            <label htmlFor="depth">Default Stockfish depth</label>
            <select id="depth" value={settings.depth} onChange={(e) => update({ depth: Number(e.target.value) })}>
              {[10, 12, 14, 16, 18].map((d) => <option key={d} value={d}>{d} {d >= 16 ? "(strong, slower)" : d <= 12 ? "(fast)" : ""}</option>)}
            </select>
            <p className="og-muted og-small">13–15 is the sweet spot for full-game analysis. Every position is searched with MultiPV=3 so you always see alternatives.</p>
          </div>
          <div>
            <label htmlFor="board-theme">Board theme</label>
            <select id="board-theme" value={settings.boardTheme} onChange={(e) => update({ boardTheme: e.target.value as Settings["boardTheme"] })}>
              <option value="brown">Brown — light #EDD6B0 / dark #B88762 (default)</option>
              <option value="green">Green — light #EBECD0 / dark #739552</option>
            </select>
            <p className="og-muted og-small">Coordinates always use the opposite shade: rank numbers top-left on the left file, file letters bottom-right on the bottom rank. Pieces are your PNGs in <span className="og-mono">public/pieces/</span>.</p>
          </div>
          <div className="og-panel" style={{ padding: 12 }}>
            <strong>How the engine loads</strong>
            <p className="og-muted og-small" style={{ marginBottom: 0 }}>
              Tries <span className="og-mono">/stockfish/stockfish.js</span> first (drop a local build there for offline use),
              then the jsDelivr CDN build of stockfish.js, then a built-in lite evaluator so you still get ratings.
            </p>
          </div>
        </div>
      </section>

      <section className="og-panel og-stack" aria-label="Profile">
        <h2 style={{ margin: 0 }}>Profiles</h2>
        <div className="og-grid-2">
          <div>
            <label htmlFor="cc-user">Chess.com username</label>
            <input id="cc-user" value={settings.chesscomUsername} onChange={(e) => update({ chesscomUsername: e.target.value })} placeholder="Your Chess.com username" autoComplete="off" />
          </div>
          <div>
            <label htmlFor="li-user">Lichess username</label>
            <input id="li-user" value={settings.lichessUsername} onChange={(e) => update({ lichessUsername: e.target.value })} placeholder="Your Lichess username" autoComplete="off" />
          </div>
        </div>
        <p className="og-muted og-small" style={{ margin: 0 }}>Used to pre-fill the Dashboard recent-games loader.</p>
      </section>

      <section className="og-panel og-stack" aria-label="Extension">
        <h2 style={{ margin: 0 }}>Browser extension</h2>
        <div>
          <label htmlFor="site-url">This site&apos;s URL (for the extension button)</label>
          <input id="site-url" value={settings.siteUrl} onChange={(e) => update({ siteUrl: e.target.value })} placeholder="http://localhost:3000  (dev) — or your deployed URL" className="og-mono" />
          <p className="og-muted og-small">
            The extension has its <strong>own</strong> site-URL field in its popup — set the same URL there.
            After a game on Chess.com (button under the Analysis button) or Lichess (button under the game controls),
            clicking it opens <span className="og-mono">/analysis</span> here with the PGN captured.
          </p>
        </div>
        <ol className="og-muted" style={{ margin: 0, paddingLeft: 20 }}>
          <li>Chrome/Edge → <span className="og-mono">chrome://extensions</span> → enable <strong>Developer mode</strong>.</li>
          <li><strong>Load unpacked</strong> → choose the <span className="og-mono">extension/</span> folder from this repo.</li>
          <li>Open the extension popup, set your site URL, save.</li>
          <li>Finish a game on Chess.com or Lichess and click the OpenGambit button.</li>
        </ol>
      </section>

      <section className="og-panel og-stack" aria-label="Data">
        <h2 style={{ margin: 0 }}>Your data</h2>
        <p className="og-muted" style={{ margin: 0 }}>Analysed games and settings live only in this browser. Clearing resets both.</p>
        <div><button type="button" className="og-btn og-btn-danger" onClick={() => { if (confirm("Delete all analysed games saved in this browser?")) { clearSavedData(); setSavedMsg(true); } }}>Clear saved analysed games</button></div>
      </section>
    </div>
  );
}
