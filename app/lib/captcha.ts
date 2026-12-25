"use client";
// Proof that a person is there, for every call that Supabase protects (guest sign-in, sign-in, forgotten password).
// Cloudflare Turnstile. Without NEXT_PUBLIC_TURNSTILE_SITE_KEY nothing is loaded and nothing changes.
// It is invisible for nearly everybody; only when Cloudflare is unsure does a small box appear at the bottom of the screen.
type Turnstile = { render(el: HTMLElement, o: Record<string, unknown>): string | undefined; remove(id: string): void };
const KEY = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;
const SRC = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
const api = () => (window as unknown as { turnstile?: Turnstile }).turnstile;

let loading: Promise<Turnstile | undefined> | null = null;
const load = () => (loading ??= new Promise<Turnstile | undefined>((done) => {
  const s = document.createElement("script"); s.src = SRC; s.async = true;
  const end = () => { const t = api(); if (!t) { loading = null; s.remove(); } done(t); }; // a failed load is tried again next time
  s.onload = end; s.onerror = end; setTimeout(end, 15_000); document.head.append(s);
}));

/** One fresh token for one call (they cannot be used twice). undefined: not set up, or it could not be reached. */
export async function captcha(): Promise<string | undefined> {
  if (!KEY || typeof document === "undefined") return undefined;
  const t = await load(); if (!t) return undefined;
  const box = document.createElement("div"); box.style.cssText = "position:fixed;inset-inline:0;bottom:16px;z-index:9999;display:flex;justify-content:center;pointer-events:none";
  const spot = document.createElement("div"); spot.style.pointerEvents = "auto"; box.append(spot); document.body.append(box);
  let id: string | undefined;
  try {
    return await new Promise<string | undefined>((done) => {
      const timer = setTimeout(() => done(undefined), 90_000), end = (v?: string) => { clearTimeout(timer); done(v); };
      id = t.render(spot, { sitekey: KEY, appearance: "interaction-only", language: "ar", theme: document.documentElement.classList.contains("dark") ? "dark" : "light", callback: (v: string) => end(v), "error-callback": () => { end(); return true; }, "unsupported-callback": () => end() });
      if (!id) end();
    });
  } catch { return undefined; } finally { try { if (id) t.remove(id); } catch { /* already gone */ } box.remove(); }
}
export const isCaptchaError = (e: { message: string; code?: string }) => e.code === "captcha_failed" || /captcha/i.test(e.message);
export const CAPTCHA_MSG = "ما قدرنا نتأكد إنك إنسان مو برنامج. حدّث الصفحة وجرّب مرة ثانية.";
