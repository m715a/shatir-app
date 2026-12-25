"use client";
// The student's question workshop: build a quiz from chosen lectures, see and fix every question, write new ones.
import { useRouter } from "@/lib/nav";
import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowRight, Check, ChevronDown, Crown, Pencil, Printer, Search, Trash2 } from "lucide-react";
import { chip, field, useSubject } from "@/components/uni";
import { countAr } from "@/lib/ar";
import { DotsLoader } from "@/components/glaze";
import { moreQuestions } from "@/lib/ai";
import { NATIVE } from "@/lib/native";
import { track } from "@/lib/behavior";
import { activeFile, shuffle, studyFiles, subjectQuestions } from "@/lib/engine";
import { weaknessOf } from "@/lib/memory";
import { getText } from "@/lib/textstore";
import { saveQuizPlan } from "@/lib/quizplan";
import { canUse, useApp, type OwnQ, type Subject } from "@/lib/store";
import { EXAM_KINDS, SPARE_KINDS, norm, readBank, validQuestion } from "@/lib/study/quiz";

type Tab = "quiz" | "all" | "add";
type Row = ReturnType<typeof subjectQuestions>[number];
const TABS: [Tab, string][] = [["quiz", "اختبرني"], ["all", "كل الأسئلة"], ["add", "أضف سؤال"]];
const qAr = (n: number) => countAr(n, ["سؤال واحد", "سؤالين", "أسئلة", "سؤال"]);
const newId = () => Math.random().toString(36).slice(2, 10);

export default function Mcq() {
  const sub = useSubject(); const router = useRouter();
  const [tab, setTab] = useState<Tab>("quiz"); const [edit, setEdit] = useState<Row | null>(null);
  useEffect(() => { const t = new URLSearchParams(location.search).get("tab"); if (t !== "add" && t !== "all") return; const id = setTimeout(() => setTab(t), 0); return () => clearTimeout(id); }, []);
  if (!sub) return (
    <div className="py-24 text-center"><h1 className="text-[26px] text-strong">ارفع محاضرة أول</h1><p className="mt-2 text-muted">الأسئلة تطلع من محاضراتك.</p><button className="btn3d mt-6 px-8" onClick={() => router.push("/uni")}>موادّي</button></div>
  );
  return (
    <div className="space-y-6 py-5">
      <button onClick={() => router.push("/uni")} className="flex items-center gap-2 font-extrabold text-muted"><ArrowRight size={20} />موادّي</button>
      <div><h1 className="text-[32px] text-strong">أسئلة MCQ</h1><p className="text-muted">{sub.title}</p></div>
      <div role="tablist" className="relative grid grid-cols-3 rounded-2xl bg-surface p-1">
        <span aria-hidden className="nav-pill absolute inset-y-1 start-1 w-[calc((100%-8px)/3)] rounded-xl bg-bg shadow-[0_2px_8px_rgba(12,18,48,.14)]" style={{ transform: `translateX(${TABS.findIndex(([k]) => k === tab) * -100}%)` }} />
        {TABS.map(([k, l]) => <button key={k} role="tab" aria-selected={tab === k} onClick={() => { setTab(k); setEdit(null); }} className={`relative py-2.5 font-extrabold transition-colors ${tab === k ? "text-accent" : "text-muted"}`}>{l}</button>)}
      </div>
      {tab === "quiz" ? <Build sub={sub} onAdd={() => setTab("add")} />
        : tab === "all" ? <All sub={sub} onEdit={(q) => { setEdit(q); setTab("add"); }} />
        : <Add key={edit?.q ?? "new"} sub={sub} edit={edit} onDone={() => { setEdit(null); setTab("all"); }} />}
    </div>
  );
}

const COUNTS = [10, 20, 30, 50];
/** One question: how many? Everything else has a sensible default and waits under "more options". */
function Build({ sub, onAdd }: { sub: Subject; onAdd: () => void }) {
  const router = useRouter(); const max = useApp((s) => canUse("max", s.sub)); const major = useApp((s) => s.profile.major);
  const tr = useApp((s) => !!s.settings.translate); const setSettings = useApp((s) => s.setSettings);
  const files = studyFiles(sub);
  const [on, setOn] = useState<string[]>(() => { const f = activeFile(sub); return f ? [f.id] : []; });
  const [count, setCount] = useState(10); const [hard, setHard] = useState(false); const [mins, setMins] = useState(1);
  const [busy, setBusy] = useState<null | { got: number; want: number }>(null); const [note, setNote] = useState<{ t: string; go?: () => void } | null>(null);
  const live = useRef(true); useEffect(() => { live.current = true; return () => { live.current = false; }; }, []);
  const pool = () => subjectQuestions(useApp.getState().subjects.find((x) => x.id === sub.id) ?? sub, on);
  const exam = pool().filter((q) => EXAM_KINDS.includes(q.kind ?? "own"));
  const flip = (l: string[], x: string) => (l.includes(x) ? l.filter((y) => y !== x) : [...l, x]);

  /** Unseen questions first; when there are too few, the AI writes new ones from the lecture, then the quiz opens. */
  const go = async (to: "quiz" | "exam" | "paper") => {
    if (to === "exam" && !max) { router.push("/super"); return; }
    setNote(null);
    const mem = useApp.getState().qmem ?? {}; const unseen = (l: Row[]) => l.filter((q) => !mem[q.q]);
    let state = "ok"; const short = count - unseen(exam).length;
    if (short > 0 && files.some((f) => on.includes(f.id))) {
      const want = Math.min(short, 24); setBusy({ got: 0, want });
      const mine = files.filter((f) => on.includes(f.id)); let got = 0;
      for (const [i, f] of mine.entries()) {
        const text = await getText(f.id); if (!text || got >= want) continue;
        const base = got;
        const r = await moreQuestions({ subject: sub.title, major, text, have: exam.filter((q) => q.file === f.id), want: Math.ceil((want - got) / (mine.length - i)), hard, onProgress: (n) => { if (live.current) setBusy({ got: Math.min(want, base + n), want }); } });
        got += r.questions.length; if (!r.questions.length) state = r.state;
        const s = useApp.getState().subjects.find((x) => x.id === sub.id); if (!s || !r.questions.length) continue;
        // each question joins the part of the lecture it came from
        const units = s.units.map((u) => ({ ...u })); const own = units.filter((u) => u.file === f.id);
        for (const q of r.questions) { const u = own.find((x) => x.pages && q.page! >= x.pages[0] && q.page! <= x.pages[1]) ?? own[own.length - 1]; if (u) u.mcq = [...u.mcq, q]; }
        useApp.getState().updateSubject(sub.id, { units });
      }
      track("mcq_more", { got });
      if (!live.current) return;
      setBusy(null);
    }
    const now = pool(); let use = now.filter((q) => EXAM_KINDS.includes(q.kind ?? "own")); const simple = use.length < 4;
    if (simple) use = [...use, ...now.filter((q) => SPARE_KINDS.includes(q.kind ?? ""))];
    const fresh = shuffle(unseen(use)), weak = weaknessOf(mem);
    const picked = [...fresh.sort((a, b) => Number(b.kind === "mcq" || b.kind === "bank" || b.kind === "own") - Number(a.kind === "mcq" || a.kind === "bank" || a.kind === "own")), ...use.filter((q) => mem[q.q]).sort((a, b) => weak(b.q) - weak(a.q))].slice(0, count);
    const start = () => {
      saveQuizPlan(sub.id, { files: on, picked: picked.map((q) => q.q), count: picked.length, minutes: Math.max(1, Math.round(picked.length * mins)), weakFirst: true });
      track("mcq_start", { n: picked.length, how: to, hard: String(hard) });
      router.push(to === "paper" ? "/uni/paper" : `/lesson/${to}-${sub.id}`);
    };
    const why = state === "declined" ? "حتى نكتب أسئلة جديدة، شغّل الذكاء الاصطناعي من «ملفي»." : state === "limit" ? "خلصت حصتك من الأسئلة الجديدة اليوم، وترجع باچر." : "ما قدرنا نكتب أسئلة جديدة هسه، غالبًا بسبب النت.";
    if (!picked.length) { setNote({ t: `${why} وما عندك أسئلة محفوظة بهاي المحاضرة بعد. جرّب بعد شوية.` }); return; }
    if (state !== "ok" && (simple || picked.length < count)) { setNote({ t: `${why} عندك ${qAr(picked.length)} ${simple ? "بسيطة من نص المحاضرة" : "محفوظة"}.`, go: start }); return; }
    start();
  };
  if (!files.length && !(sub.own ?? []).length) return <div className="py-10 text-center"><p className="text-muted">ماكو أسئلة بهاي المادة بعد. ارفع محاضرة، أو اكتب أسئلتك.</p><button className="btn3d mt-5 px-8" onClick={onAdd}>اكتب سؤال</button></div>;
  if (busy) return (
    <div role="status" className="flex flex-col items-center py-14 text-center">
      <DotsLoader size={84} />
      <p className="mt-6 text-[20px] font-extrabold text-strong">نكتب لك أسئلة جديدة من محاضرتك</p>
      <p className="mt-1 text-muted">{busy.got ? `صار عندنا ${busy.got} من ${busy.want}` : "تاخذ تقريبًا 10 ثواني"}</p>
      <div className="mt-5 h-2.5 w-full max-w-xs overflow-hidden rounded-full bg-locked"><div className="h-full rounded-full bg-accent transition-[width] duration-500" style={{ width: `${Math.max(6, (busy.got / busy.want) * 100)}%` }} /></div>
    </div>
  );
  return (
    <div className="space-y-6">
      {files.length > 1 && (
        <fieldset><legend className="mb-2 font-extrabold text-strong">من أي محاضرة؟</legend>
          <div className="flex flex-wrap gap-2">{files.map((f) => <button key={f.id} aria-pressed={on.includes(f.id)} onClick={() => { const next = flip(on, f.id); if (next.length) setOn(next); }} className={`${chip(on.includes(f.id))} max-w-full`}><span dir="auto" className="block truncate">{f.name.replace(/\.[a-z0-9]{2,5}$/i, "")}</span></button>)}</div>
        </fieldset>
      )}
      <fieldset><legend className="mb-2 font-extrabold text-strong">كم سؤال؟</legend>
        <div className="grid grid-cols-4 gap-2">{COUNTS.map((x) => <button key={x} aria-pressed={count === x} onClick={() => setCount(x)} className={`${chip(count === x)} !py-3 !text-[18px]`}>{x}</button>)}</div>
      </fieldset>
      <div className="divide-y-2 divide-line rounded-2xl border-2 border-line">
        <Toggle on={tr} set={(v) => { setSettings({ translate: v }); if (v) track("translate_on"); }} title="ترجمة عربية جوه السؤال" sub="للمواد الإنجليزية. تكدر تشغلها وتطفيها أثناء الحل." />
        <Toggle on={hard} set={setHard} title="أسئلة أصعب" sub="تحتاج فهم وتطبيق أكثر من الحفظ." />
      </div>
      {note && <div role="alert" className="rounded-2xl bg-gold-soft p-4 font-bold text-gold"><p>{note.t}</p>{note.go && <button className="btn3d gold mt-3 w-full" onClick={note.go}>ابدأ بيهن</button>}</div>}
      <button className="btn3d w-full !min-h-[56px] !text-[18px]" onClick={() => void go("quiz")}>ابدأ الاختبار</button>
      <details className="group rounded-2xl border-2 border-line">
        <summary className="flex min-h-[52px] cursor-pointer list-none items-center justify-between px-4 font-extrabold text-muted">{NATIVE ? "امتحان بوقت، أو ورقة أسئلة" : "امتحان بوقت، أو طباعة ورقة"}<ChevronDown size={20} className="transition-transform group-open:rotate-180" /></summary>
        <div className="space-y-3 border-t-2 border-line p-4">
          <b className="text-strong">الوقت لكل سؤال</b>
          <div className="grid grid-cols-3 gap-2">{([[0.5, "نص دقيقة"], [1, "دقيقة"], [1.5, "دقيقة ونص"]] as const).map(([m, l]) => <button key={m} aria-pressed={mins === m} onClick={() => setMins(m)} className={`${chip(mins === m)} !px-1 !text-[14px]`}>{l}</button>)}</div>
          <button className="btn3d info w-full" onClick={() => void go("exam")}>{!max && <Crown size={18} />}امتحان موقّت{!max && " مع Max"}</button>
          <p className="text-[14px] text-muted">الأجوبة تطلع بعد ما تسلّم الامتحان.</p>
          <button className="btn3d secondary w-full" onClick={() => void go("paper")}><Printer size={19} />{NATIVE ? "شوفها كورقة أسئلة" : "اطبعها ورقة أسئلة"}</button>
        </div>
      </details>
    </div>
  );
}
function Toggle({ on, set, title, sub }: { on: boolean; set: (v: boolean) => void; title: string; sub: string }) {
  return (
    <button role="switch" aria-checked={on} onClick={() => set(!on)} className="flex w-full items-center justify-between gap-4 p-4 text-start">
      <span><b className="block text-strong">{title}</b><span className="text-[14px] text-muted">{sub}</span></span>
      <span aria-hidden className={`relative h-8 w-14 shrink-0 rounded-full transition-colors ${on ? "bg-accent" : "bg-locked"}`}><span className={`absolute top-1 h-6 w-6 rounded-full bg-white shadow transition-all ${on ? "right-7" : "right-1"}`} /></span>
    </button>
  );
}

function All({ sub, onEdit }: { sub: Subject; onEdit: (q: Row) => void }) {
  const update = useApp((s) => s.updateSubject);
  const [find, setFind] = useState(""); const [show, setShow] = useState(30);
  const list = useMemo(() => { const w = norm(find); return subjectQuestions(sub).filter((q) => !["gap", "number", "pair"].includes(q.kind ?? "") && (!w || norm(q.q + " " + q.o.join(" ")).includes(w))); }, [sub, find]);
  const remove = (q: Row) => (q.kind === "own" ? update(sub.id, { own: (sub.own ?? []).filter((x) => x.q !== q.q) }) : update(sub.id, { hidden: [...(sub.hidden ?? []), q.q] }));
  return (
    <div>
      <div className="flex items-center gap-2 rounded-2xl border-2 border-line bg-surface px-4"><Search size={20} className="text-muted" /><input dir="auto" aria-label="ابحث بالأسئلة" value={find} onChange={(e) => setFind(e.target.value)} placeholder="ابحث بالأسئلة" className="min-w-0 flex-1 bg-transparent py-3 outline-none" /><span className="text-[14px] font-bold text-muted">{list.length}</span></div>
      <ul className="mt-2 divide-y-2 divide-line">
        {list.slice(0, show).map((q) => (
          <li key={(q.file ?? "") + q.q} className="py-4">
            <p dir="auto" className="font-extrabold leading-relaxed text-strong">{q.q}</p>
            <ul className="mt-2 space-y-1">{q.o.map((o, i) => (
              <li key={o} dir="auto" className={`flex items-start gap-2 ${i ? "text-muted" : "font-bold text-success"}`}>{i ? <span className="mx-[7px] mt-2.5 h-1.5 w-1.5 shrink-0 rounded-full bg-locked-lip" /> : <Check size={20} className="mt-0.5 shrink-0" />}<span>{o}</span></li>
            ))}</ul>
            <div className="mt-2 flex items-center gap-1">
              <span className="me-auto text-[13px] font-bold text-muted">{q.kind === "own" ? "من كتابتك" : q.page ? `صفحة ${q.page}` : ""}</span>
              <button onClick={() => onEdit(q)} className="flex items-center gap-1 rounded-xl px-3 py-2 text-[14px] font-extrabold text-info"><Pencil size={16} />عدّل</button>
              <button onClick={() => remove(q)} className="flex items-center gap-1 rounded-xl px-3 py-2 text-[14px] font-extrabold text-danger"><Trash2 size={16} />احذف</button>
            </div>
          </li>
        ))}
      </ul>
      {!list.length && <p className="py-10 text-center text-muted">ماكو أسئلة.</p>}
      {list.length > show && <button className="btn3d secondary mt-3 w-full" onClick={() => setShow(show + 30)}>أظهر المزيد</button>}
      {(sub.hidden?.length ?? 0) > 0 && <button onClick={() => update(sub.id, { hidden: [] })} className="mt-4 w-full py-2 text-[14px] font-bold text-info">رجّع الأسئلة المحذوفة ({sub.hidden!.length})</button>}
    </div>
  );
}

function Add({ sub, edit, onDone }: { sub: Subject; edit: Row | null; onDone: () => void }) {
  const update = useApp((s) => s.updateSubject);
  const [q, setQ] = useState(edit?.q ?? "");
  const [o, setO] = useState<string[]>(() => { const l = (edit?.o ?? []).slice(0, 6); while (l.length < 4) l.push(""); return l; });
  const [right, setRight] = useState(0); const [e, setE] = useState(edit?.e ?? "");
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null); const [note, setNote] = useState<{ ok: boolean; t: string } | null>(null);
  const [bulk, setBulk] = useState("");
  const file = edit?.file ?? activeFile(sub)?.id;
  const latest = () => useApp.getState().subjects.find((x) => x.id === sub.id) ?? sub;

  const save = () => {
    const r = o[right].trim(); const opts = [r, ...o.filter((x, i) => i !== right && x.trim()).map((x) => x.trim())];
    if (!q.trim() || !r || opts.length < 2) { setMsg({ ok: false, t: "اكتب السؤال وخيارين على الأقل، وحدّد الجواب الصح." }); return; }
    const item: OwnQ = { id: newId(), q: q.trim(), o: opts, e: e.trim() || undefined, kind: "own", file };
    if (!validQuestion(item)) { setMsg({ ok: false, t: "تأكد إن الخيارات مو مكررة والسؤال أكثر من كلمة." }); return; }
    const s = latest(); const own = (s.own ?? []).filter((x) => x.q !== edit?.q && x.q !== item.q);
    update(sub.id, { own: [item, ...own], ...(edit && edit.kind !== "own" ? { hidden: [...(s.hidden ?? []), edit.q] } : {}) });
    if (edit) { onDone(); return; }
    setQ(""); setO(["", "", "", ""]); setRight(0); setE(""); setMsg({ ok: true, t: "انحفظ السؤال. تقدر تضيف غيره." });
  };

  const importBulk = () => {
    const r = readBank(bulk); const s = latest();
    const seen = new Set((s.own ?? []).map((x) => x.q));
    const add = r.found.filter((x) => !seen.has(x.q)).map((x) => ({ ...x, page: undefined, id: newId(), kind: "own", file })) as OwnQ[];
    if (!r.found.length && !r.needsKey.length) { setNote({ ok: false, t: "ما قدرنا نتعرف على أسئلة. لازم كل سؤال يبدأ برقم، والخيارات بـ A) B) C)." }); return; }
    // questions pasted without an answer wait in the same list as the ones found in files
    const target = s.uploads.find((u) => u.id === file) ?? s.uploads[0];
    update(sub.id, {
      own: [...add, ...(s.own ?? [])],
      ...(r.needsKey.length && target ? { uploads: s.uploads.map((u) => (u.id === target.id ? { ...u, needsKey: [...(u.needsKey ?? []), ...r.needsKey.map(({ q, o }) => ({ q, o }))] } : u)) } : {}),
    });
    setBulk("");
    setNote({ ok: true, t: `أضفنا ${add.length} من ${r.found.length + r.needsKey.length}.${r.needsKey.length ? (target ? ` ${qAr(r.needsKey.length)} بدون جواب، حدّد جوابها فوق.` : ` ${qAr(r.needsKey.length)} بدون جواب، فما انضافت.`) : ""}` });
  };

  const waiting = sub.uploads.flatMap((u) => (u.needsKey ?? []).map((x) => ({ u, x })));
  const answer = (uId: string, x: { q: string; o: string[]; page?: number }, i: number | null) => {
    const s = latest();
    update(sub.id, {
      uploads: s.uploads.map((u) => (u.id === uId ? { ...u, needsKey: u.needsKey?.filter((y) => y.q !== x.q) } : u)),
      ...(i !== null ? { own: [{ id: newId(), q: x.q, o: [x.o[i], ...x.o.filter((_, j) => j !== i)], kind: "own", page: x.page, file: uId }, ...(s.own ?? [])] } : {}),
    });
  };

  return (
    <div className="space-y-8">
      {!edit && waiting.length > 0 && (
        <section>
          <h2 className="display text-[23px] text-strong">حدّد الجواب الصح ({waiting.length})</h2>
          <p className="text-muted">هاي أسئلة موجودة عندك بس جوابها مو مكتوب.</p>
          <div className="mt-3 rounded-2xl border-2 border-line p-4">
            <p dir="auto" className="font-extrabold text-strong">{waiting[0].x.q}</p>
            <div className="mt-3 space-y-2">{waiting[0].x.o.map((t, i) => <button key={t} dir="auto" onClick={() => answer(waiting[0].u.id, waiting[0].x, i)} className="choice w-full px-4 py-3 text-start font-bold">{t}</button>)}</div>
            <button onClick={() => answer(waiting[0].u.id, waiting[0].x, null)} className="mt-3 w-full py-2 font-bold text-muted">ما أعرف، احذفه</button>
          </div>
        </section>
      )}
      <section>
        <h2 className="display text-[23px] text-strong">{edit ? "عدّل السؤال" : "اكتب سؤالك"}</h2>
        <div className="mt-3 space-y-3">
          <textarea dir="auto" aria-label="السؤال" rows={3} maxLength={500} value={q} onChange={(x) => setQ(x.target.value)} placeholder="السؤال" className={field} />
          <p className="text-[14px] text-muted">اكتب الخيارات واضغط الدائرة يم الجواب الصح.</p>
          {o.map((t, i) => (
            <div key={i} className="flex items-center gap-2">
              <button role="radio" aria-checked={right === i} aria-label={`الخيار ${i + 1} هو الصح`} onClick={() => setRight(i)} className={`grid h-11 w-11 shrink-0 place-items-center rounded-full border-2 transition-colors ${right === i ? "border-success-btn bg-success-btn text-white" : "border-line text-transparent"}`}><Check size={22} strokeWidth={3} /></button>
              <input dir="auto" aria-label={`الخيار ${i + 1}`} maxLength={200} value={t} onChange={(x) => setO(o.map((y, j) => (j === i ? x.target.value : y)))} placeholder={`الخيار ${i + 1}`} className={field} />
            </div>
          ))}
          <input dir="auto" aria-label="الشرح" maxLength={300} value={e} onChange={(x) => setE(x.target.value)} placeholder="شرح الجواب (اختياري)" className={field} />
          {msg && <p role="status" className={`font-bold ${msg.ok ? "text-success" : "text-danger"}`}>{msg.t}</p>}
          <button className="btn3d w-full" onClick={save}>{edit ? "احفظ التعديل" : "أضف السؤال"}</button>
          {edit && <button className="w-full py-2 font-bold text-muted" onClick={onDone}>إلغاء</button>}
        </div>
      </section>
      {!edit && (
        <section>
          <h2 className="display text-[23px] text-strong">الصق أسئلة جاهزة</h2>
          <p className="text-muted">من ملف أو كروب. الجواب نعرفه من سطر Answer: B أو نجمة * يم الخيار.</p>
          <textarea dir="auto" aria-label="أسئلة جاهزة" rows={6} value={bulk} onChange={(x) => setBulk(x.target.value)} placeholder={"1. السؤال\nA) خيار\nB) خيار *\nC) خيار"} className={`${field} mt-3`} />
          {note && <p role="status" className={`mt-2 font-bold ${note.ok ? "text-success" : "text-danger"}`}>{note.t}</p>}
          <button className="btn3d info mt-3 w-full" disabled={!bulk.trim()} onClick={importBulk}>أضف الأسئلة</button>
        </section>
      )}
    </div>
  );
}
