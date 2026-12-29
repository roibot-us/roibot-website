// Notes requests from known bots (search engines, AI crawlers, link previews, scripts) so the private
// metrics page can show bot traffic on its own. People pass straight through; nothing changes the page.
// Most bots never run the page's counter script, so this is the only place they can be seen.
import { botInfo, recordBot, isStaticPath } from "./api/_bots.js";

export const config = {
  runtime: "nodejs",
  matcher: ["/((?!api/|assets/|k7q2x|_vercel|favicon).*)"],
};

export default function middleware(request, context) {
  try {
    const url = new URL(request.url);
    if (isStaticPath(url.pathname)) return;
    const info = botInfo(request.headers.get("user-agent") || "");
    if (!info) return;
    const task = recordBot(request, { path: url.pathname + url.search, via: "Asked for the page", info }).catch(() => {});
    if (context && typeof context.waitUntil === "function") context.waitUntil(task);
  } catch {
    // Never let bot counting get in the way of the page.
  }
}
