// Renders the website's avatar decoration artwork (src/components/decorations) to plain SVG strings,
// so the native app draws exactly the same shapes. No path is copied by hand.
// Usage (repo root): TS_PATH=... REACT_PATH=... node android/mizaki-native/tools/gen-decorations.mjs
// Output: android/mizaki-native/app/src/main/assets/decorations/decorations.json
import { createRequire } from "node:module";
import { readFileSync, writeFileSync, mkdirSync, existsSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve, join } from "node:path";

const require = createRequire(import.meta.url);
const ts = require(process.env.TS_PATH || "typescript");
const reactDir = process.env.REACT_PATH || dirname(require.resolve("react/package.json"));
const reactDomDir = process.env.REACT_DOM_PATH || join(dirname(reactDir), "react-dom");
const React = require(reactDir);
const { renderToStaticMarkup } = require(join(reactDomDir, "server"));

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "../../..");
const decoDir = resolve(root, "src/components/decorations");

const cache = new Map();
function load(file) {
  if (cache.has(file)) return cache.get(file).exports;
  const source = readFileSync(file, "utf8");
  const js = ts.transpileModule(source, {
    fileName: file,
    compilerOptions: {
      module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2020, esModuleInterop: true,
    },
  }).outputText;
  const mod = { exports: {} };
  cache.set(file, mod);
  const localRequire = (spec) => {
    if (spec === "react") return React;
    if (spec === "react/jsx-runtime") return require(join(reactDir, "jsx-runtime"));
    if (spec.startsWith(".")) {
      const base = resolve(dirname(file), spec);
      for (const candidate of [base, base + ".ts", base + ".tsx", base.replace(/\.ts$/, ".ts")]) {
        if (existsSync(candidate) && statSync(candidate).isFile()) return load(candidate);
      }
      throw new Error(`Cannot resolve ${spec} from ${file}`);
    }
    return require(spec);
  };
  new Function("module", "exports", "require", js)(mod, mod.exports, localRequire);
  return mod.exports;
}

const index = load(resolve(decoDir, "index.tsx"));
const catalog = load(resolve(decoDir, "catalog.ts"));
const art = {
  ...load(resolve(decoDir, "art-static.tsx")).STATIC_ART,
  ...load(resolve(decoDir, "art-animated.tsx")).ANIMATED_ART,
  ...load(resolve(decoDir, "art-extra.tsx")).EXTRA_ART,
};

const layer = (Component, u) => {
  if (!Component) return null;
  const svg = renderToStaticMarkup(React.createElement("svg", { viewBox: "0 0 100 100" }, React.createElement(Component, { u })));
  return svg.replace(/^<svg[^>]*>/, "").replace(/<\/svg>$/, "");
};

const items = {};
for (const info of catalog.DECORATIONS) {
  const a = art[info.id];
  if (!a) throw new Error(`Catalogue entry without artwork: ${info.id}`);
  items[info.id] = {
    id: info.id, name: info.name, kind: info.kind, tone: info.tone.startsWith("var(") ? "accent" : info.tone,
    price: info.price, blurb: info.blurb,
    back: layer(a.Back, "b"), front: layer(a.Front, "f"),
  };
}
const orphan = Object.keys(art).filter((id) => !items[id]);
if (orphan.length) throw new Error(`Artwork without catalogue entry: ${orphan.join(", ")}`);

// ---------- Animations: read straight from src/styles/decorations.css ----------
const css = readFileSync(resolve(root, "src/styles/decorations.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");

// Top-level rule scan: { selector, body } pairs, with @media blocks skipped and @keyframes handled apart.
function scan(text) {
  const rules = [];
  let i = 0;
  while (i < text.length) {
    const open = text.indexOf("{", i);
    if (open < 0) break;
    const head = text.slice(i, open).trim();
    let depth = 1, j = open + 1;
    while (j < text.length && depth > 0) { if (text[j] === "{") depth++; else if (text[j] === "}") depth--; j++; }
    rules.push({ head, body: text.slice(open + 1, j - 1) });
    i = j;
  }
  return rules;
}
const decls = (body) => Object.fromEntries(body.split(";").map((d) => d.trim()).filter(Boolean).map((d) => {
  const k = d.indexOf(":");
  return [d.slice(0, k).trim(), d.slice(k + 1).trim()];
}));

const num = (v) => parseFloat(v);
// "translate(1.8px, 0.5px) scale(0.92, 1.16) rotate(45deg)" -> {tx, ty, sx, sy, rot}
function transformOf(value) {
  const t = { tx: 0, ty: 0, sx: 1, sy: 1, rot: 0 };
  if (value === "none") return t;
  for (const m of value.matchAll(/(translateX|translateY|translate|scaleY|scaleX|scale|rotate)\(([^)]*)\)/g)) {
    const a = m[2].split(",").map((x) => num(x));
    switch (m[1]) {
      case "translate": t.tx = a[0]; t.ty = a[1] ?? 0; break;
      case "translateX": t.tx = a[0]; break;
      case "translateY": t.ty = a[0]; break;
      case "scale": t.sx = a[0]; t.sy = a[1] ?? a[0]; break;
      case "scaleX": t.sx = a[0]; break;
      case "scaleY": t.sy = a[0]; break;
      case "rotate": t.rot = a[0]; break;
    }
  }
  return t;
}

const keyframes = {};
for (const rule of scan(css)) {
  const m = rule.head.match(/^@keyframes\s+([\w-]+)$/);
  if (!m) continue;
  const tracks = { transform: [], opacity: [] };
  for (const step of scan(rule.body)) {
    const pcts = step.head.split(",").map((x) => x.trim()).map((x) => (x === "from" ? 0 : x === "to" ? 100 : parseFloat(x)));
    const d = decls(step.body);
    for (const pct of pcts) {
      if (d.transform) { const t = transformOf(d.transform); tracks.transform.push([pct, t.tx, t.ty, t.sx, t.sy, t.rot]); }
      if (d.opacity) tracks.opacity.push([pct, num(d.opacity)]);
    }
  }
  for (const k of Object.keys(tracks)) tracks[k].sort((a, b) => a[0] - b[0]);
  keyframes[m[1]] = tracks;
}

// Per-class settings: the shared rule gives duration/delay defaults, each class gives name, timing and origin.
const classes = {};
const modifiers = {};
for (const rule of scan(css)) {
  if (rule.head.startsWith("@")) continue;
  const d = decls(rule.body);
  const selectors = rule.head.split(",").map((x) => x.trim());
  for (const sel of selectors) {
    const single = sel.match(/^\.(d-[\w-]+)$/);
    const dual = sel.match(/^\.(d-[\w-]+)\.(d-[\w-]+)$/);
    if (single && d["animation-name"] !== undefined || single && (d["transform-box"] || d["opacity"] !== undefined)) {
      const c = (classes[single[1]] ??= { timing: "linear", box: "none", ox: 0, oy: 0, base: null });
      if (d["animation-name"]) c.name = d["animation-name"];
      if (d["animation-timing-function"]) c.timing = d["animation-timing-function"];
      if (d["transform-box"]) c.box = d["transform-box"] === "view-box" ? "view" : "fill";
      if (d["transform-origin"]) {
        const parts = d["transform-origin"].split(/\s+/);
        if (parts[0] === "center") { c.ox = 0.5; c.oy = 0.5; }
        else if (c.box === "view") { c.ox = num(parts[0]); c.oy = num(parts[1]); }
        else { c.ox = num(parts[0]) / 100; c.oy = num(parts[1]) / 100; }
      }
      if (d.opacity !== undefined) c.base = num(d.opacity);
    } else if (single && d["animation-timing-function"]) {
      (classes[single[1]] ??= { timing: "linear", box: "none", ox: 0, oy: 0, base: null }).timing = d["animation-timing-function"];
    }
    if (dual) {
      if (d["animation-direction"] === "reverse") modifiers[`${dual[1]}.${dual[2]}`] = { reverse: true };
      if (d["animation-name"]) modifiers[`${dual[1]}.${dual[2]}`] = { name: d["animation-name"] };
    }
  }
}
// The shared rule lists every animated class; the ones without their own timing keep linear.
const shared = scan(css).find((r) => r.head.includes(".d-spin") && r.head.includes(".d-fall") && r.body.includes("animation-duration"));
if (!shared) throw new Error("decorations.css: shared animation rule not found");
for (const sel of shared.head.split(",").map((x) => x.trim())) {
  const m = sel.match(/^\.(d-[\w-]+)$/);
  if (m) classes[m[1]] ??= { timing: "linear", box: "none", ox: 0, oy: 0, base: null };
}
for (const [cls, c] of Object.entries(classes)) {
  if (!c.name || !keyframes[c.name]) throw new Error(`decorations.css: ${cls} has no keyframes (${c.name})`);
}
for (const [k, mod] of Object.entries(modifiers)) {
  if (mod.name && !keyframes[mod.name]) throw new Error(`decorations.css: ${k} has no keyframes`);
}
// Every class the artwork uses must be known.
const used = new Set();
for (const it of Object.values(items)) for (const layerSvg of [it.back, it.front]) {
  for (const m of (layerSvg ?? "").matchAll(/class="([^"]*)"/g)) m[1].split(/\s+/).filter(Boolean).forEach((c) => used.add(c));
}
const known = new Set([...Object.keys(classes), "d-rev", "d-soft"]);
const unknown = [...used].filter((c) => !known.has(c));
if (unknown.length) throw new Error(`Artwork uses animation classes missing from decorations.css: ${unknown.join(", ")}`);

const out = {
  note: "GENERATED by android/mizaki-native/tools/gen-decorations.mjs from src/components/decorations. Do not edit by hand.",
  order: catalog.DECORATIONS.map((d) => d.id),
  items,
  anim: { keyframes, classes, modifiers },
};
const dest = resolve(root, "android/mizaki-native/app/src/main/assets/decorations");
mkdirSync(dest, { recursive: true });
const json = JSON.stringify(out);
writeFileSync(resolve(dest, "decorations.json"), json);
console.log(`decorations=${Object.keys(items).length} keyframes=${Object.keys(keyframes).length} classes=${Object.keys(classes).length} bytes=${json.length}`);
