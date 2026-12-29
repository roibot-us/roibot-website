// Receives page events from assets/track.js and adds them to the daily counts and the visit log.
// No cookies, no IP addresses stored: a visitor is a hash of IP + browser with a salt that changes daily.
import { P, DAY_TTL, redis, counted, storeConfig, dayOf, hourOf, clientIp, sha, dailySalt, clip, isBot, parseUA, MONTHLY_COMMANDS, PAUSE_AT } from "./_lib.js";
import { botInfo, recordBot } from "./_bots.js";

const SECTIONS = new Set(["hero", "problem", "platform", "product", "results", "solutions", "trust", "company", "contact"]);
const SCROLL = new Set([25, 50, 75, 100]);
const KINDS = new Set(["demo", "mail", "nav", "tab", "ui"]);
const REACH = [10, 30, 60, 180, 600]; // seconds of engaged time a visit reached
const LIMIT = MONTHLY_COMMANDS * PAUSE_AT;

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
  const now = Date.now();
  // Each visit lives as fields "<visit>|<name>" in one hash per day (the day it started),
  // so the metrics page can read a whole day of visits with one store command.
  const vs = Number(e.vs) || now;
  const vday = vs > now - 2 * 86400000 && vs <= now + 300000 ? dayOf(new Date(vs)) : day;
  const VD = P + "vd:" + vday;
  const f = (k) => vid + "|" + k;

  try {
    // Bots that run the page script are kept out of the visitor counts and noted with the other bot traffic.
    if (isBot(ua) || botInfo(ua)) {
      if (e.t === "pv") await recordBot(req, { path: cleanPath(e.p), via: "Ran the page script" });
      return ok();
    }

    if (e.t === "pv") {
      const path = cleanPath(e.p);
      const { device, os, browser } = parseUA(ua);
      const country = clip(req.headers.get("x-vercel-ip-country") || "", 3) || "??";
      let city = "";
      try { city = clip(decodeURIComponent(req.headers.get("x-vercel-ip-city") || ""), 40); } catch {}
      const ref = cleanHost(e.r);
      const u = e.u || {};
      const src = clip(u.s, 40).toLowerCase(), med = clip(u.m, 40).toLowerCase(), cmp = clip(u.c, 60);
      const utm = src || med || cmp ? [src || "(none)", med || "(none)", cmp || "(none)"].join(" / ") : "";
      const w = Number(e.w) || 0;
      const screen = w ? (w < 480 ? "Under 480 px" : w < 820 ? "480 to 819 px" : w < 1280 ? "820 to 1279 px" : w < 1920 ? "1280 to 1919 px" : "1920 px and up") : "Unknown";
      const lang = clip(e.l, 12).split("-")[0].toLowerCase() || "unknown";
      const place = city ? city + ", " + country : country;
      // Map position of the city the IP lookup gave (Vercel's own header), rounded to about 10 km. Not the IP.
      const lat = Number(req.headers.get("x-vercel-ip-latitude")), lon = Number(req.headers.get("x-vercel-ip-longitude"));
      const geo = Number.isFinite(lat) && Number.isFinite(lon) && (lat || lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180
        ? (Math.round(lat * 10) / 10) + "," + (Math.round(lon * 10) / 10) : "";
      const source = ref || (src ? src : "Direct");

      const first = await counted([
        ["HSETNX", VD, f("t"), String(now)],
        ["HSETNX", VD, f("page"), path],
        ["HSETNX", VD, f("src"), source],
        ["HSETNX", VD, f("place"), place],
        ["HSETNX", VD, f("dev"), device + " · " + browser + " · " + os],
        // A named link's code (from ?r= on the link the owner sent); the name lives only in the owner's list.
        ...(/^[a-z0-9]{6}$/.test(e.k || "") ? [["HSETNX", VD, f("lk"), e.k]] : []),
        ["HINCRBY", VD, f("pages"), 1],
        ["HSET", VD, f("last"), String(now)],
      ]);
      const isNew = first.results[0] === 1;
      if (first.used > LIMIT) { // free plan nearly used up: pause until next month
        if (isNew) await redis([["HDEL", VD, ...["t", "page", "src", "place", "dev", "lk", "pages", "last"].map(f)]]);
        return ok();
      }

      const salt = await dailySalt(day);
      const visitor = sha(salt + "|" + clientIp(req) + "|" + ua).slice(0, 20);
      const cmds = [
        ["HINCRBY", n, "pv", 1],
        ["HSETNX", VD, f("who"), visitor.slice(0, 10)],
        ["HINCRBY", dim("page"), path, 1],
        ["PFADD", dim("uv"), visitor],
        ["ZADD", P + "live", now, vid],
      ];
      const ld = Number(e.ld);
      if (ld > 0 && ld < 60000) cmds.push(["HINCRBY", n, "ld_sum", Math.round(ld)], ["HINCRBY", n, "ld_n", 1], ["HSETNX", VD, f("ld"), String(Math.round(ld))]);
      if (isNew) {
        cmds.push(
          ["HSET", VD, f("screen"), screen],
          ["HSET", VD, f("lang"), lang],
          ...(geo ? [["HSET", VD, f("geo"), geo]] : []),
          ["EXPIRE", VD, DAY_TTL],
          ["HINCRBY", P + "vcount", vday.slice(0, 7), 1],
          ["ZREMRANGEBYSCORE", P + "live", "-inf", now - 15 * 60 * 1000],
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
          ["EXPIRE", n, DAY_TTL],
        );
        if (utm) cmds.push(["HSET", VD, f("utm"), utm], ["HINCRBY", dim("utm"), utm, 1], ["EXPIRE", dim("utm"), DAY_TTL]);
        for (const k of ["page", "entry", "ref", "country", "city", "device", "browser", "os", "screen", "lang", "hour", "uv"]) cmds.push(["EXPIRE", dim(k), DAY_TTL]);
      }
      await counted(cmds);
      return ok();
    }

    if (e.t === "eng") {
      const ms = Math.max(0, Math.min(Number(e.ms) || 0, 30 * 60 * 1000));
      const marks = (Array.isArray(e.sc) ? e.sc : []).map(Number).filter((m) => SCROLL.has(m)).slice(0, 4);
      const secs = (Array.isArray(e.sec) ? e.sec : []).map((s) => clip(s, 20)).filter((s) => SECTIONS.has(s)).slice(0, 9);
      const first = [["HEXISTS", VD, f("t")], ["HINCRBY", VD, f("eng"), Math.round(ms)], ["ZADD", P + "live", now, vid], ["HSET", VD, f("last"), String(now)]];
      marks.forEach((m) => first.push(["HSETNX", VD, f("sc") + m, "1"]));
      secs.forEach((s) => first.push(["HSETNX", VD, f("s:") + s, "1"]));
      const { used, results: r } = await counted(first);
      // An event for a visit that never sent a page view: undo and ignore.
      if (r[0] !== 1) { await redis([["HDEL", VD, f("eng"), f("last"), ...marks.map((m) => f("sc" + m)), ...secs.map((x) => f("s:" + x))], ["ZREM", P + "live", vid]]); return ok(); }
      if (used > LIMIT) return ok();
      const total = Number(r[1]) || 0, before = total - Math.round(ms);
      const cmds = [];
      if (ms > 0) cmds.push(["HINCRBY", n, "eng_ms", Math.round(ms)]);
      REACH.forEach((sec) => {
        if (before < sec * 1000 && total >= sec * 1000) {
          cmds.push(["HINCRBY", dim("reach"), String(sec), 1], ["EXPIRE", dim("reach"), DAY_TTL]);
          if (sec === 10) cmds.push(["HINCRBY", n, "engaged", 1]);
        }
      });
      marks.forEach((m, i) => {
        if (r[4 + i] === 1) cmds.push(["HINCRBY", dim("scroll"), String(m), 1], ["EXPIRE", dim("scroll"), DAY_TTL], ["HSET", VD, f("scroll"), String(m)]);
      });
      secs.forEach((s, i) => { if (r[4 + marks.length + i] === 1) cmds.push(["HINCRBY", dim("section"), s, 1], ["EXPIRE", dim("section"), DAY_TTL]); });
      if (cmds.length) await counted(cmds);
      return ok();
    }

    if (e.t === "clk") {
      const kind = KINDS.has(e.k) ? e.k : "ui";
      const name = clip(e.n, 40) || "unnamed";
      const check = [["HEXISTS", VD, f("t")]];
      if (kind === "demo") check.push(["HSETNX", VD, f("demo"), name]);
      const { used, results: r } = await counted(check);
      if (r[0] !== 1) { if (kind === "demo") await redis([["HDEL", VD, f("demo")]]); return ok(); }
      if (used > LIMIT) return ok();
      const cmds = [["HINCRBY", dim("click"), kind + ": " + name, 1], ["EXPIRE", dim("click"), DAY_TTL], ["HINCRBY", VD, f("clicks"), 1], ["HSETNX", VD, f("c:" + kind + ": " + name), "1"]];
      if (kind === "demo") {
        cmds.push(["HINCRBY", n, "demo", 1]);
        if (r[1] === 1) cmds.push(["HINCRBY", n, "demo_visits", 1]);
      }
      await counted(cmds);
      return ok();
    }
  } catch {
    // Never let tracking errors reach the visitor.
  }
  return ok();
}
