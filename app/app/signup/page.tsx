"use client";
import Link, { useRouter } from "@/lib/nav";

import { useState } from "react";
import { useSearch } from "@/lib/hooks";
import { X } from "lucide-react";
import { Logo } from "@/components/ui";
import { AvatarPicker } from "@/components/avatar-picker";
import { ForgotForm } from "@/components/password";
import { SocialSignIn } from "@/components/social";
import { useApp, useHydrated } from "@/lib/store";
import { signUpCloud, signInCloud, uploadAvatar } from "@/lib/cloud";

// Sign up turns the current guest session into a real account (all progress is kept).
// Log in switches to an existing account. Passwords go straight to Supabase Auth and are never stored by the app.
export default function Signup() {
  const hydrated = useHydrated();
  const s = useApp();
  const router = useRouter();
  const search = useSearch();
  const [loginPick, setLogin] = useState<boolean | null>(null);
  const login = loginPick ?? search.includes("mode=login");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [avatarPick, setAvatar] = useState<string | null>(null);
  const avatar = avatarPick ?? (hydrated && s.profile.avatar ? s.profile.avatar : "color:#1f3fb5");
  const [msg, setMsg] = useState<{ text: string; ok?: boolean } | null>(null);
  const [busy, setBusy] = useState(false); const [forgot, setForgot] = useState(false);

  return (
    <div className="min-h-dvh px-4 py-6">
      <div className="mx-auto flex max-w-[1000px] items-center justify-between">
        <Link href={s.onboarded ? "/learn" : "/"} aria-label="إغلاق" className="text-locked-lip"><X size={28} strokeWidth={3} /></Link>
        <button onClick={() => { setLogin(!login); setMsg(null); setForgot(false); }} className="btn3d secondary">{login ? "إنشاء حساب" : "تسجيل الدخول"}</button>
      </div>
      {login && forgot ? <div className="mx-auto mt-10 max-w-[400px]"><ForgotForm start={email} onBack={() => setForgot(false)} /></div> : <form className="mx-auto mt-8 flex max-w-[400px] flex-col gap-3" onSubmit={async (e) => {
        e.preventDefault();
        const pw = (e.currentTarget.elements.namedItem("pw") as HTMLInputElement).value;
        setMsg(null);
        if (!s.cloud.online) {
          if (login) { setMsg({ text: "ما في اتصال بالخادم هسه. جرّب بعد شوية." }); return; }
          s.createAccount({ name: name.trim(), email: email.trim(), avatar }); s.markSignupPromptSeen();
          router.push(s.onboarded ? "/profile" : "/welcome"); return;
        }
        setBusy(true);
        if (login) {
          const err = await signInCloud(email.trim(), pw);
          setBusy(false);
          if (err) setMsg({ text: err }); else router.push("/learn");
          return;
        }
        const photo = avatar.startsWith("data:") ? (await uploadAvatar(avatar)).url ?? avatar : avatar; // kept on the device and sent later if the connection drops
        s.createAccount({ name: name.trim(), email: email.trim(), avatar: photo });
        const r = await signUpCloud(email.trim(), pw);
        setBusy(false);
        if (r.error) { setMsg({ text: r.error }); return; }
        s.markSignupPromptSeen();
        if (r.needsConfirm) setMsg({ ok: true, text: `وصلتك رسالة على ${email.trim()}. افتحها واضغط الرابط حتى يتثبّت حسابك. تكدر تكمل تتعلم هسه.` });
        else router.push(s.onboarded ? "/profile" : "/welcome");
      }}>
        <div className="mb-2 flex justify-center"><Logo /></div>
        <h1 className="mb-2 text-center text-[26px] font-extrabold text-strong">{login ? "تسجيل الدخول" : "أنشئ ملفك"}</h1>
        <SocialSignIn onError={(text) => setMsg(text ? { text } : null)} onDone={() => router.push(useApp.getState().onboarded ? "/learn" : "/welcome")} />
        {!login && (
          <>
            <div className="card p-4"><AvatarPicker value={avatar} onChange={setAvatar} name={name} /></div>
            <label htmlFor="name" className="sr-only">الاسم</label>
            <input id="name" required minLength={2} maxLength={40} value={name} onChange={(e) => setName(e.target.value)} placeholder="اسمك" className="rounded-2xl border-2 border-line bg-surface px-4 py-4 outline-none focus:border-info" />
          </>
        )}
        <label htmlFor="email" className="sr-only">البريد الإلكتروني</label>
        <input id="email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="البريد الإلكتروني" dir="ltr" className="rounded-2xl border-2 border-line bg-surface px-4 py-4 text-right outline-none focus:border-info" />
        <label htmlFor="pw" className="sr-only">كلمة المرور</label>
        <input id="pw" name="pw" type="password" required minLength={8} placeholder="كلمة المرور (8 أحرف على الأقل)" autoComplete={login ? "current-password" : "new-password"} className="rounded-2xl border-2 border-line bg-surface px-4 py-4 outline-none focus:border-info" />
        <button className="btn3d info mt-2" disabled={busy}>{busy ? "لحظة…" : login ? "دخول" : "إنشاء الحساب"}</button>
        {login && <button type="button" onClick={() => setForgot(true)} className="min-h-11 font-bold text-info">نسيت كلمة المرور؟</button>}
        {msg && <p role="status" className={`rounded-2xl p-4 text-center font-bold ${msg.ok ? "bg-success-soft text-success" : "bg-danger-soft text-danger"}`}>{msg.text}</p>}
        {msg?.ok && <Link href={s.onboarded ? "/learn" : "/welcome"} className="btn3d secondary">كمّل التعلّم</Link>}
        <p className="mt-4 text-center text-[13px] text-muted">بالتسجيل توافق على <Link href="/about#terms" className="font-bold">الشروط</Link> و<Link href="/about#privacy" className="font-bold">سياسة الخصوصية</Link>.</p>
      </form>}
    </div>
  );
}
