// 既定値。CBCM で全端末に配るので enabled は必ず false（使う端末だけポップアップでON）。
// 40インチ・1760x990・100% の想定では zoom 130% が目安。
// デジカルの body は min-width:1024px → 1760/1024 ≒ 171% を超えると横スクロール。
const DS_DEFAULTS = {
  enabled: false, // マスタースイッチ。false の間は何も変更しない
  zoom: 130,      // ページ倍率（%）
  bold: true,     // 太字
  udFont: true,   // 書体を変える（font が空なら BIZ UDPゴシック＝Windows標準のUDフォント）
  font: "",       // ポップアップで選んだ書体（パソコンに入っているもの。v1.3.7〜）
  darkText: true, // 本文の基本色を黒に
  parts: {},      // 部位ごとの倍率 { [DS_PARTS.id]: % }。100 のものは持たない
  custom: []      // 画面で選んだ所 [{ sel, label, scale }]。sel は CSS セレクタ。画面の文字（患者情報）は保存しない
};

// 部位の定義。Emotion のハッシュクラス（css-xxxx）は使わず、構造（タグ・role・属性・固定クラス）で狙う。
// デジカルの構造が変わって当たらなくなっても「効かなくなるだけ」で済む。
const DS_PARTS = [
  { id: "table",     label: "表（受付一覧など）", sel: 'table, [role="grid"], [role="table"], [role="treegrid"]' },
  { id: "th",        label: "表の見出し",         sel: 'th, [role="columnheader"]' },
  { id: "editor",    label: "カルテ記載欄",       sel: '[contenteditable="true"], [contenteditable=""], textarea' },
  { id: "input",     label: "入力欄・検索欄",     sel: 'input:not([type="checkbox"]):not([type="radio"]):not([type="hidden"]), select' },
  { id: "button",    label: "ボタン",             sel: 'button, [role="button"]' },
  { id: "tab",       label: "タブ",               sel: '[role="tab"], [role="tablist"]' },
  { id: "dialog",    label: "小窓（ダイアログ）", sel: '[role="dialog"], [role="alertdialog"]' },
  { id: "breakdown", label: "算定の明細",         sel: '.patient-visit-breakdown__detail' }
];

// プリセット：storage.local の preset1〜preset5 に { name, data } で保存（data は DS_PRESET_KEYS の分だけ）
const DS_PRESET_SLOTS = 5;
const DS_PRESET_KEYS = ["zoom", "bold", "udFont", "font", "darkText", "parts", "custom"];

// 書体名を CSS の "…" に入れてよいか（引用符・区切り文字を含まない）
function DS_safeFont(f) {
  return typeof f === "string" && f.length > 0 && f.length <= 100 && !/["'\\;{}<>@\n\r]/.test(f);
}

const DS_SCALE = { STEP: 5, MIN: 50, MAX: 250, MAX_CUSTOM: 60 };

// 画面の区別（v1.3.6〜）：URL のパスの最初の区切り（カルテは /karte/patients/... → "karte"）。
// 調整モードで変えた所（custom）には、変えた画面を pg として持たせ、その画面にだけ CSS を当てる。
// （受付一覧の「6番目の列」がカルテ画面の表の6番目の列にも当たり、カルテ側で戻すと受付の設定まで消えていたため）
// pg の無い古い項目はどの画面にも当たる（調整モードで触ると、その画面のものになる）。
function DS_pageKey(url) {
  try { return (new URL(url).pathname.split("/")[1] || "top").slice(0, 40); } catch (e) { return ""; }
}
function DS_pageName(pg) {
  if (!pg) return "";
  if (pg === "karte") return "カルテ";
  if (/recep|uketsuke|accept/i.test(pg)) return "受付";
  if (pg === "top") return "最初の画面";
  return pg;
}
