/* local preview with the same addresses as Vercel (no ".html"):  node tools/serve.mjs [port] */
import http from "node:http"; import fs from "node:fs"; import path from "node:path"; import { fileURLToPath } from "node:url";
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), ".."), T = { html: "text/html; charset=utf-8", js: "text/javascript", mjs: "text/javascript", css: "text/css", json: "application/json", svg: "image/svg+xml", jpg: "image/jpeg", png: "image/png", webp: "image/webp", mp4: "video/mp4", mp3: "audio/mpeg", xml: "application/xml", txt: "text/plain", ico: "image/x-icon", pdf: "application/pdf", webmanifest: "application/manifest+json" };
http.createServer((q, r) => { const u = new URL(q.url, "http://x"), m = u.pathname.match(/^\/((?!google)[a-z0-9-]+)\.html$/), go = l => { r.writeHead(308, { location: l }); r.end(); };
  if (m) { const p = u.searchParams.get("p"); return go(m[1] === "index" ? "/" : m[1] === "project" && p ? `/work-${p}` : `/${m[1]}${u.search}`); }
  let f = u.pathname === "/" ? "/index.html" : decodeURIComponent(u.pathname); if (/^\/[a-z0-9-]+$/.test(f)) f += ".html";
  const full = path.join(ROOT, path.normalize(f)); if (!full.startsWith(ROOT) || !fs.existsSync(full) || fs.statSync(full).isDirectory()) { r.writeHead(404); return r.end("404"); }
  const size = fs.statSync(full).size, h = { "content-type": T[path.extname(full).slice(1)] || "application/octet-stream", "accept-ranges": "bytes" }, g = /bytes=(\d+)-(\d*)/.exec(q.headers.range || "");
  if (g) { const a = +g[1], b = g[2] ? +g[2] : size - 1; r.writeHead(206, { ...h, "content-range": `bytes ${a}-${b}/${size}`, "content-length": b - a + 1 }); return fs.createReadStream(full, { start: a, end: b }).pipe(r); }
  r.writeHead(200, { ...h, "content-length": size }); fs.createReadStream(full).pipe(r); }).listen(+process.argv[2] || 8126);
