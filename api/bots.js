// Bot requests for the metrics page, kept apart from visitors. Needs a signed-in session.
// Like /api/visits it answers a window of days (?days=15&skip=0, at most 15 so the answer stays small): per day, the bot total
// and the detailed records (the first few hundred requests of each day).
import { P, json, counted, storeConfig, hasSession, lastDays } from "./_lib.js";
import { BOT_DAILY_DETAIL, BOT_DETAIL_DAYS } from "./_bots.js";

export async function GET(req) {
  if (!hasSession(req)) return json({ error: "signed-out" }, 401);
  if (!storeConfig()) return json({ error: "no-store" }, 503);
  const url = new URL(req.url);
  const days = Math.max(1, Math.min(15, parseInt(url.searchParams.get("days") || "15", 10) || 15));
  const skip = Math.max(0, Math.min(400, parseInt(url.searchParams.get("skip") || "0", 10) || 0));
  const window = lastDays(skip + days).slice(0, days);
  try {
    const cmds = [];
    window.forEach((d) => cmds.push(["HGET", P + "bd:" + d, "total"], ["LRANGE", P + "bl:" + d, 0, -1]));
    const { results } = await counted(cmds);
    const rows = [], daily = [];
    window.forEach((day, i) => {
      const list = results[i * 2 + 1] || [];
      let n = 0;
      list.forEach((s) => { try { const o = JSON.parse(s); if (o && o.t) { rows.push(o); n++; } } catch {} });
      daily.push({ day, total: Number(results[i * 2]) || 0, detailed: n });
    });
    return json({ from: window[0], to: window[window.length - 1], daily, rows, detailPerDay: BOT_DAILY_DETAIL, detailDays: BOT_DETAIL_DAYS });
  } catch { return json({ error: "store-error" }, 502); }
}
