"use client";
// Shared pieces of the university pages: file switcher, upload box and the "which subject is this?" sheet.
import { useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { FileText, FileUp, X } from "lucide-react";
import { ACCEPT } from "@/lib/extract";
import { titleFromFile } from "@/lib/ar";
import { activeFile, studyFiles } from "@/lib/engine";
import { useDevice } from "@/lib/device";
import { useApp, type Subject } from "@/lib/store";
import { uploadFiles } from "@/lib/uploads";

export function useSubject(): Subject | null {
  return useApp((s) => s.subjects.find((x) => x.id === s.activeSubjectId) ?? s.subjects[0] ?? null);
}

export const chip = (on: boolean) => `shrink-0 rounded-xl border-2 px-3.5 py-2 text-[15px] font-extrabold transition-colors ${on ? "border-accent bg-accent-soft text-accent" : "border-line text-muted hover:bg-surface"}`;
export const field = "w-full rounded-2xl border-2 border-line bg-surface px-4 py-3 text-[17px] outline-none focus:border-accent";

/** Subject row + lecture row. Everything below it follows the chosen lecture. */
export function FileSwitcher({ className = "" }: { className?: string }) {
  const subjects = useApp((s) => s.subjects); const setSub = useApp((s) => s.setActiveSubject); const setFile = useApp((s) => s.setActiveFile);
  const sub = useSubject(); if (!sub) return null;
  const files = studyFiles(sub), cur = activeFile(sub);
  return (
    <div className={`space-y-2 ${className}`}>
      {subjects.length > 1 && (
        <div role="tablist" aria-label="المواد" className="no-bar flex gap-2 overflow-x-auto">
          {subjects.map((x) => <button key={x.id} role="tab" aria-selected={x.id === sub.id} onClick={() => setSub(x.id)} className={chip(x.id === sub.id)}>{x.title}</button>)}
        </div>
      )}
      {files.length > 0 && (
        <div role="tablist" aria-label="المحاضرات" className="no-bar flex gap-2 overflow-x-auto">
          {files.map((f) => (
            <button key={f.id} role="tab" aria-selected={f.id === cur?.id} onClick={() => setFile(sub.id, f.id)} className={`${chip(f.id === cur?.id)} flex max-w-[220px] items-center gap-2`}>
              <FileText size={17} className="shrink-0" /><span dir="auto" className="truncate">{f.name}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export function Dropzone({ onFiles, big = false }: { onFiles: (f: File[]) => void; big?: boolean }) {
  const input = useRef<HTMLInputElement>(null);
  const [drag, setDrag] = useState(false); const { touch } = useDevice();
  return (
    <div onDragOver={(e) => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)}
      onDrop={(e) => { e.preventDefault(); setDrag(false); if (e.dataTransfer.files.length) onFiles(Array.from(e.dataTransfer.files)); }}
      onClick={() => input.current?.click()} role="button" tabIndex={0} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); input.current?.click(); } }}
      className={`flex cursor-pointer items-center gap-4 rounded-2xl border-2 border-dashed transition-colors ${big ? "flex-col p-9 text-center" : "p-4"} ${drag ? "border-accent bg-accent-soft" : "border-line hover:border-accent hover:bg-surface"}`}>
      <span className={`grid shrink-0 place-items-center rounded-2xl bg-accent text-on-accent shadow-[0_4px_0_var(--accent-lip)] ${big ? "h-16 w-16" : "h-12 w-12"}`}><FileUp size={big ? 32 : 24} /></span>
      <div className="min-w-0">
        <p className={`font-extrabold text-strong ${big ? "text-[20px]" : "text-[17px]"}`}>{drag ? "افلت الملفات هنا" : big ? "ارفع أول محاضرة" : "ارفع محاضرة جديدة"}</p>
        <p className="text-[14px] text-muted">{touch ? "PDF، Word، PowerPoint، أو صوّر الورقة" : "PDF، Word، PowerPoint أو صورة. اسحبها هنا أو اضغط"}</p>
      </div>
      {big && <span className="btn3d mt-1 px-8">اختر ملف</span>}
      <input ref={input} type="file" multiple accept={ACCEPT} className="hidden" aria-label="اختر ملفات" onClick={(e) => e.stopPropagation()} onChange={(e) => { if (e.target.files?.length) onFiles(Array.from(e.target.files)); e.target.value = ""; }} />
    </div>
  );
}

export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  return (
    <motion.div role="dialog" aria-modal aria-label={title} className="fixed inset-0 z-50 flex items-end justify-center bg-black/55 sm:items-center" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }}
      onClick={onClose} onKeyDown={(e) => { if (e.key === "Escape") onClose(); }}>
      <motion.div className="max-h-[88dvh] w-full max-w-[520px] overflow-y-auto rounded-t-3xl bg-bg p-5 pb-8 sm:rounded-3xl sm:pb-5" onClick={(e) => e.stopPropagation()} initial={{ y: 60, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 60, opacity: 0 }} transition={{ type: "spring", stiffness: 380, damping: 34 }}>
        <div className="mb-4 flex items-center justify-between gap-3"><h2 className="display text-[25px] text-strong">{title}</h2><button onClick={onClose} aria-label="إغلاق" className="grid h-11 w-11 place-items-center rounded-xl text-muted hover:bg-surface"><X /></button></div>
        {children}
      </motion.div>
    </motion.div>
  );
}

/** Every upload asks for its subject first, so lectures never end up in the wrong place. */
export function UploadSheet({ files, onClose }: { files: File[] | null; onClose: () => void }) {
  return <AnimatePresence>{files && <Sheet title="لأي مادة هاي المحاضرة؟" onClose={onClose}><UploadForm files={files} onClose={onClose} /></Sheet>}</AnimatePresence>;
}

function UploadForm({ files, onClose }: { files: File[]; onClose: () => void }) {
  const subjects = useApp((s) => s.subjects); const add = useApp((s) => s.addSubject); const current = useSubject();
  const [to, setTo] = useState<string>(current?.id ?? "new");
  const [name, setName] = useState("");
  const guess = titleFromFile(files[0].name);
  const ready = to !== "new" || !!name.trim();
  const go = () => {
    if (!ready) return;
    const same = subjects.find((x) => x.title.trim() === name.trim());
    const id = to !== "new" ? to : same?.id ?? add(name.trim());
    useApp.getState().setActiveSubject(id);
    void uploadFiles(id, files); onClose();
  };
  return (
    <form onSubmit={(e) => { e.preventDefault(); go(); }} className="space-y-5">
      <ul className="space-y-1.5">
        {files.slice(0, 5).map((f) => <li key={f.name} className="flex items-center gap-2 text-[15px] font-bold text-ink"><FileText size={18} className="shrink-0 text-muted" /><span dir="auto" className="truncate">{f.name}</span></li>)}
        {files.length > 5 && <li className="text-muted">و{files.length - 5} غيرها</li>}
      </ul>
      {subjects.length > 0 && (
        <div role="radiogroup" aria-label="المادة" className="flex flex-wrap gap-2">
          {subjects.map((x) => <button type="button" role="radio" aria-checked={to === x.id} key={x.id} onClick={() => setTo(x.id)} className={chip(to === x.id)}>{x.title}</button>)}
          <button type="button" role="radio" aria-checked={to === "new"} onClick={() => setTo("new")} className={chip(to === "new")}>مادة جديدة</button>
        </div>
      )}
      {to === "new" && (
        <div>
          <label htmlFor="sub-name" className="mb-1.5 block font-extrabold text-strong">اسم المادة</label>
          <input id="sub-name" autoFocus value={name} onChange={(e) => setName(e.target.value)} maxLength={60} placeholder="مثلًا: فسلجة، قانون دستوري" className={field} />
          {guess && !name && <button type="button" onClick={() => setName(guess)} className="mt-2 text-[14px] font-bold text-info">استخدم اسم الملف: <span dir="auto">{guess}</span></button>}
        </div>
      )}
      <button className="btn3d w-full" disabled={!ready}>ابدأ القراءة</button>
    </form>
  );
}
