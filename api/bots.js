// Bot traffic for the metrics page, kept apart from visitors. Needs a signed-in session.
// One store command per day plus one for the recent-requests list.
import { P, json, counted, storeConfig, hasSession, lastDays } from "./_lib.js";
import { BOT_DAILY_DETAIL } from "./_bots.js";

export async function GET(req) {
  if (!hasSession(req)) return json({ error: "signed-out" }, 401);
  if (!storeConfig()) return json({ error: "no-store" }, 503);
  const n = Math.max(1, Math.min(400, parseInt(new URL(req.url).searchParams.get("days") || "30", 10) || 30));
  const days = lastDays(n);
  try {
    const { results } = await counted([...days.map((d) => ["HGETALL", P + "bd:" + d]), ["LRANGE", P + "blog", 0, 499]]);
    const dims = { name: {}, kind: {}, cc: {}, path: {}, via: {} };
    let capped = 0;
    const daily = days.map((day, i) => {
      const arr = results[i] || [];
      let total = 0;
      for (let j = 0; j < arr.length; j += 2) {
        const k = arr[j], v = Number(arr[j + 1]) || 0;
        if (k === "total") { total = v; continue; }
        const c = k.indexOf(":");
        const dim = k.slice(0, c), name = k.slice(c + 1);
        if (dims[dim]) dims[dim][name] = (dims[dim][name] || 0) + v;
      }
      if (total > BOT_DAILY_DETAIL) capped++;
      return { day, total };
    });
    const from = new Date(days[0] + "T00:00:00-08:00").getTime() - 86400000;
    const recent = (results[days.length] || []).map((s) => { try { return JSON.parse(s); } catch { return null; } }).filter((x) => x && x.t >= from);
    return json({ daily, dims, recent, capped, detailPerDay: BOT_DAILY_DETAIL });
  } catch { return json({ error: "store-error" }, 502); }
}
