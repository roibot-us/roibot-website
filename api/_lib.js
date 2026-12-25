// Shared helpers for the visitor metrics functions. Files that start with "_" are not routes.
// Storage: a Redis database over Upstash's REST API (free plan). No npm packages needed.
import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";

export const TZ = "America/Los_Angeles";
export const DAY_TTL = 60 * 60 * 24 * 400; // keep daily counts for about 13 months
export const COOKIE = "rm_session";

const isProd = process.env.VERCEL_ENV === "production";
// Preview and local test traffic goes to its own keys, so it never mixes with real visitors.
export const P = isProd ? "ra:" : "ra-test:";

export function storeConfig() {
  const url = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
  return url && token ? { url: url.replace(/\/$/, ""), token } : null;
}

// Runs Redis commands in one request; returns an array of results (null for a failed command).
export async function redis(commands) {
  const cfg = storeConfig();
  if (!cfg) throw new Error("no-store");
  if (!commands.length) return [];
  const res = await fetch(cfg.url + "/pipeline", {
    method: "POST",
    headers: { Authorization: "Bearer " + cfg.token, "Content-Type": "application/json" },
    body: JSON.stringify(commands),
  });
  if (!res.ok) throw new Error("store-" + res.status);
  const out = await res.json();
  return out.map((r) => (r && "result" in r ? r.result : null));
}

// Day and hour in the site owner's time zone.
const dayFmt = new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" });
const hourFmt = new Intl.DateTimeFormat("en-US", { timeZone: TZ, hour: "2-digit", hourCycle: "h23" });
export const dayOf = (d = new Date()) => dayFmt.format(d);
export const hourOf = (d = new Date()) => String(parseInt(hourFmt.format(d), 10) % 24);

export function lastDays(n, now = new Date()) {
  const out = [];
  const seen = new Set();
  // step back in 6-hour hops so time-zone changes never skip or repeat a day
  for (let t = now.getTime(); out.length < n; t -= 6 * 3600 * 1000) {
    const d = dayOf(new Date(t));
    if (!seen.has(d)) { seen.add(d); out.push(d); }
  }
  return out.reverse();
}

export function clientIp(req) {
  const xff = req.headers.get("x-forwarded-for") || "";
  return (xff.split(",")[0] || req.headers.get("x-real-ip") || "").trim();
}

export const sha = (s) => createHash("sha256").update(s).digest("hex");

// A daily random salt kept only in the store, so a visitor id can't be linked across days
// and can't be turned back into an IP address.
let saltCache = { day: "", salt: "" };
export async function dailySalt(day) {
  if (saltCache.day === day) return saltCache.salt;
  const key = P + "salt:" + day;
  const fresh = randomBytes(16).toString("hex");
  const [, salt] = await redis([["SET", key, fresh, "NX", "EX", "172800"], ["GET", key]]);
  saltCache = { day, salt: salt || fresh };
  return saltCache.salt;
}

export function clip(v, n = 80) {
  if (typeof v !== "string") return "";
  return v.replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, n);
}

const BOT_RE = /bot|crawl|spider|slurp|bingpreview|facebookexternalhit|embedly|quora link|whatsapp|telegram|discord|slack|headless|lighthouse|pagespeed|gtmetrix|pingdom|uptime|monitor|curl|wget|python-requests|axios|go-http|java\/|node-fetch|phantom|puppeteer|playwright|selenium/i;
export const isBot = (ua) => !ua || BOT_RE.test(ua);

export function parseUA(ua = "") {
  let device = "Desktop";
  if (/iPad|Tablet|Android(?!.*Mobile)|Silk|Kindle/i.test(ua)) device = "Tablet";
  else if (/Mobi|iPhone|iPod|Android.*Mobile|Windows Phone/i.test(ua)) device = "Phone";

  let os = "Other";
  if (/iPhone|iPad|iPod/i.test(ua)) os = "iOS";
  else if (/Android/i.test(ua)) os = "Android";
  else if (/CrOS/i.test(ua)) os = "ChromeOS";
  else if (/Windows/i.test(ua)) os = "Windows";
  else if (/Mac OS X|Macintosh/i.test(ua)) os = "macOS";
  else if (/Linux/i.test(ua)) os = "Linux";

  let browser = "Other";
  if (/Edg(e|A|iOS)?\//i.test(ua)) browser = "Edge";
  else if (/OPR\/|Opera/i.test(ua)) browser = "Opera";
  else if (/SamsungBrowser/i.test(ua)) browser = "Samsung Internet";
  else if (/Firefox|FxiOS/i.test(ua)) browser = "Firefox";
  else if (/Chrome|CriOS/i.test(ua)) browser = "Chrome";
  else if (/Safari/i.test(ua)) browser = "Safari";
  return { device, os, browser };
}

// ---------- password session ----------
function sessionKey() {
  const pw = process.env.METRICS_PASSWORD || "";
  // Changing the password signs everyone out, because the key comes from it.
  return createHmac("sha256", "roibot-metrics-session").update(pw).digest();
}

export function passwordMatches(given) {
  const pw = process.env.METRICS_PASSWORD;
  if (!pw || typeof given !== "string") return false;
  const a = createHash("sha256").update(given).digest();
  const b = createHash("sha256").update(pw).digest();
  return timingSafeEqual(a, b);
}

export function makeSession(days = 7) {
  const exp = Date.now() + days * 86400 * 1000;
  const sig = createHmac("sha256", sessionKey()).update(String(exp)).digest("base64url");
  return { value: exp + "." + sig, maxAge: days * 86400 };
}

export function hasSession(req) {
  if (!process.env.METRICS_PASSWORD) return false;
  const raw = (req.headers.get("cookie") || "").split(/;\s*/).find((c) => c.startsWith(COOKIE + "="));
  if (!raw) return false;
  const [exp, sig] = raw.slice(COOKIE.length + 1).split(".");
  if (!exp || !sig || Number(exp) < Date.now()) return false;
  const want = createHmac("sha256", sessionKey()).update(exp).digest("base64url");
  const a = Buffer.from(sig), b = Buffer.from(want);
  return a.length === b.length && timingSafeEqual(a, b);
}

export function json(body, status = 200, headers = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store", "X-Robots-Tag": "noindex", ...headers },
  });
}

// ---------- free-plan guard ----------
// Upstash's free plan allows 500,000 commands a month. Every pipeline adds one to a monthly
// counter, so the metrics page can show how much is used, and counting pauses at 95%
// (until the 1st of next month) instead of running into the limit.
export const MONTHLY_COMMANDS = 500000;
export const PAUSE_AT = 0.95;
const monthFmt = new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit" });
export const usageKey = (d = new Date()) => P + "usage:" + monthFmt.format(d);

// Like redis(), but counts the commands. Returns { used, results }.
export async function counted(commands) {
  const key = usageKey();
  const r = await redis([["HINCRBY", key, "cmds", commands.length + 2], ["EXPIRE", key, 60 * 60 * 24 * 70], ...commands]);
  return { used: Number(r[0]) || 0, results: r.slice(2) };
}

// Midnight in the site owner's time zone, as a timestamp, for a "YYYY-MM-DD" day.
export function startOfDay(day) {
  const [y, m, d] = day.split("-").map(Number);
  for (const h of [7, 8, 6, 9]) {
    const t = Date.UTC(y, m - 1, d, h);
    if (dayOf(new Date(t)) === day && dayOf(new Date(t - 1)) !== day) return t;
  }
  return Date.UTC(y, m - 1, d, 8);
}
