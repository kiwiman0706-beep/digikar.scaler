const STEP = 5, MIN = 100, MAX = 200;
const $ = (id) => document.getElementById(id);

function render(s) {
  $("power").className = s.enabled ? "on" : "off";
  $("power").textContent = s.enabled ? "ON（押すとOFF）" : "OFF（押すとON）";
  $("opts").className = s.enabled ? "" : "disabled";
  $("val").textContent = s.zoom + "%";
  $("bold").checked = s.bold;
  $("udFont").checked = s.udFont;
  $("darkText").checked = s.darkText;
}

chrome.storage.sync.get(DS_DEFAULTS, (s) => {
  render(s);
  const save = (patch) => { Object.assign(s, patch); render(s); chrome.storage.sync.set(patch); };
  $("power").onclick = () => save({ enabled: !s.enabled });
  $("minus").onclick = () => save({ zoom: Math.max(MIN, s.zoom - STEP) });
  $("plus").onclick = () => save({ zoom: Math.min(MAX, s.zoom + STEP) });
  for (const k of ["bold", "udFont", "darkText"]) $(k).onchange = () => save({ [k]: $(k).checked });
  // 標準に戻す：ON/OFF は維持して中身だけ既定値へ
  $("reset").onclick = () => { const { enabled, ...rest } = DS_DEFAULTS; save(rest); };
});
