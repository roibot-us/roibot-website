// Every visit in a window of days, for the visit explorer on the metrics page. Needs a signed-in session.
// One store command per day: visits live as "<visit>|<field>" in one hash per day.
// The page asks in windows of up to 31 days (?days=31&skip=0, then skip=31, ...) to keep each answer small.
// Rows are compact arrays with repeated text replaced by an index into "dict".
import { P, json, counted, storeConfig, hasSession, lastDays } from "./_lib.js";

export const SECTIONS = ["hero", "problem", "platform", "product", "results", "solutions", "trust", "company", "contact"];
export const COLUMNS = ["t", "last", "page", "src", "utm", "place", "dev", "screen", "lang", "pages", "eng", "scroll", "sections", "clicks", "demo", "who", "geo", "ld", "cl", "lk"];
const TEXT = new Set(["page", "src", "utm", "place", "dev", "screen", "lang", "demo", "who", "geo", "cl", "lk"]);
export const CLICK_SEP = "\u001f"; // between click names in "cl"

export function parseDay(arr) {
  const byVisit = new Map();
  if (Array.isArray(arr)) for (let i = 0; i < arr.length; i += 2) {
    const k = arr[i], bar = k.indexOf("|");
    if (bar < 1) continue;
    const id = k.slice(0, bar), field = k.slice(bar + 1);
    if (!byVisit.has(id)) byVisit.set(id, {});
    byVisit.get(id)[field] = arr[i + 1];
  }
  const out = [];
  for (const [id, o] of byVisit) {
    if (!o.t) continue;
    let mask = 0;
    SECTIONS.forEach((sec, j) => { if (o["s:" + sec]) mask |= 1 << j; });
    const cl = Object.keys(o).filter((k) => k.startsWith("c:")).map((k) => k.slice(2)).sort().join(CLICK_SEP);
    out.push({
      id, t: Number(o.t), last: Number(o.last) || Number(o.t), page: o.page || "/", src: o.src || "Direct", utm: o.utm || "",
      place: o.place || "", dev: o.dev || "", screen: o.screen || "", lang: o.lang || "",
      pages: Number(o.pages) || 1, eng: Number(o.eng) || 0, scroll: Number(o.scroll) || 0, sections: mask,
      clicks: Number(o.clicks) || 0, demo: o.demo || "",
      who: o.who || "", geo: o.geo || "", ld: Number(o.ld) || 0, cl, lk: o.lk || "",
    });
  }
  return out;
}

export async function GET(req) {
  if (!hasSession(req)) return json({ error: "signed-out" }, 401);
  if (!storeConfig()) return json({ error: "no-store" }, 503);
  const url = new URL(req.url);
  const days = Math.max(1, Math.min(31, parseInt(url.searchParams.get("days") || "31", 10) || 31));
  const skip = Math.max(0, Math.min(400, parseInt(url.searchParams.get("skip") || "0", 10) || 0));
  const all = lastDays(skip + days);
  const window = all.slice(0, days);
  try {
    const { results } = await counted(window.map((d) => ["HGETALL", P + "vd:" + d]));
    const dict = [], index = new Map();
    const code = (s) => { if (!index.has(s)) { index.set(s, dict.length); dict.push(s); } return index.get(s); };
    const rows = [];
    results.forEach((r) => parseDay(r).forEach((v) => rows.push(COLUMNS.map((c) => (TEXT.has(c) ? code(v[c]) : v[c])))));
    rows.sort((a, b) => b[0] - a[0]);
    return json({ from: window[0], to: window[window.length - 1], columns: COLUMNS, text: [...TEXT], sections: SECTIONS, dict, rows });
  } catch {
    return json({ error: "store-error" }, 502);
  }
}
