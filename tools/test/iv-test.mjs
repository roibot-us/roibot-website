// Local test of the operator interview functions against an in-memory stand-in for the Upstash REST API.
// Run: node tools/test/iv-test.mjs   (not deployed; tools/ is in .vercelignore)
import http from "node:http";
import assert from "node:assert/strict";

const db = new Map();
function run([cmd, ...a]) {
  switch (cmd.toUpperCase()) {
    case "GET": return db.has(a[0]) ? db.get(a[0]) : null;
    case "SET": { if (a.includes("NX") && db.has(a[0])) return null; db.set(a[0], a[1]); return "OK"; }
    case "DEL": return db.delete(a[0]) ? 1 : 0;
    case "INCR": { const v = (Number(db.get(a[0])) || 0) + 1; db.set(a[0], v); return v; }
    case "EXPIRE": return 1;
    case "HINCRBY": { if (!db.has(a[0])) db.set(a[0], new Map()); const m = db.get(a[0]); const v = (Number(m.get(a[1])) || 0) + Number(a[2]); m.set(a[1], v); return v; }
    case "ZADD": { if (!db.has(a[0])) db.set(a[0], new Map()); db.get(a[0]).set(a[2], Number(a[1])); return 1; }
    case "ZREM": { const z = db.get(a[0]); let n = 0; if (z) a.slice(1).forEach((k) => { if (z.delete(k)) n++; }); return n; }
    case "ZREVRANGEBYSCORE": {
      const z = db.get(a[0]); if (!z) return [];
      const li = a.indexOf("LIMIT"); const cnt = li > 0 ? Number(a[li + 2]) : Infinity;
      const rows = [...z].sort((x, y) => y[1] - x[1]).slice(0, cnt);
      return a.includes("WITHSCORES") ? rows.flatMap(([k, v]) => [k, String(v)]) : rows.map(([k]) => k);
    }
    default: throw new Error("unsupported " + cmd);
  }
}
const srv = http.createServer((req, res) => {
  let b = ""; req.on("data", (c) => (b += c)); req.on("end", () => {
    assert.equal(req.headers.authorization, "Bearer test-token");
    res.end(JSON.stringify(JSON.parse(b).map((c) => ({ result: run(c) }))));
  });
});
await new Promise((r) => srv.listen(0, r));
process.env.KV_REST_API_URL = "http://127.0.0.1:" + srv.address().port;
process.env.KV_REST_API_TOKEN = "test-token";
process.env.METRICS_PASSWORD = "local-test-only";
process.env.VERCEL_ENV = "production";

const form = await import("../../api/iv-form.js");
const admin = await import("../../api/iv-admin.js");
const exp = await import("../../api/iv-export.js");
const login = await import("../../api/session.js");
const U = "https://www.roibot.us";
const post = (fn, path, body, headers = {}) => fn(new Request(U + path, { method: "POST", headers: { "content-type": "application/json", "x-forwarded-for": "198.51.100.7", ...headers }, body: JSON.stringify(body) }));

// signed out: the private calls refuse
assert.equal((await admin.GET(new Request(U + "/api/iv-admin"))).status, 401);
assert.equal((await exp.GET(new Request(U + "/api/iv-export"))).status, 401);
assert.equal((await post(admin.POST, "/api/iv-admin", { name: "x" })).status, 401);

let r = await post(login.POST, "/api/session", { password: "local-test-only" });
const cookie = r.headers.get("set-cookie").split(";")[0];
const C = { cookie };

// make an invite
r = await post(admin.POST, "/api/iv-admin", { name: "Jordan Lee", company: "Acme 3PL", role: "VP Ops", email: "jordan@example.com", intro: "Hi from us.\nSecond line.", mode: "short", notes: "met at a show" }, C);
const inv = (await r.json()).invite;
assert.match(inv.token, /^[A-Za-z0-9_-]{16}$/);
assert.equal(inv.mode, "short");

// the public page for that invite: greeting, no email or private notes, no belief tags
r = await form.GET(new Request(U + "/api/iv-form?k=" + inv.token));
let j = await r.json();
assert.equal(r.status, 200);
assert.equal(j.invite.first, "Jordan"); assert.equal(j.invite.company, "Acme 3PL"); assert.equal(j.mode, "short");
assert.equal(j.saved, null);
const pub = JSON.stringify(j);
assert.ok(!pub.includes("jordan@example.com") && !pub.includes("met at a show") && !pub.includes("H11"));
assert.equal(j.schema.sections.flatMap((s) => s.questions).length, 25);
assert.equal(j.schema.numberGroups.flatMap((g) => g.fields).length, 30);

// unknown and malformed links
assert.equal((await form.GET(new Request(U + "/api/iv-form?k=AAAAAAAAAAAAAAAA"))).status, 404);
assert.equal((await form.GET(new Request(U + "/api/iv-form?k=../../etc"))).status, 404);

// save and finish later, then send; unknown fields and bad choices are dropped
r = await post(form.POST, "/api/iv-form", { k: inv.token, final: false, contact: { name: "Jordan Lee" }, answers: { A1: "Two sites", ZZ: "nope" }, numbers: { orders_normal_day: "1,200", pick_method: "Teleport" } });
assert.equal(r.status, 200); j = await r.json(); assert.equal(j.final, false);
r = await form.GET(new Request(U + "/api/iv-form?k=" + inv.token)); j = await r.json();
assert.deepEqual(j.saved.answers, { A1: "Two sites" }); assert.deepEqual(j.saved.numbers, { orders_normal_day: "1,200" }); assert.equal(j.saved.final, false);
r = await post(form.POST, "/api/iv-form", { k: inv.token, contact: { name: "Jordan Lee", company: "Acme 3PL", email: "not-an-email" },
  answers: { A1: "Two sites\nmostly apparel", B2: "=cost per unit" }, numbers: { orders_normal_day: "1,200", orders_peak_day: "3k", aisles: "40-50", pick_method: "Batch" }, note: "Call me" });
j = await r.json(); assert.equal(j.final, true);

// the open link: one send, no drafts, honeypot quietly ignored, empty refused
assert.equal((await post(form.POST, "/api/iv-form", { final: false, answers: { A1: "x" } })).status, 400);
assert.equal((await post(form.POST, "/api/iv-form", { answers: {} })).status, 400);
r = await post(form.POST, "/api/iv-form", { website: "spam", answers: { A1: "buy pills" } }); assert.equal(r.status, 200);
r = await post(form.POST, "/api/iv-form", { contact: { company: "Open Co" }, answers: { R3: "$5k a site" }, numbers: { loaded_cost_hour: "$24.50" } });
assert.equal(r.status, 200);

// private page: both sets of answers, invite marked opened and answered, numbers parsed
r = await admin.GET(new Request(U + "/api/iv-admin", { headers: C })); j = await r.json();
assert.equal(j.invites.length, 1); assert.ok(j.invites[0].opened && j.invites[0].submitted);
assert.equal(j.responses.length, 2);
const mine = j.responses.find((x) => x.id === inv.token);
assert.equal(mine.contact.email, ""); assert.equal(mine.saves, 2);
assert.deepEqual(mine.parsed, { orders_normal_day: 1200, orders_peak_day: 3000, aisles: 45 });
assert.equal(j.responses.find((x) => x.source === "open-link").parsed.loaded_cost_hour, 24.5);
assert.deepEqual(j.schema.tests.R1, ["H11"]);

// exports
r = await exp.GET(new Request(U + "/api/iv-export?format=json", { headers: C }));
assert.match(r.headers.get("content-disposition"), /attachment; filename="roibot-interviews-\d{4}-\d{2}-\d{2}\.json"/);
j = await r.json();
assert.equal(j.responses.length, 2); assert.equal(j.questions.length, 25);
const rec = j.responses.find((x) => x.id === inv.token);
assert.equal(rec.invited.email, "jordan@example.com"); assert.equal(rec.pack_inputs.orders_peak_day, 3000);
r = await exp.GET(new Request(U + "/api/iv-export?format=csv", { headers: C }));
const csv = await r.text();
assert.match(r.headers.get("content-type"), /text\/csv/);
const lines = csv.trim().split("\r\n");
assert.ok(lines[0].includes('"A1"') && lines[0].includes('"orders_normal_day_value"'));
assert.ok(csv.includes('"\'=cost per unit"'), "formula-like cells are defused");
assert.ok(csv.includes('"Two sites\nmostly apparel"'));

// edit, then delete the invite and its answers
r = await post(admin.POST, "/api/iv-admin", { token: inv.token, name: "Jordan Lee", company: "Acme 3PL", mode: "full" }, C);
assert.equal((await r.json()).invite.mode, "full");
r = await admin.DELETE(new Request(U + "/api/iv-admin?invite=" + inv.token, { method: "DELETE", headers: C }));
assert.equal(r.status, 200);
assert.equal((await form.GET(new Request(U + "/api/iv-form?k=" + inv.token))).status, 404);
j = await (await admin.GET(new Request(U + "/api/iv-admin", { headers: C }))).json();
assert.equal(j.invites.length, 0); assert.equal(j.responses.length, 1);

// rate limit: at most 40 saves an hour from one network
for (let i = 0; i < 40; i++) await post(form.POST, "/api/iv-form", { answers: { A1: "x" + i } }, { "x-forwarded-for": "203.0.113.9" });
assert.equal((await post(form.POST, "/api/iv-form", { answers: { A1: "again" } }, { "x-forwarded-for": "203.0.113.9" })).status, 429);

srv.close();
console.log("interview tests passed");
