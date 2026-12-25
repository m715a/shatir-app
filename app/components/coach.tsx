"use client";
// «مدرّبك»: what to do next and why. Side card on desktop, floating button + sheet on phones.
import Link from "@/lib/nav";
import { useMemo, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Flame, Brain, TrendingUp, CalendarClock, Play, Compass, Shuffle, Timer, X } from "lucide-react";
import { track } from "@/lib/behavior";
import { useApp } from "@/lib/store";
import { useNow } from "@/lib/hooks";
import { adviceFor, recallList, type Advice } from "@/lib/coach";
import { FADING } from "@/lib/memory";
import { Rosette } from "./glaze";
import { CalmCard } from "./calm";

const TONE = {
  streak: { Icon: Flame, c: "var(--streak)" }, memory: { Icon: Brain, c: "var(--info-btn)" }, weak: { Icon: TrendingUp, c: "var(--danger-btn)" },
  pace: { Icon: CalendarClock, c: "var(--gold-lip)" }, next: { Icon: Play, c: "var(--accent)" }, change: { Icon: Shuffle, c: "var(--info-btn)" },
} as const;

function useAdvice() {
  const s = useApp();
  const now = useNow();
  return useMemo(() => ({ list: now ? adviceFor(s, now) : [], memory: now ? recallList(s, now) : [] }), [s, now]);
}

function Row({ a, big, onGo }: { a: Advice; big?: boolean; onGo?: () => void }) {
  const setProfile = useApp((s) => s.setProfile);
  const T = TONE[a.tone];
  const go = () => { if (a.subject) setProfile({ subject: a.subject }); if (a.tone === "change") track("suggest_open", { to: a.href.split("?")[0].split("/").slice(0, 3).join("/").slice(0, 30) }); onGo?.(); };
  return (
    <div className={`flex items-start gap-3 ${big ? "" : "border-t-2 border-line pt-3"}`}>
      <span className="brick grid h-11 w-11 shrink-0 place-items-center rounded-lg text-white" style={{ background: T.c }}><T.Icon size={22} strokeWidth={2.6} /></span>
      <div className="min-w-0 flex-1">
        <p className="font-extrabold leading-snug text-strong">{a.title}</p>
        <p className="mt-0.5 text-[14px] leading-snug text-muted">{a.why}</p>
        {big && <Link href={a.href} onClick={go} className="btn3d mt-3 w-full">{a.cta}</Link>}
      </div>
      {!big && <Link href={a.href} onClick={go} className="self-center rounded-lg bg-accent-soft px-3 py-2 text-[14px] font-extrabold text-accent">{a.cta}</Link>}
    </div>
  );
}

function SprintLink({ onGo }: { onGo?: () => void }) {
  const best = useApp((s) => s.sprintBest ?? 0);
  return (
    <Link href="/sprint" onClick={onGo} className="flex items-center gap-3 rounded-xl bg-surface p-3">
      <Timer size={24} className="text-info" /><span className="flex-1 font-extrabold text-strong">سباق 60 ثانية</span><span className="text-[13px] font-bold text-muted">{best ? `رقمك ${best}` : "جرّبه"}</span>
    </Link>
  );
}

/** What the student's own numbers say (written by the AI from lib/behavior.ts, numbers only). */
function CoachNote() {
  const note = useApp((s) => s.signals.note);
  return note ? <p className="rounded-xl bg-info-soft px-3 py-2.5 text-[15px] font-bold leading-relaxed text-info">{note.text}</p> : null;
}

export function CoachCard() {
  const { list } = useAdvice();
  if (!list.length) return null;
  return (
    <section className="card space-y-3 p-5">
      <h2 className="display flex items-center gap-2 text-[22px] text-strong"><Compass size={22} className="text-accent" />مدرّبك</h2>
      <Row a={list[0]} big />
      {list.slice(1, 3).map((a) => <Row key={a.id} a={a} />)}
      <CoachNote />
      {!list.some((a) => a.href.endsWith("calm=1")) && <CalmCard />}
      {!list.some((a) => a.href === "/sprint") && <SprintLink />}
    </section>
  );
}

export function CoachButton() {
  const { list, memory } = useAdvice();
  const [open, setOpen] = useState(false);
  if (!list.length) return null;
  const urgent = list.filter((a) => a.tone !== "next" && a.tone !== "change").length;
  const close = () => setOpen(false);
  return (
    <div className="lg:hidden">
      <button onClick={() => { setOpen(true); if (list.some((a) => a.tone === "change")) track("suggest_shown"); }} className="btn3d !fixed bottom-[92px] z-30 !min-h-[50px] !px-4 [inset-inline-start:16px] md:bottom-8 md:[inset-inline-start:calc(88px+16px)]">
        <Compass size={24} />مدرّبك
        {urgent > 0 && <span className="grid h-6 min-w-6 place-items-center rounded-full bg-gold-btn px-1 text-[13px] text-[#141b3c]">{urgent}</span>}
      </button>
      <AnimatePresence>
        {open && (
          <motion.div role="dialog" aria-modal aria-label="مدرّبك" className="fixed inset-0 z-50 flex items-end justify-center bg-black/55" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={close}>
            <motion.div className="max-h-[86vh] w-full max-w-[560px] space-y-4 overflow-y-auto rounded-t-3xl bg-bg p-5 pb-8" onClick={(e) => e.stopPropagation()}
              initial={{ y: "100%" }} animate={{ y: 0 }} exit={{ y: "100%" }} transition={{ type: "spring", stiffness: 340, damping: 34 }}>
              <div className="flex items-center justify-between"><h2 className="display text-[26px] text-strong">شنو أذاكر هسه؟</h2><button autoFocus onClick={close} aria-label="إغلاق" className="grid h-11 w-11 place-items-center rounded-xl text-muted"><X /></button></div>
              <Row a={list[0]} big onGo={close} />
              {list.slice(1).map((a) => <Row key={a.id} a={a} onGo={close} />)}
              <CoachNote />
              {!list.some((a) => a.href.endsWith("calm=1")) && <CalmCard />}
              {!list.some((a) => a.href === "/sprint") && <SprintLink onGo={close} />}
              {memory.length > 0 && <MemoryBars list={memory.slice(0, 5)} />}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function MemoryBars({ list }: { list: ReturnType<typeof recallList> }) {
  return (
    <div>
      <h3 className="font-extrabold text-strong">شكد تتذكر من كل وحدة (تقديري)</h3>
      <ul className="mt-2 space-y-2">
        {list.map((u) => (
          <li key={u.key} className="flex items-center gap-3 text-[14px]">
            <span className="min-w-0 flex-1 truncate font-bold">{u.title}</span>
            <span className="h-2.5 w-28 overflow-hidden rounded-[3px] bg-locked"><motion.span className="block h-full" style={{ background: u.value < FADING ? "var(--danger-btn)" : u.value < 0.8 ? "var(--gold-btn)" : "var(--success-btn)" }} initial={{ width: 0 }} animate={{ width: `${u.value * 100}%` }} transition={{ duration: 0.7 }} /></span>
            <span dir="ltr" className="w-10 text-end font-extrabold text-strong">{Math.round(u.value * 100)}%</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export type WallBrick = { key: string; color: string; lip: string; review: boolean; done: boolean; title: string };
/** Student's wall on the profile page: every finished lesson glazes a brick, a finished unit review opens a rosette. */
export function Wall({ bricks }: { bricks: WallBrick[] }) {
  return (
    <div className="grid grid-cols-[repeat(13,1fr)] gap-[3px] rounded-2xl bg-locked p-[5px]">
      {bricks.map((b, i) => (
        <span key={b.key} title={b.title} className={`grid aspect-[5/4] place-items-center rounded-[4px] ${b.done ? "brick brick-in" : "bg-surface"}`} style={b.done ? { background: b.review ? "var(--gold-btn)" : b.color, "--d": `${Math.min(i, 60) * 18}ms` } as React.CSSProperties : undefined}>
          {b.review && <Rosette size={16} petals={Array.from({ length: 8 }, () => (b.done ? "#fff" : "var(--locked)"))} center={b.done ? b.lip : "var(--locked)"} />}
        </span>
      ))}
    </div>
  );
}
