"use client";
// Sign-in for the dashboard. Its session lives in its own cookie (lib/supabase/client.ts), apart from the students' app:
// signing in or out here never touches the account that is open there. The database still checks every single request.
import { useEffect, useState, type ReactNode } from "react";
import { ForgotForm, PasswordField } from "@/components/password";
import { CodeField, stepError } from "@/components/code-field";
import { Logo } from "@/components/ui";
import { captcha, isCaptchaError, CAPTCHA_MSG } from "@/lib/captcha";
import { supabase, supabaseConfigured } from "@/lib/supabase/client";

export const signOutAdmin = () => supabase().auth.signOut({ scope: "local" }).finally(() => location.reload());
const isAdmin = async () => { const { data, error } = await supabase().rpc("is_admin"); if (error) throw error; return data === true; };

/** Signed in with the password, but the code from the phone is still missing. */
const needsCode = async () => { const { data, error } = await supabase().auth.mfa.getAuthenticatorAssuranceLevel(); if (error) throw error; return data.nextLevel === "aal2" && data.currentLevel !== "aal2"; };

export function AdminGate({ children }: { children: ReactNode }) {
  const [state, setState] = useState<"checking" | "out" | "code" | "in">("checking"); const [code, setCode] = useState("");
  const [email, setEmail] = useState(""); const [password, setPassword] = useState("");
  const [forgot, setForgot] = useState(false); const [busy, setBusy] = useState(false); const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    const check = async () => {
      if (!supabaseConfigured) return "out" as const;
      const { data } = await supabase().auth.getSession();
      if (data.session && (await needsCode())) return "code" as const;
      return data.session && (await isAdmin()) ? ("in" as const) : ("out" as const);
    };
    check().catch(() => "out" as const).then((s) => { if (live) setState(s); });
    return () => { live = false; };
  }, []);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); if (busy) return;
    setBusy(true); setErr(null);
    try {
      const { error } = await supabase().auth.signInWithPassword({ email: email.trim(), password, options: { captchaToken: await captcha() } });
      if (error) setErr(isCaptchaError(error) ? CAPTCHA_MSG : error.status === 400 ? "الإيميل أو كلمة المرور غلط." : error.status === 429 ? "محاولات هواية. انتظر شوية وجرّب." : "ما قدرنا نوصل للسيرفر. تأكد من النت.");
      else if (await needsCode()) { setPassword(""); setState("code"); }
      else if (await isAdmin()) { setPassword(""); setState("in"); }
      else { await supabase().auth.signOut({ scope: "local" }); setErr("هذا الحساب ما عنده صلاحية إدارة."); }
    } catch { setErr("ما قدرنا نوصل للسيرفر. تأكد من النت."); }
    setBusy(false);
  };

  const submitCode = async (e: React.FormEvent) => {
    e.preventDefault(); if (busy) return;
    setBusy(true); setErr(null);
    try {
      const { data, error } = await supabase().auth.mfa.listFactors(); if (error) throw error;
      const r = await supabase().auth.mfa.challengeAndVerify({ factorId: data.totp[0].id, code });
      if (r.error) setErr(stepError(r.error));
      else if (await isAdmin()) setState("in");
      else { await supabase().auth.signOut({ scope: "local" }); setState("out"); setErr("هذا الحساب ما عنده صلاحية إدارة."); }
    } catch { setErr("ما قدرنا نوصل للسيرفر. تأكد من النت."); }
    setCode(""); setBusy(false);
  };

  if (state === "in") return children;
  if (state === "checking") return <div role="status" className="grid min-h-dvh place-items-center text-muted">لحظة…</div>;
  if (state === "code") return (
    <main className="grid min-h-dvh place-items-center p-4">
      <form onSubmit={submitCode} className="card w-full max-w-sm space-y-5 p-6">
        <Logo /><h1 className="text-[24px] font-extrabold text-strong">الخطوة الثانية</h1>
        <CodeField value={code} set={setCode} />
        {err && <p role="alert" className="rounded-xl bg-danger-soft p-3 font-bold text-danger">{err}</p>}
        <button className="btn3d w-full" disabled={busy || code.length !== 6}>{busy ? "نتأكد…" : "دخول"}</button>
        <button type="button" onClick={() => void signOutAdmin()} className="min-h-11 w-full font-bold text-info">دخول بحساب ثاني</button>
      </form>
    </main>
  );
  if (forgot) return <main className="grid min-h-dvh place-items-center p-4"><div className="card w-full max-w-sm p-6"><ForgotForm admin start={email} onBack={() => setForgot(false)} /></div></main>;
  const field = "mt-2 w-full rounded-xl border-2 border-line bg-surface px-4 py-3 outline-none focus:border-info";
  return (
    <main className="grid min-h-dvh place-items-center p-4">
      <form onSubmit={submit} className="card w-full max-w-sm space-y-5 p-6">
        <div className="flex items-center justify-between"><Logo /><span className="rounded-lg bg-accent-soft px-2 py-1 text-[13px] font-extrabold text-accent">الإدارة</span></div>
        <h1 className="text-[24px] font-extrabold text-strong">دخول المدير</h1>
        <label className="block font-bold text-strong">الإيميل
          <input type="email" name="email" autoComplete="username" dir="ltr" required value={email} onChange={(e) => setEmail(e.target.value)} className={field} /></label>
        <PasswordField label="كلمة المرور" value={password} set={setPassword} />
        {err && <p role="alert" className="rounded-xl bg-danger-soft p-3 font-bold text-danger">{err}</p>}
        <button className="btn3d w-full" disabled={busy}>{busy ? "ندخل…" : "دخول"}</button>
        <button type="button" onClick={() => setForgot(true)} className="min-h-11 w-full font-bold text-info">نسيت كلمة المرور؟</button>
      </form>
    </main>
  );
}
