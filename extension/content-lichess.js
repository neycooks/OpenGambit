/* OpenGambit — Lichess content script.
   Injects an "Analyse with OpenGambit" button below the analysis/game
   controls container, fetches the game's PGN from Lichess's export API,
   and opens it in OpenGambit for full Stockfish analysis. */
(function () {
  "use strict";
  if (window.__opengambitLichessInjected) return;
  window.__opengambitLichessInjected = true;

  const BUTTON_ID = "opengambit-btn-lichess";
  let cachedPgn = null;
  let pgnPromise = null;

  function gameIdFromUrl() {
    const path = window.location.pathname;
    // /<id>  |  /analysis/<id>  |  /analysis/standard/<id...> | /<id>/white ...
    let m = path.match(/^\/(?:analysis\/)?([A-Za-z0-9]{8})(?:[/?#]|$)/);
    if (m) return m[1];
    m = path.match(/^\/analysis\/(?:[^/]+\/)?([A-Za-z0-9]{8})(?:[/?#]|$)/);
    if (m) return m[1];
    m = path.match(/^\/([A-Za-z0-9]{8})\/[wb](?:[/?#]|$)/);
    if (m) return m[1];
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

  async function fetchPgn() {
    if (cachedPgn) return cachedPgn;
    if (pgnPromise) return pgnPromise;
    const id = gameIdFromUrl();
    if (!id) return null;
    pgnPromise = (async () => {
      try {
        const res = await fetch(`https://lichess.org/game/export/${id}`, {
          headers: { Accept: "application/x-chess-pgn" },
        });
        if (!res.ok) throw new Error(`Lichess export ${res.status}`);
        const text = await res.text();
        if (text && text.includes("1.")) {
          cachedPgn = text;
          return cachedPgn;
        }
        throw new Error("Empty PGN");
      } catch (e) {
        console.warn("[OpenGambit] Lichess PGN fetch failed:", e);
        pgnPromise = null;
        return null;
      }
    })();
    return pgnPromise;
  }

  async function openInOpenGambit(btn) {
    const original = btn.innerHTML;
    btn.disabled = true;
    btn.innerHTML = "Loading game…";
    const [pgn, base] = await Promise.all([fetchPgn(), getSiteUrl()]);
    if (pgn) {
      const target = `${base}/analysis?source=lichess&pgn=${encodeURIComponent(pgn)}`;
      window.open(target, "_blank", "noopener");
      btn.innerHTML = original;
      btn.disabled = false;
    } else {
      btn.innerHTML = "Couldn't load PGN — retry";
      btn.disabled = false;
      window.setTimeout(() => { btn.innerHTML = original; }, 2600);
    }
  }

  function findAnchor() {
    // Preferred: the container holding the native "Analyse" / controls.
    const analyseBtn =
      document.querySelector('a[href^="/analysis/"]') ||
      document.querySelector('.analyse') ||
      document.querySelector('a[data-act="analyse"]');
    if (analyseBtn) {
      // lichess wraps controls in a .buttons / .game__meta-ish container.
      const container =
        analyseBtn.closest(".buttons") ||
        analyseBtn.closest(".game__meta") ||
        analyseBtn.closest(".analyse__buttons") ||
        analyseBtn.parentElement;
      if (container) return { after: container, small: false };
    }
    // Fallbacks, top to bottom.
    const side =
      document.querySelector(".game__side") ||
      document.querySelector(".analyse__side") ||
      document.querySelector(".side");
    if (side) return { after: findLastButtonBlock(side), small: false };
    const meta = document.querySelector(".game__meta");
    if (meta) return { after: meta, small: false };
    return null;
  }

  function findLastButtonBlock(side) {
    const blocks = side.querySelectorAll(":scope > div, :scope > section");
    return blocks.length ? blocks[blocks.length - 1] : side;
  }

  function inject() {
    if (document.getElementById(BUTTON_ID)) return;
    if (!gameIdFromUrl()) return;
    const anchor = findAnchor();
    if (!anchor || !anchor.after) return;

    const btn = document.createElement("button");
    btn.id = BUTTON_ID;
    btn.type = "button";
    btn.className = "og-btn-injected" + (anchor.small ? " og-btn-small-variant" : "");
    btn.innerHTML = '<span class="og-btn-knight">♞</span> Analyse with OpenGambit';
    btn.title = "Open this game in OpenGambit for Stockfish analysis, move ratings and coaching";
    btn.addEventListener("click", () => openInOpenGambit(btn));

    if (anchor.after.nextSibling) {
      anchor.after.parentNode.insertBefore(btn, anchor.after.nextSibling);
    } else {
      anchor.after.parentNode.appendChild(btn);
    }
    // Warm the PGN cache so the click feels instant.
    fetchPgn();
  }

  // Lichess is an SPA: re-inject on navigation/DOM changes, debounced.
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

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", schedule);
  } else {
    schedule();
  }
  // SPA route changes don't always fire popstate for lichess internal nav.
  setInterval(schedule, 1500);
})();
