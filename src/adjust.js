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
<div class="ov"></div><div class="boxes"></div><div class="hov"></div>
<div class="panel"></div>`;
    doc.documentElement.appendChild(host);

    st = {
      doc, win, api, host, root,
      ov: root.querySelector(".ov"), boxes: root.querySelector(".boxes"),
      hov: root.querySelector(".hov"), panel: root.querySelector(".panel"),
      hover: null, el: null, scopes: [], scopeIdx: 0, matches: [], raf: 0, listeners: []
    };
    const on = (target, type, fn, opt) => { target.addEventListener(type, fn, opt); st.listeners.push([target, type, fn, opt]); };

    // マウス：オーバーレイで受け止める
    on(st.ov, "pointermove", (e) => { st.hover = pick(e.clientX, e.clientY); });
    on(st.ov, "pointerleave", () => { st.hover = null; });
    on(st.ov, "click", (e) => { const el = pick(e.clientX, e.clientY); if (el) select(el); });
    on(st.ov, "wheel", (e) => { e.preventDefault(); forwardScroll(e); }, { passive: false });
    on(st.panel, "click", onPanelClick);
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
    let idx = scopes.findIndex((sc) => sc.kind === "custom" && (s.custom || []).some((r) => r.sel === sc.sel));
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
  function getScale(sc) {
    const s = st.api.get();
    if (sc.kind === "part") return (s.parts || {})[sc.id] || 100;
    const r = (s.custom || []).find((x) => x.sel === sc.sel);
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
      const i = custom.findIndex((r) => r.sel === sc.sel);
      if (v === 100) { if (i >= 0) custom.splice(i, 1); }
      else if (i >= 0) custom[i].scale = v;
      else {
        if (custom.length >= DS_SCALE.MAX_CUSTOM) { st.full = true; renderPanel(); return; }
        custom.push({ sel: sc.sel, label: uniqueLabel(sc.label, custom), scale: v });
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
    let h = `<div class="top"><b>大きさ調整</b><button data-act="side" title="パネルを反対側へ">⇄</button><button class="close" data-act="close">閉じる</button></div>
<div class="warn">調整中はデジカルを操作できません。終わったら「閉じる」。</div>`;
    if (!sc) {
      h += `<div class="hint">大きくしたい所を<br>クリックしてください</div>`;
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
    h += `<div class="sec whole"><span class="l">画面全体</span><button data-act="zminus">－</button><span class="v">${s.zoom}%</span><button data-act="zplus">＋</button></div>`;

    const parts = DS_PARTS.filter((p) => (s.parts || {})[p.id]);
    const custom = s.custom || [];
    if (parts.length || custom.length) {
      h += `<div class="sec">調整した所<ul class="list">`;
      for (const p of parts) {
        const cur = sc && sc.kind === "part" && sc.id === p.id ? "cur" : "";
        h += `<li class="${cur}"><span class="l">${esc(p.label)}</span><span>${s.parts[p.id]}%</span><button data-act="pickpart" data-id="${p.id}">選ぶ</button><button data-act="delpart" data-id="${p.id}">✕</button></li>`;
      }
      custom.forEach((r, i) => {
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
    // マウスの下（青い点線）
    if (st.hover && st.hover.isConnected) { st.hov.style.display = "block"; placeBox(st.hov, st.hover.getBoundingClientRect()); }
    else st.hov.style.display = "none";
    st.raf = st.win.requestAnimationFrame(loop);
  }

  return { open, close, isOpen, _genericSel: genericSel, _singleSel: singleSel };
})();
