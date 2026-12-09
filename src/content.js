// 見た目だけを変える。安全のための約束：
//  - ページに触るのは <style id="digikar-scaler-style"> 1個だけ（DOM の属性・値・イベントには触れない）
//  - enabled=false なら style 要素ごと消す
//  - 大きさ（画面全体）はブラウザ倍率で background.js が担当。部位ごとの大きさは styles.js の zoom
//  - 画面調整モード（adjust.js）は、ポップアップかショートカットで明示的に開いたときだけ
(() => {
  const ID = "digikar-scaler-style";
  let s = { ...DS_DEFAULTS };
  let pending = null, timer = 0;

  function apply() {
    const old = document.getElementById(ID);
    if (!s.enabled) {
      if (old) old.remove();
      if (DS_Adjust.isOpen()) DS_Adjust.close();
      return;
    }
    const el = old || document.createElement("style");
    el.id = ID;
    el.textContent = DS_buildCss(s);
    if (!old) (document.head || document.documentElement).appendChild(el);
  }

  // 保存待ちの間は、古い保存値で上書きして表示が戻らないように読み込まない
  const load = () => { if (!timer) chrome.storage.sync.get(DS_DEFAULTS, (v) => { s = v; apply(); }); };
  load();
  chrome.storage.onChanged.addListener(load);

  // 調整モードからの変更：すぐ画面に反映し、保存は少し待ってまとめる（storage.sync の書き込み回数制限のため）
  const api = {
    get: () => s,
    set(patch) {
      s = { ...s, ...patch };
      apply();
      pending = { ...pending, ...patch };
      clearTimeout(timer);
      const t = timer = setTimeout(() => {
        const p = pending; pending = null;
        chrome.storage.sync.set(p, () => { if (timer === t) timer = 0; });
      }, 300);
    }
  };

  if (window === window.top) {
    chrome.runtime.onMessage.addListener((m, _sender, reply) => {
      if (!m || m.type !== "ds-adjust") return;
      if (m.toggle && DS_Adjust.isOpen()) DS_Adjust.close();
      else {
        if (!s.enabled) api.set({ enabled: true });
        DS_Adjust.open(document, api);
      }
      reply({ ok: true });
    });
  }
})();
