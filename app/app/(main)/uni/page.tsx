"use client";
// «موادّي»: pick a subject, tap a lecture, choose how to study it. Everything else is behind the subject's menu.
import { useEffect, useState } from "react";
import { AnimatePresence } from "framer-motion";
import { Plus } from "lucide-react";
import { Dropzone, Sheet, UploadSheet, chip, field, useSubject } from "@/components/uni";
import { useApp } from "@/lib/store";
import { resumeFiles } from "@/lib/uploads";
import { SubjectPanel } from "./subjects";

export default function Uni() {
  const s = useApp(); const sub = useSubject();
  const [files, setFiles] = useState<File[] | null>(null);
  const [adding, setAdding] = useState(false); const [title, setTitle] = useState("");
  useEffect(() => { void resumeFiles(); }, []);
  const create = () => {
    const t = title.trim(); if (!t) return;
    const same = s.subjects.find((x) => x.title.trim() === t);
    s.setActiveSubject(same?.id ?? s.addSubject(t)); setTitle(""); setAdding(false);
  };
  return (
    <div className="space-y-5 py-5">
      <h1 className="text-[32px] text-strong">موادّي</h1>
      {sub ? (
        <>
          <div role="tablist" aria-label="المواد" className="no-bar -mx-4 flex gap-2 overflow-x-auto px-4 pb-1">
            {s.subjects.map((x) => <button key={x.id} role="tab" aria-selected={x.id === sub.id} onClick={() => s.setActiveSubject(x.id)} className={`${chip(x.id === sub.id)} max-w-[70vw] truncate`}>{x.title}</button>)}
            <button onClick={() => setAdding(true)} className={`${chip(false)} flex items-center gap-1.5`}><Plus size={18} />مادة</button>
          </div>
          <SubjectPanel key={sub.id} sub={sub} onFiles={setFiles} />
        </>
      ) : (
        <>
          <Dropzone big onFiles={setFiles} />
          <ol className="space-y-3 pt-2">
            {["ارفع محاضرتك: PDF أو Word أو PowerPoint أو صورة.", "ننتظر شوية ونقرأها، ونكتب منها أسئلة مثل الامتحان.", "ادرسها خطوة خطوة، أو اختبر نفسك مباشرة."].map((t, i) => (
              <li key={t} className="flex items-center gap-3"><span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-surface font-extrabold text-strong">{i + 1}</span><span>{t}</span></li>
            ))}
          </ol>
        </>
      )}
      <UploadSheet files={files} onClose={() => setFiles(null)} />
      <AnimatePresence>{adding && (
        <Sheet title="مادة جديدة" onClose={() => setAdding(false)}>
          <form onSubmit={(e) => { e.preventDefault(); create(); }} className="space-y-4">
            <label htmlFor="new-sub" className="block font-extrabold text-strong">اسم المادة</label>
            <input id="new-sub" autoFocus value={title} onChange={(e) => setTitle(e.target.value)} maxLength={60} placeholder="مثلًا: تشريح" className={field} />
            <button className="btn3d w-full" disabled={!title.trim()}>أضف المادة</button>
          </form>
        </Sheet>
      )}</AnimatePresence>
    </div>
  );
}
