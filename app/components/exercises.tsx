"use client";
// The newer exercise formats: reading card, swipe, typed answer, building, sorting, spotting the mistake, recalling, explaining.
// Each one reports through the callbacks only; scoring, hearts and queueing stay in lesson.tsx.
import { useState } from "react";
import { AnimatePresence, LayoutGroup, motion, useMotionValue, useTransform } from "framer-motion";
import { Check, Eye, PenLine, X } from "lucide-react";
import { ask } from "@/lib/ai";
import { ReportAi } from "./report";
import { play } from "@/lib/sound";
import type { Exercise } from "@/lib/engine";
import { Rosette } from "./glaze";

type Of<K extends Exercise["kind"]> = Extract<Exercise, { kind: K }>;
export type Mark = null | "correct" | "wrong";
const Title = ({ children }: { children: React.ReactNode }) => <h1 className="text-[26px] text-strong">{children}</h1>;
const big = (t: string) => (t.length > 150 ? "text-[19px]" : t.length > 80 ? "text-[21px]" : "text-[25px]");

/** One idea, large and alone on the screen. The words settle in one after another, so the eye follows without effort. */
export function LearnCard({ ex }: { ex: Of<"learn"> }) {
  return (
    <div className="flex flex-col items-center text-center">
      <Rosette size={54} petals={Array.from({ length: 8 }, () => "var(--accent)")} bloom className="mb-6" />
      {ex.title && <p dir="auto" className="mb-3 text-[15px] font-extrabold text-info">{ex.title}</p>}
      {ex.text.split("\n").map((l, k) => (
        <p key={k} dir="auto" className={`max-w-[520px] font-bold !leading-[1.85] ${k ? "mt-4 text-[19px] text-muted" : `text-strong ${l.length > 130 ? "text-[21px]" : "text-[25px]"}`}`}>
          {l.split(" ").map((w, i) => <motion.span key={i} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: Math.min(0.9, i * 0.035) + k * 0.4, duration: 0.35 }}>{w} </motion.span>)}
        </p>
      ))}
    </div>
  );
}

/** True or false as a card thrown right (true) or left (false). */
export function SwipeCard({ ex, sel, mark, decide }: { ex: Of<"concept">; sel: number | null; mark: Mark; decide: (i: number) => void }) {
  const x = useMotionValue(0);
  const rotate = useTransform(x, [-220, 220], [-13, 13]);
  const yes = useTransform(x, [30, 110], [0, 1]), no = useTransform(x, [-110, -30], [1, 0]);
  const go = (i: number) => { if (!mark) decide(i); };
  return (
    <div>
      <Title>اسحب البطاقة: صح أو خطأ</Title>
      <div className="relative mt-6">
        <span aria-hidden className="absolute inset-x-5 -bottom-2.5 h-10 rounded-2xl border-2 border-line bg-surface" />
        <motion.div drag={mark ? false : "x"} dragSnapToOrigin dragElastic={0.7} dragConstraints={{ left: 0, right: 0 }} style={{ x, rotate, touchAction: "pan-y" }}
          onDragEnd={(_, i) => { if (i.offset.x > 90 || i.velocity.x > 600) go(0); else if (i.offset.x < -90 || i.velocity.x < -600) go(1); }}
          whileDrag={{ scale: 1.03 }}
          className={`card relative grid min-h-[210px] cursor-grab select-none place-items-center px-6 py-9 text-center active:cursor-grabbing ${mark === "correct" ? "!border-[var(--success-line)] !bg-success-soft" : mark === "wrong" ? "!border-[var(--danger-line)] !bg-danger-soft" : ""}`}>
          <p dir="auto" className={`font-bold leading-relaxed text-strong ${ex.q.length > 110 ? "text-[19px]" : "text-[23px]"}`}>{ex.q}</p>
          <motion.span aria-hidden style={{ opacity: yes }} className="absolute right-4 top-4 rounded-xl bg-success-btn px-3 py-1 font-extrabold text-white">صح</motion.span>
          <motion.span aria-hidden style={{ opacity: no }} className="absolute left-4 top-4 rounded-xl bg-danger-btn px-3 py-1 font-extrabold text-white">خطأ</motion.span>
        </motion.div>
      </div>
      <div className="mt-8 flex justify-between">
        {[0, 1].map((i) => (
          <button key={i} onClick={() => go(i)} aria-pressed={sel === i} disabled={!!mark} className={`flex items-center gap-3 rounded-2xl px-3 py-2 text-[18px] font-extrabold transition-opacity ${i ? "text-danger" : "text-success"} ${mark && sel !== i ? "opacity-40" : ""}`}>
            <span className={`brick grid h-14 w-14 place-items-center rounded-2xl text-white ${i ? "order-2 bg-danger-btn" : "bg-success-btn"}`}>{i ? <X size={30} strokeWidth={3.5} /> : <Check size={30} strokeWidth={3.5} />}</span>{ex.options[i]}
          </button>
        ))}
      </div>
    </div>
  );
}

export function TypeAnswer({ ex, value, set, mark }: { ex: Of<"type">; value: string; set: (v: string) => void; mark: Mark }) {
  return (
    <div>
      <p className="mb-1 flex items-center gap-2 text-[15px] font-extrabold text-info"><PenLine size={17} />اكتب الجواب</p>
      <h1 dir="auto" className={`q font-extrabold leading-snug text-strong ${big(ex.q)}`}>{ex.q}</h1>
      <input dir="auto" value={value} onChange={(e) => set(e.target.value)} readOnly={!!mark} maxLength={40} aria-label="جوابك" placeholder="كلمة أو كلمتين" autoComplete="off" autoCapitalize="none" spellCheck={false}
        inputMode={/^[\d.\s]+$/.test(ex.answer) ? "decimal" : "text"}
        className={`mt-8 w-full rounded-2xl border-2 border-b-4 px-5 py-4 text-center text-[24px] font-extrabold outline-none transition-colors ${mark === "correct" ? "border-[var(--success-line)] bg-success-soft text-success" : mark === "wrong" ? "border-[var(--danger-line)] bg-danger-soft text-danger" : "border-line bg-surface text-strong focus:border-accent"}`} />
      <p className="mt-3 text-center text-[14px] text-muted">ما نحاسبك على الهمزات والتشكيل وأل التعريف.</p>
    </div>
  );
}

export function BuildBoard({ ex, placed, setPlaced, mark }: { ex: Of<"build">; placed: number[]; setPlaced: (p: number[]) => void; mark: Mark }) {
  const spring = { type: "spring", stiffness: 520, damping: 34 } as const;
  return (
    <div>
      <h1 dir="auto" className="q text-[24px] font-extrabold text-strong">{ex.q}</h1>
      <p className="mt-1 text-muted">اضغط القطع بالترتيب الصحيح.</p>
      <LayoutGroup id={ex.id}>
        <ol dir={/[A-Za-z]/.test(ex.tiles[0]) ? "ltr" : "rtl"} className={`mt-5 flex min-h-[150px] flex-wrap content-start gap-2 rounded-2xl border-2 border-dashed p-3 transition-colors ${mark === "correct" ? "border-[var(--success-line)] bg-success-soft" : mark === "wrong" ? "border-[var(--danger-line)] bg-danger-soft" : "border-line"}`}>
          {placed.map((ti) => <li key={ti}><motion.button layoutId={`b-${ti}`} transition={spring} dir="auto" className="tile" onClick={() => setPlaced(placed.filter((x) => x !== ti))}>{ex.tiles[ti]}</motion.button></li>)}
        </ol>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          {ex.tiles.map((t, i) => (
            <span key={i} className="relative"><span aria-hidden className="tile ghost pointer-events-none block">{t}</span>
              {!placed.includes(i) && <motion.button layoutId={`b-${i}`} transition={spring} dir="auto" className="tile absolute inset-0" onClick={() => setPlaced([...placed, i])}>{t}</motion.button>}</span>
          ))}
        </div>
      </LayoutGroup>
    </div>
  );
}

/** Cards come one at a time and fall into the box that is tapped. `done` gets the number of misses. */
export function SortBoard({ ex, done }: { ex: Of<"sort">; done: (slips: number) => void }) {
  const [at, setAt] = useState(0);
  const [slips, setSlips] = useState(0);
  const [boxes, setBoxes] = useState<string[][]>(() => ex.bins.map(() => []));
  const [bad, setBad] = useState<number | null>(null);
  const card = ex.items[at];
  const put = (b: number) => {
    if (!card || bad !== null) return;
    if (b !== card.bin) { setSlips(slips + 1); setBad(b); play("wrong"); setTimeout(() => setBad(null), 420); return; }
    play("correct"); setBoxes(boxes.map((x, i) => (i === b ? [...x, card.t.split(" ⟵ ")[0]] : x))); setAt(at + 1);
    if (at + 1 === ex.items.length) done(slips);
  };
  return (
    <div>
      <Title>{ex.q}</Title>
      <p className="mt-1 text-muted">{card ? `بطاقة ${at + 1} من ${ex.items.length}. اضغط الصندوق المناسب.` : "رتبتها كلها."}</p>
      <div className="relative mt-5 h-[150px]">
        <AnimatePresence mode="popLayout">
          {card ? (
            <motion.div key={at} initial={{ y: -40, opacity: 0, scale: 0.9 }} animate={{ x: bad !== null ? [0, -9, 9, -6, 0] : 0, y: 0, opacity: 1, scale: 1 }} exit={{ y: 130, scale: 0.35, opacity: 0 }} transition={{ duration: 0.28 }}
              className="card absolute inset-0 grid place-items-center px-5 text-center">
              <div>{card.t.split(" ⟵ ").map((t, i) => <p key={i} dir="auto" className={i ? "naskh mt-2 text-[17px] text-muted" : `font-extrabold text-strong ${t.length > 60 ? "text-[18px]" : t.length > 24 ? "text-[21px]" : "naskh text-[30px]"}`}>{t}</p>)}</div>
            </motion.div>
          ) : <motion.div key="end" initial={{ scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} className="absolute inset-0 grid place-items-center"><Rosette size={110} bloom petals={ex.items.map(() => "var(--accent)")} /></motion.div>}
        </AnimatePresence>
      </div>
      <div className={`mt-6 grid gap-3 ${ex.bins.length === 3 ? "grid-cols-3" : "grid-cols-2"}`}>
        {ex.bins.map((b, i) => (
          <button key={b} onClick={() => put(i)} data-state={bad === i ? "wrong" : undefined} className="choice flex min-h-[132px] flex-col items-center gap-2 p-3">
            <span className="text-[19px] font-extrabold text-strong">{b}</span>
            {boxes[i].map((t, k) => <motion.span key={k} initial={{ scale: 0.4, y: -20 }} animate={{ scale: 1, y: 0 }} dir="auto" className="line-clamp-1 max-w-full rounded-lg bg-success-soft px-2 py-0.5 text-[14px] font-bold text-success">{t}</motion.span>)}
          </button>
        ))}
      </div>
    </div>
  );
}

export function SpotMistake({ ex, sel, setSel, mark }: { ex: Of<"spot">; sel: number | null; setSel: (i: number) => void; mark: Mark }) {
  const st = (i: number) => (mark && i === sel ? mark : mark === "wrong" && i === ex.wrong ? "answer" : sel === i ? "selected" : undefined);
  return (
    <div>
      <Title>وين الغلط؟</Title>
      <p className="mt-1 text-muted">اضغط على الجزء الغلط من العبارة.</p>
      <div role="radiogroup" dir={/[A-Za-z]/.test(ex.parts[0]) ? "ltr" : "rtl"} className="mt-6 flex flex-wrap gap-2">
        {ex.parts.map((p, i) => <button key={i} role="radio" aria-checked={sel === i} data-state={st(i)} onClick={() => setSel(i)} style={{ "--d": `${i * 60}ms` } as React.CSSProperties} dir="auto" className="choice settle px-4 py-3 text-[20px] font-bold leading-relaxed">{p}</button>)}
      </div>
      <button role="radio" aria-checked={sel === ex.parts.length} data-state={st(ex.parts.length)} onClick={() => setSel(ex.parts.length)} className="choice mt-6 w-full px-4 py-3.5 !text-center text-[17px] font-extrabold">ماكو غلط، العبارة صحيحة</button>
    </div>
  );
}

export function RecallCard({ ex, mark, judge }: { ex: Of<"recall">; mark: Mark; judge: (ok: boolean) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="text-center">
      <p className="mb-1 text-[15px] font-extrabold text-info">جاوب بقلبك أول، بعدها اكشف</p>
      <h1 dir="auto" className={`q font-extrabold leading-snug text-strong ${big(ex.q)}`}>{ex.q}</h1>
      <div className="mt-8 [perspective:900px]">
        <motion.button onClick={() => { setOpen(true); play("tap"); }} disabled={open} animate={{ rotateX: open ? 360 : 0 }} transition={{ duration: 0.5 }}
          className={`grid min-h-[150px] w-full place-items-center rounded-2xl border-2 px-5 py-6 ${open ? "border-[var(--info-line)] bg-info-soft" : "border-line bg-surface"}`}>
          {open ? <span dir="auto" className="text-[26px] font-extrabold text-strong">{ex.answer}</span> : <span className="flex items-center gap-2 text-[18px] font-extrabold text-muted"><Eye size={22} />اكشف الجواب</span>}
        </motion.button>
      </div>
      {open && !mark && (
        <motion.div initial={{ y: 16, opacity: 0 }} animate={{ y: 0, opacity: 1 }} className="mt-6 grid grid-cols-2 gap-3">
          <button className="btn3d success" onClick={() => judge(true)}>تذكرته</button>
          <button className="btn3d secondary !text-muted" onClick={() => judge(false)}>مو بالضبط</button>
        </motion.div>
      )}
    </div>
  );
}

/** Explain in your own words. The AI reads the meaning; without it the student compares with the model answer. */
export function SayIt({ ex, mark, judge }: { ex: Of<"say">; mark: Mark; judge: (ok: boolean) => void }) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<{ score: number; good: string; missing: string } | "self" | null>(null);
  const send = async () => {
    setBusy(true);
    const { data } = await ask("grade", { text: `${ex.q}\n${ex.model}`.slice(0, 2100), answer: text });
    setBusy(false);
    if (data) { setSaid(data); judge(data.score > 0); } else setSaid("self");
  };
  return (
    <div>
      <p className="mb-1 flex items-center gap-2 text-[15px] font-extrabold text-info"><PenLine size={17} />بأسلوبك وبلهجتك</p>
      <h1 dir="auto" className="q text-[23px] font-extrabold leading-snug text-strong">{ex.q}</h1>
      <textarea dir="auto" value={text} onChange={(e) => setText(e.target.value)} readOnly={busy || !!said} rows={4} maxLength={600} aria-label="شرحك" placeholder="جملة أو جملتين تكفي" className="mt-5 w-full rounded-2xl border-2 border-line bg-surface p-4 text-[18px] outline-none focus:border-accent" />
      {!said && !mark && <button className="btn3d mt-3 w-full" disabled={busy || text.trim().length < 12} onClick={() => void send()}>{busy ? "نقرأ شرحك…" : "شوف شرحي"}</button>}
      {said && (
        <motion.div initial={{ y: 14, opacity: 0 }} animate={{ y: 0, opacity: 1 }} className="mt-4 space-y-2 rounded-2xl bg-info-soft p-4">
          {said !== "self" && said.good && <p className="font-bold text-success">{said.good}</p>}
          {said !== "self" && said.missing && <p className="font-bold text-strong">{said.missing}</p>}
          {said !== "self" && <ReportAi text={`${ex.q}\n${text}\n${said.good}\n${said.missing}`} />}
          <p className="text-[14px] font-extrabold text-info">الجواب النموذجي</p>
          <p dir="auto" className="leading-relaxed text-ink">{ex.model}</p>
        </motion.div>
      )}
      {said === "self" && !mark && (
        <div className="mt-4">
          <p className="mb-2 text-center font-bold text-muted">قارن شرحك بالنموذج. وصلت للفكرة؟</p>
          <div className="grid grid-cols-2 gap-3"><button className="btn3d success" onClick={() => judge(true)}>نعم</button><button className="btn3d secondary !text-muted" onClick={() => judge(false)}>ناقصها شي</button></div>
        </div>
      )}
    </div>
  );
}
