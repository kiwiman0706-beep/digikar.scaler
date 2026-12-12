# DigikarScaler — Claude Code 作業ガイド

M3デジカル（https://digikar.jp/）の文字を大きく・太く・くっきり表示する Chrome 拡張（MV3）。
主な利用者は院長の父親（目が悪い）。40インチ / 1760×990 / Windows表示倍率100%、ブラウザ内の表示領域は約1760×857。
Theta Hatch シリーズには**合わせない**（単体の拡張として扱う）。

## 絶対に守ること（電子カルテなので）
1. **誤動作させない／ふだんは HTML に触らない**（v1.3.0〜）：見た目は background.js が `chrome.scripting.insertCSS` でブラウザ側から当てる。
   ページに `<style>` 要素も入れない。ほかに変えるのはブラウザ倍率（chrome.tabs.setZoom）だけ。
   DOM の要素・属性・値・イベントには触れない（React管理のDOMを書き換えない）。MutationObserver で中身をいじるのも禁止。
   例外は画面調整モード（adjust.js）を**明示的に開いている間だけ**：`<html>` 直下に `<digikar-scaler-adjust>` 1個（closed Shadow DOM）を置き、
   マウスはオーバーレイで、キーは window の capture で受け止めてデジカルに届かせない。フォーカスも動かさない（mousedown を preventDefault）。
   閉じたら要素もリスナーも全部消す。※ document/window の capture リスナーには、オーバーレイ上のクリックが「外側クリック」として見える（メニューが閉じる程度）。
4. **患者情報を保存しない**：設定（chrome.storage.local）に入れるのはセレクタ・倍率・部位名だけ。
   部位名に使ってよいのは表の列見出し（th）などUIの文字だけで、td の中身など画面の文字は使わない。
2. **いつでもOFFにできる**：ポップアップの大きなON/OFFボタン、Alt+Shift+0。OFFにしたら style を消し、拡張が変えた倍率だけ100%に戻す。
3. **既定はOFF**（`DS_DEFAULTS.enabled = false`）。CBCMで他の端末にも配るので、使う端末だけONにする。
   一度もONにしていない端末では、倍率にも一切触れない（`storage.local.zoomTouched` で管理）。

## 構成
```
src/             拡張本体（CRXに入るのはここだけ）
  manifest.json
  defaults.js    既定値と部位の定義 DS_PARTS（拡張とデモで共用）
  styles.js      DS_buildCss(settings) → CSS文字列（background とデモで共用）★見た目の調整はここ。部位ごとの大きさは CSS zoom
  adjust.js      画面調整モード DS_Adjust.open(document, api)（拡張とデモで共用、chrome.* を使わない）。自動で見つけた枠＋＜%＞の札
  content.js     DOM には触らない。読み込み開始を background に知らせる（ds-ready）＋調整モードの受け口
                 （調整中の変更は ds-live で background にすぐ当ててもらい、保存は300ms後にまとめて）
  background.js  CSS の insertCSS/removeCSS（フレームごとに当てている CSS を storage.session に記録）、倍率、ショートカット、バッジ
  popup.*        設定UI（父親が使うので大きく・単純に）。調整モードを開くボタン、大きさを変えた所の一覧、プリセット5枠
  options.*      設定の書き出し・読み込み（JSON。ポップアップの「設定の書き出し・読み込み」から別タブで開く。
                 ポップアップでファイル選択を開くとポップアップごと閉じることがあるため別ページ）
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
デモの「画面で選んで調整」で、拡張と同じ adjust.js が模擬画面の中で開く。screenshots/ はデモを Playwright で撮ったもの。

## 部位ごとの大きさ（v1.2.0〜）
- 設定は chrome.storage.local（v1.3.0〜。sync は1項目8KB上限で、長いセレクタやプリセットが入らないため。初回に sync から写す）。
- `parts: { [DS_PARTS.id]: % }`（決まった部位）と `custom: [{ sel, label, scale }]`（画面で選んだ所・枠、最大40）。100% のものは持たない。
- プリセット：`preset1`〜`preset5` = `{ name, data }`（data は DS_PRESET_KEYS：zoom, bold, udFont, darkText, parts, custom）。呼び出しても ON/OFF は変えない。
- 調整モードの枠（v1.3.0〜）：開いたときに画面の見た目から区切りを探す（スクロールする欄、短いボタンが横に並んだ所＝タブ、表、
  記載欄、上の帯）。札「＜ 100% ＞」で 5%ずつ（Shift で 1%）。枠のセレクタは「同じ種類が1つだけならそれ、でなければ nth-of-type の道筋」。
  道筋のほうは、別の画面で同じ位置にある要素にも当たることがある（見た目だけ。気になったら一覧の ✕）。
  タブの判定（isTabRow）：子が4〜40個、各子は高さ14〜60・幅200以下・文字14字以下（アイコンだけの子も可、文字ありが3個以上）、高さがそろう、1〜3段。
  同じ作りの小さな候補（高さ160未満）が3つ以上あれば一覧の各行とみなして外す。表示順は 上の帯→タブ→記載欄→表→欄、最大40。
  （v1.3.0 実画面：右上のオーダータブ［セット・診察…自費＋葉アイコン］がアイコンのせいで外れ、算定の各行がタブと誤判定 → v1.3.1 で修正）
- 表の列ごとの枠（v1.3.4〜、主に受付一覧）：見出し（th）のある table は、画面ほぼ全体でも「表」の枠を残し、さらに列ごとに
  「「患者氏名」列」の枠を作る（名前は th の文字、最大20列）。セレクタは見出しの真下に**実際に見えているセル**（elementsFromPoint）から作る
  （v1.3.5〜。v1.3.4 は「見出しと同じ番目の td」にしていて、実画面で患者番号・患者氏名の列だけ効かなかった。
  本文側が th のとき、左に固定した列が別の表で重ねて描かれているときに外れるため。実画面の作りは未確認）。
  全部の札を出すと表が埋まるので、列の枠と札は「マウスがその列の上にある／札に乗っている／100%以外」のときだけ出す。
  実画面の受付一覧が table でない（div の並び・仮想スクロール）場合は列の枠は出ない → 実画面で要確認。
- タブの折り返し（v1.3.2〜、既定オフ）：タブの枠の札の「↵折返」でオン/オフ。custom の項目に `wrap: true, wrapUp: [外枠セレクタ]` を持つ。
  CSS は並びに display:flex + flex-wrap:wrap + height:auto + overflow:visible、子に flex:1 0 auto、
  外枠（タブの並びと高さがほぼ同じ祖先、最大3段）に height:auto + overflow:visible。2段になる分、下の欄が下にずれる。
  以前ユーザーが Stylus で同じことをしていた（css-ハッシュ指定なので更新で壊れる方式）。Stylus 側で使っていた固定クラス：
  `.digikar-editor.ProseMirror`（記載欄）、`.dk-table-karte-cont`（薬名・処置名）、`.dk-karte-font-mini`（単位）、`[data-variant="primary"]`（選択中タブ）。
  URL はカルテが `https://digikar.jp/karte/patients/...`。
- v1.2 の決め打ち部位（DS_PARTS の role=tab 等）は実画面のタブ・過去カルテに当たらなかった → 枠の自動検出に切り替えた。
- デジカルは要素ごとに px で文字サイズを持つので、親の font-size では効かない → `zoom` を使う（中の文字・余白ごと拡大。% 幅は親に合わせたまま）。
- 画面で選んだ所のセレクタは adjust.js が作る：ハッシュ/状態クラス（css-、数字入り、Mui-、active 等）は使わず、タグ・固定クラス・role・
  td/th の `:nth-child`（＝列）で組む。「同じ種類ぜんぶ」「（決まった部位）ぜんぶ」「この1か所だけ（nth-of-type の道筋）」から選ぶ。
  デジカルが変わって当たらなくなっても効かなくなるだけ。
- 注意：仮想スクロールの一覧などに zoom をかけると表示が崩れる可能性あり（実画面で要確認）。崩れたら一覧の ✕ か「標準に戻す」。

## 設定ファイル（v1.3.3〜）
- 形式：`{ app: "DigikarScaler", format: 1, exportedAt, settings: {zoom,bold,udFont,darkText,parts,custom}, presets: {preset1..5: {name,data}} }`。
  enabled（ON/OFF）は端末ごとなので入れない・読み込まない。ファイル名は ASCII（日本語名だと download 属性が効かなかった）。
- 読み込みは他所から来るものとして options.js の clean() で整える：知っている項目だけ、数値は範囲内に丸め、セレクタは DS_safeSel を通ったものだけ。

## 父の端末の設定（実画面で作ったもの）
- `settings/father-20261212.json`（2026-12-12 23:41 書き出しの版で上書き）。ユーザーが父の環境向けに作った設定。
  画面全体 100%、太字・UDフォント・黒文字 オン。カルテ：記載欄 140%、左右のタブ 160%、左の欄 140/120%、右の欄 140%。
  受付一覧：患者氏名・年齢 140%、受付メモ 140%、患者メモ・前回受付日・予約・時間 120%、保険・診療科・デジスマ診療科・医師 80%。
  プリセット2 が今の設定と同じ（カルテ＋受付一覧の18か所）。プリセット1「Tsune」は受付の列を足す前に保存した古い版（9か所）。
  カルテと受付一覧の設定は同じ custom に入り、同じプリセットに保存される（画面ごとに分けてはいない）。
  「左の欄3/4」「左のタブ」「右の欄」「右の欄2」は body からの nth-of-type の道筋なので、デジカルの画面構成が変わると効かなくなりやすい
  → 効かなくなったら調整モードで作り直し、書き出し直してここを更新する。端末を入れ替えたときは options.html でこのファイルを読み込む。
  中身はセレクタ・倍率・UIの文字だけ（患者情報なし）。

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
- 拡張機能ID: `nlalgpkjljgihihgkejkjfcghcgiaiim`
- 更新URL: `https://raw.githubusercontent.com/kiwiman0706-beep/digikar.scaler/main/dist/update.xml`
  （raw から配るにはリポジトリを public にする必要あり）
- 署名鍵: Google ドライブ「拡張機能の署名鍵」/ `DigikarScaler.pem`（リポジトリには入れない。.gitignore 済み）
- 更新手順：manifest の version を上げる → `tools/build.sh <pem>` → dist/ をコミットして main に push

## 次にやること（ロードマップ）
- [x] **部位ごとの大きさ調整**（v1.2.0、ポップアップの ＋－）
- [x] **WYSIWYG 調整モード**（v1.2.0、ポップアップのボタン or Alt+Shift+9）
- [x] 枠＋＜%＞の札でその場調整、プリセット、ふだん HTML に触らない（insertCSS）（v1.3.0）
- [ ] 実画面で枠の見つかり方を確認（タブ・過去カルテ・算定などに枠が出るか、余計な枠が多すぎないか）。zoom で崩れる所がないか
- [ ] 実画面スナップショット（demo/snapshots/）を取って、模擬画面との差を埋める
- [x] 設定の書き出し／読み込み（v1.3.3、options.html）

## 現在の状況
> 作業の前後にここを更新すること
- 2026-12-09 v1.1.0：既定OFF＋マスタースイッチ、Alt+Shift+0、OFF時の倍率復帰、DOM改変（グレー文字の個別着色）を廃止して style 1個だけに。
  CSS生成を styles.js に分離。demo/ と tools/snapshot.js を追加。
- 未完：GitHub リポジトリへの初回 push、署名鍵のドライブ保存（ユーザー側で実施）。
- 2026-12-09 v1.2.0：部位ごとの大きさ（DS_PARTS、ポップアップで ＋－）と画面調整モード（adjust.js、Alt+Shift+9）を追加。デモで動作確認済み、実画面は未確認。
  作業ブランチ ccr-65d28f6e-6ynuzb。
- 2026-12-09 旧鍵（ID lhnnk…）がドライブに無く失われていたため、CBCM 登録前に鍵を作り直した → 新ID nlalgpkjljgihihgkejkjfcghcgiaiim。
  v1.2.0 の CRX をこの鍵でビルド済み。新しい鍵はドライブ「拡張機能の署名鍵」に保存済み。main に反映済み（CBCM 登録はユーザー側で実施）。
- 2026-12-10 v1.3.0：調整モードに自動検出の枠＋「＜100%＞」札、プリセット5枠、CSS を insertCSS に変更（ふだんは HTML に触らない）、
  設定を storage.local へ移行。拡張として読み込んだ Chromium（https://demo.digikar.jp/ に模擬画面を当てる）で、
  ON/OFF・再読み込み・札の ＞・保存・閉じたら跡なし・プリセット保存/呼び出しを確認。実画面は未確認。2026-12-10 CRX をビルドして main に反映（CBCM で配信開始）。
- 2026-12-10 v1.3.1：実画面で、右上のオーダータブに枠が出ない・算定の各行がタブ扱いになる問題を修正（模擬画面に同じ形のタブを追加して確認）。
  （main には出さず v1.3.2 にまとめた）
- 2026-12-10 v1.3.2：タブの折り返し（「↵折返」、既定オフ）。模擬画面の左タブを実物どおり1段固定・はみ出しは切れる形にして確認。CRX ビルド・main 反映。
- 2026-12-10 v1.3.3：設定の書き出し・読み込み（options.html）。拡張として読み込んだ Chromium で、書き出し→消去→読み込みで元通り、
  壊れたファイル・不正なセレクタを弾くことを確認。CRX ビルド済み・作業ブランチに push。main への反映はユーザーの了承待ち。
- 2026-12-10 v1.3.4：受付一覧の表に列ごとの枠（マウスを置いた列だけ札が出る）。模擬受付画面で「患者氏名」列だけ 120% になることを確認。
  v1.3.3 と合わせて main 反映待ち（CRX は未ビルド。了承後に鍵で 1.3.4 をビルド）。
- 2026-12-10 v1.3.5：実画面で「患者氏名」「患者番号」列だけ大きさが変わらなかった → 列のセルを見出しの真下に見えているセルから取るように修正。
  本文が th の列・別の表で重ねた固定列のテストページで確認（ページは消した）。実画面で再確認待ち。
  2026-12-10 v1.3.5 の CRX をビルドして main に反映（v1.3.3〜1.3.5 をまとめて CBCM 配信）。
