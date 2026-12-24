/* OpenGambit background service worker (MV3).
   Keeps the setup minimal: content scripts do the work. This worker just
   provides a right-click-free, predictable entry point and stores defaults. */
chrome.runtime.onInstalled.addListener(async () => {
  try {
    const stored = await chrome.storage.local.get(["ogSiteUrl"]);
    if (!stored.ogSiteUrl) {
      await chrome.storage.local.set({ ogSiteUrl: "https://open-gambit.vercel.app" });
    }
  } catch {
    /* storage unavailable in some contexts — popup falls back to the default */
  }
});

// Allow content scripts / popup to request opening a tab via messaging.
chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg && msg.type === "og-open-tab" && typeof msg.url === "string") {
    chrome.tabs.create({ url: msg.url, active: true });
    sendResponse({ ok: true });
  }
  return true;
});
