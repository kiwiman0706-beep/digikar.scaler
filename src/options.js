// 設定の書き出し・読み込み。読み込むファイルは他所から来るので、知っている項目だけを形を確かめて取り込む。
const $ = (id) => document.getElementById(id);
const SLOTS = [...Array(DS_PRESET_SLOTS)].map((_, i) => "preset" + (i + 1));
const SETTING_KEYS = DS_PRESET_KEYS; // zoom, bold, udFont, darkText, parts, custom（enabled は端末ごとなので扱わない）
const clamp = (v, lo, hi, d) => (Number.isFinite(+v) ? Math.max(lo, Math.min(hi, Math.round(+v))) : d);
const str = (v, n) => String(v == null ? "" : v).replace(/[\u0000-\u001f]/g, "").slice(0, n);

// 設定の中身を、知っている形に整える（形が違うものは捨てる）
function clean(src) {
  const s = src && typeof src === "object" ? src : {};
  const out = {
    zoom: clamp(s.zoom, 100, 200, DS_DEFAULTS.zoom),
    bold: typeof s.bold === "boolean" ? s.bold : DS_DEFAULTS.bold,
    udFont: typeof s.udFont === "boolean" ? s.udFont : DS_DEFAULTS.udFont,
    font: DS_safeFont(s.font) ? s.font : "",
    darkText: typeof s.darkText === "boolean" ? s.darkText : DS_DEFAULTS.darkText,
    parts: {},
    custom: []
  };
  for (const p of DS_PARTS) {
    const v = s.parts && s.parts[p.id];
    if (v != null) { const n = clamp(v, DS_SCALE.MIN, DS_SCALE.MAX, 100); if (n !== 100) out.parts[p.id] = n; }
  }
  for (const r of Array.isArray(s.custom) ? s.custom : []) {
    if (out.custom.length >= DS_SCALE.MAX_CUSTOM || !r || !DS_safeSel(r.sel)) continue;
    const item = { sel: r.sel, label: str(r.label, 40) || "選んだ部分", scale: clamp(r.scale, DS_SCALE.MIN, DS_SCALE.MAX, 100) };
    if (typeof r.pg === "string" && /^[\w.-]{1,40}$/.test(r.pg)) item.pg = r.pg;
    if (r.wrap === true) {
      item.wrap = true;
      item.wrapUp = (Array.isArray(r.wrapUp) ? r.wrapUp : []).filter(DS_safeSel).slice(0, 3);
    }
    if (item.scale !== 100 || item.wrap) out.custom.push(item);
  }
  return out;
}

const stamp = () => new Date().toISOString().slice(0, 10).replace(/-/g, "");

$("export").onclick = () => {
  chrome.storage.local.get({ ...DS_DEFAULTS, ...Object.fromEntries(SLOTS.map((k) => [k, null])) }, (all) => {
    const presets = {};
    for (const k of SLOTS) if (all[k]) presets[k] = { name: str(all[k].name, 40), data: clean(all[k].data) };
    const file = { app: "DigikarScaler", format: 1, exportedAt: new Date().toISOString(),
      settings: clean(all), presets };
    const url = URL.createObjectURL(new Blob([JSON.stringify(file, null, 2)], { type: "application/json" }));
    const a = Object.assign(document.createElement("a"), { href: url, download: `DigikarScaler-settings-${stamp()}.json` });
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
    $("exportMsg").className = "msg ok";
    $("exportMsg").textContent = "保存しました（ダウンロードフォルダ）";
  });
};

let loaded = null;
$("file").onchange = async () => {
  loaded = null;
  $("import").disabled = true;
  $("importMsg").textContent = "";
  const f = $("file").files[0];
  if (!f) return;
  try {
    if (f.size > 1024 * 1024) throw new Error("ファイルが大きすぎます");
    const j = JSON.parse(await f.text());
    if (!j || j.app !== "DigikarScaler" || !j.settings) throw new Error("DigikarScaler の設定ファイルではありません");
    const settings = clean(j.settings);
    const presets = {};
    for (const k of SLOTS) {
      const p = j.presets && j.presets[k];
      if (p && p.data) presets[k] = { name: str(p.name, 40) || `プリセット${k.slice(6)}`, data: clean(p.data) };
    }
    loaded = { settings, presets };
    const names = Object.values(presets).map((p) => "「" + p.name + "」").join("、");
    $("preview").style.display = "block";
    $("preview").textContent =
      `画面全体 ${settings.zoom}% ／ 大きさを変えた所 ${settings.custom.length + Object.keys(settings.parts).length} か所` +
      `（折り返し ${settings.custom.filter((r) => r.wrap).length}）／ プリセット ${Object.keys(presets).length} 件${names ? "：" + names : ""}` +
      (j.exportedAt ? ` ／ 書き出した日時 ${str(j.exportedAt, 30)}` : "");
    $("import").disabled = false;
  } catch (e) {
    $("preview").style.display = "none";
    $("importMsg").className = "msg ng";
    $("importMsg").textContent = "読み込めません：" + (e instanceof SyntaxError ? "ファイルの形式が違います" : e.message);
  }
};

$("import").onclick = () => {
  if (!loaded) return;
  const patch = { ...loaded.settings };
  if ($("withPresets").checked) Object.assign(patch, loaded.presets);
  chrome.storage.local.set(patch, () => {
    $("importMsg").className = "msg ok";
    $("importMsg").textContent = "読み込みました。デジカルの画面にすぐ反映されます。";
    $("import").disabled = true;
  });
};
