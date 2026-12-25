"use client";
import { useState } from "react";
import { Sheet } from "./uni";
import { blockStudent, reportStudent } from "@/lib/reports";

/** Report or block another student. */
export function StudentSheet({ r, onClose, onChange }: { r: { id?: string; name: string; blocked?: boolean }; onClose: () => void; onChange: () => void }) {
  const [msg, setMsg] = useState<string | null>(null); const [busy, setBusy] = useState(false);
  const run = async (job: Promise<boolean>, ok: string) => { setBusy(true); const done = await job; setBusy(false); setMsg(done ? ok : "ما ضبطت. تأكد من النت وجرّب مرة ثانية."); if (done) onChange(); };
  return (
    <Sheet title={r.name} onClose={onClose}>
      {msg ? <><p role="status" className="py-4 text-center font-bold text-strong">{msg}</p><button className="btn3d w-full" onClick={onClose}>تمام</button></> : (
        <div className="space-y-3">
          {!r.blocked && ["الاسم مسيء", "الصورة مسيئة", "يغش بالنقاط"].map((why) => <button key={why} disabled={busy} className="btn3d secondary w-full" onClick={() => void run(reportStudent(r.id!, why), "وصلنا بلاغك. نراجعه بأقرب وقت.")}>بلّغ: {why}</button>)}
          <button disabled={busy} className="btn3d danger w-full" onClick={() => void run(blockStudent(r.id!, !r.blocked), r.blocked ? "رفعت الحظر." : "انحظر. ما راح تشوف اسمه ولا صورته بعد.")}>{r.blocked ? "ارفع الحظر" : "احظر هذا الطالب"}</button>
        </div>)}
    </Sheet>
  );
}
