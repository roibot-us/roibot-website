// The private side of the operator interview, for /k7q2x/interviews/. Every call needs the metrics sign-in.
// GET     every invite and every set of answers
// POST    make an invite, or change one (send "token" to change it). With "action":
//           "config"  {openLink: true|false} turns the open link on or off (off unless turned on)
//           "switch"  {token, on: true|false} switches one personal link off or back on
//           "reopen"  {token} lets that person change and send their answers once more
//           "review"  {id, answers, numbers, note, callNotes, reviewed} saves your corrections after the call.
//                     Their own answers are kept apart the first time you change them (record.original).
//                     An id that is an invite with no answers yet starts a set from the call (source "call").
// DELETE  ?invite=<token> removes the invite and its answers; ?resp=<id> removes one set of answers
import { json, counted, storeConfig, hasSession, clip } from "./_lib.js";
import { SECTIONS, NUMBER_GROUPS, SHORT, TESTS, VERSION } from "./_iv-schema.js";
import { K, KEEP, KEEP_DAYS, newToken, validToken, validId, parse, loadAll, longText, getConfig, cleanAnswers, cleanNumbers, sameAnswers } from "./_iv.js";

function guard(req) {
  if (!hasSession(req)) return json({ error: "signed-out" }, 401);
  if (!storeConfig()) return json({ error: "no-store" }, 503);
  return null;
}

export async function GET(req) {
  const g = guard(req); if (g) return g;
  try {
    const [{ invites, responses }, config] = await Promise.all([loadAll(), getConfig()]);
    return json({ invites, responses, config, keepDays: KEEP_DAYS, schema: { version: VERSION, sections: SECTIONS, numberGroups: NUMBER_GROUPS, short: SHORT, tests: TESTS } });
  } catch {
    return json({ error: "store-error" }, 502);
  }
}

export async function POST(req) {
  const g = guard(req); if (g) return g;
  let b = {};
  try { b = await req.json(); } catch { return json({ error: "bad-request" }, 400); }
  if (b.action) return act(b);
  const fields = {
    name: clip(b.name, 80), company: clip(b.company, 100), role: clip(b.role, 80), email: clip(b.email, 120),
    intro: longText(b.intro, 1200), mode: b.mode === "short" ? "short" : "full", notes: longText(b.notes, 2000),
  };
  if (!fields.name && !fields.company) return json({ error: "name-or-company" }, 400);
  try {
    const now = Date.now();
    let inv;
    if (b.token != null) {
      if (!validToken(b.token)) return json({ error: "not-found" }, 404);
      const { results } = await counted([["GET", K.invite(b.token)]]);
      const old = parse(results[0]);
      if (!old) return json({ error: "not-found" }, 404);
      inv = { ...old, ...fields, changed: now };
    } else {
      inv = { token: newToken(), ...fields, created: now, opened: null, submitted: null, updated: null };
    }
    await counted([["SET", K.invite(inv.token), JSON.stringify(inv), "EX", String(KEEP)], ["ZADD", K.invites, String(inv.created), inv.token]]);
    return json({ ok: true, invite: inv });
  } catch {
    return json({ error: "store-error" }, 502);
  }
}

export async function DELETE(req) {
  const g = guard(req); if (g) return g;
  const u = new URL(req.url).searchParams;
  const t = u.get("invite"), r = u.get("resp");
  try {
    if (t) {
      if (!validToken(t)) return json({ error: "not-found" }, 404);
      await counted([["DEL", K.invite(t)], ["DEL", K.resp(t)], ["ZREM", K.invites, t], ["ZREM", K.resps, t]]);
      return json({ ok: true });
    }
    if (r) {
      if (!validId(r)) return json({ error: "not-found" }, 404);
      await counted([["DEL", K.resp(r)], ["ZREM", K.resps, r]]);
      return json({ ok: true });
    }
    return json({ error: "bad-request" }, 400);
  } catch {
    return json({ error: "store-error" }, 502);
  }
}

async function act(b) {
  try {
    if (b.action === "config") {
      const config = { openLink: b.openLink === true };
      await counted([["SET", K.config, JSON.stringify(config)]]);
      return json({ ok: true, config });
    }
    if (b.action === "switch" || b.action === "reopen") {
      if (!validToken(b.token)) return json({ error: "not-found" }, 404);
      const { results } = await counted([["GET", K.invite(b.token)]]);
      const inv = parse(results[0]);
      if (!inv) return json({ error: "not-found" }, 404);
      if (b.action === "switch") inv.disabled = b.on !== true;
      else { inv.allowEdit = true; inv.disabled = false; }
      inv.changed = Date.now();
      await counted([["SET", K.invite(inv.token), JSON.stringify(inv), "EX", String(KEEP)]]);
      return json({ ok: true, invite: inv });
    }
    if (b.action === "review") return review(b);
    return json({ error: "bad-request" }, 400);
  } catch {
    return json({ error: "store-error" }, 502);
  }
}

// Your corrections after the call. Their answers as they sent them stay in record.original, so the
// downloads can show both, and the form never shows them your changes.
async function review(b) {
  if (!validId(b.id)) return json({ error: "not-found" }, 404);
  const { results } = await counted([["GET", K.resp(b.id)], ["GET", K.invite(b.id)]]);
  const now = Date.now();
  let r = parse(results[0]);
  const inv = parse(results[1]);
  if (!r) {
    if (!inv) return json({ error: "not-found" }, 404);
    r = { id: b.id, invite: b.id, source: "call", mode: inv.mode === "short" ? "short" : "full", schema: VERSION, contact: {},
      answers: {}, numbers: {}, note: "", created: now, updated: now, submitted: null, saves: 0 };
  }
  const next = { answers: cleanAnswers(b.answers), numbers: cleanNumbers(b.numbers), note: longText(b.note, 3000) };
  const changed = !sameAnswers(next, r);
  if (changed && !r.original && r.source !== "call") r.original = { answers: r.answers || {}, numbers: r.numbers || {}, note: r.note || "", kept: now };
  Object.assign(r, next);
  if (changed) r.editedByYou = now;
  r.callNotes = longText(b.callNotes, 4000);
  r.reviewed = b.reviewed === true ? (r.reviewed || now) : null;
  const cmds = [["SET", K.resp(r.id), JSON.stringify(r), "EX", String(KEEP)]];
  if (!results[0]) cmds.push(["ZADD", K.resps, String(now), r.id]);
  await counted(cmds);
  return json({ ok: true, id: r.id, changed, reviewed: r.reviewed });
}
