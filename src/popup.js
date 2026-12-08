const STEP = 5, MIN = 100, MAX = 200;
const $ = (id) => document.getElementById(id);

function render(s) {
  $("val").textContent = s.zoom + "%";
  $("bold").checked = s.bold;
  $("udFont").checked = s.udFont;
  $("darkText").checked = s.darkText;
}

chrome.storage.sync.get(DS_DEFAULTS, (s) => {
  render(s);
  const setZoom = (z) => {
    s.zoom = Math.min(MAX, Math.max(MIN, z));
    render(s);
    chrome.storage.sync.set({ zoom: s.zoom });
  };
  $("minus").onclick = () => setZoom(s.zoom - STEP);
  $("plus").onclick = () => setZoom(s.zoom + STEP);
  for (const k of ["bold", "udFont", "darkText"]) {
    $(k).onchange = () => { s[k] = $(k).checked; chrome.storage.sync.set({ [k]: s[k] }); };
  }
  $("reset").onclick = () => { Object.assign(s, DS_DEFAULTS); render(s); chrome.storage.sync.set(DS_DEFAULTS); };
});
