// Opens the installed app on the connected test phone, walks through it, and checks what only a real Android can show:
// the back button, the reminder, and opening again after being closed. Pictures go to phone-shots/. The app must be built with web debugging on.
import { execFileSync } from "node:child_process"; import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
const APP = "iq.shatir.app", W = (ms) => new Promise((r) => setTimeout(r, ms)), adb = (...a) => execFileSync("adb", a, { maxBuffer: 1 << 26 }), sh = (...a) => String(adb("shell", ...a));
const STEPS = readFileSync("tests/phone-steps.js", "utf8"); mkdirSync("phone-shots", { recursive: true });
const shot = (n) => writeFileSync(`phone-shots/android-${n}.png`, adb("exec-out", "screencap", "-p"));
const open = () => sh("am", "start", "-W", "-n", `${APP}/.MainActivity`);
async function js(code) {
  let why; for (let i = 0; i < 40; i++) { // the page may be changing: find it again each time
    try {
      const pid = sh("pidof", APP).trim(); adb("forward", "tcp:9333", `localabstract:webview_devtools_remote_${pid}`);
      const t = (await (await fetch("http://127.0.0.1:9333/json")).json()).find((x) => x.type === "page" && x.url.startsWith("https://localhost"));
      const ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = no; });
      const m = await new Promise((ok, no) => { ws.onmessage = (e) => ok(JSON.parse(e.data)); ws.onclose = () => no(new Error("page changed")); ws.send(JSON.stringify({ id: 1, method: "Runtime.evaluate", params: { expression: code, awaitPromise: true, returnByValue: true } })); });
      ws.onclose = null; ws.close(); if (m.error) throw new Error(m.error.message);
      if (m.result.exceptionDetails) return Promise.reject(Object.assign(new Error(m.result.exceptionDetails.exception?.description ?? "page error"), { page: true }));
      return m.result.result.value;
    } catch (e) { if (e.page) throw e; why = e; await W(1000); }
  } throw why;
}
const need = (ok, what) => { if (!ok) throw new Error(what); console.log("ok  ", what); };
try {
  sh("logcat", "-c"); console.log(open()); await W(6000);
  for (let n = 0, next; next !== null; n++) { next = await js(`${STEPS};shatirStep(${n})`); shot(n); console.log("step", n, "→", next); if (next) { await js(`setTimeout(()=>location.href=${JSON.stringify(next)},50);0`); await W(4000); } }
  // reminder: the phone's own permission question, then a real alarm in the system
  await js(`document.querySelector('[role=switch][aria-label="تذكير يومي"]').scrollIntoView({block:"center"});0`); sh("pm", "grant", APP, "android.permission.POST_NOTIFICATIONS");
  await js(`document.querySelector('[role=switch][aria-label="تذكير يومي"]').click();0`); await W(2500); shot("reminder");
  need((await js(`document.querySelector('[role=switch][aria-label="تذكير يومي"]').ariaChecked`)) === "true", "the reminder turns on"); need(sh("dumpsys", "alarm").includes(APP), "Android holds the reminder's alarm");
  // back button: from a lesson to the path, then the app steps aside instead of closing
  await js(`setTimeout(()=>location.href="/learn",50);0`); await W(4000); await js(`setTimeout(()=>location.href="/plan",50);0`); await W(4000); sh("input", "keyevent", "4"); await W(3000);
  need((await js("location.pathname")) === "/learn", "back goes from the plan to the path"); sh("input", "keyevent", "4"); await W(2500); need(!/mCurrentFocus.*iq\.shatir/.test(sh("dumpsys", "window")), "back on the first page leaves the app");
  // closed by the phone, opened again: the student's choices are still there
  for (const round of [1, 2]) {
    sh("am", "force-stop", APP); const from = Date.now(); open(); let at = "", done = false;
    while (!done && Date.now() - from < 45000) { at = await js(`location.pathname+" "+document.body.innerText.slice(0,80)`); done = at.startsWith("/learn") && at.includes("القسم"); if (!done) await W(400); }
    console.log(`opening ${round}: ${((Date.now() - from) / 1000).toFixed(1)}s`, at); shot(`again-${round}`); need(done, "opens again on the path with the saved progress");
  }
  need(!/FATAL EXCEPTION/.test(sh("logcat", "-d")), "no crash in the phone's log"); console.log("all good");
} catch (e) { console.error("FAILED", e); try { shot("failed"); writeFileSync("phone-shots/android-log.txt", sh("logcat", "-d")); } catch { /* the phone is gone */ } process.exitCode = 1; }
