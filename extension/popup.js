const DEFAULT_SITE = "https://open-gambit.vercel.app";
const input = document.getElementById("siteUrl");
const statusEl = document.getElementById("status");

function normalize(url) {
  let u = String(url || "").trim();
  if (!u) return DEFAULT_SITE;
  if (!/^https?:\/\//i.test(u)) u = "http://" + u;
  return u.replace(/\/+$/, "");
}

async function load() {
  try {
    const stored = await chrome.storage.local.get(["ogSiteUrl"]);
    input.value = stored.ogSiteUrl || DEFAULT_SITE;
  } catch {
    input.value = DEFAULT_SITE;
  }
  await reportStatus();
}

async function reportStatus() {
  let tab;
  try {
    [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  } catch { /* ignore */ }
  const url = tab && tab.url ? tab.url : "";
  if (/lichess\.org/.test(url)) {
    statusEl.innerHTML = 'This tab: <span class="ok">Lichess</span> — the OpenGambit button appears under the game/analysis controls on finished games.';
  } else if (/chess\.com/.test(url)) {
    statusEl.innerHTML = 'This tab: <span class="ok">Chess.com</span> — the OpenGambit button appears below the Analysis button in the right panel after a game.';
  } else {
    statusEl.innerHTML = "Open a finished game on Chess.com or Lichess and look for the green <strong>Analyse with OpenGambit</strong> button.";
  }
}

document.getElementById("saveBtn").addEventListener("click", async () => {
  const value = normalize(input.value);
  input.value = value;
  try {
    await chrome.storage.local.set({ ogSiteUrl: value });
    statusEl.innerHTML = `Saved. Games will open at <span class="ok">${value}</span>`;
  } catch (e) {
    statusEl.textContent = "Could not save: " + (e && e.message ? e.message : e);
  }
});

async function openPath(path) {
  const value = normalize(input.value);
  try { await chrome.storage.local.set({ ogSiteUrl: value }); } catch { /* ignore */ }
  chrome.tabs.create({ url: `${value}${path}` });
}

document.getElementById("openBtn").addEventListener("click", () => openPath("/"));
document.getElementById("importBtn").addEventListener("click", () => openPath("/import"));

load();
