"use client";
// Opened from the "forgot password" mail: the student writes the new password here.
import { useEffect, useState } from "react";
import { Logo } from "@/components/ui";
import { Note, PasswordField } from "@/components/password";
import { CodeField } from "@/components/code-field";
import { finishReset, NEED_CODE, readLink } from "@/lib/password";

export default function Reset() {
  const [link, setLink] = useState<ReturnType<typeof readLink> | undefined>(); const [admin, setAdmin] = useState(false);
  const [pw, setPw] = useState(""); const [busy, setBusy] = useState(false); const [err, setErr] = useState<string | null>(null); const [done, setDone] = useState(false); const [ask, setAsk] = useState(false); const [code, setCode] = useState("");
  useEffect(() => {
    const got = readLink(location.hash), a = new URLSearchParams(location.search).has("admin");
    history.replaceState(null, "", location.pathname + location.search); // the one-time key must not stay in the address bar or the history
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the address is only known in the browser
    setAdmin(a); setLink((old) => old ?? got); // kept when React runs this twice in development
  }, []);
  const home = admin ? "/admin" : "/signup?mode=login";
  return (
    <main className="grid min-h-dvh place-items-center p-4">
      <div className="card w-full max-w-sm space-y-5 p-6">
        <Logo />
        {done ? <><Note ok>انحفظت كلمة المرور الجديدة. سجّل دخول بيها.</Note><a href={home} className="btn3d w-full">تسجيل الدخول</a></>
          : link === undefined ? <p role="status" className="text-muted">لحظة…</p>
          : link === null ? <><Note>الرابط منتهي أو مستخدم قبل. اطلب رابط جديد.</Note><a href={home} className="btn3d w-full">اطلب رابط جديد</a></>
          : (
            <form className="space-y-5" onSubmit={async (e) => { e.preventDefault(); if (busy) return; setBusy(true); setErr(null); const r = await finishReset(link, pw, code); setBusy(false); if (r.error === NEED_CODE) setAsk(true); if (r.expired) setLink(null); else if (r.error) setErr(r.error); else { setPw(""); setDone(true); } }}>
              <h1 className="text-[24px] font-extrabold text-strong">كلمة مرور جديدة</h1>
              <PasswordField label="اكتبها هنا (8 أحرف أو أكثر)" value={pw} set={setPw} fresh />
              {ask && <CodeField value={code} set={setCode} />}
              {err && <Note>{err}</Note>}
              <button className="btn3d w-full" disabled={busy}>{busy ? "نحفظ…" : "احفظها"}</button>
            </form>
          )}
      </div>
    </main>
  );
}
