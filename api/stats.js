// Returns the visitor metrics for the metrics page. Needs a signed-in session.
import { P, json, redis, storeConfig, hasSession, lastDays, TZ } from "./_lib.js";

const DIMS = ["page", "entry", "ref", "utm", "country", "city", "device", "browser", "os", "screen", "lang", "hour", "section", "scroll", "reach", "click"];

const toObj = (arr) => {
  const o = {};
  if (Array.isArray(arr)) for (let i = 0; i < arr.length; i += 2) o[arr[i]] = Number(arr[i + 1]) || 0;
  return o;
};

export async function GET(req) {
  if (!hasSession(req)) return json({ error: "signed-out" }, 401);
  if (!storeConfig()) return json({ error: "no-store" }, 503);
  const url = new URL(req.url);
  const n = Math.max(1, Math.min(90, parseInt(url.searchParams.get("days") || "30", 10) || 30));
  const days = lastDays(n);

  const cmds = [];
  days.forEach((d) => {
    cmds.push(["HGETALL", P + "d:" + d + ":n"], ["PFCOUNT", P + "d:" + d + ":uv"]);
    DIMS.forEach((k) => cmds.push(["HGETALL", P + "d:" + d + ":" + k]));
  });
  const now = Date.now();
  cmds.push(["ZCOUNT", P + "live", now - 5 * 60 * 1000, "+inf"], ["LRANGE", P + "recent", 0, 49]);

  try {
    const r = await redis(cmds);
    const per = 2 + DIMS.length;
    const totals = {};
    const dims = Object.fromEntries(DIMS.map((k) => [k, {}]));
    const daily = days.map((d, i) => {
      const base = i * per;
      const t = toObj(r[base]);
      const uv = Number(r[base + 1]) || 0;
      for (const [k, v] of Object.entries(t)) totals[k] = (totals[k] || 0) + v;
      totals.uv = (totals.uv || 0) + uv;
      DIMS.forEach((k, j) => {
        const o = toObj(r[base + 2 + j]);
        for (const [f, v] of Object.entries(o)) dims[k][f] = (dims[k][f] || 0) + v;
      });
      return { day: d, uv, pv: t.pv || 0, visits: t.visits || 0, demo: t.demo || 0 };
    });
    const live = Number(r[days.length * per]) || 0;
    const ids = (r[days.length * per + 1] || []).slice(0, 50);

    let recent = [];
    if (ids.length) {
      const vr = await redis(ids.map((id) => ["HGETALL", P + "v:" + id]));
      recent = vr.map((x) => {
        const o = {};
        if (Array.isArray(x)) for (let i = 0; i < x.length; i += 2) o[x[i]] = x[i + 1];
        return o;
      }).filter((o) => o.t).map((o) => ({
        t: Number(o.t), page: o.page, src: o.src, place: o.place, dev: o.dev,
        eng: Number(o.eng) || 0, scroll: Number(o.scroll) || 0, demo: o.demo || "", pages: Number(o.pages) || 1,
        sections: Object.keys(o).filter((k) => k.startsWith("s:")).length,
      }));
    }
    return json({ tz: TZ, days: n, from: days[0], to: days[days.length - 1], totals, daily, dims, live, recent, test: !P.startsWith("ra:") });
  } catch (err) {
    return json({ error: "store-error" }, 502);
  }
}
