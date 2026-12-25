"use client";
// Forgotten and changed passwords, for the students' app and the dashboard.
// The mail link must work in ANY browser (people open mail inside Gmail or on another device), so these calls use a small client of
// their own with the "implicit" flow: the one-time session arrives in the part of the address after #, which never reaches a server,
// lives in memory only, and is thrown away after the new password is saved.
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { siteUrl } from "./native";
import { captcha, isCaptchaError, CAPTCHA_MSG } from "./captcha";

const temp = () => createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, {
  auth: { flowType: "implicit", persistSession: false, autoRefreshToken: false, detectSessionInUrl: false, storageKey: "shatir-password" },
});
export const MIN_PASSWORD = 8;
const NET = "ما قدرنا نوصل للسيرفر. تأكد من النت وجرّب مرة ثانية.";
export function passwordError(e: { message: string; status?: number; code?: string }): string {
  if (isCaptchaError(e)) return CAPTCHA_MSG;
  if (e.code === "same_password" || /different from the old/i.test(e.message)) return "هاي نفس كلمة المرور القديمة. اختار وحدة جديدة.";
  if (e.code === "weak_password" || /password should be|weak/i.test(e.message)) return "كلمة المرور ضعيفة. استخدم 8 أحرف أو أكثر، حروف وأرقام.";
  if (e.status === 429 || /rate limit|too many/i.test(e.message)) return "محاولات هواية. انتظر شوية وجرّب مرة ثانية.";
  return e.status && e.status >= 400 && e.status < 500 ? "ما انحفظت كلمة المرور. جرّب مرة ثانية." : NET;
}

/** An account with two-step sign-in (the admin) needs the code from the phone too, or Supabase refuses a new password. */
export const NEED_CODE = "اكتب الرمز من تطبيق الرموز حتى نكمل.";
async function stepUp(sb: SupabaseClient, code?: string): Promise<string | null> {
  const { data, error } = await sb.auth.mfa.getAuthenticatorAssuranceLevel(); if (error) return passwordError(error);
  if (data.nextLevel !== "aal2" || data.currentLevel === "aal2") return null; if (!code) return NEED_CODE;
  const list = await sb.auth.mfa.listFactors(); if (list.error) return passwordError(list.error);
  const r = await sb.auth.mfa.challengeAndVerify({ factorId: list.data.totp[0].id, code });
  return !r.error ? null : r.error.status && r.error.status < 500 && r.error.status !== 429 ? "الرمز غلط أو انتهى وقته." : passwordError(r.error);
}

/** null = sent (or no such account: we never say which, so nobody can test who has an account). */
export async function sendReset(email: string, admin: boolean): Promise<string | null> {
  try {
    const { error } = await temp().auth.resetPasswordForEmail(email, { redirectTo: `${siteUrl()}/reset${admin ? "?admin=1" : ""}`, captchaToken: await captcha() });
    if (!error) return null; if (isCaptchaError(error)) return CAPTCHA_MSG;
    if (/not authorized/i.test(error.message)) return "خدمة الإيميل بعدها مو مفعّلة لهذا العنوان. تواصل ويا الإدارة.";
    return error.status === 429 ? "انطلبت رسائل هواية. انتظر ساعة وجرّب مرة ثانية." : error.status === 400 || error.status === 422 ? "الإيميل مو صحيح." : NET;
  } catch { return NET; }
}

/** The tokens from the mail link, or null when the page was opened without one. */
export function readLink(hash: string) {
  const p = new URLSearchParams(hash.replace(/^#/, "")); const access_token = p.get("access_token"), refresh_token = p.get("refresh_token");
  return p.get("type") === "recovery" && access_token && refresh_token ? { access_token, refresh_token } : null;
}
export async function finishReset(link: { access_token: string; refresh_token: string }, password: string, code?: string): Promise<{ error?: string; expired?: boolean }> {
  try {
    const sb = temp(); const s = await sb.auth.setSession(link);
    if (s.error) return s.error.status && s.error.status < 500 ? { expired: true } : { error: NET };
    const step = await stepUp(sb, code); if (step) return { error: step };
    const { error } = await sb.auth.updateUser({ password });
    if (error) return { error: passwordError(error) };
    await sb.auth.signOut({ scope: "global" }); // whoever knew the old password is out, on every device
    return {};
  } catch { return { error: NET }; }
}

/** Signed in already: the current password is checked first, so an unlocked phone is not enough to take the account. */
export async function changePassword(email: string, current: string, password: string, code?: string): Promise<string | null> {
  try {
    const sb = temp(); const s = await sb.auth.signInWithPassword({ email, password: current, options: { captchaToken: await captcha() } });
    if (s.error) return s.error.status === 400 ? (isCaptchaError(s.error) ? CAPTCHA_MSG : "كلمة المرور الحالية غلط.") : passwordError(s.error);
    const step = await stepUp(sb, code); if (step) { await sb.auth.signOut({ scope: "local" }); return step; }
    const { error } = await sb.auth.updateUser({ password });
    if (error) { await sb.auth.signOut({ scope: "local" }); return passwordError(error); }
    await sb.auth.signOut({ scope: "global" });
    return null;
  } catch { return NET; }
}
