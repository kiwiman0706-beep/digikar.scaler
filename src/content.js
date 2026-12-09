// 見た目だけを変える。安全のための約束：
//  - ページに触るのは <style id="digikar-scaler-style"> 1個だけ（DOM の属性・値・イベントには触れない）
//  - enabled=false なら style 要素ごと消す
//  - 大きさはブラウザ倍率で background.js が担当
(() => {
  const ID = "digikar-scaler-style";
  const DEF = { enabled: false, bold: true, udFont: true, darkText: true };

  function apply(s) {
    const old = document.getElementById(ID);
    if (!s.enabled) { if (old) old.remove(); return; }
    const el = old || document.createElement("style");
    el.id = ID;
    el.textContent = DS_buildCss(s);
    if (!old) (document.head || document.documentElement).appendChild(el);
  }

  const load = () => chrome.storage.sync.get(DEF, apply);
  load();
  chrome.storage.onChanged.addListener(load);
})();
