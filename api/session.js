// Signs in to the metrics page. The password is the METRICS_PASSWORD environment variable in Vercel;
// it is never stored in this repository. POST signs in, DELETE signs out.
import { COOKIE, P, json, redis, storeConfig, passwordMatches, makeSession, clientIp, sha, hasSession } from "./_lib.js";

const cookie = (value, maxAge) => `${COOKIE}=${value}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${maxAge}`;

export async function GET(req) {
  return json({ signedIn: hasSession(req), passwordSet: Boolean(process.env.METRICS_PASSWORD), storeConnected: Boolean(storeConfig()) });
}

export async function POST(req) {
  if (!process.env.METRICS_PASSWORD) return json({ error: "password-not-set" }, 503);
  let body = {};
  try { body = await req.json(); } catch {}

  // At most 10 tries per network every 15 minutes (only when the store is connected).
  const key = P + "login:" + sha(clientIp(req)).slice(0, 16);
  if (storeConfig()) {
    try {
      const [count] = await redis([["INCR", key], ["EXPIRE", key, 900, "NX"]]);
      if (count > 10) return json({ error: "too-many-tries" }, 429);
    } catch {}
  }

  if (!passwordMatches(body.password)) {
    await new Promise((r) => setTimeout(r, 400));
    return json({ error: "wrong-password" }, 401);
  }
  if (storeConfig()) { try { await redis([["DEL", key]]); } catch {} }
  const s = makeSession(7);
  return json({ ok: true }, 200, { "Set-Cookie": cookie(s.value, s.maxAge) });
}

export async function DELETE() {
  return json({ ok: true }, 200, { "Set-Cookie": cookie("", 0) });
}
