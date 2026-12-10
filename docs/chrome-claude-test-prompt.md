# Claude in Chrome に実画面テストをさせるプロンプト

## 人がやっておくこと（Claude in Chrome を動かす前）
1. Chrome で `chrome://extensions` を開き、DigikarScaler が **1.3.5** 以上になっているか確認（古ければ「更新」ボタン）。
2. デジカルを開いて **F5 で一度再読み込み**。
3. 拡張機能のポップアップで **ON** にしておく（Claude in Chrome はポップアップやショートカットを押せないことがあるため）。
4. できれば **テスト用の患者**（架空の患者）のカルテを開いておく。
5. **表示幅を父の画面にそろえる**：Claude in Chrome は右にサイドパネルを開くので、その分デジカルの表示幅が狭くなり、
   レイアウトが父の画面（ブラウザ内 約1760×857）と変わってしまう。
   - 横幅に余裕のあるモニター（2300px 以上が目安）で、Chrome のウィンドウを横に広げ、
     サイドパネルを開いた状態でデジカルの表示部分が 1760px になるようにする。
   - 測り方：デジカルのタブで F12 → Console に `[innerWidth*devicePixelRatio, innerHeight*devicePixelRatio]` →
     `[1760, 857]` に近ければよい（拡張の倍率込みで実際の画素数が出る）。Windows の表示倍率が 100% でない場合はその分ずれる。
   - そろえられないときは、そのままテストしてよい（レポートに幅が残るので、幅のせいの崩れかどうか後で判断できる）。

## プロンプト（ここから下をそのまま貼る）

````
あなたには、Chrome 拡張「DigikarScaler」（電子カルテ M3デジカルの文字を大きくする拡張、v1.3.0）を、
実際のデジカル画面でテストしてもらいます。結果は GitHub にレポートとして commit してください。

■ 絶対に守ること（電子カルテなので）
- デジカルの操作は「見る」だけ。カルテへの入力、保存、会計、予約・受付の変更、印刷、患者の新規作成・削除など、
  データが変わる操作は一切しない。迷ったら押さない。
- 押してよいのは：画面のスクロール、カルテ内の表示切り替えタブ（診療履歴・投薬履歴など、見るだけのもの）、
  受付一覧とカルテ画面の行き来（開くだけ）、そして拡張の調整モード（下記）の中のボタンだけ。
- 患者情報を書き残さない：レポートや commit に、氏名・ふりがな・患者番号・生年月日・年齢・住所・保険番号・
  カルテ本文・病名・処方などを一切書かない。スクリーンショットも commit しない。
  「左の一覧に枠が出た」のような、画面の部位と結果だけを書く。

■ テスト手順
0. まず JavaScript で `JSON.stringify({w: innerWidth*devicePixelRatio, h: innerHeight*devicePixelRatio, css: [innerWidth, innerHeight], dpr: devicePixelRatio})`
   を実行し、結果をレポートの最初に書く。目標は w≒1760, h≒857（父の画面）。w が 1700 未満なら、
   レポートに「表示幅が狭い（サイドパネルのため）」と明記し、崩れの項目では「幅のせいかもしれない」と書き添える。
   ウィンドウの大きさは自分で変えようとしない。
1. 今開いているデジカルのタブで、拡張が ON になっていることを確認（文字が太字・黒っぽくなっている）。
   ページの HTML に拡張の <style id="digikar-scaler-style"> が「無い」ことを JavaScript で確認：
   `!!document.getElementById("digikar-scaler-style")` → false が正しい。
2. 調整モードを開く：キーボードで Alt+Shift+9。開かなければ、ここで止めて「調整モードが開けない」と私に伝える
   （人がポップアップの「画面で選んで大きさを調整」を押す）。
   開くと、画面の右か左に「大きさ調整」パネル、画面の区切りに薄い青い枠と「左の欄 ＜ 100% ＞」のような札が出る。
3. 次のことを確認して記録する：
   a. どの部位に枠が出たか（札の名前と、だいたいの場所。例：「左の欄＝過去カルテの一覧」）。
   b. タブ（患者情報・診療履歴など）、過去カルテ（診療履歴）、カルテ記載欄、処方、算定（右端）、受付一覧の表、
      上の帯（ヘッダー）のそれぞれに枠が出たか。出なかったものを特に書く。
   c. 枠が多すぎて邪魔な所、関係ない小さな所に枠が出ていないか。
   d. いくつかの札の「＞」を2〜3回押して、その部位が実際に大きくなるか。大きくしたときに表示が崩れるか
      （文字が重なる、切れる、横スクロールが出る、一覧が空白になる等）。確認したら「＜」で 100% に戻す。
   e. 札の無い所を1か所クリックして、パネルで「同じ種類ぜんぶ」の ＋ を押すと大きくなるか。確認後「この部分を元に戻す」。
   f. Esc で調整モードを閉じたあと、`document.querySelector("digikar-scaler-adjust")` が null になるか。
4. 受付一覧の画面でも、2〜3 を同じように行う（受付一覧を開くだけ。状態は変えない）。
   受付一覧では、表の各列の上にマウスを置くと「「患者氏名」列 ＜100%＞」のような列ごとの札が出るはず。出るか、どの列に出るかを記録する
   （列の名前は見出しの文字。患者の名前などはレポートに書かない）。出ない場合は、一覧が table でできていない可能性があるので、5 の結果を必ず貼る。
5. 各画面（カルテ・受付一覧）で、調整モードを閉じた状態のまま、次の JavaScript を実行して結果をレポートに貼る。
   画面の文字は含まず、構造（タグ・固定クラス・role）と位置・大きさだけを出す。読み取りだけでページは変えない。

```js
(() => {
  const vw = innerWidth, vh = innerHeight, out = [];
  const tok = (el) => {
    let t = el.localName;
    const c = [...el.classList].filter((c) => !/^(css|jss|sc|emotion)-/i.test(c) && !/\d/.test(c)).slice(0, 2);
    if (c.length) t += "." + c.join(".");
    const r = el.getAttribute("role"); if (r) t += `[role=${r}]`;
    if (el.getAttribute("contenteditable") === "true") t += "[contenteditable]";
    return t;
  };
  const path = (el) => { const p = []; for (let e = el; e && e !== document.body && p.length < 6; e = e.parentElement) p.unshift(tok(e)); return p.join(" > "); };
  for (const el of document.body.querySelectorAll("*")) {
    const r = el.getBoundingClientRect();
    if (r.width < 60 || r.height < 18 || r.bottom <= 0 || r.top >= vh) continue;
    const cs = getComputedStyle(el), kinds = [];
    if (/(auto|scroll)/.test(cs.overflowY + cs.overflowX) && r.height >= 80) kinds.push("scroll");
    if (el.matches('[role=tab],[role=tablist],[role=grid],[role=table],[role=dialog],table,[contenteditable=true],textarea')) kinds.push(el.getAttribute("role") || el.localName);
    const kids = [...el.children];
    if (kids.length >= 3 && r.height < 120 && kids.every((c) => { const b = c.getBoundingClientRect(); return b.height >= 14 && b.height <= 60; })) kinds.push("row?");
    if (kinds.length) out.push({ kinds: kinds.join(","), path: path(el), x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height), kids: kids.length });
  }
  return JSON.stringify({ vw, vh, n: out.length, regions: out.slice(0, 80) }, null, 1);
})()
```

■ レポートの commit
- GitHub リポジトリ kiwiman0706-beep/digikar.scaler の、ブランチ **ccr-65d28f6e-6ynuzb**（main ではない）に、
  新しいファイル `test-reports/2026-12-10-real-screen.md` を作って commit する。
  ブラウザで https://github.com/kiwiman0706-beep/digikar.scaler/new/ccr-65d28f6e-6ynuzb を開き、
  ファイル名を入れて本文を貼り、「Commit changes」→「Commit directly to the ccr-65d28f6e-6ynuzb branch」を選ぶ。
  同じ名前のファイルがあれば、末尾に -2 などを付ける。
- レポートの中身（Markdown）：
  1. 日時、Chrome のバージョン、拡張のバージョン、画面サイズ（JS の vw/vh）、拡張の「画面全体」の倍率
  2. 手順 1〜4 の結果（各項目に ✅ / ❌ / ⚠️ とひとこと）。特に「枠が出なかった部位」「崩れた部位」
  3. 手順 5 の JSON（画面ごと。コードブロックで）
  4. 気づいたこと（ボタンが押しにくい、パネルが邪魔、札が文字に重なる等）
- commit 前に、レポートに患者情報が入っていないか読み直す。入っていたら消す。
- 最後に、commit した URL を私に伝える。
````
