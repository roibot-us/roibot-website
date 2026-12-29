// Named links for the metrics page: the owner makes a link per contact (https://www.roibot.us/?r=abc123)
// and visits that arrive through it show under that name. Names are kept only in the store, never in this
// public repository. Needs a signed-in session. GET lists, POST {name} adds, DELETE ?code= removes.
import { randomBytes } from "node:crypto";
import { P, json, counted, storeConfig, hasSession } from "./_lib.js";

const KEY = P + "links";
const MAX = 500;
const clean = (s) => String(s == null ? "" : s).replace(/[\u0000-\u001f\u007f<>]/g, "").replace(/\s+/g, " ").trim().slice(0, 60);

export async function GET(req) {
  if (!hasSession(req)) return json({ error: "signed-out" }, 401);
  if (!storeConfig()) return json({ error: "no-store" }, 503);
  try {
    const { results } = await counted([["HGETALL", KEY]]);
    const arr = results[0] || [], links = [];
    for (let i = 0; i < arr.length; i += 2) {
      try { const o = JSON.parse(arr[i + 1]); links.push({ code: arr[i], name: o.name, created: o.created }); } catch {}
    }
    links.sort((a, b) => b.created - a.created);
    return json({ links });
  } catch { return json({ error: "store-error" }, 502); }
}

export async function POST(req) {
  if (!hasSession(req)) return json({ error: "signed-out" }, 401);
  if (!storeConfig()) return json({ error: "no-store" }, 503);
  let body = {};
  try { body = await req.json(); } catch {}
  const name = clean(body.name);
  if (!name) return json({ error: "name-needed" }, 400);
  try {
    const { results: [count] } = await counted([["HLEN", KEY]]);
    if (count >= MAX) return json({ error: "too-many" }, 400);
    for (let tries = 0; tries < 5; tries++) {
      const code = [...randomBytes(6)].map((b) => "abcdefghjkmnpqrstuvwxyz23456789"[b % 31]).join("");
      const { results: [added] } = await counted([["HSETNX", KEY, code, JSON.stringify({ name, created: Date.now() })]]);
      if (added === 1) return json({ ok: true, link: { code, name, created: Date.now() } });
    }
    return json({ error: "try-again" }, 500);
  } catch { return json({ error: "store-error" }, 502); }
}

export async function DELETE(req) {
  if (!hasSession(req)) return json({ error: "signed-out" }, 401);
  if (!storeConfig()) return json({ error: "no-store" }, 503);
  const code = new URL(req.url).searchParams.get("code") || "";
  if (!/^[a-z0-9]{6}$/.test(code)) return json({ error: "bad-code" }, 400);
  try { await counted([["HDEL", KEY, code]]); return json({ ok: true }); }
  catch { return json({ error: "store-error" }, 502); }
}
