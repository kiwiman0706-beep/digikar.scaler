# DigikarScaler — Claude Code 作業ガイド

M3デジカル（https://digikar.jp/）の文字を大きく・太く・くっきり表示する Chrome 拡張（MV3）。
主な利用者は院長の父親（目が悪い）。40インチ / 1760×990 / Windows表示倍率100%、ブラウザ内の表示領域は約1760×857。
Theta Hatch シリーズには**合わせない**（単体の拡張として扱う）。

## 絶対に守ること（電子カルテなので）
1. **誤動作させない**：ページに触るのは `<style id="digikar-scaler-style">` 1個と、ブラウザ倍率（chrome.tabs.setZoom）だけ。
   DOM の要素・属性・値・イベントには触れない（React管理のDOMを書き換えない）。MutationObserver で中身をいじるのも禁止。
2. **いつでもOFFにできる**：ポップアップの大きなON/OFFボタン、Alt+Shift+0。OFFにしたら style を消し、拡張が変えた倍率だけ100%に戻す。
3. **既定はOFF**（`DS_DEFAULTS.enabled = false`）。CBCMで他の端末にも配るので、使う端末だけONにする。
   一度もONにしていない端末では、倍率にも一切触れない（`storage.local.zoomTouched` で管理）。

## 構成
```
src/             拡張本体（CRXに入るのはここだけ）
  manifest.json
  defaults.js    既定値（拡張とデモで共用）
  styles.js      DS_buildCss(settings) → CSS文字列（拡張とデモで共用）★見た目の調整はここ
  content.js     style要素を1個入れる/消すだけ
  background.js  digikarタブの倍率管理、ショートカット、バッジ
  popup.*        設定UI（父親が使うので大きく・単純に）
demo/            匿名化デモ（架空データ）
  index.html     テストベンチ：拡張と同じ defaults.js / styles.js を読み、ブラウザ倍率込みで 1760×857 を再現
  reception.html, karte.html, digikar-mock.css   手作りの模擬画面（実物の構造・値に寄せてある）
  snapshots/     実画面を tools/snapshot.js で匿名化保存したもの（コミット前に必ず目視確認）
tools/
  build.sh       CRX と dist/update.xml を作る（要 npm i -g crx3、署名鍵のパスを渡す）
  snapshot.js    実画面の匿名化スナップショット（DevToolsのConsoleに貼る）
dist/            CBCM配信物（DigikarScaler.crx, update.xml）
```
デモは `python3 -m http.server` をリポジトリ直下で立てて `http://localhost:8000/demo/` を開く（file:// だと iframe の中身に触れないため）。

## デジカルの技術メモ
- React SPA。クラス名は Emotion の `css-xxxxxx`（ハッシュ。アップデートで変わる）→ **クラス名で狙い撃ちしない**。
  部位を狙うなら、構造（role、table、contenteditable、意味のある固定クラス例 `patient-visit-breakdown__detail`）や
  文字サイズ帯で狙う。壊れても「効かなくなるだけ」で済む書き方にする。
- 実測の文字サイズ帯：14px（大半）、12.012px、13.006px、16.002px、10.01px（ふりがな等）。html=14px。
- フォント指定はヒラギノ→メイリオ…。Windows では実質メイリオ。BIZ UDPゴシックは Windows 10 以降に標準搭載。
- アイコンは SVG（フォントアイコンではない）→ font-family の上書きで壊れない。
- body は `min-width:1024px`。1760幅なら 171% を超えると横スクロール。
- iframe は無し。カルテ記載欄は contenteditable。

## 配布（CBCM）
- 拡張機能ID: `lhnnkolclichgcdjgahiipbdcnpckhlf`
- 更新URL: `https://raw.githubusercontent.com/kiwiman0706-beep/digikar.scaler/main/dist/update.xml`
  （raw から配るにはリポジトリを public にする必要あり）
- 署名鍵: Google ドライブ「拡張機能の署名鍵」/ `DigikarScaler.pem`（リポジトリには入れない。.gitignore 済み）
- 更新手順：manifest の version を上げる → `tools/build.sh <pem>` → dist/ をコミットして main に push

## 次にやること（ロードマップ）
- [ ] **部位ごとの大きさ調整**：ヘッダー／受付一覧／カルテ記載欄／履歴／算定欄…をそれぞれ ＋－ で調整
- [ ] **WYSIWYG 調整モード**：画面上で部位をクリック → その場で ＋－ → リアルタイム反映（父親でも使える大きなUI）
      ・調整モード中もデジカルの操作を邪魔しない／誤クリックで患者操作が走らないこと（オーバーレイで入力を受け止める等）
      ・調整UIは Shadow DOM に閉じ込め、デジカルのCSSと干渉させない
      ・調整モードは明示的に開いたときだけ。閉じたら跡を残さない
- [ ] 実画面スナップショット（demo/snapshots/）を取って、模擬画面との差を埋める
- [ ] 設定の書き出し／読み込み（端末ごとに微調整したものを移せるように）

## 現在の状況
> 作業の前後にここを更新すること
- 2026-12-09 v1.1.0：既定OFF＋マスタースイッチ、Alt+Shift+0、OFF時の倍率復帰、DOM改変（グレー文字の個別着色）を廃止して style 1個だけに。
  CSS生成を styles.js に分離。demo/ と tools/snapshot.js を追加。
- 未完：GitHub リポジトリへの初回 push、署名鍵のドライブ保存（ユーザー側で実施）。
