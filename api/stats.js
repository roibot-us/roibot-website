// Returns the visitor metrics for the metrics page. Needs a signed-in session.
import { P, json, counted, storeConfig, hasSession, lastDays, startOfDay, usageKey, TZ, MONTHLY_COMMANDS, PAUSE_AT } from "./_lib.js";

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
  const n = Math.max(1, Math.min(400, parseInt(url.searchParams.get("days") || "30", 10) || 30));
  const days = lastDays(n);

  const cmds = [];
  days.forEach((d) => {
    cmds.push(["HGETALL", P + "d:" + d + ":n"], ["PFCOUNT", P + "d:" + d + ":uv"]);
    DIMS.forEach((k) => cmds.push(["HGETALL", P + "d:" + d + ":" + k]));
  });
  const now = Date.now();
  const since = startOfDay(days[0]);
  cmds.push(
    ["ZCOUNT", P + "live", now - 5 * 60 * 1000, "+inf"],
    ["ZCOUNT", P + "visits", since, "+inf"],
    ["ZCARD", P + "visits"],
    ["HGET", usageKey(), "cmds"],
    ["DBSIZE"],
  );

  try {
    const { results: r } = await counted(cmds);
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
    const at = days.length * per;
    const store = {
      commands: Number(r[at + 3]) || 0, commandLimit: MONTHLY_COMMANDS, pauseAt: PAUSE_AT,
      visitsKept: Number(r[at + 2]) || 0, keys: Number(r[at + 4]) || 0,
      // about 1 KB per kept visit plus small daily counters; the free plan holds 250 MB
      estMB: Math.round(((Number(r[at + 2]) || 0) * 1 + (Number(r[at + 4]) || 0) * 0.2) / 102.4) / 10, storageLimitMB: 250,
    };
    return json({ tz: TZ, days: n, from: days[0], to: days[days.length - 1], since, totals, daily, dims,
      live: Number(r[at]) || 0, visitsInRange: Number(r[at + 1]) || 0, store, test: !P.startsWith("ra:") });
  } catch (err) {
    return json({ error: "store-error" }, 502);
  }
}
