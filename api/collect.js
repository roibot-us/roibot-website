// Receives page events from assets/track.js and adds them to the daily counts.
// No cookies, no IP addresses stored: a visitor is a hash of IP + browser with a salt that changes daily.
import { P, DAY_TTL, redis, storeConfig, dayOf, hourOf, clientIp, sha, dailySalt, clip, isBot, parseUA } from "./_lib.js";

const SECTIONS = new Set(["hero", "problem", "platform", "product", "results", "solutions", "trust", "company", "contact"]);
const SCROLL = new Set([25, 50, 75, 100]);
const KINDS = new Set(["demo", "mail", "nav", "tab", "ui"]);
const REACH = [10, 30, 60, 180, 600]; // seconds of engaged time a visit reached
const VISIT_TTL = 60 * 60 * 24 * 3;

const ok = () => new Response(null, { status: 204, headers: { "Cache-Control": "no-store" } });

function cleanPath(p) {
  p = clip(p, 100);
  if (!p.startsWith("/")) return "/";
  return p.split("?")[0].split("#")[0] || "/";
}

function cleanHost(h) {
  h = clip(h, 80).toLowerCase();
  return /^[a-z0-9.-]+$/.test(h) ? h.replace(/^www\./, "") : "";
}

export async function POST(req) {
  if (!storeConfig()) return ok();
  let e;
  try {
    const text = await req.text();
    if (text.length > 4000) return ok();
    e = JSON.parse(text);
  } catch { return ok(); }
  const ua = req.headers.get("user-agent") || "";
  const day = dayOf();
  const n = P + "d:" + day + ":n";
  const dim = (name) => P + "d:" + day + ":" + name;
  const vid = clip(e && e.v, 24).replace(/[^a-zA-Z0-9]/g, "");
  if (!vid || vid.length < 8) return ok();
  const vkey = P + "v:" + vid;
  const now = Date.now();

  try {
    if (isBot(ua)) { await redis([["HINCRBY", n, "bots", 1], ["EXPIRE", n, DAY_TTL]]); return ok(); }

    if (e.t === "pv") {
      const path = cleanPath(e.p);
      const { device, os, browser } = parseUA(ua);
      const country = clip(req.headers.get("x-vercel-ip-country") || "", 3) || "??";
      let city = "";
      try { city = clip(decodeURIComponent(req.headers.get("x-vercel-ip-city") || ""), 40); } catch {}
      const ref = cleanHost(e.r);
      const u = e.u || {};
      const src = clip(u.s, 40).toLowerCase(), med = clip(u.m, 40).toLowerCase(), cmp = clip(u.c, 60);
      const w = Number(e.w) || 0;
      const screen = w ? (w < 480 ? "Under 480 px" : w < 820 ? "480 to 819 px" : w < 1280 ? "820 to 1279 px" : w < 1920 ? "1280 to 1919 px" : "1920 px and up") : "Unknown";
      const lang = clip(e.l, 12).split("-")[0].toLowerCase() || "unknown";
      const place = city ? city + ", " + country : country;
      const source = ref || (src ? src : "Direct");

      const [isNew] = await redis([
        ["HSETNX", vkey, "t", String(now)],
        ["HSETNX", vkey, "page", path],
        ["HSETNX", vkey, "src", source],
        ["HSETNX", vkey, "place", place],
        ["HSETNX", vkey, "dev", device + " · " + browser + " · " + os],
        ["HINCRBY", vkey, "pages", 1],
        ["HSET", vkey, "last", String(now)],
        ["EXPIRE", vkey, VISIT_TTL],
      ]);

      const salt = await dailySalt(day);
      const visitor = sha(salt + "|" + clientIp(req) + "|" + ua).slice(0, 20);
      const cmds = [
        ["HINCRBY", n, "pv", 1],
        ["HINCRBY", dim("page"), path, 1],
        ["PFADD", dim("uv"), visitor],
        ["ZADD", P + "live", now, vid],
        ["ZREMRANGEBYSCORE", P + "live", "-inf", now - 15 * 60 * 1000],
      ];
      const ld = Number(e.ld);
      if (ld > 0 && ld < 60000) cmds.push(["HINCRBY", n, "ld_sum", Math.round(ld)], ["HINCRBY", n, "ld_n", 1]);
      if (isNew === 1) {
        cmds.push(
          ["HINCRBY", n, "visits", 1],
          ["HINCRBY", dim("entry"), path, 1],
          ["HINCRBY", dim("ref"), source, 1],
          ["HINCRBY", dim("country"), country, 1],
          ["HINCRBY", dim("city"), place, 1],
          ["HINCRBY", dim("device"), device, 1],
          ["HINCRBY", dim("browser"), browser, 1],
          ["HINCRBY", dim("os"), os, 1],
          ["HINCRBY", dim("screen"), screen, 1],
          ["HINCRBY", dim("lang"), lang, 1],
          ["HINCRBY", dim("hour"), hourOf(), 1],
          ["LPUSH", P + "recent", vid],
          ["LTRIM", P + "recent", 0, 99],
        );
        if (src || med || cmp) cmds.push(["HINCRBY", dim("utm"), [src || "(none)", med || "(none)", cmp || "(none)"].join(" / "), 1]);
      }
      for (const k of ["page", "entry", "ref", "country", "city", "device", "browser", "os", "screen", "lang", "hour", "utm", "uv"]) cmds.push(["EXPIRE", dim(k), DAY_TTL]);
      cmds.push(["EXPIRE", n, DAY_TTL]);
      await redis(cmds);
      return ok();
    }

    // Later events must belong to a visit that already sent a page view.
    const [exists] = await redis([["HEXISTS", vkey, "t"]]);
    if (exists !== 1) return ok();

    if (e.t === "eng") {
      const ms = Math.max(0, Math.min(Number(e.ms) || 0, 30 * 60 * 1000));
      const marks = (Array.isArray(e.sc) ? e.sc : []).map(Number).filter((m) => SCROLL.has(m)).slice(0, 4);
      const secs = (Array.isArray(e.sec) ? e.sec : []).map((s) => clip(s, 20)).filter((s) => SECTIONS.has(s)).slice(0, 9);
      const first = [["HINCRBY", vkey, "eng", Math.round(ms)], ["ZADD", P + "live", now, vid], ["HSET", vkey, "last", String(now)]];
      marks.forEach((m) => first.push(["HSETNX", vkey, "sc" + m, "1"]));
      secs.forEach((s) => first.push(["HSETNX", vkey, "s:" + s, "1"]));
      const r = await redis(first);
      const total = Number(r[0]) || 0, before = total - Math.round(ms);
      const cmds = [];
      if (ms > 0) cmds.push(["HINCRBY", n, "eng_ms", Math.round(ms)]);
      REACH.forEach((sec) => {
        if (before < sec * 1000 && total >= sec * 1000) {
          cmds.push(["HINCRBY", dim("reach"), String(sec), 1]);
          if (sec === 10) cmds.push(["HINCRBY", n, "engaged", 1]);
        }
      });
      marks.forEach((m, i) => {
        if (r[3 + i] === 1) cmds.push(["HINCRBY", dim("scroll"), String(m), 1], ["HSET", vkey, "scroll", String(m)]);
      });
      secs.forEach((s, i) => { if (r[3 + marks.length + i] === 1) cmds.push(["HINCRBY", dim("section"), s, 1]); });
      if (cmds.length) {
        for (const k of ["reach", "scroll", "section"]) cmds.push(["EXPIRE", dim(k), DAY_TTL]);
        await redis(cmds);
      }
      return ok();
    }

    if (e.t === "clk") {
      const kind = KINDS.has(e.k) ? e.k : "ui";
      const name = clip(e.n, 40) || "unnamed";
      const cmds = [["HINCRBY", dim("click"), kind + ": " + name, 1], ["EXPIRE", dim("click"), DAY_TTL]];
      if (kind === "demo") {
        const [first] = await redis([["HSETNX", vkey, "demo", name]]);
        cmds.push(["HINCRBY", n, "demo", 1]);
        if (first === 1) cmds.push(["HINCRBY", n, "demo_visits", 1]);
      }
      await redis(cmds);
      return ok();
    }
  } catch {
    // Never let tracking errors reach the visitor.
  }
  return ok();
}
