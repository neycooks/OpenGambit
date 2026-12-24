// Shared helpers injected into content scripts via concatenation? No —
// each content script is self-contained (MV3 content scripts can't import
// each other without bundling), so this file is reference-only and the
// helpers are inlined in content-lichess.js / content-chesscom.js.
const OG_DEFAULT_SITE = "https://open-gambit.vercel.app";

async function ogGetSiteUrl() {
  try {
    const stored = await chrome.storage.local.get(["ogSiteUrl"]);
    const url = (stored && stored.ogSiteUrl) || OG_DEFAULT_SITE;
    return String(url).replace(/\/+$/, "");
  } catch {
    return OG_DEFAULT_SITE;
  }
}

function ogOpenAnalysis(pgn, source) {
  ogGetSiteUrl().then((base) => {
    const target = `${base}/analysis?source=${encodeURIComponent(source)}&pgn=${encodeURIComponent(pgn)}`;
    window.open(target, "_blank", "noopener");
  });
}
