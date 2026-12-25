"use client";
// The quiet way in: once a day the student meets one short session and one button instead of a map full of choices.
// Everything here is chosen from the student's own path, habits and placement (lib/behavior.ts, lib/coach.ts).
import Link, { useRouter } from "@/lib/nav";

import { useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { BookOpenText } from "lucide-react";
import { ask } from "@/lib/ai";
import { countAr } from "@/lib/ar";
import { minutesFor, signalsText, syncSignals, track } from "@/lib/behavior";
import { nextLesson } from "@/lib/coach";
import { useNow, useToday } from "@/lib/hooks";
import { useApp } from "@/lib/store";
import { Rosette } from "./glaze";

const minutesAr = (n: number) => countAr(n, ["دقيقة وحدة", "دقيقتين", "دقايق", "دقيقة"]);

/** The lesson to open next and how to open it: read calmly at first, or when that is what suits this student. */
export function useToday1() {
  const s = useApp(); const now = useNow();
  return useMemo(() => {
    const next = now ? nextLesson(s) : null; if (!next) return null;
    const mins = Math.min(15, minutesFor(s.signals, s.profile.focus));
    return { ...next, title: next.title.replace(/^كمّل: /, ""), mins, calm: `${next.href}?calm=1` };
  }, [s, now]);
}

function greeting(now: number, name: string) {
  const h = new Date(now + 3 * 3600e3).getUTCHours();
  return `${h < 5 ? "هلا بيك" : h < 12 ? "صباح الخير" : h < 18 ? "هلا بيك" : "مساء الخير"}${name ? ` ${name.split(" ")[0]}` : ""}`;
}

/** Full-screen welcome, first visit of the day only. */
export function CalmWelcome() {
  const s = useApp(); const now = useNow(); const today = useToday(); const router = useRouter();
  const t = useToday1();
  const [gone, setGone] = useState(false);
  const show = !!now && !!t && !gone && s.calmDay !== today && s.today.day !== today; // already studied today: straight to the path
  useEffect(() => { if (show) track("calm_shown"); }, [show]);
  const leave = (how: string) => { setGone(true); useApp.setState({ calmDay: today }); track("calm_choice", { how }); };
  const line = s.signals.note?.tip || (s.lessonsDone ? "ما تحتاج تخلّص كل شي اليوم. فكرة وحدة تكفي حتى تبدأ." : "تقرأ فكرة صغيرة، وبعدها سؤال سهل عنها. هذا كل شي.");
  return (
    <AnimatePresence>
      {show && (
        <motion.div role="dialog" aria-modal aria-label="جلسة اليوم" exit={{ opacity: 0, scale: 1.03 }} transition={{ duration: 0.25 }} data-own-top className="fixed inset-0 z-40 flex flex-col items-center justify-between overflow-y-auto bg-bg px-6 pb-[max(28px,env(safe-area-inset-bottom))] pt-[max(56px,calc(env(safe-area-inset-top)+12px))] text-center">
          <span />
          <div className="flex flex-col items-center">
            <motion.div animate={{ scale: [1, 1.07, 1] }} transition={{ duration: 6, repeat: Infinity, ease: "easeInOut" }}><Rosette size={150} bloom petals={["var(--accent)", "var(--info-btn)", "var(--accent)", "var(--info-btn)", "var(--accent)", "var(--info-btn)", "var(--accent)", "var(--info-btn)"]} /></motion.div>
            <h1 className="mt-9 text-[36px] text-strong">{greeting(now, s.profile.name)}</h1>
            <p className="mt-2 text-[19px] text-ink">جلستك اليوم <b className="text-strong">{minutesAr(t!.mins)}</b></p>
            <p dir="auto" className="mt-1 max-w-sm text-[19px] font-extrabold text-accent">{t!.title}</p>
            <p className="mt-5 max-w-xs leading-relaxed text-muted">{line}</p>
          </div>
          <div className="w-full max-w-sm">
            <button autoFocus className="btn3d w-full !min-h-[56px] !text-[18px]" onClick={() => { leave("start"); if (t!.subject) s.setProfile({ subject: t!.subject }); router.push(t!.calm); }}>ابدأ</button>
            <button className="mt-3 w-full py-3 font-bold text-muted" onClick={() => leave("browse")}>أتصفح وحدي</button>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/** Read a little without the pressure of hearts. */
export function CalmCard() {
  const t = useToday1();
  if (!t) return null;
  return (
    <Link href={t.calm} onClick={() => track("calm_choice", { how: "card" })} className="card flex items-center gap-3 p-4 hover:bg-surface">
      <span className="brick grid h-11 w-11 shrink-0 place-items-center rounded-lg bg-info-btn text-white"><BookOpenText size={22} /></span>
      <span className="min-w-0"><b className="block text-strong">جلسة هادية · {minutesAr(Math.min(5, t.mins))}</b><span className="block truncate text-[14px] text-muted">{t.title}</span></span>
    </Link>
  );
}

/** End of a calm session: what was gained, and two equal ways out. */
export function CalmEnd({ ideas, right, total, onMore, onDone }: { ideas: number; right: number; total: number; onMore: () => void; onDone: () => void }) {
  const streak = useApp((s) => s.streak);
  return (
    <div className="flex min-h-dvh flex-col items-center justify-between bg-bg px-6 pb-[max(28px,env(safe-area-inset-bottom))] pt-14 text-center">
      <span />
      <div className="flex flex-col items-center">
        <Rosette size={170} bloom petals={Array.from({ length: Math.max(6, total) }, (_, i) => (i < right || i >= total ? "var(--accent)" : "var(--info-btn)"))} />
        <motion.h1 initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.5 }} className="mt-9 text-[34px] text-strong">{countAr(ideas, ["فكرة جديدة", "فكرتين جديدة", "أفكار جديدة", "فكرة جديدة"])} صارت عندك</motion.h1>
        <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.8 }} className="mt-3 max-w-xs text-[18px] leading-relaxed text-ink">{right === total ? "وجاوبت عليها كلها." : `جاوبت ${right} من ${total}. الباقي نرجعله بهدوء بعدين.`}{streak > 1 ? ` شعلتك ${streak} أيام.` : ""}</motion.p>
      </div>
      <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 1 }} className="w-full max-w-sm">
        <button className="btn3d w-full !min-h-[56px]" onClick={onMore}>كمّل فكرة ثانية</button>
        <button className="btn3d secondary mt-3 w-full !min-h-[56px] !text-muted" onClick={onDone}>يكفي اليوم</button>
      </motion.div>
    </div>
  );
}

let asking = false;
/** Every few lessons the AI looks at the student's numbers and adjusts session length and formats (rules decide when it is unavailable). */
export async function refreshNote() {
  const { signals: s, settings } = useApp.getState();
  if (asking || settings?.personal === false || s.sessions < 3 || (s.note && s.sessions - s.note.n < 6)) return;
  asking = true;
  const { data } = await ask("coach", { text: signalsText() });
  asking = false;
  if (!data) return;
  useApp.setState((st) => ({ signals: { ...st.signals, note: { text: data.note, tip: data.tip, minutes: data.minutes, more: data.more, less: data.less, next: data.next, why: data.why, at: Date.now(), n: st.signals.sessions } } }));
  syncSignals();
}
