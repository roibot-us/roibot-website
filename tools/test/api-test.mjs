// Local test of the metrics functions against an in-memory stand-in for the Upstash REST API.
// Run: node tools/test/api-test.mjs   (not deployed; tools/ is in .vercelignore)
import http from "node:http";
import assert from "node:assert/strict";

const db = new Map();
const h = (k) => { if (!db.has(k)) db.set(k, new Map()); return db.get(k); };
function run([cmd, ...a]) {
  cmd = cmd.toUpperCase();
  switch (cmd) {
    case "HSETNX": { const m = h(a[0]); if (m.has(a[1])) return 0; m.set(a[1], String(a[2])); return 1; }
    case "HSET": h(a[0]).set(a[1], String(a[2])); return 1;
    case "HINCRBY": { const m = h(a[0]); const v = (Number(m.get(a[1])) || 0) + Number(a[2]); m.set(a[1], String(v)); return v; }
    case "HEXISTS": return db.get(a[0])?.has?.(a[1]) ? 1 : 0;
    case "HGETALL": { const m = db.get(a[0]); return m instanceof Map ? [...m].flat() : []; }
    case "EXPIRE": return 1;
    case "SET": { if (a.includes("NX") && db.has(a[0])) return null; db.set(a[0], a[1]); return "OK"; }
    case "GET": return db.get(a[0]) ?? null;
    case "INCR": { const v = (Number(db.get(a[0])) || 0) + 1; db.set(a[0], v); return v; }
    case "DEL": return db.delete(a[0]) ? 1 : 0;
    case "HDEL": { const m = db.get(a[0]); if (!(m instanceof Map)) return 0; let n = 0; a.slice(1).forEach((k) => { if (m.delete(k)) n++; }); return n; }
    case "PFADD": { if (!db.has(a[0])) db.set(a[0], new Set()); const s = db.get(a[0]); const b = s.size; a.slice(1).forEach((x) => s.add(x)); return s.size > b ? 1 : 0; }
    case "PFCOUNT": return db.get(a[0])?.size || 0;
    case "ZADD": { if (!db.has(a[0])) db.set(a[0], new Map()); db.get(a[0]).set(a[2], Number(a[1])); return 1; }
    case "ZREMRANGEBYSCORE": { const z = db.get(a[0]); if (!z) return 0; let n = 0; for (const [k, v] of z) if (v <= Number(a[2])) { z.delete(k); n++; } return n; }
    case "ZCOUNT": { const z = db.get(a[0]); if (!z) return 0; return [...z.values()].filter((v) => v >= Number(a[1])).length; }
    case "LPUSH": { if (!db.has(a[0])) db.set(a[0], []); db.get(a[0]).unshift(...a.slice(1)); return db.get(a[0]).length; }
    case "RPUSH": { if (!db.has(a[0])) db.set(a[0], []); db.get(a[0]).push(...a.slice(1)); return db.get(a[0]).length; }
    case "LTRIM": { const l = db.get(a[0]); if (l) l.splice(Number(a[2]) + 1); return "OK"; }
    case "LRANGE": { const l = db.get(a[0]) || [], e = Number(a[2]); return l.slice(Number(a[1]), e < 0 ? l.length + e + 1 : e + 1); }
    case "ZREM": { const z = db.get(a[0]); return z && z.delete(a[1]) ? 1 : 0; }
    case "ZCARD": return db.get(a[0])?.size || 0;
    case "HLEN": { const m = db.get(a[0]); return m instanceof Map ? m.size : 0; }
    case "HGET": { const m = db.get(a[0]); return m instanceof Map ? (m.get(a[1]) ?? null) : null; }
    case "DBSIZE": return db.size;
    case "ZREVRANGEBYSCORE": {
      const z = db.get(a[0]); if (!z) return [];
      const maxS = String(a[1]); const excl = maxS.startsWith("("); const max = maxS === "+inf" ? Infinity : Number(excl ? maxS.slice(1) : maxS);
      const min = Number(a[2]); const li = a.indexOf("LIMIT"); const off = li > 0 ? Number(a[li + 1]) : 0; const cnt = li > 0 ? Number(a[li + 2]) : Infinity;
      return [...z].filter(([, v]) => (excl ? v < max : v <= max) && v >= min).sort((x, y) => y[1] - x[1]).slice(off, off + cnt).flatMap(([k, v]) => [k, String(v)]);
    }
    default: throw new Error("unsupported " + cmd);
  }
}
const srv = http.createServer((req, res) => {
  let b = ""; req.on("data", (c) => (b += c)); req.on("end", () => {
    assert.equal(req.headers.authorization, "Bearer test-token");
    const out = JSON.parse(b).map((c) => ({ result: run(c) }));
    res.end(JSON.stringify(out));
  });
});
await new Promise((r) => srv.listen(0, r));
process.env.KV_REST_API_URL = "http://127.0.0.1:" + srv.address().port;
process.env.KV_REST_API_TOKEN = "test-token";
process.env.METRICS_PASSWORD = "local-test-only";
process.env.VERCEL_ENV = "production";

const { POST: collect } = await import("../../api/collect.js");
const login = await import("../../api/session.js");
const { GET: stats } = await import("../../api/stats.js");
const linksApi = await import("../../api/links.js");
const { GET: botsApi } = await import("../../api/bots.js");
const { default: middleware } = await import("../../middleware.js");
const { botInfo } = await import("../../api/_bots.js");
const { GET: visitsApi } = await import("../../api/visits.js");

const UA_MAC = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15";
const UA_PHONE = "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36";
const send = (body, ua = UA_MAC, ip = "203.0.113.5", extra = {}) => collect(new Request("https://www.roibot.us/api/collect", {
  method: "POST", body: JSON.stringify(body),
  headers: { "user-agent": ua, "x-forwarded-for": ip, "x-vercel-ip-country": "US", "x-vercel-ip-city": "San%20Jose", ...extra },
}));

// visit 1: Mac, from LinkedIn with UTM, engaged 45 s, scrolled to 75%, clicked Book a demo twice
let r = await send({ t: "pv", v: "visitAAAA1", p: "/", r: "www.linkedin.com", u: { s: "linkedin", m: "social", c: "launch" }, w: 1440, l: "en-US", ld: 1200 }, UA_MAC, "203.0.113.5", { "x-vercel-ip-latitude": "37.3394", "x-vercel-ip-longitude": "-121.895" });
assert.equal(r.status, 204);
await send({ t: "pv", v: "visitAAAA1", p: "/privacy/", r: "", w: 1440, l: "en-US" }); // second page, same visit
await send({ t: "eng", v: "visitAAAA1", ms: 8000, sc: [25, 50], sec: ["hero", "problem"] });
await send({ t: "eng", v: "visitAAAA1", ms: 37000, sc: [75, 25], sec: ["platform", "bogus"] });
await send({ t: "clk", v: "visitAAAA1", k: "demo", n: "Book a demo (hero)" });
await send({ t: "clk", v: "visitAAAA1", k: "demo", n: "Book a demo (header)" });
// visit 2: phone in Germany, 4 s
await send({ t: "pv", v: "visitBBBB2", p: "/", r: "", w: 390, l: "de-DE", ld: 2400, k: "abc234" }, UA_PHONE, "198.51.100.7", { "x-vercel-ip-country": "DE", "x-vercel-ip-city": "M%C3%BCnchen" });
await send({ t: "eng", v: "visitBBBB2", ms: 4000, sc: [], sec: ["hero"] }, UA_PHONE, "198.51.100.7");
// a bot, an event for an unknown visit, junk
await send({ t: "pv", v: "visitCCCC3", p: "/" }, "Googlebot/2.1 (+http://www.google.com/bot.html)");
await send({ t: "eng", v: "nosuchvisit", ms: 99999 });
r = await collect(new Request("https://www.roibot.us/api/collect", { method: "POST", body: "not json" }));
assert.equal(r.status, 204);

// stats needs a session
r = await stats(new Request("https://www.roibot.us/api/stats?days=7"));
assert.equal(r.status, 401);
r = await login.POST(new Request("https://www.roibot.us/api/session", { method: "POST", body: JSON.stringify({ password: "wrong" }), headers: { "x-forwarded-for": "1.2.3.4" } }));
assert.equal(r.status, 401);
r = await login.POST(new Request("https://www.roibot.us/api/session", { method: "POST", body: JSON.stringify({ password: "local-test-only" }), headers: { "x-forwarded-for": "1.2.3.4" } }));
assert.equal(r.status, 200);
const setCookie = r.headers.get("set-cookie");
assert.match(setCookie, /HttpOnly; Secure; SameSite=Strict/);
const cookie = setCookie.split(";")[0];
// forged cookie fails
r = await stats(new Request("https://www.roibot.us/api/stats?days=7", { headers: { cookie: "rm_session=9999999999999.abc" } }));
assert.equal(r.status, 401);

r = await stats(new Request("https://www.roibot.us/api/stats?days=7", { headers: { cookie } }));
assert.equal(r.status, 200);
const s = await r.json();
const t = s.totals;
assert.equal(t.pv, 3); assert.equal(t.visits, 2); assert.equal(t.uv, 2); assert.equal(t.bots, undefined);
assert.equal(t.eng_ms, 49000); assert.equal(t.engaged, 1); assert.equal(t.demo, 2); assert.equal(t.demo_visits, 1);
assert.equal(t.ld_n, 2); assert.equal(t.ld_sum, 3600);
assert.equal(s.dims.ref["linkedin.com"], 1); assert.equal(s.dims.ref.Direct, 1);
assert.equal(s.dims.utm["linkedin / social / launch"], 1);
assert.equal(s.dims.country.US, 1); assert.equal(s.dims.country.DE, 1);
assert.equal(s.dims.city["München, DE"], 1);
assert.equal(s.dims.device.Desktop, 1); assert.equal(s.dims.device.Phone, 1);
assert.equal(s.dims.browser.Safari, 1); assert.equal(s.dims.browser.Chrome, 1);
assert.equal(s.dims.os.macOS, 1); assert.equal(s.dims.os.Android, 1);
assert.equal(s.dims.page["/"], 2); assert.equal(s.dims.page["/privacy/"], 1);
assert.deepEqual(s.dims.scroll, { 25: 1, 50: 1, 75: 1 });
assert.deepEqual(s.dims.reach, { 10: 1, 30: 1 });
assert.deepEqual(s.dims.section, { hero: 2, problem: 1, platform: 1 });
assert.equal(s.dims.click["demo: Book a demo (hero)"], 1);
assert.equal(s.dims.lang.de, 1);
assert.equal(s.live, 2);
assert.equal(s.visitsInRange, 2);
assert.ok(s.store.commands > 0 && s.store.commandLimit === 500000);
assert.equal(s.store.visitsKept, 2);
const decode = (j) => j.rows.map((row) => Object.fromEntries(j.columns.map((c, i) => [c, j.text.includes(c) ? j.dict[row[i]] : row[i]])));
// the visit explorer data: every visit of the window, one store command per day
r = await visitsApi(new Request("https://www.roibot.us/api/visits?days=7", { headers: { cookie } }));
const vj = await r.json();
const vis = decode(vj);
assert.equal(vis.length, 2);
const v1 = vis.find((v) => v.demo);
assert.equal(v1.demo, "Book a demo (hero)"); assert.equal(v1.pages, 2); assert.equal(v1.eng, 45000);
assert.equal(v1.sections, 0b111); assert.equal(v1.clicks, 2); assert.equal(v1.utm, "linkedin / social / launch"); assert.equal(v1.scroll, 75);
assert.equal(v1.place, "San Jose, US"); assert.equal(v1.dev, "Desktop · Safari · macOS");
// map position rounded to about 10 km, a daily visitor code, load time and the names of what was clicked
assert.equal(v1.geo, "37.3,-121.9"); assert.match(v1.who, /^[0-9a-f]{10}$/); assert.equal(v1.ld, 1200);
assert.deepEqual(v1.cl.split("\u001f"), ["demo: Book a demo (header)", "demo: Book a demo (hero)"]);
const v2 = vis.find((v) => !v.demo);
assert.equal(v2.geo, ""); assert.notEqual(v2.who, v1.who); assert.equal(v2.cl, "");
assert.equal(v2.lk, "abc234"); assert.equal(v1.lk, "");
// a bad link code is ignored
await send({ t: "pv", v: "visitBADLK1", p: "/", k: "<script>" });
assert.ok(![...db.values()].some((m) => m instanceof Map && m.get("visitBADLK1|lk")));

// stats ?lite=1 skips the breakdowns
const lite = await (await stats(new Request("https://www.roibot.us/api/stats?days=7&lite=1", { headers: { cookie } }))).json();
assert.equal(lite.totals.visits, 3); assert.deepEqual(lite.dims.country, {});

// named links: signed-in only, add, list, delete; names stay in the store
r = await linksApi.POST(new Request("https://www.roibot.us/api/links", { method: "POST", body: JSON.stringify({ name: "Jane" }) }));
assert.equal(r.status, 401);
r = await linksApi.POST(new Request("https://www.roibot.us/api/links", { method: "POST", body: JSON.stringify({ name: "  Jane <b>Lee</b>, Acme  " }), headers: { cookie } }));
const made = await r.json();
assert.ok(made.ok); assert.match(made.link.code, /^[a-z0-9]{6}$/); assert.equal(made.link.name, "Jane bLee/b, Acme");
r = await linksApi.POST(new Request("https://www.roibot.us/api/links", { method: "POST", body: JSON.stringify({ name: "" }), headers: { cookie } }));
assert.equal(r.status, 400);
let ll = await (await linksApi.GET(new Request("https://www.roibot.us/api/links", { headers: { cookie } }))).json();
assert.equal(ll.links.length, 1); assert.equal(ll.links[0].code, made.link.code);
r = await linksApi.DELETE(new Request("https://www.roibot.us/api/links?code=" + made.link.code, { method: "DELETE", headers: { cookie } }));
assert.equal(r.status, 200);
ll = await (await linksApi.GET(new Request("https://www.roibot.us/api/links", { headers: { cookie } }))).json();
assert.equal(ll.links.length, 0);

// bots: names and kinds
assert.equal(botInfo("Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)").name, "Googlebot");
assert.equal(botInfo("Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; GPTBot/1.2; +https://openai.com/gptbot)").kind, "AI crawler");
assert.equal(botInfo("curl/8.4.0").name, "curl");
assert.equal(botInfo("Mozilla/5.0 (compatible; FooCrawler/1.0)").name, "FooCrawler");
assert.equal(botInfo(UA_MAC), null); assert.equal(botInfo(UA_PHONE), null);
assert.equal(botInfo("").name, "No browser name");
// middleware: people pass with nothing recorded; bots are noted after the response
const pending = [];
const ctx = { waitUntil: (p) => pending.push(p) };
assert.equal(middleware(new Request("https://www.roibot.us/", { headers: { "user-agent": UA_MAC } }), ctx), undefined);
assert.equal(pending.length, 0);
middleware(new Request("https://www.roibot.us/assets/site.css", { headers: { "user-agent": "curl/8.4.0" } }), ctx);
assert.equal(pending.length, 0);
middleware(new Request("https://www.roibot.us/robots.txt", { headers: { "user-agent": "Mozilla/5.0 (compatible; GPTBot/1.2)", "x-vercel-ip-country": "US", "x-forwarded-for": "203.0.113.99" } }), ctx);
middleware(new Request("https://www.roibot.us/wp-login.php?x=1", { headers: { "user-agent": "python-requests/2.31", "x-vercel-ip-country": "NL" } }), ctx);
assert.equal(pending.length, 2);
await Promise.all(pending);
const bj = await (await botsApi(new Request("https://www.roibot.us/api/bots?days=7", { headers: { cookie } }))).json();
// Googlebot ran the page script earlier (visitCCCC3), plus the page requests here
assert.equal(bj.daily.reduce((a, d) => a + d.total, 0), 3);
assert.equal(bj.daily.reduce((a, d) => a + d.detailed, 0), 3);
const byName = (n) => bj.rows.filter((x) => x.n === n);
assert.equal(byName("GPTBot (OpenAI)").length, 1); assert.equal(byName("Googlebot").length, 1);
const py = byName("Python script")[0];
assert.equal(py.k, "Script or tool"); assert.equal(py.p, "/wp-login.php?…"); assert.equal(py.c, "NL"); assert.equal(py.v, "Asked for the page");
assert.equal(byName("Googlebot")[0].v, "Ran the page script");
// a bot's source is a short code, the same for the same network, and never the address
const gpt = byName("GPTBot (OpenAI)")[0];
assert.match(gpt.s, /^[0-9a-f]{10}$/);
assert.ok(!JSON.stringify(bj).includes("203.0.113.99"));
// the same bot from the same network again gets the same source code
middleware(new Request("https://www.roibot.us/", { headers: { "user-agent": "Mozilla/5.0 (compatible; GPTBot/1.2)", "x-vercel-ip-country": "US", "x-forwarded-for": "203.0.113.99" } }), ctx);
await Promise.all(pending);
const bj2 = await (await botsApi(new Request("https://www.roibot.us/api/bots?days=7", { headers: { cookie } }))).json();
const gpts = bj2.rows.filter((x) => x.n === "GPTBot (OpenAI)");
assert.equal(gpts.length, 2); assert.equal(gpts[0].s, gpts[1].s); assert.equal(gpts[0].p, "/robots.txt"); assert.equal(gpts[1].p, "/");
assert.equal(bj2.detailDays, 90);
r = await botsApi(new Request("https://www.roibot.us/api/bots?days=7"));
assert.equal(r.status, 401);
r = await visitsApi(new Request("https://www.roibot.us/api/visits?days=7"));
assert.equal(r.status, 401);
// many visits all come back
for (let i = 0; i < 120; i++) await send({ t: "pv", v: "bulkvisit" + String(i).padStart(3, "0"), p: "/", w: 800, l: "en" }, UA_MAC, "192.0.2." + (i % 250));
const big = decode(await (await visitsApi(new Request("https://www.roibot.us/api/visits?days=31", { headers: { cookie } }))).json());
assert.equal(big.length, 123);
// an older window holds none of today's visits
const older = decode(await (await visitsApi(new Request("https://www.roibot.us/api/visits?days=31&skip=31", { headers: { cookie } }))).json());
assert.equal(older.length, 0);
// a visit that started yesterday keeps its events on yesterday's record
const yday = Date.now() - 86400000;
await send({ t: "pv", v: "yesterdayv1", vs: yday, p: "/", w: 800 });
await send({ t: "eng", v: "yesterdayv1", vs: yday, ms: 12000, sc: [25], sec: [] });
const all2 = decode(await (await visitsApi(new Request("https://www.roibot.us/api/visits?days=3", { headers: { cookie } }))).json());
assert.equal(all2.filter((v) => v.eng === 12000).length, 1);
const ydayKey = [...db.keys()].find((k) => k.includes(":vd:") && [...db.get(k).keys()].includes("yesterdayv1|eng"));
assert.ok(ydayKey && !ydayKey.endsWith(new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles" }).format(new Date())), "yesterday's visit stored on " + ydayKey);
// junk events for unknown visits leave nothing behind
assert.ok(![...db.values()].some((m) => m instanceof Map && [...m.keys()].some((k) => k.startsWith("nosuchvisit|"))));
// nothing that looks like an IP is stored
for (const [k, v] of db) { if (k.includes("bulkvisit")) continue; const txt = k + JSON.stringify(v instanceof Map ? [...v] : v instanceof Set ? [...v] : v); assert.ok(!/203\.0\.113|198\.51\.100/.test(txt), "IP stored in " + k); }

// rate limit: 10 wrong tries then 429
let last;
for (let i = 0; i < 11; i++) last = await login.POST(new Request("https://x/api/session", { method: "POST", body: JSON.stringify({ password: "nope" }), headers: { "x-forwarded-for": "9.9.9.9" } }));
assert.equal(last.status, 429);
console.log("all metrics API checks passed");
srv.close();
