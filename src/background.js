importScripts("defaults.js", "styles.js");

const isDigikar = (url) => /^https:\/\/([a-z0-9-]+\.)*digikar\.jp\//i.test(url || "");

async function getSettings() {
  return { ...DS_DEFAULTS, ...(await chrome.storage.local.get(DS_DEFAULTS)) };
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

// ---------- CSS ----------
// ページに <style> 要素を入れず、chrome.scripting.insertCSS でブラウザ側から当てる（デジカルの HTML には触れない）。
// 外すには同じ文字列で removeCSS する必要があるので、フレームごとに今当てている CSS を storage.session に覚えておく
// （service worker が止まっても消えない。拡張の更新・再起動では消えるが、そのときはページ側の CSS も消えている）。
const CSS_KEYS = ["enabled", "bold", "udFont", "font", "darkText", "parts", "custom"];
const frameKey = (tabId, frameId) => `css:${tabId}:${frameId}`;
const queues = new Map();
const lastLive = new Map();

function enqueue(k, fn) {
  const p = (queues.get(k) || Promise.resolve()).then(fn, fn);
  queues.set(k, p);
  return p;
}

const cssFor = (s, url) => (s.enabled ? DS_buildCss(s, DS_pageKey(url)) : "");

// fresh=true：ページが読み込み直された（前の CSS はもう無い）
function setFrameCss(tabId, frameId, css, fresh) {
  const k = frameKey(tabId, frameId);
  return enqueue(k, async () => {
    const old = fresh ? "" : (await chrome.storage.session.get(k))[k] || "";
    if (old !== css) {
      const target = { tabId, frameIds: [frameId] };
      // 新しいのを先に当ててから古いのを外す（一瞬でも素の表示に戻らないように）
      try { if (css) await chrome.scripting.insertCSS({ target, css, origin: "AUTHOR" }); } catch (e) { /* 閉じた等 */ }
      try { if (old) await chrome.scripting.removeCSS({ target, css: old, origin: "AUTHOR" }); } catch (e) { /* 閉じた等 */ }
    }
    await chrome.storage.session.set({ [k]: css }); // 空でも記録（ON にしたときにこのフレームへ当てるため）
  });
}

async function applyCssAll(tabId0, url0) {
  const s = await getSettings();
  const urls = new Map((await chrome.tabs.query({})).map((t) => [t.id, t.url]));
  if (tabId0) urls.set(tabId0, url0); // 画面の切り替え直後は tabs.query がまだ前の URL を返すことがある
  const known = await chrome.storage.session.get(null);
  const frames = Object.keys(known).filter((k) => k.startsWith("css:")).map((k) => k.split(":").slice(1).map(Number));
  const tabsWithFrames = new Set(frames.map(([t]) => t));
  // content script が動いていないデジカルのタブ（拡張のインストール直後など）は、上のフレームだけに当てる
  for (const t of await chrome.tabs.query({})) if (isDigikar(t.url) && !tabsWithFrames.has(t.id)) frames.push([t.id, 0]);
  for (const [tabId, frameId] of frames) {
    // 調整モードで今まさに動かしているフレームは、保存の遅れで古い値に戻さない
    if (tabId !== tabId0 && Date.now() - (lastLive.get(frameKey(tabId, frameId)) || 0) < 1500) continue;
    if (!urls.has(tabId)) continue;
    setFrameCss(tabId, frameId, cssFor(s, urls.get(tabId)));
  }
}

chrome.tabs.onRemoved.addListener(async (tabId) => {
  const known = await chrome.storage.session.get(null);
  const ks = Object.keys(known).filter((k) => k.startsWith(`css:${tabId}:`));
  if (ks.length) chrome.storage.session.remove(ks);
});

chrome.runtime.onMessage.addListener((m, sender) => {
  if (!m || !sender.tab || !isDigikar(sender.url || sender.tab.url)) return;
  const tabId = sender.tab.id, frameId = sender.frameId || 0;
  // ページ（フレーム）の読み込み開始時：content.js から
  if (m.type === "ds-ready") getSettings().then((s) => setFrameCss(tabId, frameId, cssFor(s, sender.url || sender.tab.url), true));
  // 調整モードでの変更：保存を待たずにすぐ当てる
  if (m.type === "ds-live" && m.settings) {
    lastLive.set(frameKey(tabId, frameId), Date.now());
    setFrameCss(tabId, frameId, cssFor({ ...DS_DEFAULTS, ...m.settings }, sender.url || sender.tab.url));
  }
});

async function updateBadge() {
  const { enabled } = await getSettings();
  chrome.action.setBadgeText({ text: enabled ? "ON" : "" });
  chrome.action.setBadgeBackgroundColor({ color: "#146e3c" });
}

chrome.tabs.onUpdated.addListener((tabId, info, tab) => {
  if ((info.status === "loading" || info.url) && isDigikar(tab.url)) applyAll();
  // デジカルは画面を切り替えても読み込み直さない（URL だけ変わる）ので、画面ごとの CSS をここで当て直す
  if (info.url && isDigikar(info.url)) applyCssAll(tabId, info.url);
});
chrome.tabs.onActivated.addListener(({ tabId }) => {
  chrome.tabs.get(tabId, (t) => { if (!chrome.runtime.lastError && isDigikar(t.url)) applyZoom(tabId); });
});
chrome.storage.onChanged.addListener((ch, area) => {
  if (area !== "local") return;
  if (ch.zoom || ch.enabled) applyAll();
  if (CSS_KEYS.some((k) => ch[k])) applyCssAll();
  if (ch.enabled) updateBadge();
});

// Alt+Shift+0 で即 ON/OFF
// Alt+Shift+9 で画面調整モードを開く／閉じる（表示中のデジカルのタブだけ）
chrome.commands.onCommand.addListener(async (cmd) => {
  if (cmd === "toggle") {
    const { enabled } = await getSettings();
    chrome.storage.local.set({ enabled: !enabled });
  }
  if (cmd === "adjust") {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (tab && isDigikar(tab.url)) chrome.tabs.sendMessage(tab.id, { type: "ds-adjust", toggle: true }, () => void chrome.runtime.lastError);
  }
});

// v1.2 までは設定を storage.sync に置いていた（1項目 8KB の上限で、選んだ所やプリセットが多いと保存できない）。
// 一度だけ storage.local へ写す。
async function migrateFromSync() {
  const { migratedFromSync } = await chrome.storage.local.get({ migratedFromSync: false });
  if (migratedFromSync) return;
  const old = await chrome.storage.sync.get(DS_DEFAULTS);
  await chrome.storage.local.set({ ...old, migratedFromSync: true });
}

chrome.runtime.onInstalled.addListener(async () => { await migrateFromSync(); applyAll(); applyCssAll(); updateBadge(); });
chrome.runtime.onStartup.addListener(() => { applyAll(); updateBadge(); });
