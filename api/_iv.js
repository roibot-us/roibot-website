// Shared helpers for the operator interview functions (api/iv-*.js). Not a route.
// Store layout (same Upstash store as the visitor metrics, prefix "ra:" in production, "ra-test:" elsewhere):
//   <P>iv:i:<token>   one invite as JSON (who it's for, their intro, short or full form, opened/submitted times)
//   <P>iv:invites     sorted set of invite tokens by creation time
//   <P>iv:r:<id>      one set of answers as JSON (id = the invite token, or "o..." for the open link)
//   <P>iv:resps       sorted set of answer ids by last update
// Every record expires KEEP_DAYS after it was last written.
import { randomBytes } from "node:crypto";
import { P, counted, clip } from "./_lib.js";
import { QUESTION_IDS, NUMBERS, parseNumber } from "./_iv-schema.js";

export const KEEP_DAYS = 400; // about 13 months, like the visitor metrics
export const KEEP = KEEP_DAYS * 86400;
export const K = {
  invite: (t) => P + "iv:i:" + t,
  invites: P + "iv:invites",
  resp: (id) => P + "iv:r:" + id,
  resps: P + "iv:resps",
  rate: (h) => P + "iv:rl:" + h,
};

export const newToken = () => randomBytes(12).toString("base64url"); // 16 characters, 96 random bits
export const validToken = (t) => typeof t === "string" && /^[A-Za-z0-9_-]{16}$/.test(t);
export const validId = (id) => validToken(id) || (typeof id === "string" && /^o[A-Za-z0-9_-]{16}$/.test(id));

export function parse(s) { try { return s ? JSON.parse(s) : null; } catch { return null; } }

// Keeps line breaks in long answers but drops other control characters.
export function longText(v, n) {
  if (typeof v !== "string") return "";
  return v.replace(/\r\n?/g, "\n").replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, "").trim().slice(0, n);
}

export function cleanContact(c) {
  c = c && typeof c === "object" ? c : {};
  const email = clip(c.email, 120);
  return {
    name: clip(c.name, 80), company: clip(c.company, 100), role: clip(c.role, 80),
    email: /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : "",
    summary: c.summary === true, // asked for the anonymous summary of what operators said
  };
}

export function cleanAnswers(a) {
  const out = {};
  if (a && typeof a === "object") for (const [k, v] of Object.entries(a)) {
    if (!QUESTION_IDS.has(k)) continue;
    const t = longText(v, 3000);
    if (t) out[k] = t;
  }
  return out;
}

export function cleanNumbers(n) {
  const out = {};
  if (!n || typeof n !== "object") return out;
  for (const f of NUMBERS) {
    const v = n[f.id];
    if (typeof v !== "string") continue;
    if (f.type === "choice") { if (f.options.includes(v)) out[f.id] = v; continue; }
    const t = clip(v, f.type === "text" ? 300 : 60);
    if (t) out[f.id] = t;
  }
  return out;
}

// What the private page and the export show for one set of answers.
export function numbersParsed(numbers) {
  const out = {};
  for (const f of NUMBERS) if (f.type === "num" && numbers[f.id] != null) out[f.id] = parseNumber(numbers[f.id]);
  return out;
}

// Reads many JSON records in one store call.
export async function getMany(keys) {
  if (!keys.length) return [];
  const { results } = await counted(keys.map((k) => ["GET", k]));
  return results.map(parse);
}

export async function listIds(zkey, max = 1000) {
  const { results } = await counted([["ZREVRANGEBYSCORE", zkey, "+inf", "0", "LIMIT", "0", String(max)]]);
  const arr = results[0] || [];
  return Array.isArray(arr) ? arr : [];
}

// Every invite and every set of answers, newest first.
export async function loadAll() {
  const [tokens, ids] = await Promise.all([listIds(K.invites), listIds(K.resps)]);
  const [invites, resps] = await Promise.all([getMany(tokens.map(K.invite)), getMany(ids.map(K.resp))]);
  // Records past their keep date drop out of the store; tidy their index entries too.
  const goneI = tokens.filter((t, i) => !invites[i]), goneR = ids.filter((id, i) => !resps[i]);
  const tidy = [];
  if (goneI.length) tidy.push(["ZREM", K.invites, ...goneI]);
  if (goneR.length) tidy.push(["ZREM", K.resps, ...goneR]);
  if (tidy.length) await counted(tidy);
  const responses = resps.filter(Boolean).map((r) => ({ ...r, parsed: numbersParsed(r.numbers || {}) }));
  return { invites: invites.filter(Boolean), responses };
}
