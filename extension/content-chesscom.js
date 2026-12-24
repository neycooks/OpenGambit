/* OpenGambit — Chess.com content script.
   Injects an "Analyse with OpenGambit" button below the native Analysis
   button in the right-hand panel, captures the finished game's PGN, and
   opens it in OpenGambit for full Stockfish analysis. */
(function () {
  "use strict";
  if (window.__opengambitChesscomInjected) return;
  window.__opengambitChesscomInjected = true;

  const BUTTON_ID = "opengambit-btn-chesscom";
  let cachedPgn = null;
  let pgnPromise = null;

  function gameIdFromUrl() {
    const m = window.location.pathname.match(/\/(?:live|daily|game)\/(\d{6,})/);
    if (m) return m[1];
    const m2 = window.location.pathname.match(/\/game\/(\d{6,})/);
    return m2 ? m2[1] : null;
  }

  function usernameFromPage() {
    const selectors = [
      'a[href^="/member/"]',
      '[data-user-tag]',
      '.cc-user-tagline-component a',
      'a.cc-header-user',
    ];
    for (const sel of selectors) {
      const el = document.querySelector(sel);
      if (!el) continue;
      const href = el.getAttribute("href") || "";
      const m = href.match(/\/member\/([^/?#]+)/i);
      if (m) return m[1];
      const tag = el.getAttribute("data-user-tag");
      if (tag) return tag;
      const txt = (el.textContent || "").trim();
      if (txt && /^[A-Za-z0-9_-]+$/.test(txt)) return txt;
    }
    return null;
  }

  async function getSiteUrl() {
    try {
      const stored = await chrome.storage.local.get(["ogSiteUrl"]);
      return String(stored.ogSiteUrl || "https://open-gambit.vercel.app").replace(/\/+$/, "");
    } catch {
      return "https://open-gambit.vercel.app";
    }
  }

  function pgnFromScripts() {
    // Chess.com embeds game data in JSON blobs on some game pages.
    const scripts = document.querySelectorAll('script[type="application/json"], script:not([src])');
    for (const s of scripts) {
      const text = s.textContent || "";
      const idx = text.indexOf("[Event");
      if (idx >= 0) {
        const slice = text.slice(idx);
        const end = slice.search(/\\n\\n1\./);
        if (end > 0) {
          try {
            const raw = slice.slice(0, end + 2000);
            const decoded = raw.replace(/\\n/g, "\n").replace(/\\"/g, '"');
            if (decoded.includes("1.")) return decoded;
          } catch { /* keep looking */ }
        }
        if (slice.length > 50 && slice.includes("1.")) return slice.slice(0, 8000);
      }
      const m = text.match(/"pgn"\s*:\s*"((?:\\.|[^"\\])*)"/);
      if (m) {
        try {
          const decoded = JSON.parse('"' + m[1] + '"');
          if (decoded && decoded.includes("1.")) return decoded;
        } catch { /* keep looking */ }
      }
    }
    return null;
  }

  async function fetchViaPublicApi(id) {
    const user = usernameFromPage();
    if (!user) return null;
    try {
      const archRes = await fetch(`https://api.chess.com/pub/player/${encodeURIComponent(user)}/games/archives`);
      if (!archRes.ok) return null;
      const arch = await archRes.json();
      const urls = (arch.archives || []).slice(-3).reverse();
      // Current month first (most finished games are recent), then archives.
      const queue = [`https://api.chess.com/pub/player/${encodeURIComponent(user)}/games`, ...urls];
      for (const url of queue) {
        const res = await fetch(url);
        if (!res.ok) continue;
        const data = await res.json();
        for (const g of data.games || []) {
          const gameUrl = String(g.url || "");
          if ((id && gameUrl.endsWith("/" + id)) && g.pgn) return g.pgn;
          if (!id && g.pgn) return g.pgn;
        }
      }
    } catch (e) {
      console.warn("[OpenGambit] Chess.com API lookup failed:", e);
    }
    return null;
  }

  async function fetchPgn() {
    if (cachedPgn) return cachedPgn;
    if (pgnPromise) return pgnPromise;
    pgnPromise = (async () => {
      const fromPage = pgnFromScripts();
      if (fromPage) { cachedPgn = fromPage; return cachedPgn; }
      const id = gameIdFromUrl();
      const fromApi = await fetchViaPublicApi(id);
      if (fromApi) { cachedPgn = fromApi; return cachedPgn; }
      pgnPromise = null;
      return null;
    })();
    return pgnPromise;
  }

  async function openInOpenGambit(btn) {
    const original = btn.innerHTML;
    btn.disabled = true;
    btn.innerHTML = "Capturing PGN…";
    const [pgn, base] = await Promise.all([fetchPgn(), getSiteUrl()]);
    if (pgn) {
      const target = `${base}/analysis?source=chess.com&pgn=${encodeURIComponent(pgn)}`;
      window.open(target, "_blank", "noopener");
      btn.innerHTML = original;
      btn.disabled = false;
      return;
    }
    // Fallback: open the import page so the user can paste the PGN.
    btn.innerHTML = 'OpenGambit — paste PGN';
    window.open(`${base}/import`, "_blank", "noopener");
    window.setTimeout(() => { btn.innerHTML = original; btn.disabled = false; }, 2000);
  }

  function findAnalysisControl() {
    // Native Analysis button/link inside the right-hand game panel.
    const candidates = [];
    const links = document.querySelectorAll(
      'a[href*="/analysis"], a[href*="/game-review"], button[data-testid*="analysis"], [class*="analysis-button"]'
    );
    links.forEach((el) => candidates.push(el));
    document.querySelectorAll("a, button").forEach((el) => {
      const txt = (el.textContent || "").trim().toLowerCase();
      if (txt === "analysis" || txt === "game review" || txt === "review game") candidates.push(el);
    });
    for (const el of candidates) {
      if (el && el.offsetParent !== null) return el;
    }
    return null;
  }

  function findAnchor() {
    const analysisEl = findAnalysisControl();
    if (analysisEl) {
      // Insert below the analysis control's row/container, inside the rail.
      const row =
        analysisEl.closest("div") && analysisEl.closest("div").parentElement === analysisEl.parentElement
          ? analysisEl.parentElement
          : analysisEl;
      return { el: row && row.after ? row : analysisEl };
    }
    // Fallback: right panel holding the moves / game controls.
    const rail =
      document.querySelector('[class*="game-view"] [class*="sidebar"]') ||
      document.querySelector('[class*="moves-container"]') ||
      document.querySelector('aside') ||
      document.querySelector('[class*="right-panel"]');
    if (rail) return { el: rail, append: true };
    return null;
  }

  function inject() {
    if (document.getElementById(BUTTON_ID)) return;
    // Only on game / review surfaces.
    const path = window.location.pathname;
    const onGameSurface = /\/(game|live|daily|analysis|review)/.test(path) || !!findAnalysisControl();
    if (!onGameSurface) return;
    const anchor = findAnchor();
    if (!anchor || !anchor.el) return;

    const btn = document.createElement("button");
    btn.id = BUTTON_ID;
    btn.type = "button";
    btn.className = "og-btn-injected";
    btn.innerHTML = '<span class="og-btn-knight">♞</span> Analyse with OpenGambit';
    btn.title = "Open this game in OpenGambit for Stockfish analysis, move ratings and coaching";
    btn.addEventListener("click", () => openInOpenGambit(btn));

    if (anchor.append) {
      anchor.el.appendChild(btn);
    } else if (anchor.el.nextSibling) {
      anchor.el.parentNode.insertBefore(btn, anchor.el.nextSibling);
    } else if (anchor.el.parentNode) {
      anchor.el.parentNode.appendChild(btn);
    } else {
      return;
    }
    fetchPgn();
  }

  let scheduled = false;
  function schedule() {
    if (scheduled) return;
    scheduled = true;
    requestAnimationFrame(() => {
      scheduled = false;
      inject();
    });
  }
  const observer = new MutationObserver(schedule);
  observer.observe(document.documentElement, { childList: true, subtree: true });
  window.addEventListener("popstate", () => { cachedPgn = null; pgnPromise = null; schedule(); });
  // Chess.com re-renders the rail heavily; poll as a safety net.
  setInterval(() => {
    if (!document.getElementById(BUTTON_ID)) schedule();
  }, 1800);

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", schedule);
  } else {
    schedule();
  }
})();
