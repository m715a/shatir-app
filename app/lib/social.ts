"use client";
// Sign in with Google or Apple. A guest is joined to the Google/Apple account, so nothing the guest earned is lost; somebody who
// already has an account is signed in to it. Google refuses to open inside an app's own page, so the phone apps use the phone's browser
// and come back through the address iq.shatir.app://signin (AndroidManifest.xml, Info.plist, components/native-shell.tsx).
import { adoptSession, bootCloud, cloudEnabled } from "./cloud";
import { NATIVE } from "./native";
import { readReturn, type Provider } from "./social-return";
import { useApp } from "./store";
import { supabase } from "./supabase/client";

export type { Provider };
export const APP_RETURN = "iq.shatir.app://signin";
const NET = "ما قدرنا نوصل للسيرفر. تأكد من النت وجرّب مرة ثانية.";

let known: Promise<Provider[]> | null = null;
/** The buttons appear only for what is switched on in Supabase, so there is never a button that does not work. */
export function socialProviders(): Promise<Provider[]> {
  if (!cloudEnabled) return Promise.resolve([]);
  return (known ??= (async () => {
    const r = await fetch(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/auth/v1/settings`, { headers: { apikey: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY! } });
    const on = ((await r.json()) as { external?: Record<string, boolean> }).external ?? {}, list = (["google", "apple"] as const).filter((p) => on[p]);
    // Apple's rule 4.8: an iPhone app may offer Google only next to a private choice such as Apple's own
    const iphone = NATIVE && (await import("@capacitor/core")).Capacitor.getPlatform() === "ios"; return iphone && !on.apple ? [] : list;
  })().catch(() => { known = null; return []; }));
}

/** Sends the student to Google or Apple. Returns an Arabic error, or null when the page is on its way. */
export async function startSocial(provider: Provider, existing = false): Promise<string | null> {
  try {
    await bootCloud(); if (!useApp.getState().cloud.online) return NET;
    const auth = supabase().auth, back = `${NATIVE ? APP_RETURN : `${location.origin}/signup`}?social=${provider}${existing ? "&again=1" : ""}`;
    const ask = { provider, options: { redirectTo: back, skipBrowserRedirect: true } };
    const guest = (await auth.getSession()).data.session?.user.is_anonymous;
    const { data, error } = guest && !existing ? await auth.linkIdentity(ask) : await auth.signInWithOAuth(ask);
    if (error || !data?.url) return error && (error.status ?? 0) >= 500 ? NET : "الدخول بهذه الطريقة مو جاهز هسه. استعمل الإيميل.";
    if (NATIVE) await (await import("@capacitor/browser")).Browser.open({ url: data.url }); else location.assign(data.url);
    return null;
  } catch { return NET; }
}

const used = new Set<string>(); // a code works once
/** Finishes the sign-in. undefined = the address is no return, null = signed in, text = an Arabic error. */
export async function finishSocial(address: string): Promise<string | null | undefined> {
  const r = readReturn(address); if (!r) return undefined;
  if (r.existing) return (await startSocial(r.provider, true)) ?? undefined;
  if (!r.code) return r.error; if (used.has(r.code)) return undefined; used.add(r.code);
  try { await bootCloud(); const { error } = await supabase().auth.exchangeCodeForSession(r.code); if (error) return "انتهى وقت الدخول. جرّب مرة ثانية."; await adoptSession(); return null; } catch { return NET; }
}

// ───────────── the way back into the phone apps ─────────────
let waiting = ""; const heard = new Set<() => void>();
export function returnedToApp(url: string): boolean { if (!url.startsWith(APP_RETURN)) return false; waiting = url.slice(APP_RETURN.length); heard.forEach((f) => f()); return true; }
export const takeReturn = () => { const w = waiting; waiting = ""; return w; };
export const onReturn = (f: () => void) => { heard.add(f); return () => void heard.delete(f); };
