const STEP = 5, MIN = 100, MAX = 200;
const { STEP: PSTEP, MIN: PMIN, MAX: PMAX } = DS_SCALE;
const $ = (id) => document.getElementById(id);
const clamp = (v) => Math.max(PMIN, Math.min(PMAX, v));
const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

function render(s) {
  $("power").className = s.enabled ? "on" : "off";
  $("power").textContent = s.enabled ? "ON（押すとOFF）" : "OFF（押すとON）";
  $("opts").className = s.enabled ? "" : "disabled";
  $("val").textContent = s.zoom + "%";
  $("bold").checked = s.bold;
  $("udFont").checked = s.udFont;
  $("darkText").checked = s.darkText;

  const parts = s.parts || {};
  $("parts").innerHTML = DS_PARTS.map((p) => {
    const v = parts[p.id] || 100;
    return `<div class="part"><span class="l">${esc(p.label)}</span>
      <button data-act="pminus" data-id="${p.id}">－</button><span class="v ${v !== 100 ? "changed" : ""}">${v}%</span>
      <button data-act="pplus" data-id="${p.id}">＋</button></div>`;
  }).join("");

  const custom = s.custom || [];
  $("customWrap").style.display = custom.length ? "" : "none";
  $("custom").innerHTML = custom.map((r, i) => `<div class="part"><span class="l">${esc(r.label)}</span>
      <button data-act="cminus" data-i="${i}">－</button><span class="v changed">${r.scale}%</span>
      <button data-act="cplus" data-i="${i}">＋</button><button class="del" data-act="cdel" data-i="${i}">✕</button></div>`).join("");
}

chrome.storage.sync.get(DS_DEFAULTS, (s) => {
  render(s);
  const save = (patch) => { Object.assign(s, patch); render(s); chrome.storage.sync.set(patch); };
  $("power").onclick = () => save({ enabled: !s.enabled });
  $("minus").onclick = () => save({ zoom: Math.max(MIN, s.zoom - STEP) });
  $("plus").onclick = () => save({ zoom: Math.min(MAX, s.zoom + STEP) });
  for (const k of ["bold", "udFont", "darkText"]) $(k).onchange = () => save({ [k]: $(k).checked });

  // 部位ごと・画面で選んだ所の ＋－（どちらも 100% に戻したら一覧から外す）
  document.body.addEventListener("click", (e) => {
    const b = e.target.closest("button[data-act]");
    if (!b) return;
    const act = b.dataset.act;
    if (act === "pplus" || act === "pminus") {
      const parts = { ...(s.parts || {}) };
      const v = clamp((parts[b.dataset.id] || 100) + (act === "pplus" ? PSTEP : -PSTEP));
      if (v === 100) delete parts[b.dataset.id]; else parts[b.dataset.id] = v;
      save({ parts });
    } else {
      const custom = (s.custom || []).map((r) => ({ ...r }));
      const i = +b.dataset.i;
      if (act === "cdel") custom.splice(i, 1);
      else {
        custom[i].scale = clamp(custom[i].scale + (act === "cplus" ? PSTEP : -PSTEP));
        if (custom[i].scale === 100) custom.splice(i, 1);
      }
      save({ custom });
    }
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

  // 標準に戻す：2回押しで確定。ON/OFF は維持して中身だけ既定値へ（部位・選んだ所も消える）
  let armed = false;
  $("reset").onclick = () => {
    if (!armed) {
      armed = true;
      $("reset").textContent = "もう一度押すと全部標準に戻ります";
      $("reset").className = "confirm";
      return;
    }
    const { enabled, ...rest } = DS_DEFAULTS;
    save(rest);
    armed = false;
    $("reset").textContent = "標準に戻す";
    $("reset").className = "";
  };
});
