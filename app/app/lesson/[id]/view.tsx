"use client";
import { gemsAr, lessonsAr } from "@/lib/ar";
import { daysAr } from "@/lib/ar";
import Link, { useRouteId, useRouter } from "@/lib/nav";

import { useEffect, useMemo, useRef, useState } from "react";
import { Zap, Target, Clock, Trophy, Gift, Rocket, Crown } from "lucide-react";
import { buildCalm, buildLesson, srcsOf, conceptEx, courseIdOfNode, exercisesFromItem, nodeStates, pathForCourseId, shuffle, subjectPath, subjectQuestions, type Exercise, type Path } from "@/lib/engine";
import { useApp, useHydrated, questList, baghdadDay, dayDiff, hasSuper, canUse, unitPaid, type RewardSummary, type Subject } from "@/lib/store";
import { generateUnitQuestions } from "@/lib/ai";
import { dailyExam } from "@/lib/planner";
import { LessonPlayer, LessonReview, type PlayerResult } from "@/components/lesson";
import { Splash, LOADING_TIPS } from "@/components/shell";
import { useNow, useSearch } from "@/lib/hooks";
import { mixFor, recordLesson, track } from "@/lib/behavior";
import { CalmEnd, refreshNote } from "@/components/calm";
import { nextLesson } from "@/lib/coach";
import { FREE_FOR_ALL } from "@/lib/brand";
import { startLessonSession, finishLessonSession, completeUpToCloud, type LessonKind } from "@/lib/cloud";
import { Confetti, FlipNumber } from "@/components/fx";
import { Rosette } from "@/components/glaze";
import { weaknessOf } from "@/lib/memory";
import { readQuizPlan } from "@/lib/quizplan";
import { EXAM_KINDS, SPARE_KINDS } from "@/lib/study/quiz";
import { motion } from "framer-motion";
import { play } from "@/lib/sound";
import { Bubble, Emblem, GemIcon, ProgressBar, StreakIcon, HeartIcon } from "@/components/ui";

type Screen = "calm" | "results" | "review" | "streak" | "streakGoal" | "quests" | "gems" | "leaderboard" | "signup" | "upsell";

export default function LessonPage() {
  const id = useRouteId("id");
  const hydrated = useHydrated();
  const router = useRouter();
  const s = useApp();
  const [exercises, setExercises] = useState<Exercise[] | null>(null);
  // loading screen stays up briefly (like the reference) so a lesson never "pops" in mid-click
  const [introDone, setIntroDone] = useState(false);
  // tip picked from the lesson id: different per lesson, identical on server and client
  const tip = LOADING_TIPS[[...id].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7) % LOADING_TIPS.length];
  useEffect(() => {
    const t = setTimeout(() => setIntroDone(true), 1100);
    return () => clearTimeout(t);
  }, []);
  const [empty, setEmpty] = useState(false);
  const [result, setResult] = useState<PlayerResult | null>(null);
  const [summary, setSummary] = useState<RewardSummary | null>(null);
  const [screens, setScreens] = useState<Screen[]>([]);
  const [si, setSi] = useState(0);
  const [practice, setPractice] = useState(false);

  const calm = useSearch().includes("calm=1");   // short reading session: small ideas, easy questions, no hearts
  const isExam = id.startsWith("exam-");   // university: timed, answers shown at the end (Max)
  const isQuiz = id.startsWith("quiz-");   // university: free practice on chosen questions
  const isDaily = id.startsWith("daily-");
  const isLegend = id.startsWith("legend-");
  const isJump = id.startsWith("jump-");
  const isMistakes = id === "mistakes";
  const special = isDaily || isExam || isQuiz || isJump || isMistakes;
  const nodeKey = isLegend ? id.slice(7) : id;
  const [failed, setFailed] = useState(false);
  const [limit, setLimit] = useState(15 * 60);
  const subject = useMemo(() => s.subjects.find((x) => nodeKey.startsWith(x.id + "-") || id === "exam-" + x.id || id === "quiz-" + x.id), [s.subjects, id, nodeKey]);
  const jump = useMemo(() => { if (!isJump) return null; const m = /^jump-(.+)-(\d+)$/.exec(id); return m ? { courseId: m[1], section: Number(m[2]) } : null; }, [id, isJump]);
  const path: Path | null = useMemo(() => {
    if (!hydrated || isDaily || isExam || isQuiz || isMistakes) return null;
    if (jump) return pathForCourseId(jump.courseId, s.profile.branch);
    if (subject) return subjectPath(subject, nodeKey);
    return pathForCourseId(courseIdOfNode(nodeKey), s.profile.branch);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hydrated, subject, nodeKey, isDaily, isExam, isQuiz, isMistakes, jump, s.profile.branch, s.contentVersion]);
  const node = path?.nodes.find((n) => n.id === nodeKey);
  const back = subject ? "/uni" : isDaily ? "/plan" : isJump ? "/sections" : "/learn";
  const courseKey = subject ? subject.id : isDaily ? "daily" : isMistakes ? "mistakes" : path?.course.id ?? "unknown";

  // Loads the lesson once the store is ready (async for AI-built units). Synchronous setState here is intended.
  /* eslint-disable react-hooks/set-state-in-effect */
  useEffect(() => {
    if (!hydrated || exercises || empty) return;
    if (!s.onboarded) { router.replace("/"); return; }
    if (isDaily) { const ex = dailyExam(useApp.getState(), id.slice(6)); if (ex.length) setExercises(ex); else setEmpty(true); return; }
    if (isMistakes && !canUse("super", useApp.getState().sub)) { router.replace("/super"); return; }
    if (isExam && !canUse("max", useApp.getState().sub)) { router.replace("/super"); return; }
    if (isMistakes) { const bank = (useApp.getState().mistakeBank ?? []) as Exercise[]; if (bank.length) setExercises(shuffle(bank).slice(0, 10)); else setEmpty(true); return; }
    if (jump && path) {
      const sec = path.sections.find((x) => x.index === jump.section);
      if (!sec) { router.replace("/sections"); return; }
      const roles = [...new Set(path.units.flatMap((u) => u.def.items.map((i) => i.i[0])))];
      const pool = shuffle(sec.units.flatMap((u) => [...u.def.qs.map(conceptEx), ...u.def.items.map((it) => exercisesFromItem(it, roles, "b")[0])]));
      if (pool.length) setExercises(pool.slice(0, 10)); else setEmpty(true);
      return;
    }
    if (isExam || isQuiz) {
      if (!subject) { router.replace("/uni"); return; }
      const plan = readQuizPlan(subject.id);
      const every = subjectQuestions(subject, plan.files), by = new Map(every.map((q) => [q.q, q]));
      const picked = (plan.picked ?? []).flatMap((q) => by.get(q) ?? []);
      if (picked.length) { setLimit(plan.minutes * 60); setExercises(shuffle(picked).map(conceptEx)); return; }
      const real = every.filter((q) => EXAM_KINDS.includes(q.kind ?? "own")); // opened without choosing: real exam questions if there are any
      const all = real.length ? real : every.filter((q) => SPARE_KINDS.includes(q.kind ?? ""));
      const weak = weaknessOf(useApp.getState().qmem ?? {});
      // weak and never-seen questions first, then a fair shuffle
      const chosen = all.map((q) => ({ q, r: (plan.weakFirst ? weak(q.q) : 0) + Math.random() * 0.7 })).sort((x, y) => y.r - x.r).slice(0, plan.count).map((x) => conceptEx(x.q));
      if (chosen.length) { setLimit(plan.minutes * 60); setExercises(shuffle(chosen)); } else setEmpty(true);
      return;
    }
    if (!path || !node) { router.replace("/learn"); return; }
    const prog = subject ? subject.progress : s.progress;
    const st = nodeStates(path, prog, useApp.getState().placement)[node.id];
    if (st === "locked") { router.replace("/learn"); return; }
    const u = path.units.find((x) => x.key === node.unitKey);
    if (!subject && u && unitPaid(u, useApp.getState())) { router.replace("/super"); return; }
    setPractice(st === "done" && !isLegend);
    const weak = weaknessOf(useApp.getState().qmem ?? {}); // questions this student keeps missing come first
    const { signals, profile } = useApp.getState(); const mix = mixFor(signals, profile.focus);
    const unit = path.units.find((u) => u.key === node.unitKey)!;
    const write = (p: Path) => {
      const easy = calm && !isLegend ? buildCalm(p, node, weak, mix.size <= 6 ? 3 : 4) : [];
      return easy.length ? easy : isLegend ? buildLesson(p, { ...node, type: "review" }, false, weak, mix) : buildLesson(p, node, (prog[node.id] ?? 0) === 0, weak, mix);
    };
    const more = () => generateUnitQuestions({ key: unit.key, course: subject ? subject.title : `${path.course.title}، ${profile.stage ?? ""}`, unit: unit.title, summary: unit.def.rule, count: 10 });
    const withMore = (qs: typeof unit.def.qs): Path => { const def = { ...unit.def, qs: [...unit.def.qs, ...qs.filter((q) => !unit.def.qs.some((x) => x.q === q.q))] }; return { ...path, units: path.units.map((u) => (u.key === unit.key ? { ...u, def } : u)) }; };
    const thin = !subject && unit.def.qs.length + unit.def.items.length < 4;
    if (!thin) { setExercises(write(path)); return; }
    // few or no questions in this unit yet: the AI writes some once, then they stay on the device
    let live = true;
    void more().then((qs) => { if (!live) return; const ex = write(withMore(qs)); if (ex.length) setExercises(ex); else setEmpty(true); });
    return () => { live = false; };
  }, [hydrated, exercises, empty, path, node, isExam, isQuiz, isDaily, isMistakes, isLegend, jump, id, subject, s.onboarded, s.progress, router, calm]);
  /* eslint-enable react-hooks/set-state-in-effect */
  const now = useNow();

  // ── server session: opened when the questions are ready, closed with the result (server computes rewards)
  const session = useRef<{ id: string | null; started: boolean }>({ id: null, started: false });
  const [serverBlock, setServerBlock] = useState<string | null>(null);
  const kind: LessonKind = isExam ? "exam" : isDaily ? "daily" : isMistakes ? "mistakes" : isLegend ? "legend" : isJump ? "jump"
    : subject ? "uni" : practice ? "practice" : node?.type === "review" ? "review" : "lesson";
  const serverNode = special || isLegend ? id : node?.id ?? id;
  useEffect(() => {
    if (!exercises || session.current.started) return;
    session.current.started = true;
    track("lesson_start", { kind: calm ? "calm" : kind });
    void startLessonSession(serverNode, kind).then((r) => {
      session.current.id = r.id;
      if (r.error?.includes("no hearts")) setServerBlock("hearts");
      else if (r.error?.includes("too many")) setServerBlock("rate");
      else if (!FREE_FOR_ALL && (r.error?.includes("subscription") || r.error?.includes("max required"))) router.replace("/super");
      else if (r.error?.includes("not enough gems")) setServerBlock("gems");
    });
  }, [exercises, serverNode, kind, router, calm]);

  if (empty) return <EmptyUnit onBack={() => router.push(back)} {...(subject ? { title: "ماكو أسئلة هنا بعد", text: "حذفت أسئلة هذا الجزء، أو اختياراتك ما تطابق أي سؤال. ارجع لصفحة موادّي وغيّر الاختيار أو أضف أسئلتك." } : {})} />;
  if (failed) return <Failed legend={isLegend} onBack={() => router.push(back)} onRetry={() => { setFailed(false); setExercises(null); }} />;
  if (!hydrated || !exercises || !introDone) return <Splash line={tip} />;
  if (serverBlock === "rate") return <EmptyUnit onBack={() => router.push(back)} title="خذ استراحة قصيرة ☕" text="أكملت دروس كثيرة خلال ساعة. ارتاح شوية وارجع كمّل." />;
  if (serverBlock === "gems") return <EmptyUnit onBack={() => router.push(back)} title="جواهرك ما تكفي" text="المستوى الأسطوري يحتاج 100 جوهرة." />;
  const unlimited = hasSuper(s.sub) || s.unlimitedUntil > now;
  if (!result && (serverBlock === "hearts" || (!subject && !special && !isLegend && !practice && !calm && !unlimited && s.hearts <= 0))) return <NoHearts onBack={() => router.push("/learn")} onPractice={() => router.push("/learn")} />;

  if (!result) {
    return (
      <LessonPlayer
        exercises={exercises}
        hearts={!subject && !special && !isLegend && !calm}
        maxMistakes={isLegend || isJump ? 3 : undefined}
        onFail={() => setFailed(true)}
        examMode={isExam}
        onHide={subject ? (src) => s.updateSubject(subject.id, { hidden: [...new Set([...(useApp.getState().subjects.find((x) => x.id === subject.id)?.hidden ?? []), src])] }) : undefined}
        timeLimit={isExam ? limit : isDaily ? 10 * 60 : undefined}
        onQuit={(answers, secs) => { recordLesson(calm ? "calm" : kind, answers, { done: false, secs, calm }); router.push(back); }}
        onFinish={(r) => {
          const accuracy = Math.round((r.correct / r.total) * 100);
          const missed = new Set(r.mistakes.map((m) => m.id));
          s.remember(node && !special ? node.unitKey : null, r.reviewed.flatMap((e) => srcsOf(e).map((src) => ({ src, ok: !missed.has(e.id) }))));
          recordLesson(calm ? "calm" : kind, r.answers, { done: true, secs: r.seconds, calm }); void refreshNote();
          const base = isQuiz ? 10 : isExam || isDaily || isMistakes ? r.correct * 2 : isLegend ? 40 : isJump ? 30 : node?.type === "review" ? 15 : 10;
          if (isLegend && node) s.setLegendary(node.unitKey);
          const passed = r.mistakes.length <= 3;
          if (jump && path) s.completeUpTo(path.units.filter((u) => u.sectionIndex < jump.section).flatMap((u) => u.nodes.map((n) => n.id)));
          if (isMistakes) s.clearMistakes(exercises.filter((e) => !r.mistakes.some((m) => m.id === e.id)).map((e) => e.id));
          else if (r.mistakes.length) s.addMistakes(r.mistakes.map((m) => ({ ...m, review: undefined })));
          const sum = s.completeLesson(courseKey, subject ? subject.id : null, special || isLegend ? id : node!.id,
            { xp: base + (accuracy === 100 ? 5 : 0), accuracy, seconds: r.seconds, bestCombo: r.bestCombo, answered: r.total, correct: r.correct, practice });
          if (node && !special && !isLegend) sessionStorage.setItem("justCompleted", node.id);
          // the server re-checks and recomputes everything, then overwrites the local numbers
          const sid = session.current.id;
          if (sid) void finishLessonSession(sid, { total: r.total, correct: r.correct, mistakes: r.mistakes.length, bestCombo: r.bestCombo }).then(() => {
            if (jump && path && passed) void completeUpToCloud(sid, path.units.filter((u) => u.sectionIndex < jump.section).flatMap((u) => u.nodes.map((n) => n.id)));
          });
          const task = sessionStorage.getItem("planTask");
          if (task) { sessionStorage.removeItem("planTask"); const [d] = task.split(":"); if (!(useApp.getState().plan.done[d] ?? []).includes(task)) useApp.getState().togglePlanTask(d, task); }
          const list: Screen[] = [calm ? "calm" : "results"];
          if (sum.firstOfDay) list.push("streak");
          if (sum.firstOfDay && !useApp.getState().profile.streakGoal) list.push("streakGoal");
          if (sum.questsCompletedNow.length) list.push("quests", "gems");
          if (sum.leaderboardUnlocked) list.push("leaderboard");
          if (!useApp.getState().hasAccount && !useApp.getState().signupPromptSeen) list.push("signup");
          // offered only after a good lesson, from the fifth one on, and at most every third day
          else if (!FREE_FOR_ALL && !calm && accuracy >= 80 && !hasSuper(useApp.getState().sub) && useApp.getState().lessonsDone >= 5 && (!useApp.getState().lastUpsellDay || dayDiff(useApp.getState().lastUpsellDay, baghdadDay()) >= 3)) list.push("upsell");
          setResult(r); setSummary(sum); setScreens(list); setSi(0);
        }}
      />
    );
  }

  const nextScreen = () => (si + 1 < screens.length ? setSi(si + 1) : router.push(back));
  const screen = screens[si];
  if (screen === "calm") return <CalmEnd ideas={Math.max(1, exercises.filter((e) => e.kind === "learn").length)} right={result.correct} total={result.total} onDone={nextScreen}
    onMore={() => { const n = nextLesson(useApp.getState()); window.location.assign(n ? `${n.href}?calm=1` : back); }} />;
  return (
    <RewardFrame screen={screen} result={result} xp={summary!.xp} summary={summary!} exercises={result.reviewed} exam={isExam} subject={isExam || isQuiz ? subject : undefined} onNext={nextScreen} onReview={() => setScreens((l) => { const c = [...l]; c.splice(si + 1, 0, "review"); return c; })} />
  );
}

function Failed({ legend, onBack, onRetry }: { legend: boolean; onBack: () => void; onRetry: () => void }) {
  return (
    <div className="grid min-h-dvh place-items-center p-6 text-center">
      <div className="max-w-sm">
        <Emblem pose="sad" size={110} className="mx-auto" />
        <h1 className="mt-6 text-[26px] font-extrabold text-strong">{legend ? "ما وصلت للمستوى الأسطوري هالمرة" : "اختبار القفز ما نجح"}</h1>
        <p className="mt-2 text-muted">تجاوزت 3 أخطاء. راجع دليل الوحدة وحاول مرة ثانية!</p>
        <button autoFocus className="btn3d mt-8 w-full" onClick={onRetry}>حاول مرة ثانية</button>
        <button className="btn3d secondary mt-3 w-full !text-muted" onClick={onBack}>رجوع</button>
      </div>
    </div>
  );
}

function EmptyUnit({ onBack, title = "أسئلة هذه الوحدة قيد التجهيز", text = "ستُولَّد تلقائيًا بالذكاء الاصطناعي بعد ربطه، أو يضيفها المدرّس. جرّب وحدة ثانية أو امتحان اليوم." }: { onBack: () => void; title?: string; text?: string }) {
  return (
    <div className="grid min-h-dvh place-items-center p-6 text-center">
      <div className="max-w-sm">
        <Emblem pose="think" size={104} className="mx-auto" />
        <h1 className="mt-6 text-[26px] font-extrabold text-strong">{title}</h1>
        <p className="mt-2 text-muted">{text}</p>
        <button autoFocus className="btn3d info mt-8 min-w-[200px]" onClick={onBack}>رجوع</button>
      </div>
    </div>
  );
}

function NoHearts({ onBack }: { onBack: () => void; onPractice?: () => void }) {
  return (
    <div className="grid min-h-dvh place-items-center p-6 text-center">
      <div>
        <div className="flex justify-center gap-1">{Array.from({ length: 5 }).map((_, i) => <HeartIcon key={i} size={34} off />)}</div>
        <h1 className="mt-6 text-[28px] font-extrabold text-strong">ما عندك قلوب حاليًا</h1>
        <p className="mt-2 text-muted">اشحنها من المتجر، أو تمرّن على درس أكملته سابقًا (كل تمرين يرجّعلك قلبًا)، أو انتظر حتى تتجدد.</p>
        <button className="btn3d info mt-8 min-w-[200px]" onClick={onBack}>رجوع</button>
      </div>
    </div>
  );
}

function useCountUp(target: number, ms = 900, delay = 0) {
  const [v, setV] = useState(0);
  useEffect(() => {
    let raf = 0; let t0 = performance.now();
    let last = -1;
    const tick = (t: number) => {
      const p = Math.min(1, Math.max(0, (t - t0) / ms)); const n = Math.round(target * (1 - Math.pow(1 - p, 3)));
      setV(n); if (n !== last && n % 3 === 0 && p > 0) play("tick"); last = n;
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame((t) => { t0 = t + delay; tick(t); });
    return () => cancelAnimationFrame(raf);
  }, [target, ms, delay]);
  return v;
}

function StatCard({ label, color, children, delay }: { label: string; color: string; children: React.ReactNode; delay: number }) {
  return (
    <motion.div className="overflow-hidden rounded-2xl border-2" style={{ borderColor: color, background: color }}
      initial={{ y: 40, scale: 0.7, opacity: 0 }} animate={{ y: 0, scale: 1, opacity: 1 }} transition={{ delay: delay / 1000, type: "spring", stiffness: 300, damping: 16 }}>
      <p className="py-1 text-center text-[13px] font-extrabold text-white">{label}</p>
      <div className="flex items-center justify-center gap-2 rounded-[14px] bg-bg py-4 text-[22px] font-extrabold" style={{ color }}>{children}</div>
    </motion.div>
  );
}

/** Which parts of the lecture the mistakes came from, worst first, with a way straight to the notes. */
function WeakUnits({ subject, exercises, mistakes }: { subject: Subject; exercises: Exercise[]; mistakes: Exercise[] }) {
  const srcOf = (e: Exercise) => (e.kind === "concept" ? e.src : undefined);
  const home = new Map(subjectQuestions(subject).map((q) => [q.q, q] as const));
  const wrong = new Set(mistakes.map(srcOf)); const units = new Map<string, { title: string; n: number; bad: number }>();
  for (const e of exercises) {
    const src = srcOf(e), q = src ? home.get(src) : undefined; if (!q?.unitKey) continue;
    const u = units.get(q.unitKey) ?? { title: q.unit ?? "", n: 0, bad: 0 }; u.n++; if (wrong.has(src)) u.bad++; units.set(q.unitKey, u);
  }
  const weak = [...units].filter(([, u]) => u.bad).sort((a, b) => b[1].bad / b[1].n - a[1].bad / a[1].n).slice(0, 3);
  if (!weak.length) return null;
  return (
    <div className="mt-7 w-full max-w-[460px] text-start">
      <p className="mb-2 font-extrabold text-strong">ارجع لهاي الأجزاء</p>
      <ul className="divide-y-2 divide-line rounded-2xl border-2 border-line">{weak.map(([key, u]) => (
        <li key={key}><Link href={`/guidebook/${key}`} className="flex items-center justify-between gap-3 px-4 py-3"><bdi className="min-w-0 truncate font-bold text-ink">{u.title}</bdi><span className="shrink-0 text-[14px] font-extrabold text-danger">{u.bad} غلط من {u.n}</span></Link></li>
      ))}</ul>
    </div>
  );
}

function RewardFrame({ screen, result, xp, summary, exercises, exam, subject, onNext, onReview }: {
  exam?: boolean; subject?: Subject;
  screen: Screen; result: PlayerResult; xp: number; summary: RewardSummary; exercises: Exercise[]; onNext: () => void; onReview: () => void;
}) {
  const s = useApp();
  const router = useRouter();
  const accuracy = Math.round((result.correct / result.total) * 100);
  const xpN = useCountUp(xp, 900, 450); const accN = useCountUp(accuracy, 900, 800);
  const [goal, setGoal] = useState<number | null>(null);
  const today = baghdadDay();
  let body: React.ReactNode = null;
  let primary = "تابع";
  let secondary: React.ReactNode = null;
  let onPrimary = onNext;
  let disabled = false;
  useEffect(() => {
    if (screen === "results") play("complete");
    if (screen === "streak") setTimeout(() => play("streak"), 250);
    if (screen === "gems" || screen === "quests") play("chest");
    if (screen === "leaderboard") play("levelUp");
  }, [screen]);

  if (screen === "results") {
    body = (
      <div className="flex flex-col items-center text-center">
        <Confetti />
        <Rosette size={180} bloom petals={exercises.map((e) => (result.mistakes.some((m) => m.id === e.id) ? "var(--danger-line)" : accuracy === 100 ? "var(--gold-btn)" : "var(--accent)"))} center={accuracy === 100 ? "var(--accent)" : "var(--gold-btn)"} />
        <p className="mt-3 text-[14px] font-bold text-muted">كل ورقة بالوردة سؤال{result.mistakes.length > 0 && "، والوردية هي اللي غلطت بيها"}</p>
        <motion.h1 initial={{ scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ delay: 0.2, type: "spring", stiffness: 300, damping: 14 }} className="mt-3 text-[38px] text-strong">{exam ? `درجتك ${result.correct} من ${result.total}` : accuracy === 100 ? "بلا أي خطأ!" : subject ? "انتهى التدريب!" : "انتهى الدرس!"}</motion.h1>
        <div className="mt-7 grid w-full max-w-[460px] grid-cols-3 gap-2.5 sm:gap-4">
          <StatCard label="مجموع XP" color="var(--gold-btn)" delay={200}><Zap size={22} fill="currentColor" />{xpN}</StatCard>
          <StatCard label={accuracy >= 90 ? "رائع" : accuracy >= 70 ? "جيد" : "الدقة"} color="var(--success-btn)" delay={500}><Target size={22} />{accN}%</StatCard>
          <StatCard label="الوقت" color="var(--info-btn)" delay={800}><Clock size={22} />{Math.floor(result.seconds / 60)}:{String(result.seconds % 60).padStart(2, "0")}</StatCard>
        </div>
        <div className="mt-6 flex flex-wrap justify-center gap-2 text-[15px] font-bold">
          {summary.boosted && <span className="flex items-center gap-1 rounded-xl bg-gold-soft px-3 py-1.5 text-gold"><Rocket size={16} />مضاعف XP فعّال ×2</span>}
          {summary.perfectGems > 0 && <span className="flex items-center gap-1 rounded-xl bg-info-soft px-3 py-1.5 text-info"><GemIcon size={16} />+{summary.perfectGems} لدرس بلا أخطاء</span>}
          {summary.playGems > 0 && <span className="flex items-center gap-1 rounded-xl bg-info-soft px-3 py-1.5 text-info"><GemIcon size={16} />+{summary.playGems} لأنك كمّلت {lessonsAr(s.today.lessons)} اليوم</span>}
          {summary.streakMilestoneGems > 0 && <span className="flex items-center gap-1 rounded-xl bg-gold-soft px-3 py-1.5 text-gold"><StreakIcon size={16} />+{gemsAr(summary.streakMilestoneGems)} لإنجاز الشعلة</span>}
          {summary.heartEarned && <span className="flex items-center gap-1 rounded-xl bg-danger-soft px-3 py-1.5 text-danger"><HeartIcon size={16} />كسبت قلبًا من التمرين</span>}
        </div>
        {subject && <WeakUnits subject={subject} exercises={exercises} mistakes={result.mistakes} />}
      </div>
    );
    secondary = <button className="btn3d secondary !text-muted sm:min-w-[150px]" onClick={onReview}>{subject ? "شوف الأجوبة" : "راجع الدرس"}</button>;
  } else if (screen === "review") {
    body = (<div className="w-full max-w-[600px]"><h1 className="mb-6 text-[26px] font-extrabold text-strong">{subject ? "الأجوبة الصحيحة" : "مراجعة الدرس"}</h1><LessonReview items={exercises} mistakes={result.mistakes} /></div>);
  } else if (screen === "streak") {
    const days = ["س", "ح", "ن", "ث", "ر", "خ", "ج"];
    const d = new Date(today + "T00:00:00Z"); const back = (d.getUTCDay() + 1) % 7;
    body = (
      <div className="flex flex-col items-center text-center">
        <motion.div initial={{ scale: 0, rotate: -20 }} animate={{ scale: [0, 1.25, 1], rotate: 0 }} transition={{ duration: 0.7, times: [0, 0.6, 1], ease: "easeOut" }}>
          <div className="anim-flicker"><StreakIcon size={140} /></div>
        </motion.div>
        <p className="mt-2 display text-[110px] !leading-none text-streak"><FlipNumber from={summary.streakBefore} to={summary.streakAfter} /></p>
        <p className="text-[24px] font-extrabold text-streak">{summary.streakAfter === 1 ? "يوم شعلة" : "أيام شعلة"}</p>
        <div className="card mt-8 w-full max-w-sm p-4">
          <div className="flex justify-between">
            {days.map((w, i) => {
              const day = new Date(d.getTime() + (i - back) * 86400000).toISOString().slice(0, 10);
              const on = s.activeDays.includes(day);
              return (<div key={i} className="flex flex-col items-center gap-1"><span className={`text-[13px] font-bold ${day === today ? "text-streak" : "text-muted"}`}>{w}</span>
                <span className="relative grid h-8 w-8 place-items-center rounded-full bg-locked">
                  {on && <motion.span className="absolute inset-0 grid place-items-center rounded-full bg-streak text-white" initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ delay: day === today ? 1 : 0.3 + i * 0.06, type: "spring", stiffness: 400, damping: 12 }}>✓</motion.span>}
                </span></div>);
            })}
          </div>
          <p className="mt-4 border-t-2 border-line pt-3 text-muted">تمرّن كل يوم حتى تكبر شعلتك. يوم بدون تمرين يرجعها للصفر!</p>
        </div>
      </div>
    );
  } else if (screen === "streakGoal") {
    const goals = [[7, "جيد"], [14, "قوي"], [30, "مذهل"], [50, "خارق"]] as const;
    body = (
      <div className="flex w-full max-w-md flex-col items-center">
        <div className="flex items-end gap-3"><Emblem pose="point" size={88} /><Bubble tail="end" className="mb-10 font-bold">اختر هدفًا لشعلتك والتزم بيه!</Bubble></div>
        <div role="radiogroup" className="mt-6 w-full space-y-3">
          {goals.map(([n, l]) => (
            <button key={n} role="radio" aria-checked={goal === n} data-state={goal === n ? "selected" : undefined} onClick={() => setGoal(n)} className="choice flex w-full items-center justify-between px-5 py-4">
              <span className="font-extrabold">شعلة {daysAr(n)}</span><span className="text-muted">{l}</span>
            </button>
          ))}
        </div>
      </div>
    );
    primary = "أقدر عليها!"; disabled = goal === null;
    onPrimary = () => { s.setProfile({ streakGoal: goal }); onNext(); };
  } else if (screen === "quests") {
    const qs = questList(s.profile.dailyGoal).filter((q) => summary.questsCompletedNow.includes(q.key));
    body = (
      <div className="w-full max-w-md text-center">
        <h1 className="text-[28px] font-extrabold text-gold-btn">أنجزت {qs.length === 1 ? "مهمة" : "مهام"} اليوم!</h1>
        <div className="mt-8 space-y-4">
          {qs.map((q) => (
            <div key={q.key} className="card flex items-center gap-4 p-4 text-start">
              <Zap size={34} className="text-gold-btn" fill="currentColor" />
              <div className="flex-1"><p className="mb-2 font-bold text-strong">{q.title}</p><div className="relative"><ProgressBar value={1} combo={5} /><span dir="ltr" className="absolute inset-0 grid place-items-center text-[12px] font-bold text-gold">{q.target} / {q.target}</span></div></div>
            </div>
          ))}
        </div>
      </div>
    );
  } else if (screen === "gems") {
    body = (
      <div className="flex flex-col items-center text-center">
        <motion.div className="grid h-40 w-40 place-items-center rounded-[32px] bg-gold-soft" initial={{ scale: 0.5 }} animate={{ scale: 1, rotate: [0, -8, 8, -6, 0] }} transition={{ duration: 0.8 }}>
          <motion.span animate={{ y: [0, -14, 0] }} transition={{ delay: 0.8, duration: 0.4 }}><Gift size={96} className="text-gold-btn" /></motion.span>
        </motion.div>
        <Confetti count={30} />
        <h1 className="mt-8 text-[26px] font-extrabold text-strong">حصلت على {gemsAr(summary.gemsEarned)}!</h1>
        <p className="mt-2 flex items-center gap-2 text-muted"><GemIcon size={20} />مكافأة إنجاز مهام اليوم.</p>
      </div>
    );
  } else if (screen === "leaderboard") {
    body = (
      <div className="flex flex-col items-center text-center">
        <motion.div initial={{ scale: 0, rotate: -30 }} animate={{ scale: 1, rotate: 0 }} transition={{ type: "spring", stiffness: 260, damping: 12 }}><Trophy size={130} className="text-gold-btn" /></motion.div>
        <Confetti count={40} />
        <h1 className="mt-6 text-[28px] font-extrabold text-strong">فتحت لوحة المتصدرين!</h1>
        <p className="mt-2 text-muted">نافس طلاب صفّك كل أسبوع واطلع للدوري الأعلى.</p>
      </div>
    );
  } else if (screen === "upsell") {
    body = (
      <div className="flex max-w-sm flex-col items-center text-center">
        <motion.div initial={{ scale: 0, rotate: -20 }} animate={{ scale: 1, rotate: 0 }} transition={{ type: "spring", stiffness: 260, damping: 12 }}
          className="grid h-32 w-32 place-items-center rounded-[34%] bg-[linear-gradient(160deg,#142a80,#1f3fb5)] text-[#ffd35c] shadow-[0_8px_0_#0e1f63]"><Crown size={70} /></motion.div>
        <h1 className="mt-6 text-[28px] text-strong">درس قوي، {accuracy}%</h1>
        <p className="mt-2 text-muted">المشتركين يفتحون كل الوحدات، ويرجعون على أخطائهم بتمرين خاص، وما توقفهم القلوب. شوفها إذا يعجبك، والمجاني يبقى إلك.</p>
        <button className="btn3d gold mt-8 w-full" onClick={() => { s.markUpsell(); router.push("/super"); }}>شوف شنو بيها</button>
        <button className="btn3d secondary mt-3 w-full !text-muted" onClick={() => { s.markUpsell(); onNext(); }}>لا، شكرًا</button>
      </div>
    );
    return <div className="grid min-h-dvh place-items-center p-6">{body}</div>;
  } else if (screen === "signup") {
    body = (
      <div className="flex max-w-sm flex-col items-center text-center">
        <Emblem pose="wave" size={120} />
        <h1 className="mt-6 text-[28px] font-extrabold text-strong">احفظ تقدّمك!</h1>
        <p className="mt-2 text-muted">سوِّ حسابًا مجانيًا حتى ما يضيع شيء من XP والشعلة.</p>
        <button className="btn3d info mt-8 w-full" onClick={() => { s.markSignupPromptSeen(); router.push("/signup"); }}>إنشاء حساب</button>
        <button className="btn3d secondary mt-3 w-full !text-muted" onClick={() => { s.markSignupPromptSeen(); onNext(); }}>لاحقًا</button>
      </div>
    );
    return <div className="grid min-h-dvh place-items-center p-6">{body}</div>;
  }

  return (
    <div className="flex min-h-dvh flex-col">
      <main className="flex flex-1 items-center justify-center px-4 py-10" key={screen}>{body}</main>
      <footer className="border-t-2 border-line">
        <div className="mx-auto flex min-h-[140px] max-w-[1000px] flex-col justify-center gap-3 px-4 py-6 sm:flex-row sm:items-center sm:justify-between sm:px-10">
          {secondary ?? <span />}
          <button autoFocus className={`btn3d ${screen === "streak" || screen === "leaderboard" ? "info" : ""} sm:min-w-[150px]`} disabled={disabled} onClick={onPrimary}>{primary}</button>
        </div>
      </footer>
    </div>
  );
}
