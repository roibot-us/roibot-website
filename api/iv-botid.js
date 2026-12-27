// Serves the browser half of Vercel BotID (the npm package "botid", licensed for use with BotID) to the
// interview form, so the site needs no build step and the package's code isn't copied into this public repo.
// The file is bundled with this function through "includeFiles" in vercel.json.
import { readFile } from "node:fs/promises";
import { join } from "node:path";

let cached = null;
export async function GET() {
  try {
    if (!cached) cached = await readFile(join(process.cwd(), "node_modules/botid/dist/client/core/index.mjs"), "utf8");
    return new Response(cached, { headers: { "Content-Type": "text/javascript; charset=utf-8", "Cache-Control": "public, max-age=3600", "X-Robots-Tag": "noindex" } });
  } catch {
    return new Response("export function initBotId() {}\n", { headers: { "Content-Type": "text/javascript; charset=utf-8", "Cache-Control": "no-store" } });
  }
}
