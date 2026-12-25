"use client";
import { useState } from "react";
import { Eye, EyeOff } from "lucide-react";
import { changePassword, MIN_PASSWORD, NEED_CODE, sendReset } from "@/lib/password";
import { CodeField } from "./code-field";

export function PasswordField({ label, value, set, fresh }: { label: string; value: string; set: (v: string) => void; fresh?: boolean }) {
  const [show, setShow] = useState(false);
  return (
    <label className="block font-bold text-strong">{label}
      <span className="relative mt-2 block">
        <input type={show ? "text" : "password"} name={fresh ? "new-password" : "password"} autoComplete={fresh ? "new-password" : "current-password"} dir="ltr" required minLength={fresh ? MIN_PASSWORD : undefined} maxLength={72} value={value} onChange={(e) => set(e.target.value)}
          className="w-full rounded-xl border-2 border-line bg-surface py-3 pl-4 pr-12 outline-none focus:border-info" />
        <button type="button" aria-label={show ? "إخفاء كلمة المرور" : "إظهار كلمة المرور"} onClick={() => setShow(!show)} className="absolute inset-y-0 right-1 grid w-11 place-items-center text-muted">{show ? <EyeOff size={20} /> : <Eye size={20} />}</button>
      </span>
    </label>
  );
}
export const Note = ({ ok, children }: { ok?: boolean; children: React.ReactNode }) => <p role={ok ? "status" : "alert"} className={`rounded-xl p-3 font-bold ${ok ? "bg-success-soft text-success" : "bg-danger-soft text-danger"}`}>{children}</p>;

/** Asks for the mail with the link. */
export function ForgotForm({ admin, start = "", onBack }: { admin?: boolean; start?: string; onBack: () => void }) {
  const [email, setEmail] = useState(start); const [busy, setBusy] = useState(false); const [sent, setSent] = useState(false); const [err, setErr] = useState<string | null>(null);
  return (
    <form className="space-y-5" onSubmit={async (e) => { e.preventDefault(); if (busy) return; setBusy(true); setErr(null); const r = await sendReset(email.trim(), !!admin); setBusy(false); if (r) setErr(r); else setSent(true); }}>
      <div><h1 className="text-[24px] font-extrabold text-strong">نسيت كلمة المرور؟</h1><p className="mt-1 text-muted">اكتب إيميلك ونرسل لك رابط تكتب منه كلمة مرور جديدة.</p></div>
      {sent ? <Note ok>إذا هذا الإيميل مسجّل عندنا، راح توصله رسالة خلال دقايق. شوف مجلد Spam هم.</Note> : (
        <>
          <label className="block font-bold text-strong">الإيميل
            <input type="email" autoComplete="username" dir="ltr" required value={email} onChange={(e) => setEmail(e.target.value)} className="mt-2 w-full rounded-xl border-2 border-line bg-surface px-4 py-3 outline-none focus:border-info" /></label>
          {err && <Note>{err}</Note>}
          <button className="btn3d w-full" disabled={busy}>{busy ? "نرسل…" : "أرسل الرابط"}</button>
        </>
      )}
      <button type="button" onClick={onBack} className="min-h-11 w-full font-bold text-info">رجوع لتسجيل الدخول</button>
    </form>
  );
}

/** For someone who is signed in and knows the current password. Everyone is signed out afterwards, this device too. */
export function ChangeForm({ email, onDone }: { email: string; onDone: () => void }) {
  const [now, setNow] = useState(""); const [next, setNext] = useState(""); const [busy, setBusy] = useState(false); const [err, setErr] = useState<string | null>(null); const [ok, setOk] = useState(false); const [ask, setAsk] = useState(false); const [code, setCode] = useState("");
  if (ok) return <div className="space-y-4"><Note ok>تغيّرت كلمة المرور، وطلعنا حسابك من كل الأجهزة. سجّل دخول بالجديدة.</Note><button className="btn3d w-full" onClick={onDone}>تسجيل الدخول</button></div>;
  return (
    <form className="space-y-4" onSubmit={async (e) => { e.preventDefault(); if (busy) return; setBusy(true); setErr(null); const r = await changePassword(email, now, next, code); setBusy(false); if (r === NEED_CODE) setAsk(true); if (r) setErr(r); else { setNow(""); setNext(""); setOk(true); } }}>
      <input type="hidden" name="username" autoComplete="username" value={email} readOnly />
      <PasswordField label="كلمة المرور الحالية" value={now} set={setNow} />
      <PasswordField label="الجديدة (8 أحرف أو أكثر)" value={next} set={setNext} fresh />
      {ask && <CodeField value={code} set={setCode} />}
      {err && <Note>{err}</Note>}
      <button className="btn3d w-full" disabled={busy}>{busy ? "نحفظ…" : "غيّر كلمة المرور"}</button>
      <p className="text-[14px] text-muted">بعد التغيير تسجّل دخول من جديد بكل أجهزتك.</p>
    </form>
  );
}
