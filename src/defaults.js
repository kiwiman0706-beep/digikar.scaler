// 既定値（40インチ・1760x990・100% を想定）
// デジカルの body は min-width:1024px なので、1760/1024 ≒ 171% を超えると横スクロールが出る。
// 130% で実効幅 ≒1350px：文字はひと回り大きく、表示量の減りは控えめ。
const DS_DEFAULTS = {
  zoom: 130,      // ページ倍率（%）
  bold: true,     // 太字
  udFont: true,   // BIZ UDPゴシック（Windows標準のUDフォント）に置き換え
  darkText: true  // 薄いグレーの文字を濃くする
};
