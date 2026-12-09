// 拡張（content.js）とデモ（demo/）で共用するCSS生成。ここを直せば両方に効く。
function DS_buildCss(s) {
  let out = "";
  if (s.udFont) out += `
html, body, body *:not(svg):not(svg *) {
font-family: "BIZ UDPGothic", "BIZ UDPゴシック", "Meiryo", "メイリオ",
             "Hiragino Kaku Gothic ProN", sans-serif !important;
}`;
  if (s.bold) out += `
body *:not(svg):not(svg *), input, textarea, select, button { font-weight: 700 !important; }`;
  if (s.darkText) out += `
body { color: #000 !important; }
input::placeholder, textarea::placeholder { color: #555 !important; opacity: 1 !important; }`;
  return out;
}


