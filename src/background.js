importScripts("defaults.js");

const isDigikar = (url) => /^https:\/\/([a-z0-9-]+\.)*digikar\.jp\//i.test(url || "");

async function getSettings() {
  return { ...DS_DEFAULTS, ...(await chrome.storage.sync.get(DS_DEFAULTS)) };
}

async function applyZoom(tabId) {
  const { zoom } = await getSettings();
  const factor = zoom / 100;
  try {
    const cur = await chrome.tabs.getZoom(tabId);
    if (Math.abs(cur - factor) > 0.001) await chrome.tabs.setZoom(tabId, factor);
  } catch (e) { /* タブが閉じられた等 */ }
}

async function applyAll() {
  const tabs = await chrome.tabs.query({});
  for (const t of tabs) if (isDigikar(t.url)) applyZoom(t.id);
}

chrome.tabs.onUpdated.addListener((tabId, info, tab) => {
  if ((info.status === "loading" || info.url) && isDigikar(tab.url)) applyZoom(tabId);
});
chrome.tabs.onActivated.addListener(({ tabId }) => {
  chrome.tabs.get(tabId, (t) => { if (!chrome.runtime.lastError && isDigikar(t.url)) applyZoom(tabId); });
});
chrome.storage.onChanged.addListener((ch) => { if (ch.zoom) applyAll(); });
chrome.runtime.onInstalled.addListener(applyAll);
chrome.runtime.onStartup.addListener(applyAll);
