// The private side of the operator interview, for /k7q2x/interviews/. Every call needs the metrics sign-in.
// GET     every invite and every set of answers
// POST    make an invite, or change one (send "token" to change it)
// DELETE  ?invite=<token> removes the invite and its answers; ?resp=<id> removes one set of answers
import { json, counted, storeConfig, hasSession, clip } from "./_lib.js";
import { SECTIONS, NUMBER_GROUPS, SHORT, TESTS, VERSION } from "./_iv-schema.js";
import { K, KEEP, KEEP_DAYS, newToken, validToken, validId, parse, loadAll, longText } from "./_iv.js";

function guard(req) {
  if (!hasSession(req)) return json({ error: "signed-out" }, 401);
  if (!storeConfig()) return json({ error: "no-store" }, 503);
  return null;
}

export async function GET(req) {
  const g = guard(req); if (g) return g;
  try {
    const { invites, responses } = await loadAll();
    return json({ invites, responses, keepDays: KEEP_DAYS, schema: { version: VERSION, sections: SECTIONS, numberGroups: NUMBER_GROUPS, short: SHORT, tests: TESTS } });
  } catch {
    return json({ error: "store-error" }, 502);
  }
}

export async function POST(req) {
  const g = guard(req); if (g) return g;
  let b = {};
  try { b = await req.json(); } catch { return json({ error: "bad-request" }, 400); }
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
