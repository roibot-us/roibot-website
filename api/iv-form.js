// The public side of the operator interview at /interview/.
// GET  /api/iv-form?k=<token>  the questions, the invite's greeting, any answers saved on it, and a signed form token
// GET  /api/iv-form            the same for the open link, only while the owner has it turned on
// POST /api/iv-form            saves answers. A personal link saves as often as the person likes until they send;
//                              after that it takes no more unless the owner reopens it. The open link takes one send.
// Spam guards: the form token (no page load, no save; a send within MIN_SECONDS is refused), a hidden field,
// limits per network, Vercel's free bot check (BotID) on every save, and flags on odd answers for the owner.
import { json, counted, storeConfig, clientIp, sha, clip } from "./_lib.js";
import { SECTIONS, NUMBER_GROUPS, SHORT, VERSION } from "./_iv-schema.js";
import { K, KEEP, MIN_SECONDS, newToken, validToken, parse, getConfig, formToken, tokenAge, cleanContact, cleanAnswers, cleanNumbers, longText } from "./_iv.js";

const schema = { version: VERSION, sections: SECTIONS, numberGroups: NUMBER_GROUPS, short: SHORT };
const firstName = (n) => (n || "").trim().split(/\s+/)[0] || "";
const OPEN_SENDS_PER_DAY = 3; // open-link sends from one network in a day
const SAVES_PER_HOUR = 40;    // saves of any kind from one network in an hour

// Vercel BotID, Basic level (free on every plan). Only runs on Vercel; anywhere else it is skipped.
// If the check itself fails, the save goes through and is marked "unchecked", so a real person is never lost.
async function botCheck(req) {
  if (!process.env.VERCEL) return "skipped";
  try {
    const { checkBotId } = await import("botid/server");
    const r = await checkBotId({ advancedOptions: { headers: Object.fromEntries(req.headers) } });
    if (r.isBot && !r.isVerifiedBot) return "bot";
    return r.bypassed ? "bypassed" : "human";
  } catch {
    return "unchecked";
  }
}

const theirs = (r) => { const o = r.original || r; return { answers: o.answers || {}, numbers: o.numbers || {}, note: o.note || "" }; };

export async function GET(req) {
  if (!storeConfig()) return json({ error: "no-store" }, 503);
  const q = new URL(req.url).searchParams, k = q.get("k");
  if (q.has("schema")) return json({ schema }); // the questions alone, for the private page's sample layout
  try {
    if (!k) {
      const cfg = await getConfig();
      if (!cfg.openLink) return json({ error: "invite-only" }, 403);
      return json({ open: true, mode: "short", schema, ft: formToken(null) });
    }
    if (!validToken(k)) return json({ error: "not-found" }, 404);
    const { results } = await counted([["GET", K.invite(k)], ["GET", K.resp(k)]]);
    const inv = parse(results[0]);
    if (!inv) return json({ error: "not-found" }, 404);
    if (inv.disabled) return json({ error: "switched-off" }, 410);
    if (!inv.opened) {
      inv.opened = Date.now();
      await counted([["SET", K.invite(k), JSON.stringify(inv), "EX", String(KEEP)]]);
    }
    const r = parse(results[1]);
    const sent = Boolean(r && r.submitted && !inv.allowEdit);
    return json({
      open: false, mode: inv.mode === "short" ? "short" : "full", schema, sent, ft: sent ? null : formToken(k),
      invite: { first: firstName(inv.name), name: inv.name || "", company: inv.company || "", role: inv.role || "", intro: inv.intro || "" },
      // The person sees their own answers as they sent them, never your corrections from a call.
      saved: r && r.source !== "call" ? { contact: r.contact, ...theirs(r), final: Boolean(r.submitted), updated: r.updated } : null,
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
  if (body.website) return json({ ok: true, final: true }); // a hidden field that only bots fill in: pretend it worked

  const k = body.k == null || body.k === "" ? null : body.k;
  if (k !== null && !validToken(k)) return json({ error: "not-found" }, 404);
  const final = body.final !== false;
  if (k === null && !final) return json({ error: "bad-request" }, 400);

  const seconds = tokenAge(body.ft, k);
  if (seconds === null) return json({ error: "reload" }, 400);
  if (final && seconds < MIN_SECONDS) return json({ error: "too-fast" }, 429);

  const contact = cleanContact(body.contact);
  const answers = cleanAnswers(body.answers);
  const numbers = cleanNumbers(body.numbers);
  const note = longText(body.note, 3000);
  if (final && !Object.keys(answers).length && !Object.keys(numbers).length && !note) return json({ error: "empty" }, 400);

  try {
    const net = sha(clientIp(req) + "|iv").slice(0, 16);
    const rk = K.rate(net);
    const { results: rl } = await counted([["INCR", rk], ["EXPIRE", rk, "3600", "NX"]]);
    if (Number(rl[0]) > SAVES_PER_HOUR) return json({ error: "too-many" }, 429);

    const now = Date.now();
    let id, inv = null, prev = null;
    if (k) {
      const { results } = await counted([["GET", K.invite(k)], ["GET", K.resp(k)]]);
      inv = parse(results[0]);
      if (!inv) return json({ error: "not-found" }, 404);
      if (inv.disabled) return json({ error: "switched-off" }, 410);
      prev = parse(results[1]);
      if (prev && prev.submitted && !inv.allowEdit) return json({ error: "already-sent" }, 409);
      id = k;
    } else {
      const cfg = await getConfig();
      if (!cfg.openLink) return json({ error: "invite-only" }, 403);
      const ok = K.openRate(net);
      const { results: orl } = await counted([["INCR", ok], ["EXPIRE", ok, "86400", "NX"]]);
      if (Number(orl[0]) > OPEN_SENDS_PER_DAY) return json({ error: "too-many" }, 429);
      id = "o" + newToken();
    }

    const bot = await botCheck(req);
    // On the open link a bot verdict stops the send. On a personal link it is only flagged for the owner,
    // because the person was invited and a wrong verdict must not lose their answers.
    if (!k && bot === "bot") return json({ error: "bot" }, 403);
    const rec = {
      id, invite: k, source: k ? "invite" : "open-link", mode: k ? (inv.mode === "short" ? "short" : "full") : "short",
      schema: VERSION, contact, answers, numbers, note,
      created: prev ? prev.created : now, updated: now,
      submitted: final ? now : (prev && prev.submitted) || null,
      saves: ((prev && prev.saves) || 0) + 1,
      seconds: Math.round(seconds), botCheck: bot,
      lang: clip(req.headers.get("accept-language") || "", 40).split(",")[0],
      country: clip(req.headers.get("x-vercel-ip-country") || "", 3),
      // Your notes from a call stay. If they send again after you reviewed, the review is cleared
      // and the private page says they changed their answers after it.
      callNotes: (prev && prev.callNotes) || "",
      reviewedBefore: (prev && (prev.reviewed || prev.reviewedBefore)) || null,
      // Answers you entered or corrected after a call are kept, not overwritten, when they send again.
      yourEarlier: prev && (prev.editedByYou || prev.source === "call") ? { answers: prev.answers || {}, numbers: prev.numbers || {}, note: prev.note || "", at: prev.editedByYou || prev.updated }
        : (prev && prev.yourEarlier) || null,
    };
    const cmds = [["SET", K.resp(id), JSON.stringify(rec), "EX", String(KEEP)], ["ZADD", K.resps, String(now), id]];
    if (inv) {
      inv.updated = now;
      if (final) { inv.submitted = inv.submitted || now; inv.allowEdit = false; }
      cmds.push(["SET", K.invite(k), JSON.stringify(inv), "EX", String(KEEP)]);
    }
    await counted(cmds);
    return json({ ok: true, final: Boolean(rec.submitted), updated: now });
  } catch {
    return json({ error: "store-error" }, 502);
  }
}
