// 文字の見た目だけを変える（大きさはブラウザ倍率で background.js が担当）
(() => {
  const ID = "digikar-scaler-style";
  const DEF = { bold: true, udFont: true, darkText: true };

  function css(s) {
    let out = "";
    if (s.udFont) {
      out += `
html, body, body *:not(svg):not(svg *) {
  font-family: "BIZ UDPGothic", "BIZ UDPゴシック", "Meiryo", "メイリオ",
               "Hiragino Kaku Gothic ProN", sans-serif !important;
}`;
    }
    if (s.bold) {
      out += `
body *:not(svg):not(svg *) { font-weight: 700 !important; }
input, textarea, select, button { font-weight: 700 !important; }`;
    }
    if (s.darkText) {
      // 薄いグレー文字（説明文・ラベル等）を濃く。色付き（赤・青など）の文字はそのまま。
      out += `
body { color: #000 !important; }
input::placeholder, textarea::placeholder { color: #555 !important; opacity: 1 !important; }`;
    }
    out += `
body { -webkit-font-smoothing: antialiased; text-rendering: optimizeLegibility; }`;
    return out;
  }

  function apply(s) {
    let el = document.getElementById(ID);
    if (!el) {
      el = document.createElement("style");
      el.id = ID;
      (document.head || document.documentElement).appendChild(el);
    }
    el.textContent = css(s);
    if (s.darkText) darkenGreys();
  }

  // グレー（彩度が低く明るい）文字だけ黒寄りにする
  function isGrey(rgb) {
    const m = rgb.match(/\d+(\.\d+)?/g);
    if (!m) return false;
    const [r, g, b] = m.map(Number);
    const max = Math.max(r, g, b), min = Math.min(r, g, b);
    return max - min < 24 && max > 60 && max < 200;
  }
  const MARK = "data-ds-dark";
  function darkenIn(root) {
    const els = root.querySelectorAll ? root.querySelectorAll(`body *:not([${MARK}])`) : [];
    for (const e of els) {
      if (e.closest("svg")) continue;
      e.setAttribute(MARK, "");
      if (isGrey(getComputedStyle(e).color)) e.style.setProperty("color", "#222", "important");
    }
  }
  let obs, timer;
  function darkenGreys() {
    if (!document.body) { document.addEventListener("DOMContentLoaded", darkenGreys, { once: true }); return; }
    darkenIn(document);
    if (obs) return;
    obs = new MutationObserver(() => {
      clearTimeout(timer);
      timer = setTimeout(() => current.darkText && darkenIn(document), 150);
    });
    obs.observe(document.body, { childList: true, subtree: true });
  }

  let current = DEF;
  chrome.storage.sync.get(DEF, (s) => { current = s; apply(s); });
  chrome.storage.onChanged.addListener(() => {
    chrome.storage.sync.get(DEF, (s) => {
      if (current.darkText && !s.darkText) location.reload(); // 個別に付けた色を戻す
      current = s; apply(s);
    });
  });
})();
