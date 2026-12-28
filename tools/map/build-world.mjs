// Builds k7q2x/world.json: country outlines for the visitor map, already projected (Natural Earth 1, 960 px wide).
// One-time tool, not part of the site. Run from a scratch folder that has these installed:
//   npm i d3-geo@3.1.1 topojson-client@3.1.0 world-atlas@2.0.2 i18n-iso-countries
//   node /path/to/roibot-website/tools/map/build-world.mjs /path/to/roibot-website/k7q2x/world.json
// Outlines: Natural Earth 1:110m (public domain) via world-atlas (ISC licence).
import { createRequire } from "node:module";
import { writeFileSync } from "node:fs";
const require = createRequire(process.cwd() + "/");
const { geoNaturalEarth1, geoPath, geoCentroid } = require("d3-geo");
const { feature } = require("topojson-client");
const topo = require("world-atlas/countries-110m.json");
const codes = require("i18n-iso-countries/codes.json"); // [alpha2, alpha3, numeric, ...]
const byNum = Object.fromEntries(codes.map((c) => [c[2], c[0]]));
const extra = { Kosovo: "XK", "N. Cyprus": "CY", Somaliland: "SO" };

const all = feature(topo, topo.objects.countries).features.filter((f) => f.id !== "010"); // no Antarctica
const W = 960;
const proj = geoNaturalEarth1().fitWidth(W, { type: "FeatureCollection", features: all });
const path = geoPath(proj);
const [[, y0], [, y1]] = path.bounds({ type: "FeatureCollection", features: all });
const H = Math.ceil(y1 + Math.max(0, -y0));
proj.translate([proj.translate()[0], proj.translate()[1] - Math.min(0, y0)]);
const round = (s) => s.replace(/-?\d+\.\d+/g, (n) => (Math.round(Number(n) * 10) / 10).toString());
const countries = all.map((f) => {
  const cc = byNum[f.id] || extra[f.properties.name] || "";
  const [cx, cy] = proj(geoCentroid(f));
  return { cc, name: f.properties.name, d: round(path(f)), c: [Math.round(cx * 10) / 10, Math.round(cy * 10) / 10] };
}).filter((c) => c.d);
const out = { w: W, h: H, k: proj.scale(), t: proj.translate(), source: "Natural Earth 1:110m via world-atlas", countries };
writeFileSync(process.argv[2] || "world.json", JSON.stringify(out));
console.log("countries", countries.length, "no code", countries.filter((c) => !c.cc).map((c) => c.name), "size", JSON.stringify(out).length, "h", H, "k", proj.scale(), proj.translate());
