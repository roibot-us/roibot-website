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
const { formToken } = await import("../../api/_iv.js");
const aged = (k, secs = 60) => formToken(k, Date.now() - secs * 1000); // a form opened a minute ago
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

// the form token: none, forged, or a send too soon after loading is refused; saving a draft early is fine
const tok = j.ft; assert.ok(tok, "invite page hands out a form token");
assert.equal((await post(form.POST, "/api/iv-form", { k: inv.token, answers: { A1: "x" } })).status, 400);
assert.equal((await post(form.POST, "/api/iv-form", { k: inv.token, ft: "1798000000000.forged", answers: { A1: "x" } })).status, 400);
assert.equal((await post(form.POST, "/api/iv-form", { k: inv.token, ft: aged(null), answers: { A1: "x" } })).status, 400, "token is tied to its link");
r = await post(form.POST, "/api/iv-form", { k: inv.token, ft: tok, answers: { A1: "x" } });
assert.equal(r.status, 429); assert.equal((await r.json()).error, "too-fast");

// save and finish later, then send; unknown fields and bad choices are dropped
r = await post(form.POST, "/api/iv-form", { k: inv.token, ft: tok, final: false, contact: { name: "Jordan Lee" }, answers: { A1: "Two sites", ZZ: "nope" }, numbers: { orders_normal_day: "1,200", pick_method: "Teleport" } });
assert.equal(r.status, 200); j = await r.json(); assert.equal(j.final, false);
r = await form.GET(new Request(U + "/api/iv-form?k=" + inv.token)); j = await r.json();
assert.deepEqual(j.saved.answers, { A1: "Two sites" }); assert.deepEqual(j.saved.numbers, { orders_normal_day: "1,200" }); assert.equal(j.saved.final, false); assert.equal(j.sent, false);
r = await post(form.POST, "/api/iv-form", { k: inv.token, ft: aged(inv.token), contact: { name: "Jordan Lee", company: "Acme 3PL", email: "not-an-email" },
  answers: { A1: "Two sites\nmostly apparel", B2: "=cost per unit" }, numbers: { orders_normal_day: "1,200", orders_peak_day: "3k", aisles: "40-50", pick_method: "Batch", pickers_per_shift: "5000" }, note: "Call me" });
j = await r.json(); assert.equal(j.final, true);

// one set of answers per personal link: no more saves after sending, until the owner reopens it
r = await post(form.POST, "/api/iv-form", { k: inv.token, ft: aged(inv.token), answers: { A1: "changed" } });
assert.equal(r.status, 409); assert.equal((await r.json()).error, "already-sent");
r = await form.GET(new Request(U + "/api/iv-form?k=" + inv.token)); j = await r.json();
assert.equal(j.sent, true); assert.equal(j.ft, null);
r = await post(admin.POST, "/api/iv-admin", { action: "reopen", token: inv.token }, C); assert.ok((await r.json()).invite.allowEdit);
r = await form.GET(new Request(U + "/api/iv-form?k=" + inv.token)); j = await r.json(); assert.equal(j.sent, false);
r = await post(form.POST, "/api/iv-form", { k: inv.token, ft: aged(inv.token), contact: { name: "Jordan Lee", company: "Acme 3PL" },
  answers: { A1: "Two sites\nmostly apparel", B2: "=cost per unit" }, numbers: { orders_normal_day: "1,200", orders_peak_day: "3k", aisles: "40-50", pick_method: "Batch", pickers_per_shift: "5000" }, note: "Call me" });
assert.equal(r.status, 200);
assert.equal((await post(form.POST, "/api/iv-form", { k: inv.token, ft: aged(inv.token), answers: { A1: "again" } })).status, 409, "reopen allows one more send");

// switching a link off and on
await post(admin.POST, "/api/iv-admin", { action: "switch", token: inv.token, on: false }, C);
assert.equal((await form.GET(new Request(U + "/api/iv-form?k=" + inv.token))).status, 410);
await post(admin.POST, "/api/iv-admin", { action: "switch", token: inv.token, on: true }, C);
assert.equal((await form.GET(new Request(U + "/api/iv-form?k=" + inv.token))).status, 200);

// the open link is off until the owner turns it on
r = await form.GET(new Request(U + "/api/iv-form?schema=1")); assert.equal(r.status, 200); assert.ok((await r.json()).schema.sections);
assert.equal((await form.GET(new Request(U + "/api/iv-form"))).status, 403);
assert.equal((await post(form.POST, "/api/iv-form", { ft: aged(null), answers: { A1: "x" } })).status, 403);
r = await post(admin.POST, "/api/iv-admin", { action: "config", openLink: true }, C); assert.equal((await r.json()).config.openLink, true);
r = await form.GET(new Request(U + "/api/iv-form")); j = await r.json(); assert.equal(r.status, 200); assert.equal(j.mode, "short"); assert.ok(j.ft);
// one send, no drafts, honeypot quietly ignored, empty refused, links in answers flagged
assert.equal((await post(form.POST, "/api/iv-form", { ft: aged(null), final: false, answers: { A1: "x" } })).status, 400);
assert.equal((await post(form.POST, "/api/iv-form", { ft: aged(null), answers: {} })).status, 400);
r = await post(form.POST, "/api/iv-form", { website: "spam", answers: { A1: "buy pills" } }); assert.equal(r.status, 200);
r = await post(form.POST, "/api/iv-form", { ft: aged(null, 30), contact: { company: "Open Co" }, answers: { R3: "$5k a site", A1: "see https://spam.example", A2: "x", B1: "y", B2: "z" }, numbers: { loaded_cost_hour: "$24.50" } });
assert.equal(r.status, 200);
// at most 3 open-link sends a day from one network
const NET = { "x-forwarded-for": "203.0.113.50" };
for (let i = 0; i < 3; i++) assert.equal((await post(form.POST, "/api/iv-form", { ft: aged(null), answers: { A1: "open " + i } }, NET)).status, 200);
assert.equal((await post(form.POST, "/api/iv-form", { ft: aged(null), answers: { A1: "open 4" } }, NET)).status, 429);

// private page: invite marked opened and answered, open answers marked apart, numbers parsed, checks flagged
r = await admin.GET(new Request(U + "/api/iv-admin", { headers: C })); j = await r.json();
assert.equal(j.config.openLink, true);
assert.equal(j.invites.length, 1); assert.ok(j.invites[0].opened && j.invites[0].submitted);
assert.equal(j.responses.length, 5);
const mine = j.responses.find((x) => x.id === inv.token);
assert.equal(mine.source, "invite"); assert.equal(mine.saves, 3);
assert.deepEqual(mine.parsed, { orders_normal_day: 1200, orders_peak_day: 3000, aisles: 45, pickers_per_shift: 5000 });
assert.deepEqual(mine.flags, ["More pickers than orders a day"]);
assert.equal(mine.botCheck, "skipped"); assert.ok(mine.seconds >= 59);
const spam = j.responses.find((x) => x.contact.company === "Open Co");
assert.equal(spam.source, "open-link"); assert.equal(spam.parsed.loaded_cost_hour, 24.5);
assert.ok(spam.flags.includes("Answers contain links") && spam.flags.includes("Sent within 90 seconds of opening"));
assert.deepEqual(j.schema.tests.R1, ["H11"]);

// exports carry the source, the checks, the time taken and the bot check
r = await exp.GET(new Request(U + "/api/iv-export?format=json", { headers: C }));
assert.match(r.headers.get("content-disposition"), /attachment; filename="roibot-interviews-\d{4}-\d{2}-\d{2}\.json"/);
j = await r.json();
assert.equal(j.responses.length, 5); assert.equal(j.questions.length, 25);
const rec = j.responses.find((x) => x.id === inv.token);
assert.equal(rec.invited.email, "jordan@example.com"); assert.equal(rec.pack_inputs.orders_peak_day, 3000);
assert.deepEqual(rec.flags, ["More pickers than orders a day"]); assert.equal(rec.bot_check, "skipped");
r = await exp.GET(new Request(U + "/api/iv-export?format=csv", { headers: C }));
const csv = await r.text();
assert.match(r.headers.get("content-type"), /text\/csv/);
const lines = csv.trim().split("\r\n");
assert.ok(lines[0].includes('"A1"') && lines[0].includes('"orders_normal_day_value"') && lines[0].includes('"flags"') && lines[0].includes('"source"'));
assert.ok(csv.includes('"\'=cost per unit"'), "formula-like cells are defused");
assert.ok(csv.includes('"Two sites\nmostly apparel"'));
assert.ok(csv.includes('"open-link"') && csv.includes('"invite"'));

// checks on their own
const { flagsFor } = await import("../../api/_iv.js");
assert.deepEqual(flagsFor({ numbers: { orders_normal_day: "100", orders_peak_day: "300", shifts_per_day: "2", hours_per_shift: "8" } }), []);
assert.ok(flagsFor({ numbers: { manual_capacity_pct: "150", shifts_per_day: "3", hours_per_shift: "10" } }).length === 2);
assert.ok(flagsFor({ answers: { A1: "a", A2: "a", A3: "a", B1: "a" } }).includes("Same text in every answer"));

// after the call: correct answers, keep theirs apart, mark reviewed
const theirPeak = mine.numbers.orders_peak_day;
r = await post(admin.POST, "/api/iv-admin", { action: "review", id: inv.token, answers: { ...mine.answers, C1: "Peak is about 3x since the new client." },
  numbers: { ...mine.numbers, orders_peak_day: "3,500" }, note: mine.note, callNotes: "Call on Jan 5: wants batch vs zone.", reviewed: true }, C);
j = await r.json(); assert.ok(j.ok && j.changed && j.reviewed);
j = await (await admin.GET(new Request(U + "/api/iv-admin", { headers: C }))).json();
let rv = j.responses.find((x) => x.id === inv.token);
assert.equal(rv.parsed.orders_peak_day, 3500); assert.equal(rv.original.numbers.orders_peak_day, theirPeak);
assert.equal(rv.callNotes, "Call on Jan 5: wants batch vs zone."); assert.ok(rv.reviewed && rv.editedByYou);
// the person's own page still shows what they sent
r = await form.GET(new Request(U + "/api/iv-form?k=" + inv.token)); let pj = await r.json();
assert.equal(pj.saved.numbers.orders_peak_day, theirPeak); assert.ok(!pj.saved.answers.C1 || pj.saved.answers.C1 === mine.answers.C1);
assert.ok(!JSON.stringify(pj).includes("batch vs zone"));
// a second save keeps their original, and the downloads show both versions
await post(admin.POST, "/api/iv-admin", { action: "review", id: inv.token, answers: rv.answers, numbers: { ...rv.numbers, aisles: "50" }, note: rv.note, callNotes: rv.callNotes, reviewed: true }, C);
j = await (await exp.GET(new Request(U + "/api/iv-export?format=json", { headers: C }))).json();
let er = j.responses.find((x) => x.id === inv.token);
assert.equal(er.numbers.orders_peak_day, "3,500"); assert.equal(er.as_sent.numbers.orders_peak_day, theirPeak); assert.equal(er.as_sent.numbers.aisles, mine.numbers.aisles);
assert.ok(er.reviewed && er.changed_by_you); assert.equal(er.call_notes, "Call on Jan 5: wants batch vs zone.");
let ec = await (await exp.GET(new Request(U + "/api/iv-export?format=csv", { headers: C }))).text();
assert.ok(ec.split("\r\n")[0].includes('"reviewed"') && ec.includes('"3,500"') && ec.includes("batch vs zone"));
r = await exp.GET(new Request(U + "/api/iv-export?format=csv&as=sent", { headers: C }));
assert.match(r.headers.get("content-disposition"), /-as-sent\.csv"/);
ec = await r.text(); assert.ok(!ec.includes('"3,500"') && ec.includes(JSON.stringify(String(theirPeak))));
// unmark, and a review of something that doesn't exist
await post(admin.POST, "/api/iv-admin", { action: "review", id: inv.token, answers: rv.answers, numbers: { ...rv.numbers, aisles: "50" }, note: rv.note, callNotes: rv.callNotes, reviewed: false }, C);
j = await (await admin.GET(new Request(U + "/api/iv-admin", { headers: C }))).json();
assert.equal(j.responses.find((x) => x.id === inv.token).reviewed, null);
assert.equal((await post(admin.POST, "/api/iv-admin", { action: "review", id: "AAAAAAAAAAAAAAAA", answers: {} }, C)).status, 404);
assert.equal((await post(admin.POST, "/api/iv-admin", { action: "review", id: inv.token, answers: {} })).status, 401);
// reviewed, then they change their answers: the review is cleared and your version is kept
await post(admin.POST, "/api/iv-admin", { action: "review", id: inv.token, answers: rv.answers, numbers: rv.numbers, note: rv.note, callNotes: rv.callNotes, reviewed: true }, C);
await post(admin.POST, "/api/iv-admin", { action: "reopen", token: inv.token }, C);
r = await post(form.POST, "/api/iv-form", { k: inv.token, ft: aged(inv.token, 200), final: true, answers: { A1: "Changed my mind on peak." }, numbers: { orders_peak_day: "2,800" } });
assert.equal(r.status, 200);
j = await (await admin.GET(new Request(U + "/api/iv-admin", { headers: C }))).json();
rv = j.responses.find((x) => x.id === inv.token);
assert.equal(rv.reviewed, undefined); assert.ok(rv.reviewedBefore); assert.equal(rv.numbers.orders_peak_day, "2,800");
assert.equal(rv.yourEarlier.numbers.orders_peak_day, "3,500"); assert.equal(rv.callNotes, "Call on Jan 5: wants batch vs zone.");

// answers taken on a call for someone who never filled in the form
r = await post(admin.POST, "/api/iv-admin", { name: "Call Only", company: "Phone 3PL", mode: "short" }, C); const inv3 = (await r.json()).invite;
r = await post(admin.POST, "/api/iv-admin", { action: "review", id: inv3.token, answers: { A1: "Two sites, food and beverage." }, numbers: { orders_normal_day: "600", bogus: "1" }, callNotes: "Phone call.", reviewed: true }, C);
assert.equal(r.status, 200);
j = await (await admin.GET(new Request(U + "/api/iv-admin", { headers: C }))).json();
const call = j.responses.find((x) => x.id === inv3.token);
assert.equal(call.source, "call"); assert.equal(call.parsed.orders_normal_day, 600); assert.equal(call.original, undefined); assert.equal(call.numbers.bogus, undefined);
pj = await (await form.GET(new Request(U + "/api/iv-form?k=" + inv3.token))).json();
assert.equal(pj.saved, null); assert.equal(pj.sent, false);
j = await (await exp.GET(new Request(U + "/api/iv-export?format=json", { headers: C }))).json();
assert.equal(j.responses.find((x) => x.id === inv3.token).as_sent, null);
await admin.DELETE(new Request(U + "/api/iv-admin?invite=" + inv3.token, { method: "DELETE", headers: C }));

// edit, then delete the invite and its answers
r = await post(admin.POST, "/api/iv-admin", { token: inv.token, name: "Jordan Lee", company: "Acme 3PL", mode: "full" }, C);
assert.equal((await r.json()).invite.mode, "full");
r = await admin.DELETE(new Request(U + "/api/iv-admin?invite=" + inv.token, { method: "DELETE", headers: C }));
assert.equal(r.status, 200);
assert.equal((await form.GET(new Request(U + "/api/iv-form?k=" + inv.token))).status, 404);
j = await (await admin.GET(new Request(U + "/api/iv-admin", { headers: C }))).json();
assert.equal(j.invites.length, 0); assert.equal(j.responses.length, 4);

// rate limit: at most 40 saves an hour from one network
const NET2 = { "x-forwarded-for": "203.0.113.9" };
r = await post(admin.POST, "/api/iv-admin", { name: "Rate Test" }, C); const inv2 = (await r.json()).invite;
for (let i = 0; i < 40; i++) await post(form.POST, "/api/iv-form", { k: inv2.token, ft: aged(inv2.token), final: false, answers: { A1: "x" + i } }, NET2);
assert.equal((await post(form.POST, "/api/iv-form", { k: inv2.token, ft: aged(inv2.token), final: false, answers: { A1: "again" } }, NET2)).status, 429);

srv.close();
console.log("interview tests passed");
