"use client";
// Two-step sign-in for the dashboard: an authenticator app (Google Authenticator and the like).
// Once it is on, the database refuses this admin until the code is given (is_admin in migration 10), so it cannot be skipped from here.
import { useEffect, useState } from "react";
import { Note } from "@/components/password";
import { CodeField, stepError } from "@/components/code-field";
import { supabase } from "@/lib/supabase/client";

type Factor = { id: string; status: string; factor_type: string };
type State = { at: "wait" } | { at: "off" } | { at: "scan"; id: string; qr: string; secret: string } | { at: "on"; id: string };
const mfa = () => supabase().auth.mfa;
const factors = async () => { const { data, error } = await mfa().listFactors(); if (error) throw error; return data.all as Factor[]; };

export function TwoStep() {
  const [s, setS] = useState<State>({ at: "wait" }); const [code, setCode] = useState(""); const [busy, setBusy] = useState(false); const [err, setErr] = useState<string | null>(null);
  useEffect(() => { let live = true; factors().then((all) => { const f = all.find((x) => x.status === "verified"); if (live) setS(f ? { at: "on", id: f.id } : { at: "off" }); }).catch(() => { if (live) { setS({ at: "off" }); setErr(stepError({ message: "" })); } }); return () => { live = false; }; }, []);
  const run = async (f: () => Promise<void>) => { if (busy) return; setBusy(true); setErr(null); try { await f(); } catch (e) { setErr(stepError(e as { message: string })); } setBusy(false); };
  const start = () => run(async () => {
    for (const f of await factors()) if (f.status !== "verified") await mfa().unenroll({ factorId: f.id }); // begun before and never finished
    const { data, error } = await mfa().enroll({ factorType: "totp" }); if (error) throw error;
    setCode(""); setS({ at: "scan", id: data.id, qr: data.totp.qr_code, secret: data.totp.secret });
  });
  const finish = (id: string) => run(async () => { const { error } = await mfa().challengeAndVerify({ factorId: id, code }); if (error) throw error; setCode(""); setS({ at: "on", id }); });
  const stop = (id: string) => run(async () => { const v = await mfa().challengeAndVerify({ factorId: id, code }); if (v.error) throw v.error; const { error } = await mfa().unenroll({ factorId: id }); if (error) throw error; setCode(""); setS({ at: "off" }); });

  if (s.at === "wait") return <p role="status" className="text-muted">لحظة…</p>;
  if (s.at === "off") return (
    <div className="space-y-4">
      <p>بعد كلمة المرور نطلب رمز من موبايلك. حتى إذا أحد عرف كلمة المرور، ما يقدر يدخل للإدارة.</p>
      <p className="text-[14px] text-muted">تحتاج تطبيق رموز مجاني، مثل Google Authenticator.</p>
      {err && <Note>{err}</Note>}<button className="btn3d w-full" disabled={busy} onClick={() => void start()}>{busy ? "لحظة…" : "فعّل التحقق بخطوتين"}</button>
    </div>
  );
  if (s.at === "scan") return (
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void finish(s.id); }}>
      <p>صوّر المربع بتطبيق الرموز، واكتب الرمز اللي يطلع.</p>
      {/* eslint-disable-next-line @next/next/no-img-element -- a picture made for this moment only */}
      <img src={s.qr} alt="مربع الربط ويا تطبيق الرموز" width={200} height={200} className="mx-auto rounded-xl border-2 border-line bg-white p-2" />
      <p className="text-[14px] text-muted">ما تقدر تصوّر؟ اكتب هذا المفتاح بالتطبيق، واحفظه بمكان آمن إذا ضاع موبايلك: <bdi dir="ltr" className="select-all break-all font-bold text-strong">{s.secret}</bdi></p>
      <CodeField value={code} set={setCode} />{err && <Note>{err}</Note>}
      <button className="btn3d w-full" disabled={busy || code.length !== 6}>{busy ? "نتأكد…" : "أكّد الرمز"}</button>
    </form>
  );
  return (
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void stop(s.id); }}>
      <Note ok>التحقق بخطوتين شغّال. الدخول للإدارة يحتاج كلمة المرور ورمز من موبايلك.</Note>
      <p className="text-[14px] text-muted">إذا تريد تطفيه أو تغيّر الموبايل، اكتب الرمز الحالي أول.</p>
      <CodeField value={code} set={setCode} />{err && <Note>{err}</Note>}
      <button className="btn3d secondary w-full" disabled={busy || code.length !== 6}>{busy ? "لحظة…" : "طفّي التحقق بخطوتين"}</button>
    </form>
  );
}
