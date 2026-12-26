// The public side of the operator interview at /interview/.
// GET  /api/iv-form?k=<token>  the questions, plus the invite's greeting and any answers already saved on it
// GET  /api/iv-form            the questions for the open link (no invite)
// POST /api/iv-form            saves answers: on an invite, as often as the person likes; on the open link, once
import { json, counted, storeConfig, clientIp, sha, clip } from "./_lib.js";
import { SECTIONS, NUMBER_GROUPS, SHORT, VERSION } from "./_iv-schema.js";
import { K, KEEP, newToken, validToken, parse, cleanContact, cleanAnswers, cleanNumbers, longText } from "./_iv.js";

const schema = { version: VERSION, sections: SECTIONS, numberGroups: NUMBER_GROUPS, short: SHORT };
const firstName = (n) => (n || "").trim().split(/\s+/)[0] || "";

export async function GET(req) {
  if (!storeConfig()) return json({ error: "no-store" }, 503);
  const k = new URL(req.url).searchParams.get("k");
  if (!k) return json({ open: true, mode: "full", schema });
  if (!validToken(k)) return json({ error: "not-found" }, 404);
  try {
    const { results } = await counted([["GET", K.invite(k)], ["GET", K.resp(k)]]);
    const inv = parse(results[0]);
    if (!inv) return json({ error: "not-found" }, 404);
    if (!inv.opened) {
      inv.opened = Date.now();
      await counted([["SET", K.invite(k), JSON.stringify(inv), "EX", String(KEEP)]]);
    }
    const r = parse(results[1]);
    return json({
      open: false, mode: inv.mode === "short" ? "short" : "full", schema,
      invite: { first: firstName(inv.name), name: inv.name || "", company: inv.company || "", role: inv.role || "", intro: inv.intro || "" },
      saved: r ? { contact: r.contact, answers: r.answers, numbers: r.numbers, note: r.note, final: Boolean(r.submitted), updated: r.updated } : null,
    });
  } catch {
    return json({ error: "store-error" }, 502);
  }
}

export async function POST(req) {
  if (!storeConfig()) return json({ error: "no-store" }, 503);
  let body;
  try {
    const text = await req.text();
    if (text.length > 120000) return json({ error: "too-long" }, 413);
    body = JSON.parse(text);
  } catch { return json({ error: "bad-request" }, 400); }
  if (!body || typeof body !== "object") return json({ error: "bad-request" }, 400);
  if (body.website) return json({ ok: true }); // a hidden field that only bots fill in

  const k = body.k == null || body.k === "" ? null : body.k;
  if (k !== null && !validToken(k)) return json({ error: "not-found" }, 404);
  const final = body.final !== false;
  if (k === null && !final) return json({ error: "bad-request" }, 400);

  const contact = cleanContact(body.contact);
  const answers = cleanAnswers(body.answers);
  const numbers = cleanNumbers(body.numbers);
  const note = longText(body.note, 3000);
  if (final && !Object.keys(answers).length && !Object.keys(numbers).length && !note) return json({ error: "empty" }, 400);

  try {
    // At most 40 saves an hour from one network.
    const rk = K.rate(sha(clientIp(req) + "|iv").slice(0, 16));
    const { results: rl } = await counted([["INCR", rk], ["EXPIRE", rk, "3600", "NX"]]);
    if (Number(rl[0]) > 40) return json({ error: "too-many" }, 429);

    const now = Date.now();
    let id, inv = null, prev = null;
    if (k) {
      const { results } = await counted([["GET", K.invite(k)], ["GET", K.resp(k)]]);
      inv = parse(results[0]);
      if (!inv) return json({ error: "not-found" }, 404);
      prev = parse(results[1]);
      id = k;
    } else {
      id = "o" + newToken();
    }
    const rec = {
      id, invite: k, source: k ? "invite" : "open-link", mode: k ? (inv.mode === "short" ? "short" : "full") : "full",
      schema: VERSION, contact, answers, numbers, note,
      created: prev ? prev.created : now, updated: now,
      submitted: final ? (prev && prev.submitted) || now : (prev && prev.submitted) || null,
      saves: ((prev && prev.saves) || 0) + 1,
      lang: clip(req.headers.get("accept-language") || "", 40).split(",")[0],
      country: clip(req.headers.get("x-vercel-ip-country") || "", 3),
    };
    const cmds = [["SET", K.resp(id), JSON.stringify(rec), "EX", String(KEEP)], ["ZADD", K.resps, String(now), id]];
    if (inv) {
      inv.updated = now;
      if (final && !inv.submitted) inv.submitted = now;
      cmds.push(["SET", K.invite(k), JSON.stringify(inv), "EX", String(KEEP)]);
    }
    await counted(cmds);
    return json({ ok: true, final: Boolean(rec.submitted), updated: now });
  } catch {
    return json({ error: "store-error" }, 502);
  }
}
