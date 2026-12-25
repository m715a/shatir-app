// Takes the store pictures from the real phone screens, in the sizes the stores ask for. The server is blocked, so no student account is made.
// Run from app/ after build-native, while tests/native-server.mjs is running: node scripts/store-shots.mjs
import { spawn } from "node:child_process"; import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"; import { tmpdir } from "node:os"; import { join } from "node:path";
const exe = ["C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe", "C:/Program Files/Google/Chrome/Application/chrome.exe"].find(existsSync); if (!exe) throw new Error("no browser");
const SIZES = [["play-phone", 360, 640, 3], ["iphone-6.9", 440, 956, 3], ["ipad-13", 1032, 1376, 2]], W = (ms) => new Promise((r) => setTimeout(r, ms));
async function run([name, w, h, k], n) {
  const dir = mkdtempSync(join(tmpdir(), "shots-")), port = 9410 + n, b = spawn(exe, ["--headless=new", `--remote-debugging-port=${port}`, `--user-data-dir=${dir}`, "--no-first-run", "about:blank"], { stdio: "ignore" });
  try {
    let t; for (let i = 0; i < 40 && !t; i++) { await W(250); t = await fetch(`http://127.0.0.1:${port}/json`).then((r) => r.json()).then((l) => l.find((x) => x.type === "page")).catch(() => null); }
    const ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise((r) => (ws.onopen = r)); let id = 0; const wait = new Map(); ws.onmessage = (e) => { const m = JSON.parse(e.data); wait.get(m.id)?.(m); wait.delete(m.id); };
    const send = (method, params = {}) => new Promise((r) => { wait.set(++id, r); ws.send(JSON.stringify({ id, method, params })); });
    const js = async (x) => { const r = (await send("Runtime.evaluate", { expression: `(async()=>{const W=ms=>new Promise(r=>setTimeout(r,ms));const b=t=>[...document.querySelectorAll('button,a')].find(x=>!x.disabled&&x.innerText.includes(t));${x}})()`, awaitPromise: true, returnByValue: true })).result; if (r.exceptionDetails) throw new Error(`${name}: ${r.exceptionDetails.exception?.description}`); return r.result.value; };
    const go = async (p) => { await send("Page.navigate", { url: `http://localhost:3130${p}` }); await W(3500); };
    await send("Network.enable"); await send("Network.setBlockedURLs", { urls: ["*supabase.co*"] }); await send("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: k, mobile: true });
    const shot = async (f) => { const r = await send("Page.captureScreenshot", { format: "png" }); mkdirSync(`store/graphics/${name}`, { recursive: true }); writeFileSync(`store/graphics/${name}/${f}.png`, Buffer.from(r.result.data, "base64")); };
    await go("/welcome");
    await js(`b('السادس').click();await W(900);for(const t of ['العلمي — الإحيائي','أستعد','10 دقايق','جيد','95%']){b(t).click();await W(700);b('تابع').click();await W(900)} b('من أول')?.click();await W(500);b('ابدأ')?.click()||b('تابع')?.click();await W(2500)`);
    await go("/learn"); await js(`b('أتصفح')?.click();await W(900)`); await shot("1-learn");
    await go("/lesson/prep6_arabic-s0-u0-n0"); await js(`b('فهمت')?.click();await W(900)`); await shot("2-lesson");
    await go("/guidebook/prep6_arabic-s0-u0"); await shot("3-guide"); await go("/plan"); await shot("4-plan");
    await go("/notes"); await js(`[...document.querySelectorAll('button')].find(x=>/ورقة/.test(x.innerText)).click();await W(1800)`);
    const line = async (pts) => { await send("Input.dispatchMouseEvent", { type: "mousePressed", x: pts[0][0], y: pts[0][1], button: "left", buttons: 1, clickCount: 1 }); for (const [x, y] of pts) await send("Input.dispatchMouseEvent", { type: "mouseMoved", x, y, button: "left", buttons: 1 }); const [x, y] = pts.at(-1); await send("Input.dispatchMouseEvent", { type: "mouseReleased", x, y, button: "left", buttons: 0, clickCount: 1 }); await W(120); };
    const cx = w / 2, cy = h * 0.42, r = Math.min(w, h) * 0.27, ring = (R) => Array.from({ length: 41 }, (_, i) => [cx + R * Math.cos(i * Math.PI / 20), cy + R * Math.sin(i * Math.PI / 20)]);
    await line(ring(r)); await line([[cx, cy], [cx + r * 0.7, cy - r * 0.7]]); await line([[cx - r * 1.3, cy], [cx + r * 1.3, cy]]); await line([[cx, cy + r * 1.2], [cx, cy - r * 1.2]]); await line(ring(r * 0.05)); await W(900); await shot("5-notes");
    ws.close(); console.log(name, "done");
  } finally { b.kill(); await W(600); try { rmSync(dir, { recursive: true, force: true }); } catch { /* the browser still holds it */ } }
}
const res = await Promise.allSettled(SIZES.map(run)); for (const r of res) if (r.reason) { console.error(String(r.reason)); process.exitCode = 1; }
