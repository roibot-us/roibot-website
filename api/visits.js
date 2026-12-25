// Every visit in the chosen date range, newest first, a page at a time; or all of them as a CSV file.
// Needs a signed-in session. Visits are kept as long as the daily totals (about 13 months).
import { P, json, counted, storeConfig, hasSession, lastDays, startOfDay, TZ } from "./_lib.js";

const PAGE = 50;
const CSV_MAX = 20000;
const SECTIONS = ["hero", "problem", "platform", "product", "results", "solutions", "trust", "company", "contact"];

function shape(id, x) {
  const o = {};
  if (Array.isArray(x)) for (let i = 0; i < x.length; i += 2) o[x[i]] = x[i + 1];
  if (!o.t) return null;
  return {
    id, t: Number(o.t), last: Number(o.last) || Number(o.t), page: o.page || "/", src: o.src || "Direct", utm: o.utm || "",
    place: o.place || "", dev: o.dev || "", screen: o.screen || "", lang: o.lang || "",
    pages: Number(o.pages) || 1, eng: Number(o.eng) || 0, scroll: Number(o.scroll) || 0,
    sections: SECTIONS.filter((s) => o["s:" + s]), clicks: Number(o.clicks) || 0, demo: o.demo || "",
  };
}

async function fetchPage(since, before, limit) {
  const max = before ? "(" + before : "+inf";
  const { results: [ids] } = await counted([["ZREVRANGEBYSCORE", P + "visits", max, since, "WITHSCORES", "LIMIT", 0, limit]]);
  const list = [];
  for (let i = 0; i < (ids || []).length; i += 2) list.push([ids[i], Number(ids[i + 1])]);
  if (!list.length) return { visits: [], next: null };
  const { results } = await counted(list.map(([id]) => ["HGETALL", P + "v:" + id]));
  const visits = list.map(([id], i) => shape(id, results[i])).filter(Boolean);
  return { visits, next: list.length === limit ? list[list.length - 1][1] : null };
}

const csvCell = (v) => {
  let s = String(v ?? "");
  if (/^[=+\-@]/.test(s)) s = "'" + s; // keep spreadsheet apps from running it as a formula
  return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
};

export async function GET(req) {
  if (!hasSession(req)) return json({ error: "signed-out" }, 401);
  if (!storeConfig()) return json({ error: "no-store" }, 503);
  const url = new URL(req.url);
  const n = Math.max(1, Math.min(400, parseInt(url.searchParams.get("days") || "30", 10) || 30));
  const days = lastDays(n);
  const since = startOfDay(days[0]);

  try {
    if (url.searchParams.get("format") === "csv") {
      const tf = new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" });
      const rows = [["When (Pacific)", "From", "Came via", "Campaign", "Device", "Screen", "Language", "First page", "Pages", "Engaged seconds", "Scrolled %", "Sections seen", "Clicks", "Book a demo"]];
      let before = null, count = 0;
      do {
        const { visits, next } = await fetchPage(since, before, 500);
        visits.forEach((v) => rows.push([tf.format(new Date(v.t)).replace(",", ""), v.place, v.src, v.utm, v.dev, v.screen, v.lang, v.page, v.pages, Math.round(v.eng / 1000), v.scroll, v.sections.join(" "), v.clicks, v.demo]));
        count += visits.length; before = next;
      } while (before && count < CSV_MAX);
      const body = "\ufeff" + rows.map((r) => r.map(csvCell).join(",")).join("\r\n") + "\r\n";
      return new Response(body, { headers: {
        "Content-Type": "text/csv; charset=utf-8", "Cache-Control": "no-store", "X-Robots-Tag": "noindex",
        "Content-Disposition": `attachment; filename="roibot-visits-${days[0]}-to-${days[days.length - 1]}.csv"`,
      } });
    }
    const before = Number(url.searchParams.get("before")) || null;
    const { visits, next } = await fetchPage(since, before, PAGE);
    return json({ visits, next, pageSize: PAGE });
  } catch {
    return json({ error: "store-error" }, 502);
  }
}
