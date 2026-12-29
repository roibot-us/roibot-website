// Shared helpers for the operator interview functions (api/iv-*.js). Not a route.
// Store layout (same Upstash store as the visitor metrics, prefix "ra:" in production, "ra-test:" elsewhere):
//   <P>iv:i:<token>   one invite as JSON (who it's for, their intro, short or full form, opened/submitted times)
//   <P>iv:invites     sorted set of invite tokens by creation time
//   <P>iv:r:<id>      one set of answers as JSON (id = the invite token, or "o..." for the open link).
//                     After a call you can correct it: "original" then holds their answers as sent,
//                     "callNotes" your notes, "reviewed" when you marked it reviewed.
//   <P>iv:resps       sorted set of answer ids by last update
// Every record expires KEEP_DAYS after it was last written.
import { randomBytes, createHmac, timingSafeEqual } from "node:crypto";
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
  openRate: (h) => P + "iv:ro:" + h,
  config: P + "iv:config",
};

// ---------- settings ----------
// The open link (/interview/ with no code) is off unless the owner turns it on on the private page.
export async function getConfig() {
  const { results } = await counted([["GET", K.config]]);
  const c = parse(results[0]) || {};
  return { openLink: c.openLink === true };
}

// ---------- form token ----------
// The form gets a signed time stamp when it loads. Saving needs it, so a script that posts without
// loading the page is refused, and a send that comes too soon after the page loaded is refused too.
export const MIN_SECONDS = 20;
const TOKEN_DAYS = 30;
function tokenKey() {
  const secret = process.env.METRICS_PASSWORD || process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN || "";
  return createHmac("sha256", "roibot-iv-form").update(secret).digest();
}
export function formToken(k, now = Date.now()) {
  const t = String(now);
  return t + "." + createHmac("sha256", tokenKey()).update(t + "|" + (k || "open")).digest("base64url");
}
// Returns seconds since the form loaded, or null if the token is missing, forged or too old.
export function tokenAge(token, k, now = Date.now()) {
  if (typeof token !== "string") return null;
  const [t, sig] = token.split(".");
  if (!/^\d{12,14}$/.test(t || "") || !sig) return null;
  const want = createHmac("sha256", tokenKey()).update(t + "|" + (k || "open")).digest("base64url");
  const a = Buffer.from(sig), b = Buffer.from(want);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  const age = (now - Number(t)) / 1000;
  return age >= -60 && age <= TOKEN_DAYS * 86400 ? Math.max(0, age) : null;
}

// ---------- checks on the answers ----------
// Plain checks that flag answers to look at before using them. They never block the person.
const PCT = ["heavy_share", "largest_customer_share", "short_pick_rate", "manual_capacity_pct"];
export function flagsFor(r) {
  const n = numbersParsed(r.numbers || {}), f = [];
  const has = (id) => typeof n[id] === "number";
  if (has("orders_normal_day") && has("orders_peak_day") && n.orders_peak_day < n.orders_normal_day) f.push("Peak day is below a normal day");
  if (has("pickers_per_shift") && has("orders_normal_day") && n.pickers_per_shift > n.orders_normal_day) f.push("More pickers than orders a day");
  PCT.forEach((id) => { if (has(id) && n[id] > 100) f.push(id.replace(/_/g, " ") + " is over 100%"); });
  if (has("hours_per_shift") && n.hours_per_shift > 24) f.push("Shift longer than 24 hours");
  if (has("shifts_per_day") && n.shifts_per_day > 4) f.push("More than 4 shifts a day");
  if (has("shifts_per_day") && has("hours_per_shift") && n.shifts_per_day * n.hours_per_shift > 24.5) f.push("Shifts add up to more than 24 hours a day");
  if (has("loaded_cost_hour") && (n.loaded_cost_hour < 7 || n.loaded_cost_hour > 250)) f.push("Labor cost per hour looks off");
  if (has("pick_area_sqft") && has("site_sqft") && n.pick_area_sqft > n.site_sqft) f.push("Picking area bigger than the building");
  if (has("spike_multiple") && n.spike_multiple < 1) f.push("Spike smaller than a normal day");
  if (has("lines_per_order") && n.lines_per_order > 1000) f.push("Over 1,000 lines per order");
  if (has("payback_months_required") && n.payback_months_required > 120) f.push("Payback over 10 years");
  if (has("contract_months") && n.contract_months > 240) f.push("Contract over 20 years");
  if (has("cost_per_unit_now") && n.cost_per_unit_now > 500) f.push("Cost per unit over $500");
  const texts = Object.values(r.answers || {}).concat(r.note ? [r.note] : []);
  if (texts.some((t) => /https?:\/\/|www\.|<a\s/i.test(t))) f.push("Answers contain links");
  if (texts.length >= 4 && new Set(texts.map((t) => t.toLowerCase())).size === 1) f.push("Same text in every answer");
  if (texts.length >= 4 && texts.every((t) => t.replace(/\W/g, "").length <= 2)) f.push("Answers are one or two letters");
  if (r.submitted && typeof r.seconds === "number" && r.seconds < 90 && texts.length >= 5) f.push("Sent within 90 seconds of opening");
  if (r.botCheck === "bot") f.push("Vercel's bot check said bot");
  return f;
}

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

// True when two sets of answers say the same thing (used to tell whether you changed anything).
export function sameAnswers(a, b) {
  const norm = (x) => JSON.stringify([sortObj(x.answers || {}), sortObj(x.numbers || {}), x.note || ""]);
  return norm(a) === norm(b);
}
function sortObj(o) { return Object.keys(o).sort().map((k) => [k, o[k]]); }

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
  const responses = resps.filter(Boolean).map((r) => ({ ...r, parsed: numbersParsed(r.numbers || {}), flags: flagsFor(r) }));
  return { invites: invites.filter(Boolean), responses };
}
