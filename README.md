# DigikarScaler

M3デジカル（digikar.jp）の文字を大きく・太く・くっきり表示する Chrome 拡張。
想定：40インチ / 1760×990 / Windows 表示倍率 100%。

## やっていること
- **大きさ**：digikar.jp のタブだけブラウザ倍率を固定（既定 130%、既定はOFF）。レイアウトごと拡大するので崩れにくい。
  デジカルは `min-width:1024px` なので 170% を超えると横スクロールが出る。
- **書体**：BIZ UDPゴシック（Windows 10 以降に標準搭載の UD フォント）→ メイリオの順。アイコン（SVG）は対象外。
- **太字**：すべての文字を 700。
- **薄い文字を濃く**：彩度の低いグレー文字だけ #222 に。赤・青など色付き文字はそのまま。

ツールバーのアイコンから倍率（5%刻み）と各項目を ON/OFF できる。設定は chrome.storage.sync。

## 配布（CBCM）
- 拡張機能 ID: `lhnnkolclichgcdjgahiipbdcnpckhlf`
- 更新 URL: `https://raw.githubusercontent.com/kiwiman0706-beep/digikar.scaler/main/dist/update.xml`
- 署名鍵: Google ドライブ「拡張機能の署名鍵」/ `DigikarScaler.pem`

## 更新手順
1. `src/manifest.json` の version を上げる
2. `tools/build.sh /path/to/DigikarScaler.pem`
3. `dist/` をコミットして main に push
