// 既定値。CBCM で全端末に配るので enabled は必ず false（使う端末だけポップアップでON）。
// 40インチ・1760x990・100% の想定では zoom 130% が目安。
// デジカルの body は min-width:1024px → 1760/1024 ≒ 171% を超えると横スクロール。
const DS_DEFAULTS = {
  enabled: false, // マスタースイッチ。false の間は何も変更しない
  zoom: 130,      // ページ倍率（%）
  bold: true,     // 太字
  udFont: true,   // BIZ UDPゴシック（Windows標準のUDフォント）
  darkText: true  // 本文の基本色を黒に
};
