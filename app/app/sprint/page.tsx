"use client";
// «سباق 60 ثانية»: rapid questions from what the student has already reached. Personal best only: no XP, so it can't be farmed.
import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "@/lib/nav";
import { AnimatePresence, motion } from "framer-motion";
import { Timer, X, Flame } from "lucide-react";
import { asChoice, conceptEx, exercisesFromItem, shuffle, subjectQuestions, activeFile, type Exercise } from "@/lib/engine";
import { subjectProgress } from "@/lib/planner";
import { subjectsFor } from "@/lib/subjects";
import { weaknessOf } from "@/lib/memory";
import { useApp, useHydrated } from "@/lib/store";
import { play } from "@/lib/sound";
import { track } from "@/lib/behavior";
import { Rosette } from "@/components/glaze";
import { Confetti } from "@/components/fx";
import { Splash } from "@/components/shell";

type Q = { id: string; q: string; hint?: string; options: string[]; answer: number; src?: string };
const SECONDS = 60, PENALTY = 3;

function toQ(e: Exercise): Q | null {
  if (e.kind === "concept") {
    const right = e.options[e.answer];
    const options = shuffle([right, ...shuffle(e.options.filter((o) => o !== right)).slice(0, 2)]);
    return { id: e.id, q: e.q, options, answer: options.indexOf(right), src: e.src };
  }
  const c = asChoice(e); return c && { id: e.id, src: e.src, ...c };
}

/** Questions from reached units: the open subject plus every subject already started, weak ones first. */
function buildDeck(): Q[] {
  const s = useApp.getState();
  const pool: Exercise[] = [];
  if (s.profile.role === "university") {
    const sub = s.subjects.find((x) => x.id === s.activeSubjectId) ?? s.subjects[0];
    if (sub) {
      const f = activeFile(sub);
      pool.push(...subjectQuestions(sub, f ? [f.id] : undefined).filter((q) => q.q.length <= 150 && q.o.every((o) => o.length <= 70)).map(conceptEx)); // short enough to read in a race
    }
  } else if (s.profile.stage) {
    for (const sub of subjectsFor(s.profile.stage, s.profile.branch)) {
      const p = subjectProgress(s, sub);
      if (!p.done && sub !== s.profile.subject) continue;
      const reached = p.path.units.slice(0, (p.unit ? p.path.units.indexOf(p.unit) : p.path.units.length - 1) + 1);
      const roles = [...new Set(p.path.units.flatMap((u) => u.def.items.map((i) => i.i[0])))];
      reached.forEach((u) => { pool.push(...u.def.qs.map(conceptEx)); u.def.items.forEach((it) => pool.push(exercisesFromItem(it, roles, "a")[0])); });
    }
  }
  const weak = weaknessOf(s.qmem ?? {}); const seen = new Set<string>();
  return pool.filter((e) => !seen.has(e.src ?? e.id) && !!seen.add(e.src ?? e.id)).map((e) => ({ e, r: weak(e.src ?? "") + Math.random() }))
    .sort((a, b) => b.r - a.r).map((x) => toQ(x.e)).filter((q): q is Q => !!q);
}

export default function SprintPage() {
  return useHydrated() ? <Sprint /> : <Splash line="جهّز أصابعك…" />;
}

function Sprint() {
  const router = useRouter();
  const best = useApp((s) => s.sprintBest ?? 0);
  const [phase, setPhase] = useState<"ready" | "run" | "end">("ready");
  const [round, setRound] = useState(0);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const deck = useMemo(() => buildDeck(), [round]);
  const [i, setI] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  const [score, setScore] = useState(0);
  const [combo, setCombo] = useState(0);
  const [log, setLog] = useState<{ q: Q; ok: boolean }[]>([]);
  const [leftMs, setLeftMs] = useState(SECONDS * 1000);
  const [before, setBefore] = useState(0);
  const endAt = useRef(0);

  const start = () => {
    setBefore(best); setRound((n) => n + 1); setI(0); setPicked(null); setScore(0); setCombo(0); setLog([]);
    setLeftMs(SECONDS * 1000); endAt.current = Date.now() + SECONDS * 1000; setPhase("run"); track("sprint_start");
  };
  useEffect(() => {
    if (phase !== "run") return;
    const t = setInterval(() => { const ms = endAt.current - Date.now(); setLeftMs(Math.max(0, ms)); if (ms <= 0) setPhase("end"); }, 100);
    return () => clearInterval(t);
  }, [phase]);
  useEffect(() => {
    if (phase !== "end") return;
    const st = useApp.getState();
    st.setSprintBest(score); st.remember(null, log.map((l) => ({ src: l.q.src, ok: l.ok })));
    play("complete");
    // runs once, when the round ends
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { const n = Number(e.key); if (n >= 1 && n <= 3) document.querySelectorAll<HTMLButtonElement>("[data-opt]")[n - 1]?.click(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const q = deck.length ? deck[i % deck.length] : null;
  const answer = (k: number) => {
    if (!q || picked !== null || phase !== "run") return;
    const ok = k === q.answer;
    setPicked(k); setLog((l) => [...l, { q, ok }]); play(ok ? "correct" : "wrong");
    if (ok) {
      const c = combo + 1; setCombo(c); setScore((n) => n + (c >= 5 ? 2 : 1));
    } else { setCombo(0); endAt.current -= PENALTY * 1000; }
    setTimeout(() => { setPicked(null); setI((n) => n + 1); }, ok ? 260 : 900);
  };

  if (!q) return <Frame><p className="text-[19px] text-muted">أكمل أول درس بأي مادة حتى يصير عندنا أسئلة للسباق.</p><button className="btn3d mt-6 w-full" onClick={() => router.push("/learn")}>إلى الدروس</button></Frame>;

  if (phase === "ready") return (
    <Frame>
      <Rosette size={150} bloom petals={Array.from({ length: 12 }, (_, k) => (k % 2 ? "var(--info-btn)" : "var(--accent)"))} />
      <h1 className="mt-5 text-[40px] text-strong">سباق 60 ثانية</h1>
      <p className="mt-2 text-muted">جاوب أكبر عدد تكدر عليه. من الخامسة ورا بعض كل جواب بنقطتين، والغلط ينقص 3 ثواني.</p>
      {best > 0 && <p className="mt-3 font-extrabold text-info">رقمك القياسي: {best}</p>}
      <button autoFocus className="btn3d mt-7 w-full" onClick={start}>انطلق</button>
      <button className="mt-3 w-full py-3 font-extrabold text-muted" onClick={() => router.push("/learn")}>رجوع</button>
    </Frame>
  );

  if (phase === "end") {
    const wrong = [...new Map(log.filter((l) => !l.ok).map((l) => [l.q.src ?? l.q.id, l.q])).values()];
    const record = score > before && score > 0;
    return (
      <Frame>
        {record && <Confetti />}
        <Rosette size={150} bloom petals={log.length >= 3 ? log.slice(0, 24).map((l) => (l.ok ? (record ? "var(--gold-btn)" : "var(--accent)") : "var(--danger-line)")) : Array.from({ length: 8 }, () => "var(--accent)")} center={record ? "var(--accent)" : "var(--gold-btn)"} />
        <p className="display mt-3 text-[84px] !leading-none text-strong">{score}</p>
        <h1 className="mt-1 text-[28px] text-accent">{record ? "رقم قياسي جديد!" : `رقمك القياسي ${Math.max(best, score)}`}</h1>
        <p className="mt-1 text-muted">{log.filter((l) => l.ok).length} صح من {log.length}. السباق تدريب، ما يحسب XP.</p>
        {wrong.length > 0 && (
          <ul className="mt-5 max-h-[30vh] w-full space-y-2 overflow-y-auto text-start">
            {wrong.map((w) => <li key={w.id} className="rounded-xl bg-surface p-3"><p className="font-bold text-strong">{w.q}{w.hint ? ` في: ${w.hint}` : ""}</p><p className="font-bold text-success">{w.options[w.answer]}</p></li>)}
          </ul>
        )}
        <button autoFocus className="btn3d mt-6 w-full" onClick={start}>سباق جديد</button>
        <button className="mt-3 w-full py-3 font-extrabold text-muted" onClick={() => router.push("/learn")}>كافي</button>
      </Frame>
    );
  }

  const low = leftMs < 10000;
  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-[600px] flex-col px-4 pb-8 pt-5">
      <header className="flex items-center gap-4">
        <button onClick={() => router.push("/learn")} aria-label="إنهاء السباق" className="grid h-11 w-11 place-items-center text-muted"><X strokeWidth={3} /></button>
        <div className="h-4 flex-1 overflow-hidden rounded-[4px] bg-locked"><div className="brick h-full rounded-[4px]" style={{ width: `${(leftMs / (SECONDS * 1000)) * 100}%`, background: low ? "var(--danger-btn)" : "var(--info-btn)", transition: "width .1s linear, background .3s" }} /></div>
        <span className={`flex w-14 items-center gap-1 text-[18px] font-extrabold ${low ? "text-danger" : "text-info"}`}><Timer size={20} />{Math.ceil(leftMs / 1000)}</span>
      </header>
      <div className="mt-6 flex h-20 items-center justify-center gap-4">
        <motion.span key={score} initial={{ scale: 1.35 }} animate={{ scale: 1 }} className="display text-[64px] !leading-none text-strong">{score}</motion.span>
        <AnimatePresence mode="popLayout">{combo >= 2 && <motion.span key={combo} initial={{ scale: 0.5, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ opacity: 0 }} className={`flex items-center gap-1 rounded-lg px-2.5 py-1 font-extrabold ${combo >= 5 ? "bg-gold-soft text-gold" : "bg-success-soft text-success"}`}><Flame size={18} />{combo} ورا بعض</motion.span>}</AnimatePresence>
      </div>
      <main key={`q${i}`} className="flex flex-1 flex-col justify-center">
        {q.hint && <p className="naskh mb-2 text-center text-[24px] text-strong">{q.hint}</p>}
        <h1 className="q text-center text-[24px] font-extrabold leading-snug text-strong">{q.q}</h1>
        <div className="mt-7 flex flex-col gap-3">
          {q.options.map((o, k) => (
            <button key={k} data-opt onClick={() => answer(k)} data-state={picked === null ? undefined : k === picked ? (k === q.answer ? "correct" : "wrong") : k === q.answer ? "answer" : undefined}
              style={{ "--d": `${k * 30}ms` } as React.CSSProperties} className="choice settle min-h-[62px] px-4 py-3 !text-center text-[18px] font-bold">{o}</button>
          ))}
        </div>
      </main>
    </div>
  );
}

function Frame({ children }: { children: React.ReactNode }) {
  return <div className="grid min-h-dvh place-items-center p-6 text-center"><div className="flex w-full max-w-sm flex-col items-center">{children}</div></div>;
}
