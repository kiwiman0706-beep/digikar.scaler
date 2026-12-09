// 実物のデジカル画面を「匿名化した静的HTML」として保存するスクリプト。
// 使い方：デジカルの画面で F12 → Console に全文を貼って Enter → digikar-snapshot-*.html がダウンロードされる。
// 保存先は demo/snapshots/ に入れてコミット（中身を目で確認してから）。
//
// 安全のため：
//  - ライブのページには一切書き込まない（cloneNode した複製だけを加工）
//  - 文字はすべて「同じ字種・同じ文字数」のダミーに置換（UIラベル許可リストのみ残す）
//  - 数字もすべて置換（日付・患者番号・年齢など）
//  - input/textarea の値、title/alt/aria-label/placeholder/href/src/data-* を除去
//  - 画像・canvas・iframe はグレーの箱に置換、script は削除
(() => {
  const KEEP = new Set(("受付 予約 時間 ステータス 患者番号 患者氏名 年齢 保険 診療科 担当医 最終来院日 メモ 処方 付箋 番号 " +
    "予約済 受付済 診察中 会計待 会計済 患者情報 保険等 問診 バイタル 検査結果 PHR 診療履歴 投薬履歴 ファイル サマリー " +
    "傷病名 定期 主訴・所見 注射 全て 処置 検査 画像 文書 オン資等 キーワードでカルテを検索 連携 保存 印刷 閉じる 戻る " +
    "キャンセル OK 次へ 前へ 検索 新規 編集 削除 追加 一覧 設定 ヘルプ 男 女").split(" "));

  const KANJI = "山川田中木本林森石井上下大小高村松竹";
  const h = (c) => c.charCodeAt(0);
  function fake(str) {
    let out = "";
    for (const ch of str) {
      const c = h(ch);
      if (/\s/.test(ch)) out += ch;
      else if (c >= 0x30 && c <= 0x39) out += String((c * 7 + out.length) % 10);           // 数字
      else if (c >= 0xff10 && c <= 0xff19) out += "０";                                    // 全角数字
      else if (c >= 0x3041 && c <= 0x3096) out += "あいうえおかきくけこ"[c % 10];          // ひらがな
      else if (c >= 0x30a1 && c <= 0x30fa) out += "アイウエオカキクケコ"[c % 10];          // カタカナ
      else if (c >= 0xff66 && c <= 0xff9d) out += "ｱ";                                     // 半角カナ
      else if (c >= 0x4e00 && c <= 0x9fff) out += KANJI[c % KANJI.length];                 // 漢字
      else if (/[A-Za-z]/.test(ch)) out += ch === ch.toUpperCase() ? "X" : "x";
      else if (c >= 0xff21 && c <= 0xff5a) out += "Ｘ";
      else out += ch;                                                                       // 記号は残す（/ : ・ ( ) など）
    }
    return out;
  }

  const root = document.documentElement.cloneNode(true);
  root.querySelectorAll("script, noscript, link[rel=preload], link[rel=modulepreload]").forEach((e) => e.remove());

  // 置換対象の要素
  root.querySelectorAll("img, canvas, iframe, video, object, embed").forEach((e) => {
    const r = e.getAttribute("width"), hgt = e.getAttribute("height");
    const box = document.createElement("div");
    box.style.cssText = `display:inline-block;background:#ccc;width:${r || 40}px;height:${hgt || 40}px`;
    e.replaceWith(box);
  });

  // 属性
  const DROP = ["title", "alt", "aria-label", "aria-description", "placeholder", "value", "href", "src", "srcset", "action", "download"];
  root.querySelectorAll("*").forEach((e) => {
    for (const a of [...e.attributes]) {
      if (a.name.startsWith("data-") || a.name.startsWith("on") || DROP.includes(a.name)) {
        if (a.name === "placeholder") e.setAttribute("placeholder", fake(a.value));
        else e.removeAttribute(a.name);
      }
    }
    if (e.tagName === "TEXTAREA") e.textContent = fake(e.textContent);
    if (e.tagName === "INPUT") e.removeAttribute("checked");
  });
  root.querySelectorAll("title").forEach((t) => (t.textContent = "デジカル（匿名化スナップショット）"));

  // テキスト
  const tw = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const texts = []; while (tw.nextNode()) texts.push(tw.currentNode);
  for (const t of texts) {
    if (t.parentNode && t.parentNode.nodeName === "STYLE") continue;
    const v = t.nodeValue, k = v.trim();
    if (!k || KEEP.has(k)) continue;
    t.nodeValue = fake(v);
  }

  // CSS：CSSOM（Emotion が insertRule で入れたもの）を文字列化して埋め込む
  root.querySelectorAll("style, link[rel=stylesheet]").forEach((e) => e.remove());
  let css = "";
  for (const sh of document.styleSheets) {
    try { css += [...sh.cssRules].map((r) => r.cssText).join("\n") + "\n"; }
    catch (e) { if (sh.href) css += `@import url("${sh.href}");\n`; }
  }
  css = css.replace(/url\((['"]?)(?!data:)[^)]*\1\)/g, "none"); // 外部画像は読まない
  const st = document.createElement("style"); st.textContent = css;
  root.querySelector("head").appendChild(st);
  const meta = document.createElement("meta"); meta.setAttribute("charset", "utf-8");
  root.querySelector("head").prepend(meta);

  const kind = location.pathname.split("/")[1] || "page";
  const html = "<!DOCTYPE html>\n<!-- 匿名化スナップショット：実データは含まない想定。コミット前に目視確認すること -->\n" + root.outerHTML;
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([html], { type: "text/html" }));
  a.download = `digikar-snapshot-${kind}.html`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  console.log("saved", a.download, Math.round(html.length / 1024) + "KB");
})();
