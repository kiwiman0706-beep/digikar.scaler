// 画面調整モード（WYSIWYG）：画面上で部位をクリック → その場で ＋－ → すぐ反映。
// 安全のための約束（電子カルテなので）：
//  - 明示的に開いたときだけ動く。閉じたら要素も監視も全部消して跡を残さない
//  - UI は <html> 直下の要素1個＋Shadow DOM に閉じ込める（React が管理する body 以下には入れない）
//  - 調整中はマウス・キーボードの入力をここで受け止めて、デジカルに届かせない（誤クリックで患者操作が走らない）
//    フォーカスも動かさない（カルテ記載欄の blur で保存処理などが走らないように）
//  - 保存するのはセレクタと倍率と、表の列見出しなどの部位名だけ。画面の文字（患者情報）は保存しない
// 拡張（content.js）とデモ（demo/index.html）で共用。chrome.* は使わない。
const DS_Adjust = (() => {
  const TAG = "digikar-scaler-adjust";
  const MAX_BOXES = 300;
  let st = null; // 開いている間の状態

  // ---------- セレクタ作り ----------
  // ハッシュや状態を表すクラスは使わない（アップデートや操作で変わるため）
  const unstable = (c) =>
    /^(css|jss|sc|emotion|makeStyles|e\d)-/i.test(c) || /\d/.test(c) || c.length > 40 ||
    /^(Mui-|is-|has-)/.test(c) ||
    /^(active|selected|focus|focused|hover|open|opened|disabled|checked|current|show|hide|hidden)$/i.test(c);

  function token(el) {
    let t = el.localName;
    const cls = [...el.classList].filter((c) => !unstable(c)).slice(0, 2);
    t += cls.map((c) => "." + CSS.escape(c)).join("");
    const role = el.getAttribute("role");
    const okRole = role && /^[a-z]+$/.test(role);
    if (okRole) t += `[role="${role}"]`;
    if (el.getAttribute("contenteditable") === "true") t += '[contenteditable="true"]';
    if (el.localName === "input" && /^[a-z]+$/.test(el.type)) t += `[type="${el.type}"]`;
    if (el.localName === "td" || el.localName === "th") t += `:nth-child(${el.cellIndex + 1})`;
    return { t, meaningful: cls.length > 0 || okRole };
  }

  // 「同じ種類ぜんぶ」：自分から上へ、意味のある祖先が見つかるまで（最大5段）
  function genericSel(el) {
    const doc = el.ownerDocument;
    const parts = [];
    let cur = el;
    for (let depth = 0; cur && cur !== doc.body && cur !== doc.documentElement && depth < 5; depth++) {
      const { t, meaningful } = token(cur);
      parts.unshift(t);
      if (meaningful && depth >= 1) break;
      cur = cur.parentElement;
    }
    return parts.join(" > ");
  }

  // 「この1か所だけ」：body からの道筋
  function singleSel(el) {
    const doc = el.ownerDocument;
    const parts = [];
    for (let cur = el; cur && cur !== doc.body && cur !== doc.documentElement; cur = cur.parentElement) {
      let i = 1;
      for (let p = cur.previousElementSibling; p; p = p.previousElementSibling) if (p.localName === cur.localName) i++;
      parts.unshift(`${cur.localName}:nth-of-type(${i})`);
    }
    return "body > " + parts.join(" > ");
  }

  // 表の列見出しの文字（th のときだけ。患者情報になりうる td の中身は使わない）
  function columnName(cell) {
    const table = cell.closest("table");
    if (!table) return "";
    const head = (table.tHead && table.tHead.rows[0]) || table.rows[0];
    const th = head && head.cells[cell.cellIndex];
    if (!th || th.localName !== "th") return "";
    return th.textContent.replace(/\s+/g, "").slice(0, 12);
  }

  function kindName(el) {
    if (el.closest('[contenteditable="true"],[contenteditable=""]') || el.localName === "textarea") return "記載欄";
    if (el.localName === "input" || el.localName === "select") return "入力欄";
    if (el.closest('button,[role="button"]')) return "ボタン";
    if (el.closest('[role="tab"]')) return "タブ";
    if (/^h[1-6]$/.test(el.localName)) return "見出し";
    if (el.localName === "svg" || el.localName === "img") return "アイコン";
    return "選んだ部分";
  }

  function labelFor(el, one) {
    const cell = el.closest("td, th");
    let base;
    if (cell) {
      const name = columnName(cell);
      if (cell.localName === "th") base = name ? `表の見出し「${name}」` : "表の見出し";
      else if (name) base = `表の「${name}」の列` + (el === cell ? "" : "（中の文字）");
    }
    if (!base) base = kindName(el);
    return base + (one ? "（この1か所）" : "");
  }

  // ---------- 見た目 ----------
  const CSS_TEXT = `
:host { all: initial; }
* { box-sizing: border-box; font-family: "BIZ UDPGothic", "BIZ UDPゴシック", Meiryo, sans-serif; }
.ov { position: fixed; inset: 0; cursor: crosshair; background: rgba(0,0,0,.03); }
.box { position: fixed; pointer-events: none; border: 3px solid #e65100; background: rgba(255,152,0,.13); border-radius: 2px; }
.frames, .badges { position: fixed; inset: 0; pointer-events: none; }
.frame { position: fixed; pointer-events: none; border: 1px solid rgba(21,101,192,.5); border-radius: 3px; }
.frame.adj { border: 2px solid #e65100; }
.frame.hl { border: 3px solid #1565c0; background: rgba(21,101,192,.07); }
.badges.off, .frames.off { display: none; }
.badge { position: fixed; pointer-events: auto; display: flex; align-items: center; gap: 2px; white-space: nowrap;
  background: rgba(255,255,255,.96); color: #000; border: 2px solid #1565c0; border-radius: 16px; padding: 1px 3px 1px 8px;
  font-size: 15px; font-weight: 700; box-shadow: 0 1px 4px rgba(0,0,0,.25); cursor: default; opacity: .88; }
.badge:hover { opacity: 1; }
.badge.adj { border-color: #e65100; }
.badge .nm { font-size: 12px; color: #1565c0; margin-right: 2px; }
.badge.adj .nm { color: #e65100; }
.badge button { font-size: 16px; line-height: 1; padding: 3px 7px; border: 0; border-radius: 12px; background: transparent; }
.badge button:hover { background: #e3edff; }
.badge .v { min-width: 46px; text-align: center; }
.badge button.wrap { font-size: 13px; padding: 3px 6px; margin-left: 2px; border: 1px solid #999; }
.badge.wrapon button.wrap { background: #e65100; color: #fff; border-color: #e65100; }
.hov { position: fixed; pointer-events: none; border: 2px dashed #1565c0; background: rgba(21,101,192,.08); display: none; }
.panel { position: fixed; top: 10px; right: 10px; width: 330px; max-height: calc(100vh - 20px); overflow: auto;
  background: #fff; color: #000; border: 3px solid #1565c0; border-radius: 12px; box-shadow: 0 6px 28px rgba(0,0,0,.4);
  padding: 10px; font-size: 17px; font-weight: 700; line-height: 1.35; cursor: default; }
.panel.left { right: auto; left: 10px; }
button { font: inherit; color: #000; background: #fff; border: 2px solid #333; border-radius: 8px; padding: 6px 10px; cursor: pointer; }
button:hover { background: #eef4ff; }
.top { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.top b { font-size: 19px; flex: 1; white-space: nowrap; }
.top button { font-size: 18px; padding: 8px 12px; }
.close { background: #1565c0; color: #fff; border-color: #1565c0; }
.close:hover { background: #0d47a1; }
.warn { margin: 8px 0; padding: 6px 8px; background: #fff3e0; border-radius: 6px; font-size: 14px; }
.hint { font-size: 20px; color: #1565c0; margin: 10px 0; }
.scopes { display: flex; flex-direction: column; gap: 6px; margin: 8px 0; }
.scopes button { text-align: left; font-size: 16px; }
.scopes button.on { background: #e65100; color: #fff; border-color: #e65100; }
.cnt { font-size: 14px; color: #444; margin: 2px 0 6px; }
.cnt.many { color: #b71c1c; }
.zm { display: flex; align-items: center; justify-content: center; gap: 12px; margin: 8px 0; }
.zm button { font-size: 30px; width: 64px; height: 56px; padding: 0; }
.zm .v { font-size: 32px; min-width: 100px; text-align: center; }
.row { display: flex; gap: 8px; flex-wrap: wrap; }
.row button { font-size: 15px; flex: 1; }
.sec { margin-top: 12px; padding-top: 10px; border-top: 2px solid #ddd; }
.whole { display: flex; align-items: center; gap: 8px; }
.whole span.l { flex: 1; }
.whole button { font-size: 22px; width: 46px; height: 42px; padding: 0; }
.whole .v { min-width: 64px; text-align: center; font-size: 20px; }
.list { list-style: none; margin: 6px 0 0; padding: 0; font-size: 15px; }
.list li { display: flex; align-items: center; gap: 6px; padding: 4px 0; border-bottom: 1px solid #eee; }
.list li span.l { flex: 1; }
.list li.cur { background: #fff3e0; }
.list button { font-size: 14px; padding: 2px 8px; }
.foot { margin-top: 10px; font-size: 13px; font-weight: 400; color: #333; }
`;

  // ---------- 開く／閉じる ----------
  function open(doc, api) {
    if (st) close();
    const win = doc.defaultView;
    const host = doc.createElement(TAG);
    host.style.cssText = "all: initial !important; position: fixed !important; inset: 0 !important; z-index: 2147483647 !important; display: block !important;";
    const root = host.attachShadow({ mode: "closed" });
    root.innerHTML = `<style>${CSS_TEXT}</style>
<div class="ov"></div><div class="boxes"></div><div class="frames"></div><div class="hov"></div><div class="badges"></div>
<div class="panel"></div>`;
    doc.documentElement.appendChild(host);

    st = {
      doc, win, api, host, root,
      ov: root.querySelector(".ov"), boxes: root.querySelector(".boxes"),
      hov: root.querySelector(".hov"), panel: root.querySelector(".panel"),
      frames: root.querySelector(".frames"), badgeBox: root.querySelector(".badges"),
      regions: [], hoverRegion: -1, framesOn: true,
      hover: null, el: null, scopes: [], scopeIdx: 0, matches: [], raf: 0, listeners: []
    };
    const on = (target, type, fn, opt) => { target.addEventListener(type, fn, opt); st.listeners.push([target, type, fn, opt]); };

    // マウス：オーバーレイで受け止める
    on(st.ov, "pointermove", (e) => { st.mx = e.clientX; st.my = e.clientY; st.hover = pick(e.clientX, e.clientY); });
    on(st.ov, "pointerleave", () => { st.hover = null; st.mx = st.my = -1; });
    on(st.ov, "click", (e) => { const el = pick(e.clientX, e.clientY); if (el) select(el); });
    on(st.ov, "wheel", (e) => { e.preventDefault(); forwardScroll(e); }, { passive: false });
    on(st.panel, "click", onPanelClick);
    on(st.badgeBox, "click", onBadgeClick);
    on(st.badgeBox, "pointerover", (e) => { const b = e.target.closest(".badge"); st.hoverRegion = b ? +b.dataset.i : -1; });
    on(st.badgeBox, "pointerout", () => { st.hoverRegion = -1; });
    // Shadow の外（デジカル側の document/window のリスナー）に届かせない。フォーカスも動かさない。
    for (const t of ["pointerdown", "pointerup", "mousedown", "mouseup", "click", "dblclick", "auxclick",
                     "contextmenu", "wheel", "touchstart", "touchend", "touchmove", "dragstart"]) {
      on(root, t, (e) => {
        e.stopPropagation();
        if (t === "mousedown" || t === "pointerdown" || t === "contextmenu" || t === "dragstart") e.preventDefault();
      });
    }
    // キーボード：調整中はデジカルに一切届かせない（Esc と ＋－ だけこちらで使う）
    for (const t of ["keydown", "keypress", "keyup", "beforeinput", "paste", "cut", "drop"]) {
      on(win, t, (e) => {
        e.stopImmediatePropagation();
        if (e.cancelable) e.preventDefault();
        if (t === "keydown") onKey(e);
      }, true);
    }
    on(win, "pagehide", close);

    st.regions = detectRegions();
    claimLegacy();
    buildBadges();
    renderPanel();
    loop();
  }

  function close() {
    if (!st) return;
    const s = st;
    st = null;
    s.win.cancelAnimationFrame(s.raf);
    for (const [t, type, fn, opt] of s.listeners) t.removeEventListener(type, fn, opt);
    s.host.remove();
    if (s.api.onClose) s.api.onClose();
  }

  const isOpen = () => !!st;

  // ---------- 枠（画面の区切りを自動で見つける） ----------
  // デジカルの作りに頼らず、見た目の手がかり（スクロールする欄、横に並んだ短いボタン＝タブ、表、記載欄、上の帯）で探す。
  // 文字は長さを見るだけで、保存しない。
  // 短い文字のボタンが横に（1〜3段で）並んだ所。アイコンだけのボタンが混じってもよい。
  // 一覧の1行（アイコン＋長い名前＋回数など）を誤って拾わないよう、4個以上・大きさがそろっていることを条件にする。
  function isTabRow(el, r) {
    if (r.height > 120 || r.width < 120 || el.closest("table")) return false;
    const kids = [...el.children];
    if (kids.length < 4 || kids.length > 40) return false;
    const tops = new Set();
    let withText = 0, minH = 1e9, maxH = 0;
    for (const c of kids) {
      const b = c.getBoundingClientRect();
      if (!b.width) continue;
      if (b.height < 14 || b.height > 60 || b.width > 200) return false;
      const n = c.textContent.trim().length;
      if (n > 14) return false;
      if (n >= 1) withText++;
      else if (!c.querySelector("svg, img")) return false;
      minH = Math.min(minH, b.height); maxH = Math.max(maxH, b.height);
      tops.add(Math.round(b.top / 10));
    }
    return withText >= 3 && maxH <= minH * 2 && tops.size <= 3;
  }

  function detectRegions() {
    const { doc, win } = st;
    const vw = win.innerWidth, vh = win.innerHeight;
    const found = [];
    for (const el of doc.body.querySelectorAll("*")) {
      if (el.closest("svg")) continue;
      const r = el.getBoundingClientRect();
      if (r.width < 60 || r.height < 18 || r.bottom <= 0 || r.top >= vh || r.right <= 0 || r.left >= vw) continue;
      // 画面ほぼ全体＝「画面全体」で足りる。ただし表（受付一覧など）は列ごとに調整したいので残す
      if (r.width * r.height > vw * vh * 0.85 && !el.matches("table")) continue;
      let kind = null;
      if (el.matches('[contenteditable="true"], [contenteditable=""], textarea')) {
        if (r.height >= 40 && !el.parentElement.closest('[contenteditable="true"], [contenteditable=""]')) kind = "記載欄";
      } else if (el.matches('table, [role="grid"], [role="table"], [role="treegrid"]')) {
        if (r.height >= 50) kind = "表";
      } else if (el.matches('[role="tablist"]') || isTabRow(el, r)) {
        kind = "タブ";
      } else if (r.top <= 4 && r.width >= vw * 0.7 && r.height >= 24 && r.height <= 100 && el.children.length >= 2) {
        kind = "上の帯";
      } else if (r.width >= 120 && r.height >= 80) {
        const cs = win.getComputedStyle(el);
        if (/(auto|scroll|overlay)/.test(cs.overflowY + cs.overflowX)) kind = "欄";
      }
      if (kind) found.push({ el, kind, r });
    }
    // ほぼ同じ位置・大きさで重なるものは内側（後から出てくる方）を残す
    const out = [];
    const near = (a, b) => Math.abs(a.left - b.left) < 6 && Math.abs(a.top - b.top) < 6 && Math.abs(a.right - b.right) < 6 && Math.abs(a.bottom - b.bottom) < 6;
    for (const f of found) {
      const i = out.findIndex((o) => near(o.r, f.r));
      if (i >= 0) out[i] = f; else out.push(f);
    }
    // 同じ作りの小さな物が3つ以上（一覧の各行など）は、その一覧の枠で足りるので外す（大きな欄が並んでいるのは残す）
    const bySel = {};
    for (const f of out) { f.g = genericSel(f.el); (bySel[f.g] = bySel[f.g] || []).push(f); }
    const kept = out.filter((f) => !(bySel[f.g].length >= 3 && f.r.height < 160 && (f.kind === "タブ" || f.kind === "欄")));
    // 大事な順（上の帯・タブ・記載欄・表・欄）→ 大きい順。多すぎると邪魔なので40まで
    const rank = { "上の帯": 0, "タブ": 1, "記載欄": 2, "表": 3, "欄": 4 };
    kept.sort((a, b) => rank[a.kind] - rank[b.kind] || b.r.width * b.r.height - a.r.width * a.r.height);
    const used = {};
    const regions = kept.slice(0, 40).map(({ el, kind, r }) => {
      const cx = (r.left + r.right) / 2;
      const pos = kind === "上の帯" ? "" : cx < vw / 3 ? "左の" : cx > vw * 2 / 3 ? "右の" : "中央の";
      let label = pos + kind;
      used[label] = (used[label] || 0) + 1;
      if (used[label] > 1) label += used[label];
      return { el, label, kind, sel: regionSel(el) };
    });
    // 表の列ごとの枠（受付一覧の「患者氏名」列だけ大きく、など）。見出し（th）がある表だけ
    for (const reg of regions.filter((x) => x.kind === "表" && x.el.localName === "table")) {
      for (const col of tableColumns(reg.el)) {
        used[col.label] = (used[col.label] || 0) + 1;
        if (used[col.label] > 1) col.label += used[col.label];
        regions.push(col);
      }
    }
    return regions;
  }

  // 列の枠：見出しの文字（UIの文字）を名前に使い、セレクタは本文のセル。患者の文字は使わない。
  // 本文のセルは「見出しの真下に実際に見えているセル」から取る（v1.3.5）。見出しの何番目かで決めると、
  // 本文側が th だったり、左に固定された列が別の表で重ねて描かれていたりすると、見えていないセルに当たって効かない。
  function cellBelow(th, table, head) {
    const a = th.getBoundingClientRect(), b = table.getBoundingClientRect();
    const cx = (a.left + a.right) / 2, vh = st.win.innerHeight;
    const isCell = (e) => (e.localName === "td" || e.localName === "th") && e !== th && e.closest("tr") !== head && e.closest("thead") === null;
    for (let y = a.bottom + 8; y < Math.min(b.bottom, vh) - 2; y += 12) {
      const hit = st.doc.elementsFromPoint(cx, y).find((e) => e !== st.host && isCell(e));
      if (hit) return hit;
    }
    for (const r of table.rows) {
      if (r === head || r.parentElement.localName === "thead") continue;
      const c = [...r.cells].find((c) => { const q = c.getBoundingClientRect(); return q.left <= cx && cx <= q.right; });
      if (c) return c;
    }
    return null;
  }
  function tableColumns(table) {
    const head = (table.tHead && table.tHead.rows[0]) || table.rows[0];
    if (!head) return [];
    const cols = [];
    for (const th of head.cells) {
      if (th.localName !== "th" || th.colSpan > 1) continue;
      const name = th.textContent.replace(/\s+/g, "").slice(0, 10);
      const cell = name && cellBelow(th, table, head);
      if (!cell) continue;
      const rectFn = () => {
        const a = th.getBoundingClientRect(), b = table.getBoundingClientRect();
        return { left: a.left, right: a.right, top: a.top, bottom: b.bottom, width: a.width, height: b.bottom - a.top };
      };
      cols.push({ el: th, label: `「${name}」列`, kind: "列", sel: genericSel(cell), rectFn });
    }
    return cols.slice(0, 20);
  }

  // 枠のセレクタ：同じ種類が画面に1つだけならそれ、そうでなければ「この1か所」
  function regionSel(el) {
    const g = genericSel(el);
    try { if (st.doc.querySelectorAll(g).length === 1) return g; } catch (e) { /* 不正なセレクタ */ }
    return singleSel(el);
  }

  function buildBadges() {
    st.badgeBox.innerHTML = st.regions.map((reg, i) =>
      `<div class="badge" data-i="${i}"><span class="nm">${esc(reg.label)}</span><button data-d="-1" title="小さく（Shift で1%）">＜</button><span class="v"></span><button data-d="1" title="大きく（Shift で1%）">＞</button>${reg.kind === "タブ" ? `<button class="wrap" data-w="1" title="入りきらないタブを折り返す（もう一度押すと戻す）">↵折返</button>` : ""}</div>`
    ).join("");
    st.frames.innerHTML = st.regions.map(() => `<div class="frame"></div>`).join("");
  }

  function onBadgeClick(e) {
    const btn = e.target.closest("button");
    const badge = e.target.closest(".badge");
    if (!badge) return;
    const reg = st.regions[+badge.dataset.i];
    const sc = { kind: "custom", sel: reg.sel, label: reg.label, title: reg.label };
    // 押した枠をパネルでも選んだ状態にする（大きな ＋－ でも調整できる）
    st.el = reg.el.isConnected ? reg.el : null;
    st.scopes = [sc]; st.scopeIdx = 0;
    if (btn && btn.dataset.w) toggleWrap(reg);
    else if (btn) setScale(sc, getScale(sc) + (+btn.dataset.d) * (e.shiftKey ? 1 : DS_SCALE.STEP));
    else { refreshMatches(); renderPanel(); }
  }

  // タブの折り返し：大きくしてはみ出したタブを2段・3段に並べ直す（既定はオフ、枠ごとにオン/オフ）。
  // 外枠の高さが固定だと2段目が隠れるので、タブの並びとほぼ同じ高さの外枠（最大3段）も「高さ自動」にする。
  const ruleOf = (sel) => { const l = st.api.get().custom || []; return l[findRule(l, sel)]; };
  function wrappers(el) {
    const h = el.getBoundingClientRect().height, list = [];
    for (let p = el.parentElement; p && p !== st.doc.body && list.length < 3; p = p.parentElement) {
      if (p.getBoundingClientRect().height > h + 40) break;
      list.push(regionSel(p));
    }
    return list;
  }
  function toggleWrap(reg) {
    const custom = (st.api.get().custom || []).map((r) => ({ ...r }));
    let r = custom[findRule(custom, reg.sel)];
    if (!r) {
      if (custom.length >= DS_SCALE.MAX_CUSTOM) { st.full = true; renderPanel(); return; }
      r = { sel: reg.sel, label: uniqueLabel(reg.label, custom), scale: 100, pg: pageKey() };
      custom.push(r);
    }
    r.pg = pageKey();
    if (r.wrap) { delete r.wrap; delete r.wrapUp; if (r.scale === 100) custom.splice(custom.indexOf(r), 1); }
    else { r.wrap = true; r.wrapUp = wrappers(reg.el); }
    st.api.set({ custom });
    refreshMatches();
    renderPanel();
  }

  function drawRegions() {
    const vw = st.win.innerWidth, vh = st.win.innerHeight;
    const frames = st.frames.children, badges = st.badgeBox.children;
    const placed = [];
    st.regions.forEach((reg, i) => {
      if (!reg.el.isConnected) { try { reg.el = st.doc.querySelector(reg.sel) || reg.el; } catch (e) { /* */ } }
      const f = frames[i], b = badges[i];
      const r = reg.rectFn && reg.el.isConnected ? reg.rectFn() : reg.el.getBoundingClientRect();
      const v = getScale({ kind: "custom", sel: reg.sel });
      const adj = v !== 100;
      // 列の枠と札は、変えた列か、マウスがその列の上にある（または札に乗っている）ときだけ出す（全部出すと表が札で埋まる）
      const colShow = reg.kind !== "列" || adj || st.hoverRegion === i ||
        (st.mx >= r.left && st.mx <= r.right && st.my >= r.top && st.my <= r.bottom);
      const vis = colShow && reg.el.isConnected && r.width > 0 && r.height > 0 && r.bottom > 0 && r.right > 0 && r.top < vh && r.left < vw;
      f.style.display = b.style.display = vis ? "" : "none";
      if (!vis) return;
      f.className = "frame" + (adj ? " adj" : "") + (st.hoverRegion === i ? " hl" : "");
      const rule = ruleOf(reg.sel);
      b.className = "badge" + (adj || (rule && rule.wrap) ? " adj" : "") + (rule && rule.wrap ? " wrapon" : "");
      const vt = v + "%";
      const vEl = b.querySelector(".v");
      if (vEl.textContent !== vt) vEl.textContent = vt;
      placeBox(f, r);
      // 札は枠の右上（日本語の画面は左寄せが多く、右上が空いていることが多い）。ほかの札と重なるなら下へずらす
      const w = b.offsetWidth, h = b.offsetHeight;
      // 列の札は列の左上（見出しの上に重ねる。列の幅より広ければ右へはみ出す）
      let x = reg.kind === "列" ? Math.min(Math.max(r.left, 0) + 2, vw - w - 4) : Math.max(Math.min(r.right, vw) - w - 4, Math.max(r.left, 0) + 2);
      let y = Math.max(r.top, 0) + 3;
      for (let k = 0; k < 20 && placed.some((p) => x < p.x + p.w && x + w > p.x && y < p.y + p.h && y + h > p.y); k++) y += h + 3;
      placed.push({ x, y, w, h });
      b.style.left = x + "px"; b.style.top = y + "px";
    });
  }

  // ---------- 選択 ----------
  function pick(x, y) {
    const { doc, host } = st;
    let el = doc.elementsFromPoint(x, y).find((e) => e !== host && e !== doc.documentElement && e !== doc.body);
    if (!el) return null;
    const svg = el.closest("svg");
    if (svg) el = svg;
    return el;
  }

  function buildScopes(el) {
    const scopes = [];
    const gen = genericSel(el);
    scopes.push({ kind: "custom", sel: gen, label: labelFor(el, false), title: "同じ種類ぜんぶ" });
    for (const p of DS_PARTS) {
      let hit = null;
      try { hit = el.closest(p.sel); } catch (e) { /* 不正なセレクタ */ }
      if (hit) scopes.push({ kind: "part", id: p.id, sel: p.sel, label: p.label, title: p.label + " ぜんぶ" });
    }
    const one = singleSel(el);
    if (one !== gen) scopes.push({ kind: "custom", sel: one, label: labelFor(el, true), title: "この1か所だけ" });
    // 既に調整済みのものがあればそれを最初に選んでおく
    const s = st.api.get();
    let idx = scopes.findIndex((sc) => sc.kind === "custom" && findRule(s.custom || [], sc.sel) >= 0);
    if (idx < 0) idx = scopes.findIndex((sc) => sc.kind === "part" && (s.parts || {})[sc.id]);
    return { scopes, idx: Math.max(0, idx) };
  }

  function select(el) {
    st.el = el;
    const { scopes, idx } = buildScopes(el);
    st.scopes = scopes;
    st.scopeIdx = idx;
    refreshMatches();
    // 選んだ所がパネルに隠れないよう、反対側に寄せる
    const r = el.getBoundingClientRect();
    if (!st.sideFixed) st.panel.classList.toggle("left", r.left + r.width / 2 > st.win.innerWidth * 0.55);
    renderPanel();
  }

  function refreshMatches() {
    const sc = st.scopes[st.scopeIdx];
    st.matches = [];
    if (!sc) return;
    try { st.matches = [...st.doc.querySelectorAll(sc.sel)]; } catch (e) { /* 不正なセレクタ */ }
  }

  // ---------- 値の読み書き ----------
  // 画面ごと（v1.3.6〜）：この画面の項目（pg 一致）を先に、無ければ画面の決まっていない古い項目
  const pageKey = () => DS_pageKey(st.win.location.href);
  const mine = (r) => !r.pg || r.pg === pageKey();
  function findRule(list, sel) {
    const pg = pageKey();
    const i = list.findIndex((r) => r.sel === sel && r.pg === pg);
    return i >= 0 ? i : list.findIndex((r) => r.sel === sel && !r.pg);
  }
  // 古い項目（pg なし）のうち、この画面の枠と同じ所・同じ名前のものは、この画面のものにする（開いたときに一度）
  function claimLegacy() {
    const s = st.api.get(), pg = pageKey();
    let changed = false;
    const custom = (s.custom || []).map((r) => {
      if (r.pg || !st.regions.some((g) => g.sel === r.sel && (r.label === g.label || r.label.startsWith(g.label + " ")))) return r;
      changed = true;
      return { ...r, pg };
    });
    if (changed) st.api.set({ custom });
  }
  function getScale(sc) {
    const s = st.api.get();
    if (sc.kind === "part") return (s.parts || {})[sc.id] || 100;
    const r = (s.custom || [])[findRule(s.custom || [], sc.sel)];
    return r ? r.scale : 100;
  }

  function setScale(sc, v) {
    v = Math.max(DS_SCALE.MIN, Math.min(DS_SCALE.MAX, Math.round(v)));
    const s = st.api.get();
    if (sc.kind === "part") {
      const parts = { ...(s.parts || {}) };
      if (v === 100) delete parts[sc.id]; else parts[sc.id] = v;
      st.api.set({ parts });
    } else {
      const custom = (s.custom || []).map((r) => ({ ...r }));
      const i = findRule(custom, sc.sel);
      if (i >= 0) custom[i].pg = pageKey(); // 古い項目を触ったら、この画面のものにする
      if (v === 100 && i >= 0 && custom[i].wrap) custom[i].scale = 100; // 折り返しだけ残す
      else if (v === 100) { if (i >= 0) custom.splice(i, 1); }
      else if (i >= 0) custom[i].scale = v;
      else {
        if (custom.length >= DS_SCALE.MAX_CUSTOM) { st.full = true; renderPanel(); return; }
        custom.push({ sel: sc.sel, label: uniqueLabel(sc.label, custom), scale: v, pg: pageKey() });
      }
      st.api.set({ custom });
    }
    st.full = false;
    refreshMatches();
    renderPanel();
  }

  function uniqueLabel(label, list) {
    if (!list.some((r) => r.label === label)) return label;
    for (let n = 2; ; n++) if (!list.some((r) => r.label === `${label} ${n}`)) return `${label} ${n}`;
  }

  // ---------- 入力 ----------
  function onKey(e) {
    if (e.key === "Escape") { close(); return; }
    const sc = st.scopes[st.scopeIdx];
    if (!sc) return;
    if (e.key === "+" || e.key === ";" || e.key === "ArrowUp") setScale(sc, getScale(sc) + DS_SCALE.STEP);
    if (e.key === "-" || e.key === "ArrowDown") setScale(sc, getScale(sc) - DS_SCALE.STEP);
  }

  function onPanelClick(e) {
    const b = e.target.closest("button");
    if (!b) return;
    const act = b.dataset.act, s = st.api.get();
    const sc = st.scopes[st.scopeIdx];
    if (act === "close") return close();
    if (act === "frames") {
      st.framesOn = !st.framesOn;
      st.frames.classList.toggle("off", !st.framesOn); st.badgeBox.classList.toggle("off", !st.framesOn);
      return renderPanel();
    }
    if (act === "redetect") { st.regions = detectRegions(); claimLegacy(); buildBadges(); return renderPanel(); }
    if (act === "mini") { st.mini = !st.mini; return renderPanel(); }
    if (act === "side") { st.panel.classList.toggle("left"); st.sideFixed = true; return; }
    if (act === "scope") { st.scopeIdx = +b.dataset.i; refreshMatches(); return renderPanel(); }
    if (act === "plus" && sc) return setScale(sc, getScale(sc) + DS_SCALE.STEP);
    if (act === "minus" && sc) return setScale(sc, getScale(sc) - DS_SCALE.STEP);
    if (act === "reset" && sc) return setScale(sc, 100);
    if (act === "outer" && st.el) {
      const p = st.el.parentElement;
      if (p && p !== st.doc.body && p !== st.doc.documentElement) select(p);
      return;
    }
    if (act === "zplus" || act === "zminus") {
      const z = Math.max(100, Math.min(200, s.zoom + (act === "zplus" ? 5 : -5)));
      st.api.set({ zoom: z });
      return renderPanel();
    }
    if (act === "delpart") {
      const parts = { ...(s.parts || {}) }; delete parts[b.dataset.id];
      st.api.set({ parts }); refreshMatches(); return renderPanel();
    }
    if (act === "delcustom") {
      const custom = (s.custom || []).filter((_, i) => i !== +b.dataset.i);
      st.api.set({ custom }); refreshMatches(); return renderPanel();
    }
    if (act === "pickpart" || act === "pickcustom") {
      // 一覧から選び直す（画面上の要素は選ばずに値だけ調整）
      st.el = null;
      if (act === "pickpart") {
        const p = DS_PARTS.find((x) => x.id === b.dataset.id);
        st.scopes = [{ kind: "part", id: p.id, sel: p.sel, label: p.label, title: p.label + " ぜんぶ" }];
      } else {
        const r = s.custom[+b.dataset.i];
        st.scopes = [{ kind: "custom", sel: r.sel, label: r.label, title: r.label }];
      }
      st.scopeIdx = 0; refreshMatches(); return renderPanel();
    }
  }

  function forwardScroll(e) {
    const k = e.deltaMode === 1 ? 40 : e.deltaMode === 2 ? st.win.innerHeight : 1;
    const dx = e.deltaX * k, dy = e.deltaY * k;
    for (let el = pick(e.clientX, e.clientY); el; el = el.parentElement) {
      const cs = st.win.getComputedStyle(el);
      const canY = dy && /(auto|scroll|overlay)/.test(cs.overflowY) && el.scrollHeight > el.clientHeight + 1;
      const canX = dx && /(auto|scroll|overlay)/.test(cs.overflowX) && el.scrollWidth > el.clientWidth + 1;
      if (canY || canX) { el.scrollBy(dx, dy); return; }
    }
    (st.doc.scrollingElement || st.doc.documentElement).scrollBy(dx, dy);
  }

  // ---------- 描画 ----------
  const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

  function renderPanel() {
    const s = st.api.get();
    const sc = st.scopes[st.scopeIdx];
    let h = `<div class="top"><b>大きさ調整</b><button data-act="mini" title="${st.mini ? "パネルを広げる" : "パネルを小さくする"}">${st.mini ? "▼" : "▲"}</button><button data-act="side" title="パネルを反対側へ">⇄</button><button class="close" data-act="close">閉じる</button></div>`;
    if (st.mini) { st.panel.innerHTML = h; return; }
    h += `<div class="warn">調整中はデジカルを操作できません。終わったら「閉じる」。</div>`;
    if (!sc) {
      h += `<div class="hint">枠の札の ＜ ＞ で、その場所の大きさが変わります。パネルが邪魔なら ▲ で小さく。</div>
<div class="foot">Shift を押しながらだと 1% ずつ。表は、列の上にマウスを置くと、その列の札が出ます。枠の無い所は、画面をクリックすると選べます。</div>`;
    } else {
      if (st.scopes.length > 1) {
        h += `<div class="scopes">` + st.scopes.map((x, i) =>
          `<button data-act="scope" data-i="${i}" class="${i === st.scopeIdx ? "on" : ""}">${esc(x.title)}${x.title === "同じ種類ぜんぶ" ? `<br><small>${esc(x.label)}</small>` : ""}</button>`
        ).join("") + `</div>`;
      } else {
        h += `<div class="hint">${esc(sc.title)}</div>`;
      }
      const n = st.matches.length;
      h += `<div class="cnt ${n > 200 ? "many" : ""}">この画面で ${n} か所${n === 0 ? "（今は見えていません）" : n > 200 ? "（とても多いです）" : ""}</div>
<div class="zm"><button data-act="minus">－</button><span class="v">${getScale(sc)}%</span><button data-act="plus">＋</button></div>
<div class="row">${st.el ? `<button data-act="outer">ひとつ外側を選ぶ</button>` : ""}<button data-act="reset">この部分を元に戻す</button></div>`;
      if (st.full) h += `<div class="warn">調整した所が多すぎます（${DS_SCALE.MAX_CUSTOM}か所まで）。一覧から消してください。</div>`;
    }
    h += `<div class="row" style="margin-top:10px"><button data-act="frames">${st.framesOn ? "枠を隠す" : "枠を出す"}</button><button data-act="redetect">枠を探し直す</button></div>`;
    h += `<div class="sec whole"><span class="l">画面全体</span><button data-act="zminus">－</button><span class="v">${s.zoom}%</span><button data-act="zplus">＋</button></div>`;

    const parts = DS_PARTS.filter((p) => (s.parts || {})[p.id]);
    const custom = s.custom || [];
    if (parts.length || custom.some(mine)) {
      h += `<div class="sec">調整した所<ul class="list">`;
      for (const p of parts) {
        const cur = sc && sc.kind === "part" && sc.id === p.id ? "cur" : "";
        h += `<li class="${cur}"><span class="l">${esc(p.label)}</span><span>${s.parts[p.id]}%</span><button data-act="pickpart" data-id="${p.id}">選ぶ</button><button data-act="delpart" data-id="${p.id}">✕</button></li>`;
      }
      custom.forEach((r, i) => {
        if (!mine(r)) return; // ほかの画面の項目は出さない（ポップアップの一覧には出る）
        const cur = sc && sc.kind === "custom" && sc.sel === r.sel ? "cur" : "";
        h += `<li class="${cur}"><span class="l">${esc(r.label)}</span><span>${r.scale}%</span><button data-act="pickcustom" data-i="${i}">選ぶ</button><button data-act="delcustom" data-i="${i}">✕</button></li>`;
      });
      h += `</ul></div>`;
    }
    h += `<div class="foot">Esc で閉じる。＋－キーでも調整できます。別の所をクリックすると選び直せます。パネルが邪魔なら ⇄ で反対側へ。</div>`;
    st.panel.innerHTML = h;
  }

  function placeBox(div, r) {
    div.style.left = r.left - 2 + "px"; div.style.top = r.top - 2 + "px";
    div.style.width = r.width + 4 + "px"; div.style.height = r.height + 4 + "px";
  }

  function loop() {
    if (!st) return;
    // 選んだ範囲（オレンジ）
    const vis = [];
    const vh = st.win.innerHeight, vw = st.win.innerWidth;
    for (const el of st.matches) {
      if (vis.length >= MAX_BOXES) break;
      if (!el.isConnected) continue;
      const r = el.getBoundingClientRect();
      if (r.width && r.height && r.bottom > 0 && r.right > 0 && r.top < vh && r.left < vw) vis.push(r);
    }
    const kids = st.boxes.children;
    while (kids.length < vis.length) st.boxes.appendChild(Object.assign(st.doc.createElement("div"), { className: "box" }));
    for (let i = 0; i < kids.length; i++) {
      if (i < vis.length) { kids[i].style.display = "block"; placeBox(kids[i], vis[i]); }
      else kids[i].style.display = "none";
    }
    if (st.framesOn) drawRegions();
    // マウスの下（青い点線）
    if (st.hover && st.hover.isConnected) { st.hov.style.display = "block"; placeBox(st.hov, st.hover.getBoundingClientRect()); }
    else st.hov.style.display = "none";
    st.raf = st.win.requestAnimationFrame(loop);
  }

  return { open, close, isOpen, _genericSel: genericSel, _singleSel: singleSel, _regions: () => (st ? st.regions.map((r) => r.label) : []), _sels: () => (st ? st.regions.map((r) => r.sel) : []) };
})();
