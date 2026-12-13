// 拡張（content.js）とデモ（demo/）で共用するCSS生成。ここを直せば両方に効く。
// 部位ごとの大きさは CSS の zoom で変える（デジカルは要素ごとに px で文字サイズを持つので、
// 親の font-size を変えても子に効かない。zoom なら中の文字・余白をまとめて拡大できる）。

// 保存されたセレクタを CSS に埋め込んでよいか（ルールの外に出るような文字を含まないか）
function DS_safeSel(sel) {
  return typeof sel === "string" && sel.length > 0 && sel.length < 800 && !/[{};@]|\/\*|<\//.test(sel);
}

// pg を渡すと、その画面の項目と、画面の決まっていない古い項目だけにする（渡さなければ全部。デモ用）
function DS_buildCss(s, pg) {
  let out = "";
  if (s.udFont) out += `
html, body, body *:not(svg):not(svg *) {
font-family: ${DS_safeFont(s.font) ? `"${s.font}", ` : ""}"BIZ UDPGothic", "BIZ UDPゴシック", "Meiryo", "メイリオ",
             "Hiragino Kaku Gothic ProN", sans-serif !important;
}`;
  if (s.bold) out += `
body *:not(svg):not(svg *), input, textarea, select, button { font-weight: 700 !important; }`;
  if (s.darkText) out += `
body { color: #000 !important; }
input::placeholder, textarea::placeholder { color: #555 !important; opacity: 1 !important; }`;

  const zoom = (sel, v) => `\n${sel} { zoom: ${(v / 100).toFixed(2)} !important; }`;
  const parts = s.parts || {};
  for (const p of DS_PARTS) {
    const v = parts[p.id];
    if (v && v !== 100) out += zoom(p.sel, v);
  }
  for (const r of s.custom || []) {
    if (!DS_safeSel(r.sel)) continue;
    if (pg !== undefined && r.pg && r.pg !== pg) continue;
    if (r.scale && r.scale !== 100) out += zoom(r.sel, r.scale);
    // タブの折り返し（調整モードの「↵折返」）：横に入りきらないタブを次の段へ。外枠は高さ自動に
    if (r.wrap) {
      out += `\n${r.sel} { display: flex !important; flex-wrap: wrap !important; height: auto !important; max-height: none !important; overflow: visible !important; }`;
      out += `\n${r.sel} > * { flex: 1 0 auto !important; }`;
      for (const u of r.wrapUp || []) {
        if (DS_safeSel(u)) out += `\n${u} { height: auto !important; max-height: none !important; overflow: visible !important; }`;
      }
    }
  }
  return out;
}
