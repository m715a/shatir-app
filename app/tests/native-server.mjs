// Serves the phone apps' files the way Android and iPhone do: a path without a file ending always gives index.html, a missing file gives 404.
// Run from app/ after scripts/build-native.mjs: node tests/native-server.mjs  → http://localhost:3130
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize, resolve } from "node:path";
const DIR = resolve(import.meta.dirname, "../.next-app"), T = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".txt": "text/plain", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".woff2": "font/woff2", ".wasm": "application/wasm" };
createServer(async (q, r) => {
  const p = decodeURIComponent(new URL(q.url, "http://x").pathname), last = p.split("/").pop(), f = normalize(join(DIR, last.includes(".") ? p : "index.html"));
  try { if (!f.startsWith(DIR)) throw 0; const b = await readFile(f); r.writeHead(200, { "content-type": T[extname(f)] ?? "application/octet-stream", "cache-control": "no-store" }); r.end(b); } catch { r.writeHead(404); r.end(); }
}).listen(3130, () => console.log("ready"));
