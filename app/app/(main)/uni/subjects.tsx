"use client";
// One subject: its lectures as cards. The open card shows the three ways to study it; rare things live in the menu.
import { useRouter } from "@/lib/nav";
import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { BookOpen, ChevronDown, CircleAlert, ClipboardPaste, CreditCard, FileText, ListChecks, Loader2, MoreHorizontal, NotebookPen, Pencil, RefreshCw, Route, Search, Trash2 } from "lucide-react";
import { Dropzone, Sheet, field } from "@/components/uni";
import { countAr } from "@/lib/ar";
import { readingPlanFor } from "@/lib/ai";
import { activeFile, subjectQuestions } from "@/lib/engine";
import { useApp, type Subject, type Upload } from "@/lib/store";
import { parseDoc, splitSentences } from "@/lib/study/text";
import { EXAM_KINDS, SPARE_KINDS, norm } from "@/lib/study/quiz";
import { getText } from "@/lib/textstore";
import { noteOfFile, releaseFile } from "@/lib/notes";
import { addPastedText, analyzeFile, isReading, refreshOldFiles, retryFile } from "@/lib/uploads";

const qAr = (n: number) => countAr(n, ["سؤال واحد", "سؤالين", "أسئلة", "سؤال"]);
type Panel = null | "menu" | "rename" | "delete" | "paste" | "find" | "plan";

export function SubjectPanel({ sub, onFiles }: { sub: Subject; onFiles: (f: File[]) => void }) {
  const s = useApp(); const router = useRouter();
  const [panel, setPanel] = useState<Panel>(null); const [name, setName] = useState(sub.title);
  const [text, setText] = useState(""); const [textName, setTextName] = useState("");
  const file = activeFile(sub); const has = sub.uploads.length > 0;
  const waiting = sub.uploads.reduce((a, u) => a + (u.needsKey?.length ?? 0), 0);
  useEffect(() => { void refreshOldFiles(sub); }, [sub.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const close = () => setPanel(null);
  const menu: [React.ReactNode, string, () => void, boolean?][] = [
    ...(has ? [[<Search key="s" size={21} />, "ابحث عن كلمة بالمحاضرات", () => setPanel("find")] as [React.ReactNode, string, () => void]] : []),
    ...(file ? [[<Route key="r" size={21} />, "خطة قراءة المحاضرة", () => setPanel("plan")] as [React.ReactNode, string, () => void]] : []),
    [<ClipboardPaste key="c" size={21} />, "الصق نص بدل ملف", () => setPanel("paste")],
    [<Pencil key="p" size={21} />, "غيّر اسم المادة", () => { setName(sub.title); setPanel("rename"); }],
    [<Trash2 key="t" size={21} />, "احذف المادة", () => setPanel("delete"), true],
  ];

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <h2 className="display min-w-0 truncate text-[25px] text-strong">{sub.title}</h2>
        <button aria-label="خيارات المادة" onClick={() => setPanel("menu")} className="grid h-11 w-11 shrink-0 place-items-center rounded-xl text-muted hover:bg-surface"><MoreHorizontal size={24} /></button>
      </div>
      {waiting > 0 && (
        <button onClick={() => router.push("/uni/mcq?tab=add")} className="flex w-full items-center gap-3 rounded-2xl bg-gold-soft p-4 text-start font-bold text-gold"><CircleAlert className="shrink-0" />لگينا بملفك {qAr(waiting)} بدون جواب. حدّد الجواب الصح.</button>
      )}
      <div className="space-y-3">
        <AnimatePresence initial={false}>{sub.uploads.map((u) => <Lecture key={u.id} sub={sub} u={u} open={u.id === file?.id} />)}</AnimatePresence>
      </div>
      <Dropzone big={!has} onFiles={onFiles} />

      <AnimatePresence>
        {panel === "menu" && (
          <Sheet key="m" title={sub.title} onClose={close}>
            <ul className="-mx-2">{menu.map(([icon, label, go, bad]) => <li key={label}><button onClick={go} className={`flex min-h-[52px] w-full items-center gap-3 rounded-xl px-3 text-start text-[17px] font-bold hover:bg-surface ${bad ? "text-danger" : "text-strong"}`}>{icon}{label}</button></li>)}</ul>
          </Sheet>
        )}
        {panel === "find" && <Sheet key="f" title="ابحث بمحاضراتك" onClose={close}><Finder sub={sub} /></Sheet>}
        {panel === "plan" && file && <Sheet key="l" title="شلون تقرأها" onClose={close}><Plan fileId={file.id} units={file.units} /></Sheet>}
        {panel === "rename" && (
          <Sheet key="r" title="اسم المادة" onClose={close}>
            <form onSubmit={(e) => { e.preventDefault(); if (name.trim()) { s.updateSubject(sub.id, { title: name.trim() }); close(); } }} className="space-y-4">
              <input autoFocus aria-label="اسم المادة" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} className={field} />
              <button className="btn3d w-full" disabled={!name.trim()}>احفظ الاسم</button>
            </form>
          </Sheet>
        )}
        {panel === "delete" && (
          <Sheet key="d" title={`حذف «${sub.title}»؟`} onClose={close}>
            <p className="text-muted">راح تنحذف المادة وكل محاضراتها وأسئلتها، وما ترجع.</p>
            <div className="mt-5 grid grid-cols-2 gap-3"><button className="btn3d secondary" onClick={close}>لا، خليها</button><button className="btn3d danger" onClick={() => { close(); s.removeSubject(sub.id); }}>احذف المادة</button></div>
          </Sheet>
        )}
        {panel === "paste" && (
          <Sheet key="p" title="نص المحاضرة" onClose={close}>
            <form onSubmit={(e) => { e.preventDefault(); void addPastedText(sub.id, textName.trim() || `نص ${sub.uploads.length + 1}`, text); setText(""); setTextName(""); close(); }} className="space-y-3">
              <input aria-label="اسم المحاضرة" value={textName} maxLength={60} onChange={(e) => setTextName(e.target.value)} placeholder="اسم المحاضرة" className={field} />
              <textarea aria-label="النص" dir="auto" value={text} onChange={(e) => setText(e.target.value)} rows={8} placeholder="الصق النص هنا" className={field} />
              <button className="btn3d w-full" disabled={!text.trim()}>أضف النص</button>
            </form>
          </Sheet>
        )}
      </AnimatePresence>
    </div>
  );
}

function Lecture({ sub, u, open }: { sub: Subject; u: Upload; open: boolean }) {
  const s = useApp(); const router = useRouter(); const [ask, setAsk] = useState<null | "delete">(null);
  const units = sub.units.filter((x) => x.file === u.id); const usable = units.length > 0;
  const reading = isReading(u), bad = u.status === "failed" || (u.status === "processing" && !reading);
  const all = usable ? subjectQuestions(sub, [u.id]) : [];
  const n = all.filter((q) => EXAM_KINDS.includes(q.kind ?? "own")).length || all.filter((q) => SPARE_KINDS.includes(q.kind ?? "")).length;
  const cards = units.reduce((a, x) => a + (x.terms?.length ?? 0), 0);
  const pct = /(\d+)%/.exec(u.progress ?? "")?.[1];
  const info = reading ? u.progress ?? "نقرأ الملف" : bad ? u.error ?? "انقطعت القراءة قبل ما تكمل. ملفك محفوظ." : u.problem ?? [n > 0 && qAr(n), (u.pages ?? 0) > 1 && countAr(u.pages!, ["صفحة واحدة", "صفحتين", "صفحات", "صفحة"])].filter(Boolean).join("، ");
  const remove = () => {
    void releaseFile(u.id);
    s.updateSubject(sub.id, { uploads: sub.uploads.filter((x) => x.id !== u.id), units: sub.units.filter((x) => x.file !== u.id), own: sub.own?.map((q) => (q.file === u.id ? { ...q, file: undefined } : q)) });
  };
  const study = (href: string) => { s.setActiveFile(sub.id, u.id); router.push(href); };
  return (
    <motion.article layout="position" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.18 }} className={`overflow-hidden rounded-2xl border-2 bg-[var(--card)] ${open ? "border-accent" : "border-line"}`}>
      <button aria-expanded={open && usable} disabled={!usable} onClick={() => s.setActiveFile(sub.id, u.id)} className="flex w-full items-center gap-3 p-4 text-start">
        <span className={`grid h-11 w-11 shrink-0 place-items-center rounded-xl ${open ? "bg-accent text-on-accent" : "bg-surface text-muted"}`}>{reading ? <Loader2 size={22} className="animate-spin" /> : <FileText size={22} />}</span>
        <span className="min-w-0 flex-1">
          <span className="line-clamp-2 break-words font-extrabold leading-snug text-strong"><bdi>{u.name.replace(/\.[a-z0-9]{2,5}$/i, "")}</bdi></span>
          <span className={`mt-0.5 block text-[14px] ${bad ? "font-bold text-danger" : "text-muted"}`}>{info}</span>
        </span>
        {usable && !open && <ChevronDown className="shrink-0 text-muted" size={22} />}
      </button>
      {reading && <div className="mx-4 mb-4 h-2 overflow-hidden rounded-full bg-locked"><div className={`h-full rounded-full bg-accent transition-[width] duration-500 ${pct ? "" : "w-1/3 animate-pulse"}`} style={pct ? { width: `${pct}%` } : undefined} /></div>}
      {bad && <div className="grid grid-cols-2 gap-2 px-4 pb-4"><button className="btn3d" onClick={() => void retryFile(sub.id, u.id)}><RefreshCw size={18} />حاول مرة ثانية</button><button className="btn3d secondary !text-muted" onClick={remove}>احذفه</button></div>}
      {open && usable && !reading && (
        <div className="space-y-2.5 px-4 pb-4">
          <button className="btn3d w-full !min-h-[54px] !text-[17px]" onClick={() => study("/learn")}><BookOpen size={21} />ادرسها خطوة خطوة</button>
          <div className="grid grid-cols-2 gap-2.5">
            <button className="btn3d info !min-h-[54px] !px-2" onClick={() => study("/uni/mcq")}><ListChecks size={21} />أسئلة MCQ</button>
            <button className="btn3d secondary !min-h-[54px] !px-2" disabled={!cards} onClick={() => study("/uni/cards")}><CreditCard size={21} />{cards ? "بطاقات" : "بلا بطاقات"}</button>
          </div>
          <button className="btn3d secondary w-full !min-h-[54px]" onClick={() => router.push(`/notes/${noteOfFile(u.id)}`)}><NotebookPen size={21} />اكتب ملاحظات على الملزمة</button>
          {(u.note || u.plain) && <p className="pt-1 text-[14px] text-muted">{u.plain ? (u.plain === "limit" ? "خلصت حصتك من الذكاء الاصطناعي اليوم، فالأسئلة حاليًا بسيطة. باچر اضغط «أعد كتابة الأسئلة»." : "الذكاء الاصطناعي ما رد علينا، فالأسئلة حاليًا بسيطة. اضغط «أعد كتابة الأسئلة» بعد شوية.") : u.note}</p>}
          <div className="flex justify-between text-[14px] font-bold">
            <button className="flex min-h-11 items-center gap-1.5 text-info" onClick={() => { setAsk(null); void analyzeFile(sub.id, u.id, true); }}><RefreshCw size={16} />أعد كتابة الأسئلة</button>
            <button className="flex min-h-11 items-center gap-1.5 text-muted hover:text-danger" onClick={() => setAsk("delete")}><Trash2 size={16} />احذف</button>
          </div>
        </div>
      )}
      {!usable && u.status === "ready" && <div className="px-4 pb-4"><button className="btn3d secondary w-full" onClick={() => router.push(`/notes/${noteOfFile(u.id)}`)}><NotebookPen size={20} />اكتب ملاحظات على الملزمة</button></div>}
      {ask === "delete" && <div className="flex flex-wrap items-center gap-2 border-t-2 border-line p-3"><span className="me-auto font-bold text-strong">تحذف المحاضرة وأسئلتها؟</span><button onClick={() => setAsk(null)} className="min-h-11 rounded-xl px-4 font-extrabold text-muted">لا</button><button onClick={remove} className="min-h-11 rounded-xl bg-danger-btn px-4 font-extrabold text-white">احذف</button></div>}
    </motion.article>
  );
}

type Hit = { file: string; page: number; s: string };
/** Looks a word up in every lecture of the subject and shows the sentence with its page. */
function Finder({ sub }: { sub: Subject }) {
  const [q, setQ] = useState(""); const [hits, setHits] = useState<Hit[] | null>(null); const [asked, setAsked] = useState("");
  const find = async () => {
    const want = norm(q); if (want.length < 2) return;
    const out: Hit[] = [];
    for (const u of sub.uploads) for (const b of parseDoc(await getText(u.id))) for (const s of splitSentences(b.text)) if (out.length < 25 && norm(s).includes(want)) out.push({ file: u.name, page: b.page, s });
    setHits(out); setAsked(q.trim());
  };
  return (
    <section>
      <form role="search" onSubmit={(e) => { e.preventDefault(); void find(); }} className="flex gap-2">
        <input dir="auto" value={q} onChange={(e) => { setQ(e.target.value); if (!e.target.value) setHits(null); }} aria-label="كلمة البحث" placeholder="كلمة أو مصطلح" className={`${field} min-w-0 flex-1`} />
        <button aria-label="ابحث" className="btn3d info !px-5" disabled={norm(q).length < 2}><Search size={22} /></button>
      </form>
      {hits && (hits.length
        ? <ul className="mt-3 divide-y-2 divide-line">{hits.map((h, i) => <li key={i} className="py-3"><p dir="auto" className="leading-relaxed text-ink">{h.s}</p><p className="mt-1 text-[13px] font-bold text-muted"><bdi>{h.file}</bdi>، صفحة {h.page}</p></li>)}</ul>
        : <p className="mt-3 text-muted">«{asked}» ما موجودة بمحاضرات هذه المادة.</p>)}
    </section>
  );
}

function Plan({ fileId, units }: { fileId: string; units: Subject["units"] }) {
  const toggle = useApp((s) => s.togglePlanTask); const key = `uni:${fileId}`;
  const done = useApp((s) => s.plan.done[key]) ?? []; const plan = readingPlanFor(units);
  return (
    <section>
      <div className="divide-y-2 divide-line overflow-hidden rounded-2xl border-2 border-line">
        {plan.map((d, i) => (
          <details key={i} open={i === 0} className="p-4">
            <summary className="flex cursor-pointer items-center justify-between gap-3 font-extrabold text-strong"><bdi>{d.title}</bdi><span className="shrink-0 text-[14px] text-muted">{d.tasks.filter((_, j) => done.includes(`${i}-${j}`)).length} من {d.tasks.length}</span></summary>
            <ul className="mt-3 space-y-2">{d.tasks.map((t, j) => { const k = `${i}-${j}`, on = done.includes(k); return (
              <li key={k}><label className="flex cursor-pointer items-start gap-3"><input type="checkbox" checked={on} onChange={() => toggle(key, k)} className="mt-1 h-5 w-5 shrink-0 accent-[var(--accent)]" /><span className={on ? "text-muted line-through" : ""}>{t}</span></label></li>
            ); })}</ul>
          </details>
        ))}
      </div>
    </section>
  );
}
