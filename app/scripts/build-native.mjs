// Makes the phone apps' files (.next-app) and hands them to the Android and iPhone projects. Run from app/: node scripts/build-native.mjs
import { spawnSync } from "node:child_process";
import { copyFileSync, existsSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseEnv } from "node:util";
const env = parseEnv(readFileSync("native.env", "utf8")), OUT = ".next-app";
if (!env.NEXT_PUBLIC_SUPABASE_URL || !env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY) throw new Error("native.env is not filled in");
if (/sb_secret|service_role/.test(JSON.stringify(env))) throw new Error("a secret key must never go into the apps");
const run = (...a) => { const r = spawnSync(process.execPath, a, { stdio: "inherit", env: { ...process.env, ...env, NEXT_PUBLIC_NATIVE: "1" } }); if (r.status) process.exit(r.status); };
rmSync(OUT, { recursive: true, force: true }); // our own output from the last run
run("node_modules/next/dist/bin/next", "build");
// The phone answers every address without a file ending with index.html. This line, before anything else runs, opens the right page instead
// (/learn → learn.html, /lesson/abc → lesson/x.html?id=abc) and then shows the clean address again.
const FIX = `<script>(function(){var l=location,p=l.pathname.replace(/\\/$/,""),q=l.search,m;if(/\\.html$/.test(p)){history.replaceState(history.state,"",(p==="/index.html"?"/":p.slice(0,-5))+q+l.hash);return}if(!p)return;if((m=/^\\/(lesson|notes|guidebook)\\/([^/]+)$/.exec(p))&&m[2]!=="x"){p="/"+m[1]+"/x";q="?id="+m[2]+(q?"&"+q.slice(1):"")}document.documentElement.style.visibility="hidden";l.replace(p+".html"+q+l.hash)})()</script>`;
// On Windows, Next writes the page parts into folders (signup/__next.signup/__PAGE__.txt) but asks for them with dots (signup/__next.signup.__PAGE__.txt).
for (const f of readdirSync(OUT, { recursive: true }).map(String)) { const u = f.replaceAll("\\", "/"), i = u.search(/(^|\/)__next\.[^/]*\//); if (i < 0 || !u.endsWith(".txt")) continue; const at = u[i] === "/" ? i + 1 : i; copyFileSync(join(OUT, f), join(OUT, u.slice(0, at) + u.slice(at).replaceAll("/", "."))); }
let pages = 0;
for (const f of readdirSync(OUT, { recursive: true })) if (String(f).endsWith(".html")) { const p = join(OUT, String(f)), t = readFileSync(p, "utf8"); if (!t.includes("<head>")) throw new Error(`no <head> in ${f}`); writeFileSync(p, t.replace("<head>", "<head>" + FIX)); pages++; }
for (const need of ["index.html", "learn.html", "lesson/x.html", "notes/x.html", "guidebook/x.html", "pdf/worker.mjs"]) if (!existsSync(join(OUT, need))) throw new Error(`missing ${need}`);
if (existsSync(join(OUT, "admin.html"))) throw new Error("the dashboard must not be inside the apps");
console.log(`${pages} pages ready`);
if (!process.argv.includes("--web-only")) run("node_modules/@capacitor/cli/bin/capacitor", "sync", process.platform === "darwin" ? "ios" : "android"); // the iPhone project is finished on a Mac (.github/workflows/ios.yml)
