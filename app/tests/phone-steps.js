// Walks through the app like a new student. It runs inside the app's own page on a test phone (tests/android-device.mjs, tests/ios-driver.mjs).
// One step per page load; `n` is the step. Returns the address of the next page, or null at the end.
globalThis.shatirStep = async (n) => {
  const W = (ms) => new Promise((r) => setTimeout(r, ms)), b = (t) => [...document.querySelectorAll("button,a")].find((x) => !x.disabled && x.innerText.includes(t));
  const need = (ok, what) => { if (!ok) throw new Error(`${what} at ${location.pathname}: ${document.body.innerText.slice(0, 160)}`); };
  const tap = async (t) => { for (let i = 0; i < 20 && !b(t); i++) await W(250); need(b(t), `no button "${t}"`); b(t).click(); await W(900); };
  await W(1200);
  const steps = [
    async () => { need(b("ابدأ"), "landing page"); return "/welcome"; },
    async () => { await tap("السادس"); for (const t of ["العلمي — الإحيائي", "أستعد", "10 دقايق", "جيد", "95%"]) { await tap(t); await tap("تابع"); } b("من أول")?.click(); await W(500); (b("ابدأ") ?? b("تابع"))?.click(); await W(2500); return "/learn"; },
    async () => { b("أتصفح")?.click(); await W(700); need(b("تعلّم"), "learning path"); return "/lesson/prep6_arabic-s0-u0-n0"; },
    async () => { b("فهمت")?.click(); await W(900); need(/\/ ?\d/.test(document.body.innerText), "lesson"); return "/notes"; },
    async () => { await tap("ورقة"); await W(1500); need(/^\/notes\/.+/.test(location.pathname) && document.querySelector("canvas,svg"), "note page"); return "/profile"; },
    async () => { need(document.querySelector('[role=switch][aria-label="تذكير يومي"]'), "reminder switch"); return null; },
  ];
  return n < steps.length ? steps[n]() : null;
};
