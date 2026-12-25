"use client";
import { openChestCloud } from "@/lib/cloud";
import { unitsAr } from "@/lib/ar";
import Link, { useRouter } from "@/lib/nav";

import { useEffect, useMemo, useRef, useState } from "react";
import { Play, Brain, Check, Gift, Trophy, Lock, NotebookText, ArrowRight, ArrowUp, FileUp } from "lucide-react";
import { Emblem, GemIcon } from "@/components/ui";
import { ChestOpening } from "@/components/fx";
import { Medallion, Rosette, StarPattern } from "@/components/glaze";
import { CoachButton } from "@/components/coach";
import { CalmWelcome } from "@/components/calm";
import { FileSwitcher } from "@/components/uni";
import { useNow } from "@/lib/hooks";
import { recall } from "@/lib/memory";
import { motion, AnimatePresence } from "framer-motion";
import { play } from "@/lib/sound";
import { useApp, hasSuper, unitPaid, FREE_UNITS_PER_SUBJECT } from "@/lib/store";
import { Crown } from "lucide-react";
import { buildSubjectPath, nodeStates, studyFiles, subjectPath, type Path, type PathNode, type PathUnit, type NodeState } from "@/lib/engine";

const RING = Array.from({ length: 8 }, (_, i) => { const a = ((i * 45 - 67.5) * Math.PI) / 180; return `${(50 + 45 * Math.cos(a)).toFixed(2)},${(50 + 45 * Math.sin(a)).toFixed(2)}`; }).join(" ");
const OFFSETS = [0, 58, 84, 40, -28, -78, -62, -8];
const ROW = 116, TOP = 112; // px between pieces, and space above the first one (match the gap/padding classes below)

export default function LearnPage() {
  return <Learn />;
}

function Learn() {
  const s = useApp();
  const subject = s.profile.role === "university" ? s.subjects.find((x) => x.id === s.activeSubjectId) ?? s.subjects[0] : null;
  const path: Path | null = useMemo(() => {
    if (s.profile.role === "university") return subject && studyFiles(subject).length ? subjectPath(subject) : null;
    return s.profile.stage ? buildSubjectPath(s.profile.stage, s.profile.branch, s.profile.subject ?? "arabic") : null;
    // contentVersion: rebuild when units added from the dashboard arrive
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [s.profile.role, s.profile.stage, s.profile.branch, s.profile.subject, subject, s.contentVersion]);
  const progress = subject ? subject.progress : s.progress;
  const states = useMemo(() => (path ? nodeStates(path, progress, s.placement) : {}), [path, progress, s.placement]);
  const [open, setOpen] = useState<string | null>(null);
  const [chest, setChest] = useState<number | null>(null);
  // the node just finished in a lesson (set by the lesson page) gets a short celebration
  const [justDone] = useState<string | null>(() => (typeof window === "undefined" ? null : sessionStorage.getItem("justCompleted")));
  useEffect(() => { if (justDone) { sessionStorage.removeItem("justCompleted"); const t = setTimeout(() => play("correct"), 500); return () => clearTimeout(t); } }, [justDone]);
  const [showTop, setShowTop] = useState(false);
  const activeRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onScroll = () => setShowTop(window.scrollY > 600);
    window.addEventListener("scroll", onScroll);
    activeRef.current?.scrollIntoView({ block: "center" });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);
  useEffect(() => {
    const close = (e: MouseEvent) => { if (!(e.target as Element)?.closest?.("[data-node]")) setOpen(null); };
    document.addEventListener("click", close);
    return () => document.removeEventListener("click", close);
  }, []);

  if (!path) {
    return (
      <div className="flex flex-col items-center py-24 text-center">
        <Emblem pose="book" size={110} />
        <h1 className="mt-6 text-[26px] font-extrabold text-strong">{subject ? `ارفع محاضرة لمادة ${subject.title}` : "ارفع أول مادة حتى يبدأ مسارك"}</h1>
        <p className="mt-2 max-w-sm text-muted">{subject ? "من صفحة موادّي. بعد ما نقرأها تطلع هنا دروسها وأسئلتها." : "نقرأ محاضرتك ونسوي منها دروس وأسئلة وبطاقات."}</p>
        <Link href="/uni" className="btn3d info mt-8 min-w-[220px]"><FileUp size={20} />موادّي</Link>
      </div>
    );
  }

  const firstOfSection = path.units.map((u, k) => k === 0 || u.sectionIndex !== path.units[k - 1].sectionIndex);
  return (
    <div className="pb-24">
      {subject && <FileSwitcher className="py-4" />}
      {path.units.map((u, k) => {
        const newSection = firstOfSection[k];
        const sec = path.sections.find((x) => x.index === u.sectionIndex)!;
        return (
          <section key={u.key} aria-labelledby={`h-${u.key}`} className="relative">
            {newSection && k > 0 && (
              <div className="my-10 rounded-2xl bg-surface p-6 text-center">
                <Rosette size={44} petals={Array.from({ length: 8 }, () => "var(--accent)")} className="mx-auto mb-2" />
                <p className="text-[13px] font-extrabold text-muted">القسم {path.sections.indexOf(sec) + 1}</p>
                <p className="display text-[26px] text-strong">{sec.title}</p>
                <p className="mt-1 text-muted">{sec.canDo}</p>
              </div>
            )}
            {!newSection && (
              <div className="my-8 flex items-center gap-4 text-muted"><span className="h-0.5 flex-1 bg-line" /><span className="font-bold">{u.title}</span><span className="h-0.5 flex-1 bg-line" /></div>
            )}
            <UnitHeader u={u} path={path} />
            <div className="relative flex flex-col items-center gap-4 pb-10 pt-28">
              <River unit={u} xs={u.nodes.map((_, j) => OFFSETS[(j + k * 3) % OFFSETS.length])} reached={u.nodes.filter((n) => states[n.id] === "done").length} fresh={u.nodes.some((n) => n.id === justDone && states[n.id] === "done")} />
              {u.nodes.map((n, j) => (
                <div key={n.id} ref={states[n.id] === "active" ? activeRef : undefined} style={{ transform: `translateX(${OFFSETS[(j + k * 3) % OFFSETS.length]}px)`, position: "relative", zIndex: open === n.id ? 30 : undefined }}>
                  <NodeButton node={n} unit={u} state={states[n.id]} progress={progress[n.id] ?? 0} open={open === n.id} celebrate={justDone === n.id}
                    onToggle={(e) => { e.stopPropagation(); setOpen(open === n.id ? null : n.id); }}
                    onChest={async () => { setOpen(null); const g = s.cloud.online ? await openChestCloud(n.id) : s.openChest(n.id, subject?.id ?? null); if (g) setChest(g); }} />
                </div>
              ))}
            </div>
          </section>
        );
      })}
      {showTop && (
        <button aria-label="إلى الأعلى" onClick={() => activeRef.current?.scrollIntoView({ behavior: "smooth", block: "center" })}
          className="fixed bottom-[92px] z-30 grid h-12 w-12 place-items-center rounded-2xl border-2 border-line bg-bg text-info shadow-[0_4px_0_var(--border)] md:bottom-8 [inset-inline-end:16px] lg:[inset-inline-end:calc(50%-150px)]"><ArrowUp /></button>
      )}
      <CoachButton />
      <CalmWelcome />
      <AnimatePresence>{chest !== null && <ChestOpening gems={chest} onDone={() => setChest(null)} />}</AnimatePresence>
    </div>
  );
}

function UnitHeader({ u, path }: { u: PathUnit; path: Path }) {
  const sub = useApp((s) => s.sub);
  const role = useApp((s) => s.profile.role);
  const placement = useApp((s) => s.placement);
  const premium = role !== "university" && unitPaid(u, { sub, placement });
  const secNo = path.sections.findIndex((x) => x.index === u.sectionIndex) + 1;
  const progress = useApp((s) => (role === "university" ? s.subjects.find((x) => u.key.startsWith(x.id + "-"))?.progress : s.progress)) ?? {};
  const mem = useApp((s) => s.memory?.[u.key]);
  const now = useNow();
  const steps = u.nodes.reduce((a, n) => a + n.required, 0);
  const done = u.nodes.reduce((a, n) => a + Math.min(n.required, progress[n.id] ?? 0), 0);
  const left = now ? recall(mem, now) : null;
  return (
    <div className="sticky top-[60px] z-10 lg:top-4">
      <div className="toned relative overflow-hidden rounded-2xl text-white" style={{ background: u.color, boxShadow: `0 5px 0 ${u.lip}` }}>
        <StarPattern />
        <div className="relative flex items-center justify-between gap-3 px-5 pb-3 pt-4">
          <div className="min-w-0">
            <Link href="/sections" className="flex flex-wrap items-center gap-2 text-[14px] font-extrabold opacity-90 hover:opacity-100"><ArrowRight size={18} />القسم {secNo}، الوحدة {u.unitIndex + 1}{premium && <span className="inline-flex items-center gap-1 rounded-lg bg-white/20 px-2 py-0.5 text-[12px]"><Crown size={13} />Super</span>}</Link>
            <h2 id={`h-${u.key}`} className="display mt-0.5 text-[25px] !leading-tight">{u.title}</h2>
          </div>
          <Link href={`/guidebook/${u.key}`} aria-label="دليل الوحدة" className="flex shrink-0 items-center gap-2 rounded-xl bg-black/20 px-3 py-3 font-extrabold hover:bg-black/30">
            <NotebookText size={24} /><span className="hidden sm:inline">الدليل</span>
          </Link>
        </div>
        <div className="relative flex items-center gap-[3px] px-5 pb-4" role="img" aria-label={`أكملت ${done} من ${steps} خطوات`}>
          {Array.from({ length: steps }, (_, i) => <span key={i} className={`h-2 flex-1 rounded-[3px] ${i < done ? "bg-[#ffd35c]" : "bg-black/25"}`} />)}
          {left !== null && <span className="ms-2 flex items-center gap-1 text-[12px] font-extrabold"><Brain size={14} />تتذكر {Math.round(left * 100)}%</span>}
        </div>
      </div>
    </div>
  );
}

/** The river that joins the pieces of a unit. It fills with the unit's colour up to where the student is. */
function River({ unit, xs, reached, fresh }: { unit: PathUnit; xs: number[]; reached: number; fresh: boolean }) {
  const W = 320, y = (j: number) => TOP + j * ROW + 46, x = (j: number) => W / 2 + xs[j];
  const upTo = (n: number) => `M ${W / 2} 0 C ${W / 2} ${TOP * 0.6} ${x(0)} ${y(0) - TOP * 0.6} ${x(0)} ${y(0)} `
    + Array.from({ length: n }, (_, j) => `C ${x(j)} ${y(j) + ROW * 0.55} ${x(j + 1)} ${y(j + 1) - ROW * 0.55} ${x(j + 1)} ${y(j + 1)}`).join(" ");
  const last = xs.length - 1, at = Math.min(reached, last), wet = upTo(at);
  return (
    <svg aria-hidden className="pointer-events-none absolute left-1/2 top-0 -translate-x-1/2" width={W} height={y(last) + 10} viewBox={`0 0 ${W} ${y(last) + 10}`} fill="none" strokeLinecap="round">
      <path d={upTo(last)} stroke="var(--river)" strokeWidth="24" />
      {reached > 0 && (
        <>
          <motion.path d={wet} stroke={unit.color} strokeWidth="16" initial={fresh ? { pathLength: 1 - 1 / (at + 1) } : false} animate={{ pathLength: 1 }} transition={{ delay: 0.5, duration: 1, ease: "easeInOut" }} />
          <path d={wet} className="river-flow" stroke="#fff" strokeOpacity="0.5" strokeWidth="3" strokeDasharray="14 50" />
        </>
      )}
    </svg>
  );
}

function NodeButton({ node, unit, state, progress, open, onToggle, onChest, celebrate }: {
  node: PathNode; unit: PathUnit; state: NodeState; progress: number; open: boolean; celebrate?: boolean;
  onToggle: (e: React.MouseEvent) => void; onChest: () => void;
}) {
  const router = useRouter();
  const app = useApp();
  const legendary = !!app.legendary?.[unit.key];
  const premium = app.profile.role !== "university" && unitPaid(unit, app);
  const locked = state === "locked" || (premium && state !== "done");
  const isLegendNode = legendary && node.type === "review";
  const bg = locked ? "var(--locked)" : node.type === "chest" ? (state === "done" ? "var(--locked)" : "var(--gold-btn)") : isLegendNode ? "#6a3fa8" : state === "done" ? "var(--gold-btn)" : unit.color;
  const lip = locked ? "var(--locked-lip)" : isLegendNode ? "#4a2a7a" : state === "done" ? "var(--gold-lip)" : unit.lip;
  const Icon = premium && state !== "done" ? Crown : node.type === "chest" ? Gift : node.type === "review" ? Trophy : state === "done" ? Check : locked ? Lock : Play;
  const label = node.type === "chest" ? "صندوق" : node.type === "review" ? "مراجعة الوحدة" : `درس ${node.posInUnit + 1}`;
  const ring = state === "active" && node.type === "lesson";
  const lessonNo = Math.min(progress + 1, node.required);
  const xp = node.type === "review" ? 15 : 10;
  return (
    <div data-node className="relative flex flex-col items-center">
      {state === "active" && !open && !premium && (
        <div className="node-cue anim-bob absolute -top-12 left-1/2 z-[5] whitespace-nowrap rounded-xl border-2 border-line bg-bg px-4 py-1 display text-[19px]" style={{ color: unit.color }}>
          {progress > 0 ? "تابع" : "ابدأ"}
          <span className="absolute -bottom-[9px] left-1/2 h-4 w-4 -translate-x-1/2 rotate-45 border-b-2 border-r-2 border-line bg-bg" />
        </div>
      )}
      <div className="toned relative grid place-items-center" style={{ width: 100, height: 100 }}>
        {ring && (
          <svg className="absolute left-1/2 top-[-9px] -translate-x-1/2" width="106" height="106" viewBox="0 0 100 100" aria-hidden fill="none" strokeLinecap="round" strokeLinejoin="round">
            <polygon points={RING} fill="var(--bg)" stroke="var(--bg)" strokeWidth="13" />
            <polygon points={RING} stroke="var(--locked)" strokeWidth="6" />
            <motion.polygon points={RING} stroke="var(--gold-btn)" strokeWidth="6" initial={{ pathLength: Math.max(0, (progress - (celebrate ? 1 : 0)) / node.required) }} animate={{ pathLength: progress / node.required, opacity: progress ? 1 : 0 }} transition={{ delay: 0.5, duration: 0.8, ease: "easeOut" }} />
          </svg>
        )}
        <motion.button {...(celebrate
          ? { initial: { scale: 0.6 }, animate: { scale: [0.6, 1.25, 1], rotate: [0, -10, 10, 0] }, transition: { delay: 0.4, duration: 0.7 } }
          : { initial: { scale: 0.7 }, whileInView: { scale: 1 }, viewport: { once: true, amount: 0.3 }, transition: { type: "spring", stiffness: 300, damping: 18 } })}
          onClick={(e) => { play("tap"); onToggle(e); }} aria-label={`${label}${locked ? " (مقفل)" : ""}`} aria-expanded={open} className="relative -mt-2 rounded-2xl outline-offset-4">
          <Medallion size={node.type === "review" ? 88 : 76} shape={node.type === "review" ? "star" : node.type === "chest" ? "chest" : "tile"} color={bg} lip={node.type === "chest" ? (locked || state === "done" ? "var(--locked-lip)" : "var(--gold-lip)") : lip} glow={state === "active" && !premium && !open}>
            {node.type === "lesson" && state === "done" ? <Rosette size={42} center={unit.color} bloom={!!celebrate} delay={0.6} />
              : <Icon size={32} strokeWidth={2.8} className={locked || (node.type === "chest" && state === "done") ? "text-locked-lip" : "text-white"} fill={Icon === Play && !locked ? "white" : "none"} />}
          </Medallion>
        </motion.button>
      </div>
      {open && (
        <div onClick={(e) => e.stopPropagation()} className="absolute top-full z-20 mt-2 w-[300px] rounded-2xl p-4 anim-pop"
          style={{ background: locked ? "var(--surface)" : unit.color, border: locked ? "2px solid var(--border)" : "none" }}>
          <span className="absolute -top-2 left-1/2 h-4 w-4 -translate-x-1/2 rotate-45" style={{ background: locked ? "var(--surface)" : unit.color, borderTop: locked ? "2px solid var(--border)" : "none", borderLeft: locked ? "2px solid var(--border)" : "none" }} />
          <p className={`text-[18px] font-extrabold ${locked ? "text-muted" : "text-white"}`}>{node.type === "review" ? "مراجعة: " : ""}{unit.title}</p>
          {premium ? (
            <>
              <p className="mt-1 text-muted">هذه الوحدة ضمن Super. أول {unitsAr(FREE_UNITS_PER_SUBJECT)} من كل مادة مجانية.</p>
              <button className="btn3d gold mt-4 w-full" onClick={() => router.push("/super")}><Crown size={18} />افتح كل الوحدات</button>
            </>
          ) : locked ? (
            <>
              <p className="mt-1 text-muted">أكمل كل المستويات اللي قبله حتى ينفتح هذا!</p>
              <button disabled className="btn3d mt-4 w-full">مقفل</button>
            </>
          ) : node.type === "chest" ? (
            <>
              <p className="mt-1 text-white/90">{state === "done" ? "فتحت هذا الصندوق من قبل." : "مكافأة صغيرة لأنك وصلت هنا!"}</p>
              <button className="btn3d white mt-4 w-full" style={{ color: unit.color }} disabled={state === "done"} onClick={onChest}>افتح الصندوق</button>
            </>
          ) : (
            <>
              <p className="mt-1 font-medium text-white/90">{state === "done" ? "أكملت هذا الدرس. تمرّن عليه مرة ثانية!" : node.type === "review" ? "اختبر نفسك بكل قواعد الوحدة" : `الدرس ${lessonNo} من ${node.required}`}</p>
              <button autoFocus className="btn3d white mt-4 w-full" style={{ color: unit.color }} onClick={() => router.push(`/lesson/${node.id}`)}>
                {state === "done" ? `تمرّن +${xp} XP` : `ابدأ +${xp} XP`}
              </button>
              {node.type === "review" && state === "done" && !premium && (legendary
                ? <p className="mt-3 text-center font-extrabold text-white">هذه الوحدة أسطورية!</p>
                : <button className="btn3d gold mt-3 w-full" disabled={!hasSuper(app.sub) && app.gems < 100} onClick={() => { if (app.payLegend()) router.push(`/lesson/legend-${node.id}`); }}>
                    المستوى الأسطوري · {hasSuper(app.sub) ? "مجانًا مع Super" : <><GemIcon size={18} />100</>}
                  </button>)}
            </>
          )}
        </div>
      )}
    </div>
  );
}
