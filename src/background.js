importScripts("defaults.js");

const isDigikar = (url) => /^https:\/\/([a-z0-9-]+\.)*digikar\.jp\//i.test(url || "");

async function getSettings() {
  return { ...DS_DEFAULTS, ...(await chrome.storage.sync.get(DS_DEFAULTS)) };
}

// OFF のときは、この拡張が倍率を変えたことがある場合だけ 100% に戻す。
// 一度もONにしていない端末（CBCM配布先）では倍率に一切触れない＝利用者が手で決めた倍率を壊さない。
async function applyZoom(tabId) {
  const s = await getSettings();
  const { zoomTouched } = await chrome.storage.local.get({ zoomTouched: false });
  if (!s.enabled && !zoomTouched) return;
  const factor = s.enabled ? s.zoom / 100 : 1;
  if (s.enabled && !zoomTouched) await chrome.storage.local.set({ zoomTouched: true });
  try {
    const cur = await chrome.tabs.getZoom(tabId);
    if (Math.abs(cur - factor) > 0.001) await chrome.tabs.setZoom(tabId, factor);
  } catch (e) { /* タブが閉じられた等 */ }
}

async function applyAll() {
  const tabs = await chrome.tabs.query({});
  let n = 0;
  for (const t of tabs) if (isDigikar(t.url)) { await applyZoom(t.id); n++; }
  // OFF にして実際に戻せたら印を消す（倍率はオリジン単位で保存されるので以後は触らない）。
  // デジカルのタブが無かった場合は印を残し、次に開いたときに戻す。
  if (n && !(await getSettings()).enabled) await chrome.storage.local.set({ zoomTouched: false });
}

async function updateBadge() {
  const { enabled } = await getSettings();
  chrome.action.setBadgeText({ text: enabled ? "ON" : "" });
  chrome.action.setBadgeBackgroundColor({ color: "#146e3c" });
}

chrome.tabs.onUpdated.addListener((tabId, info, tab) => {
  if ((info.status === "loading" || info.url) && isDigikar(tab.url)) applyAll();
});
chrome.tabs.onActivated.addListener(({ tabId }) => {
  chrome.tabs.get(tabId, (t) => { if (!chrome.runtime.lastError && isDigikar(t.url)) applyZoom(tabId); });
});
chrome.storage.onChanged.addListener((ch) => {
  if (ch.zoom || ch.enabled) applyAll();
  if (ch.enabled) updateBadge();
});

// Alt+Shift+0 で即 ON/OFF
// Alt+Shift+9 で画面調整モードを開く／閉じる（表示中のデジカルのタブだけ）
chrome.commands.onCommand.addListener(async (cmd) => {
  if (cmd === "toggle") {
    const { enabled } = await getSettings();
    chrome.storage.sync.set({ enabled: !enabled });
  }
  if (cmd === "adjust") {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (tab && isDigikar(tab.url)) chrome.tabs.sendMessage(tab.id, { type: "ds-adjust", toggle: true }, () => void chrome.runtime.lastError);
  }
});

chrome.runtime.onInstalled.addListener(() => { applyAll(); updateBadge(); });
chrome.runtime.onStartup.addListener(() => { applyAll(); updateBadge(); });
