// ふだんはページ（デジカルの HTML）に一切触らない。
//  - 見た目の CSS は background.js が chrome.scripting.insertCSS でブラウザ側から当てる（<style> 要素も入れない）
//  - ここがするのは「読み込み始めた」の連絡と、画面調整モード（adjust.js）の受け口だけ
//  - 調整モードは、ポップアップかショートカットで明示的に開いたときだけ。閉じたら跡を残さない
(() => {
  chrome.runtime.sendMessage({ type: "ds-ready" }, () => void chrome.runtime.lastError);
  if (window !== window.top) return;

  let s = { ...DS_DEFAULTS };
  let pending = null, timer = 0;

  // 保存待ちの間は、古い保存値で上書きしない
  const load = () => {
    if (timer) return;
    chrome.storage.local.get(DS_DEFAULTS, (v) => {
      s = v;
      if (!s.enabled && DS_Adjust.isOpen()) DS_Adjust.close();
    });
  };
  load();
  chrome.storage.onChanged.addListener((_ch, area) => { if (area === "local") load(); });

  // 調整モードからの変更：すぐ background に当ててもらい、保存は少し待ってまとめる（書き込みを減らすため）
  const api = {
    get: () => s,
    set(patch) {
      s = { ...s, ...patch };
      chrome.runtime.sendMessage({ type: "ds-live", settings: s }, () => void chrome.runtime.lastError);
      pending = { ...pending, ...patch };
      clearTimeout(timer);
      const t = timer = setTimeout(() => {
        const p = pending; pending = null;
        chrome.storage.local.set(p, () => { if (timer === t) timer = 0; });
      }, 300);
    }
  };

  chrome.runtime.onMessage.addListener((m, _sender, reply) => {
    if (!m || m.type !== "ds-adjust") return;
    if (m.toggle && DS_Adjust.isOpen()) DS_Adjust.close();
    else {
      if (!s.enabled) api.set({ enabled: true });
      DS_Adjust.open(document, api);
    }
    reply({ ok: true });
  });
})();
