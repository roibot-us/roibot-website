// Bot traffic, kept apart from visitor counts. Used by middleware.js (page requests from bots)
// and api/collect.js (bots that ran the page script). No IP addresses are stored.
import { randomBytes } from "node:crypto";
import { P, DAY_TTL, redis, counted, storeConfig, dayOf, clip, clientIp, sha, MONTHLY_COMMANDS, PAUSE_AT } from "./_lib.js";

// [pattern, name, kind]. First match wins, so specific names come before general ones.
const KNOWN = [
  [/googlebot|google-inspectiontool|storebot-google|adsbot-google|mediapartners-google/i, "Googlebot", "Search engine"],
  [/google-extended|googleother/i, "Google (AI and other)", "AI crawler"],
  [/bingbot|bingpreview|msnbot|adidxbot/i, "Bingbot", "Search engine"],
  [/duckduckbot|duckassistbot/i, "DuckDuckBot", "Search engine"],
  [/yandex/i, "YandexBot", "Search engine"],
  [/baiduspider/i, "Baiduspider", "Search engine"],
  [/applebot/i, "Applebot", "Search engine"],
  [/petalbot/i, "PetalBot", "Search engine"],
  [/seznambot/i, "SeznamBot", "Search engine"],
  [/gptbot/i, "GPTBot (OpenAI)", "AI crawler"],
  [/oai-searchbot/i, "OAI-SearchBot (OpenAI)", "AI crawler"],
  [/chatgpt-user/i, "ChatGPT-User (OpenAI)", "AI assistant"],
  [/claudebot|claude-searchbot|anthropic-ai/i, "ClaudeBot (Anthropic)", "AI crawler"],
  [/claude-user/i, "Claude-User (Anthropic)", "AI assistant"],
  [/perplexitybot/i, "PerplexityBot", "AI crawler"],
  [/perplexity-user/i, "Perplexity-User", "AI assistant"],
  [/ccbot/i, "CCBot (Common Crawl)", "AI crawler"],
  [/bytespider/i, "Bytespider (ByteDance)", "AI crawler"],
  [/amazonbot/i, "Amazonbot", "AI crawler"],
  [/meta-externalagent|meta-externalfetcher/i, "Meta AI agent", "AI crawler"],
  [/cohere-ai/i, "Cohere", "AI crawler"],
  [/diffbot/i, "Diffbot", "AI crawler"],
  [/facebookexternalhit|facebookcatalog/i, "Facebook link preview", "Link preview"],
  [/linkedinbot/i, "LinkedIn link preview", "Link preview"],
  [/twitterbot/i, "X (Twitter) link preview", "Link preview"],
  [/slackbot|slack-imgproxy/i, "Slack link preview", "Link preview"],
  [/discordbot/i, "Discord link preview", "Link preview"],
  [/whatsapp/i, "WhatsApp link preview", "Link preview"],
  [/telegrambot/i, "Telegram link preview", "Link preview"],
  [/skypeuripreview/i, "Microsoft Teams/Skype preview", "Link preview"],
  [/embedly|iframely|quora link/i, "Link preview service", "Link preview"],
  [/ahrefsbot/i, "AhrefsBot", "SEO tool"],
  [/semrushbot/i, "SemrushBot", "SEO tool"],
  [/mj12bot/i, "MJ12bot (Majestic)", "SEO tool"],
  [/dotbot|rogerbot/i, "Moz", "SEO tool"],
  [/dataforseobot/i, "DataForSeoBot", "SEO tool"],
  [/screaming frog/i, "Screaming Frog", "SEO tool"],
  [/serpstatbot/i, "SerpstatBot", "SEO tool"],
  [/blexbot/i, "BLEXBot", "SEO tool"],
  [/uptimerobot/i, "UptimeRobot", "Uptime monitor"],
  [/pingdom/i, "Pingdom", "Uptime monitor"],
  [/statuscake/i, "StatusCake", "Uptime monitor"],
  [/betteruptime|better stack/i, "Better Stack", "Uptime monitor"],
  [/vercel/i, "Vercel", "Uptime monitor"],
  [/lighthouse|pagespeed|chrome-lighthouse/i, "Lighthouse / PageSpeed", "Speed test"],
  [/gtmetrix/i, "GTmetrix", "Speed test"],
  [/headlesschrome|headless/i, "Headless Chrome", "Automated browser"],
  [/puppeteer|playwright|selenium|phantomjs|webdriver/i, "Automated browser", "Automated browser"],
  [/^curl\//i, "curl", "Script or tool"],
  [/wget/i, "Wget", "Script or tool"],
  [/python-requests|python-urllib|aiohttp|httpx|python\//i, "Python script", "Script or tool"],
  [/go-http-client/i, "Go script", "Script or tool"],
  [/axios|node-fetch|undici|got \(/i, "Node.js script", "Script or tool"],
  [/okhttp|java\//i, "Java script", "Script or tool"],
  [/libwww-perl|lwp::/i, "Perl script", "Script or tool"],
  [/scrapy/i, "Scrapy", "Script or tool"],
  [/postmanruntime|insomnia/i, "API testing tool", "Script or tool"],
  [/zgrab|masscan|nmap|nuclei|censys|shodan|expanse|internet-measurement|netcraft/i, "Internet scanner", "Scanner"],
];
const GENERIC = /bot|crawl|spider|slurp|scan|fetch|monitor|preview/i;

// Which bot a user agent is, or null for a normal browser.
export function botInfo(ua) {
  if (!ua) return { name: "No browser name", kind: "Unknown" };
  for (const [re, name, kind] of KNOWN) if (re.test(ua)) return { name, kind };
  if (GENERIC.test(ua)) {
    const m = ua.match(/([A-Za-z][\w.-]{1,30}(?:bot|crawler|spider|scanner|fetcher))/i);
    return { name: m ? m[1] : "Other bot", kind: "Other bot" };
  }
  return null;
}

const STATIC = /\.(css|js|mjs|png|jpe?g|webp|avif|gif|svg|ico|woff2?|ttf|otf|map)$/i;
export const isStaticPath = (p) => STATIC.test(p);

export const BOT_DAILY_DETAIL = 300; // detailed records per day; past that only the day's total grows
const LIMIT = MONTHLY_COMMANDS * PAUSE_AT;

export function cleanBotPath(p) {
  p = String(p || "/").split("#")[0];
  const q = p.indexOf("?");
  const path = (q >= 0 ? p.slice(0, q) : p) || "/";
  return clip(path, 80) + (q >= 0 ? "?…" : "");
}

// A random salt that changes every month, kept only in the store. It turns a bot's network address
// into a short source code, so the same bot coming back from the same place can be grouped within a
// month, while the address itself is never stored and can't be read back from the code.
let monthSalt = { m: "", salt: "" };
async function botSalt(day) {
  const m = day.slice(0, 7);
  if (monthSalt.m === m) return monthSalt.salt;
  const key = P + "botsalt:" + m, fresh = randomBytes(16).toString("hex");
  const [, salt] = await redis([["SET", key, fresh, "NX", "EX", String(40 * 86400)], ["GET", key]]);
  monthSalt = { m, salt: salt || fresh };
  return monthSalt.salt;
}

// Adds one bot request: the day's bot total always, and a detailed record (one list per day, kept
// BOT_DETAIL_DAYS) for the first BOT_DAILY_DETAIL requests of the day. About 7 store commands for a
// detailed request, 3 after that.
export const BOT_DETAIL_DAYS = 90; // detailed bot records are kept this long; day totals stay about 13 months

export async function recordBot(req, { path, via, info }) {
  if (!storeConfig()) return;
  const ua = req.headers.get("user-agent") || "";
  info = info || botInfo(ua) || { name: "Other bot", kind: "Other bot" };
  const day = dayOf(), key = P + "bd:" + day;
  const { used, results } = await counted([["HINCRBY", key, "total", 1], ["EXPIRE", key, DAY_TTL]]);
  if (results[0] > BOT_DAILY_DETAIL || used > LIMIT) return;
  const cc = clip(req.headers.get("x-vercel-ip-country") || "", 3) || "??";
  let city = "";
  try { city = clip(decodeURIComponent(req.headers.get("x-vercel-ip-city") || ""), 40); } catch {}
  const lat = Number(req.headers.get("x-vercel-ip-latitude")), lon = Number(req.headers.get("x-vercel-ip-longitude"));
  const geo = Number.isFinite(lat) && Number.isFinite(lon) && (lat || lon) ? (Math.round(lat * 10) / 10) + "," + (Math.round(lon * 10) / 10) : "";
  const ip = clientIp(req);
  const src = ip ? sha((await botSalt(day)) + "|" + ip).slice(0, 10) : "";
  const entry = JSON.stringify({ t: Date.now(), n: info.name, k: info.kind, p: cleanBotPath(path), c: cc, ci: city, g: geo, s: src, v: via, m: clip(req.method || "GET", 7), ua: clip(ua, 120) });
  const list = P + "bl:" + day;
  await counted([["RPUSH", list, entry], ["EXPIRE", list, BOT_DETAIL_DAYS * 86400], ["HINCRBY", P + "botkept", day.slice(0, 7), 1]]);
}
