const STEP = 5, MIN = 100, MAX = 200;
const { STEP: PSTEP, MIN: PMIN, MAX: PMAX } = DS_SCALE;
const $ = (id) => document.getElementById(id);
const clamp = (v) => Math.max(PMIN, Math.min(PMAX, v));
const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const slotKey = (i) => "preset" + i;
const presetDefaults = Object.fromEntries([...Array(DS_PRESET_SLOTS)].map((_, i) => [slotKey(i + 1), null]));

function render(s) {
  $("power").className = s.enabled ? "on" : "off";
  $("power").textContent = s.enabled ? "ON（押すとOFF）" : "OFF（押すとON）";
  $("opts").className = s.enabled ? "" : "disabled";
  $("val").textContent = s.zoom + "%";
  $("bold").checked = s.bold;
  $("udFont").checked = s.udFont;
  $("font").value = s.font || "";
  if ($("font").value !== (s.font || "")) $("font").value = ""; // そのパソコンに無い書体
  $("fontPreview").style.fontFamily = `${s.font ? `"${s.font}", ` : ""}"BIZ UDPGothic", Meiryo, sans-serif`;
  $("font").disabled = !s.udFont;
  $("fontPreview").style.opacity = s.udFont ? 1 : 0.4;
  $("darkText").checked = s.darkText;

  // 大きさを変えた所：決まった部位（parts）と、画面で選んだ所（custom）
  const rows = [];
  for (const p of DS_PARTS) {
    const v = (s.parts || {})[p.id];
    if (v) rows.push(`<div class="part"><span class="l">${esc(p.label)}</span>
      <button data-act="pminus" data-id="${p.id}">－</button><span class="v changed">${v}%</span>
      <button data-act="pplus" data-id="${p.id}">＋</button><button class="del" data-act="pdel" data-id="${p.id}">✕</button></div>`);
  }
  (s.custom || []).forEach((r, i) => rows.push(`<div class="part"><span class="l">${r.pg ? `<small>［${esc(DS_pageName(r.pg))}］</small>` : ""}${esc(r.label)}${r.wrap ? "（折返）" : ""}</span>
      <button data-act="cminus" data-i="${i}">－</button><span class="v changed">${r.scale}%</span>
      <button data-act="cplus" data-i="${i}">＋</button><button class="del" data-act="cdel" data-i="${i}">✕</button></div>`));
  $("customWrap").style.display = rows.length ? "" : "none";
  $("custom").innerHTML = rows.join("");
}

function renderPresets(p) {
  $("presets").innerHTML = [...Array(DS_PRESET_SLOTS)].map((_, i) => {
    const k = slotKey(i + 1), v = p[k];
    return `<div class="preset"><input data-k="${k}" value="${esc(v ? v.name : "")}" placeholder="（空き）${i + 1}">
      <button class="load" data-pact="load" data-k="${k}" ${v ? "" : "disabled"}>呼び出す</button>
      <button data-pact="save" data-k="${k}">保存</button></div>`;
  }).join("") + `<div id="presetMsg"></div>`;
}

chrome.storage.local.get({ ...DS_DEFAULTS, ...presetDefaults }, (all) => {
  const s = Object.fromEntries(Object.keys(DS_DEFAULTS).map((k) => [k, all[k]]));
  const presets = Object.fromEntries(Object.keys(presetDefaults).map((k) => [k, all[k]]));
  render(s);
  renderPresets(presets);
  const save = (patch) => { Object.assign(s, patch); render(s); chrome.storage.local.set(patch); };
  $("power").onclick = () => save({ enabled: !s.enabled });
  $("minus").onclick = () => save({ zoom: Math.max(MIN, s.zoom - STEP) });
  $("plus").onclick = () => save({ zoom: Math.min(MAX, s.zoom + STEP) });
  for (const k of ["bold", "udFont", "darkText"]) $(k).onchange = () => save({ [k]: $(k).checked });
  $("font").onchange = () => save({ font: $("font").value });

  // パソコンに入っている書体の一覧（日本語の書体を先に）
  chrome.fontSettings.getFontList((list) => {
    const ja = /[^\x00-\x7f]|gothic|mincho|meiryo|\byu|biz|\bud|hiragino|\bjp\b|\bms |maru|kyokasho/i;
    const opt = (f) => `<option value="${esc(f.fontId)}" style="font-family:'${esc(f.fontId)}'">${esc(f.displayName)}</option>`;
    const fonts = (list || []).filter((f) => DS_safeFont(f.fontId));
    const a = fonts.filter((f) => ja.test(f.fontId + " " + f.displayName)), b = fonts.filter((f) => !a.includes(f));
    $("font").innerHTML = `<option value="">BIZ UDPゴシック（標準）</option>` +
      (a.length ? `<optgroup label="日本語の書体">${a.map(opt).join("")}</optgroup>` : "") +
      (b.length ? `<optgroup label="そのほかの書体">${b.map(opt).join("")}</optgroup>` : "");
    render(s);
  });

  // 大きさを変えた所の ＋－ ✕（100% に戻したら一覧から外す）
  $("custom").addEventListener("click", (e) => {
    const b = e.target.closest("button[data-act]");
    if (!b) return;
    const act = b.dataset.act;
    if (act[0] === "p") {
      const parts = { ...(s.parts || {}) };
      const v = act === "pdel" ? 100 : clamp((parts[b.dataset.id] || 100) + (act === "pplus" ? PSTEP : -PSTEP));
      if (v === 100) delete parts[b.dataset.id]; else parts[b.dataset.id] = v;
      save({ parts });
    } else {
      const custom = (s.custom || []).map((r) => ({ ...r }));
      const i = +b.dataset.i;
      if (act === "cdel") custom.splice(i, 1);
      else {
        custom[i].scale = clamp(custom[i].scale + (act === "cplus" ? PSTEP : -PSTEP));
        if (custom[i].scale === 100 && !custom[i].wrap) custom.splice(i, 1);
      }
      save({ custom });
    }
  });

  // プリセット：保存は空きならすぐ、使っている枠なら2回押しで上書き。呼び出しは ON/OFF 以外を丸ごと入れ替え
  let armed = null;
  const msg = (t) => { $("presetMsg").textContent = t; };
  $("presets").addEventListener("click", (e) => {
    const b = e.target.closest("button[data-pact]");
    if (!b) return;
    const k = b.dataset.k;
    const nameEl = $("presets").querySelector(`input[data-k="${k}"]`);
    if (b.dataset.pact === "load") {
      const p = presets[k];
      if (!p) return;
      save({ ...DS_DEFAULTS, ...p.data, enabled: s.enabled });
      msg(`「${p.name}」を呼び出しました`);
      return;
    }
    if (presets[k] && armed !== k) {
      armed = k;
      b.textContent = "上書き？"; b.className = "confirm";
      return;
    }
    armed = null;
    const name = nameEl.value.trim() || `プリセット${k.slice(6)}`;
    const data = Object.fromEntries(DS_PRESET_KEYS.map((x) => [x, s[x]]));
    presets[k] = { name, data };
    chrome.storage.local.set({ [k]: presets[k] });
    renderPresets(presets);
    msg(`「${name}」に保存しました`);
  });
  // 名前だけ変えたとき
  $("presets").addEventListener("change", (e) => {
    const k = e.target.dataset.k;
    if (!k || !presets[k]) return;
    presets[k] = { ...presets[k], name: e.target.value.trim() || presets[k].name };
    chrome.storage.local.set({ [k]: presets[k] });
  });

  // 画面調整モード：表示中のデジカルのタブで開く
  $("adjust").onclick = async () => {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    const ok = tab && /^https:\/\/([a-z0-9-]+\.)*digikar\.jp\//i.test(tab.url || "");
    if (!ok) { $("adjustMsg").textContent = "デジカルの画面を表示してから押してください"; return; }
    chrome.tabs.sendMessage(tab.id, { type: "ds-adjust" }, () => {
      if (chrome.runtime.lastError) $("adjustMsg").textContent = "デジカルの画面を一度再読み込み（F5）してから押してください";
      else window.close();
    });
  };

  // 設定の書き出し・読み込みは別のタブで（ポップアップからファイル選択を開くと、ポップアップごと閉じてしまうことがあるため）
  $("backup").onclick = () => chrome.runtime.openOptionsPage();

  // 標準に戻す：2回押しで確定。ON/OFF とプリセットは残して中身だけ既定値へ
  let armedReset = false;
  $("reset").onclick = () => {
    if (!armedReset) {
      armedReset = true;
      $("reset").textContent = "もう一度押すと全部標準に戻ります";
      $("reset").className = "confirm";
      return;
    }
    const { enabled, ...rest } = DS_DEFAULTS;
    save(rest);
    armedReset = false;
    $("reset").textContent = "標準に戻す";
    $("reset").className = "";
  };
});
