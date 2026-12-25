"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { X, Check, Flag, Languages, Sparkles, RotateCcw, Timer } from "lucide-react";
import { motion, LayoutGroup } from "framer-motion";
import { play } from "@/lib/sound";
import { MATCH_SLIPS, formatOf, questionText, sameAnswer, type Exercise } from "@/lib/engine";
import { track, type Answer } from "@/lib/behavior";
import { ReportAi } from "./report";
import { ask, isEnglish, translate, type AiState, type Translated } from "@/lib/ai";
import { BuildBoard, LearnCard, RecallCard, SayIt, SortBoard, SpotMistake, SwipeCard, TypeAnswer } from "./exercises";
import { useApp, REFILL_COST, hasSuper } from "@/lib/store";
import { FREE_FOR_ALL } from "@/lib/brand";

/** Subscribers and the 1-hour "unlimited hearts" boost never lose hearts. */
function infiniteHearts() { const st = useApp.getState(); return hasSuper(st.sub) || st.unlimitedUntil > Date.now(); }
import { useRouter } from "@/lib/nav";
import { Avatar, Bubble, Emblem, HeartIcon, Sentence, GemIcon } from "./ui";

export type PlayerResult = { correct: number; total: number; mistakes: Exercise[]; seconds: number; bestCombo: number; reviewed: Exercise[]; answers: Answer[] };

type Check = null | "correct" | "wrong";
type Queued = Exercise & { review?: boolean };

/** Formats that end by themselves (reveal, explain), without the check button. */
const SELF = new Set<Exercise["kind"]>(["recall", "say"]);

export function LessonPlayer({ exercises, onFinish, onQuit, hearts = true, timeLimit, maxMistakes, onFail, examMode = false, onHide }: {
  exercises: Exercise[]; onFinish: (r: PlayerResult) => void; onQuit: (answers: Answer[], seconds: number) => void; hearts?: boolean; timeLimit?: number;
  maxMistakes?: number; onFail?: () => void;
  /** real exam: no right/wrong until the end, wrong answers do not come back */
  examMode?: boolean;
  /** the student says a question from their own file is bad: it is removed for good */
  onHide?: (src: string) => void;
}) {
  const store = useApp();
  const [queue, setQueue] = useState<Queued[]>(exercises);
  const [idx, setIdx] = useState(0);
  const [sel, setSel] = useState<number | null>(null);
  const [placed, setPlaced] = useState<number[]>([]);
  const [typed, setTyped] = useState("");
  const answers = useRef<Answer[]>([]);
  const asked = useRef(0);
  const [check, setCheck] = useState<Check>(null);
  const [combo, setCombo] = useState(0);
  const [bestCombo, setBestCombo] = useState(0);
  const [correctFirst, setCorrectFirst] = useState(0);
  const [solved, setSolved] = useState(0);
  const [mistakes, setMistakes] = useState<Exercise[]>([]);
  const [quitAsk, setQuitAsk] = useState(false);
  const [outOfHearts, setOutOfHearts] = useState(false);
  const [explain, setExplain] = useState(false);
  const [hidden, setHidden] = useState<string | null>(null);
  const stage = useRef<HTMLElement>(null); const paced = useRef(false);
  const router = useRouter();
  const [start] = useState(() => Date.now());
  const [now, setNow] = useState(() => Date.now());
  const total = useMemo(() => exercises.filter((e) => e.kind !== "learn").length, [exercises]);
  const ex = queue[idx];
  useEffect(() => { asked.current = Date.now(); }, [idx]);

  useEffect(() => {
    if (!timeLimit) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [timeLimit]);
  const left = timeLimit ? Math.max(0, timeLimit - Math.floor((now - start) / 1000)) : null;

  const finish = useCallback((m: Exercise[], c: number, best: number) => {
    onFinish({ correct: c, total, mistakes: m, seconds: Math.round((Date.now() - start) / 1000), bestCombo: best, reviewed: exercises.filter((e) => e.kind !== "learn"), answers: answers.current });
  }, [onFinish, total, start, exercises]);

  useEffect(() => { if (left === 0) finish(examMode ? [...mistakes, ...queue.slice(idx)] : mistakes, correctFirst, bestCombo); /* time is up: unanswered counts as wrong */ }, [left]); // eslint-disable-line react-hooks/exhaustive-deps

  const canCheck = ex && !SELF.has(ex.kind) && (ex.kind === "learn" || (ex.kind === "word_bank" ? placed.length > 0 : ex.kind === "build" ? placed.length === ex.tiles.length : ex.kind === "type" ? typed.trim().length > 0 : sel !== null));

  const isRight = useCallback(() => {
    if (!ex) return false;
    if (ex.kind === "word_bank") return placed.map((i) => ex.tiles[i]).join(" ") === ex.answer.join(" ");
    if (ex.kind === "tap_word") return sel === ex.target;
    if (ex.kind === "build") return placed.map((i) => ex.tiles[i]).join(" ") === ex.answer.join(" ");
    if (ex.kind === "type") return sameAnswer(typed, ex.answer);
    if (ex.kind === "spot") return sel === ex.wrong;
    if (ex.kind === "match" || ex.kind === "sort") return sel !== null && sel <= MATCH_SLIPS; // sel = number of slips on the board
    return "answer" in ex && sel === ex.answer;
  }, [ex, placed, sel, typed]);

  /** a reading card is not a question: just move on */
  const pass = useCallback(() => {
    play("tap"); setSel(null); setPlaced([]); setTyped("");
    if (idx + 1 >= queue.length) finish(mistakes, correctFirst, bestCombo); else setIdx(idx + 1);
  }, [idx, queue.length, finish, mistakes, correctFirst, bestCombo]);

  const doCheck = useCallback((skip = false, forced?: boolean) => {
    if (!ex || check) return;
    if (ex.kind === "learn") { pass(); return; }
    const ok = forced ?? (!skip && isRight());
    if (!ex.review) answers.current.push({ f: formatOf(ex), ok, ms: Date.now() - asked.current });
    if (examMode) {
      const m = ok ? mistakes : [...mistakes, ex], c = correctFirst + (ok ? 1 : 0), run = ok ? combo + 1 : 0, best = Math.max(bestCombo, run);
      setMistakes(m); setCorrectFirst(c); setCombo(run); setBestCombo(best); setSolved((n) => n + 1);
      setSel(null); setPlaced([]); setTyped("");
      if (idx + 1 >= queue.length) finish(m, c, best); else setIdx(idx + 1);
      return;
    }
    setCheck(ok ? "correct" : "wrong");
    play(ok ? "correct" : "wrong");
    if (ok) {
      const c = combo + 1;
      setCombo(c); setBestCombo((b) => Math.max(b, c)); setSolved((n) => n + 1);
      if (!ex.review) setCorrectFirst((n) => n + 1);
    } else {
      setCombo(0);
      if (!ex.review) {
        setMistakes((m) => [...m, ex]);
        setQueue((q) => [...q, { ...ex, id: ex.id + "-r", review: true }]);
      } else {
        setQueue((q) => [...q, { ...ex, id: ex.id + "r" }]);
      }
      if (hearts && !infiniteHearts()) { store.loseHeart(); setTimeout(() => play("heartLost"), 180); }
    }
  }, [ex, check, isRight, combo, hearts, store, examMode, mistakes, correctFirst, bestCombo, idx, queue.length, finish, pass]);

  /** typed answers: another wording can be right too, and the student knows what they meant */
  const meantIt = () => {
    if (!ex) return;
    setQueue((q) => q.slice(0, -1)); setCheck("correct"); setSolved((n) => n + 1);
    if (!ex.review) { setMistakes((m) => m.slice(0, -1)); setCorrectFirst((n) => n + 1); const a = answers.current.at(-1); if (a) a.ok = true; }
    if (hearts && !infiniteHearts()) useApp.setState((s) => ({ hearts: Math.min(5, s.hearts + 1) }));
    play("correct");
  };

  const next = useCallback(() => {
    if (hearts && !infiniteHearts() && useApp.getState().hearts <= 0 && check === "wrong") { setOutOfHearts(true); return; }
    if (maxMistakes !== undefined && mistakes.length > maxMistakes) { onFail?.(); return; }
    const ni = idx + 1;
    // three misses in a row: bring a different kind of question next instead of more of the same
    const recent = answers.current.slice(-3);
    if (!paced.current && recent.length === 3 && recent.every((a) => !a.ok) && queue[ni] && formatOf(queue[ni]) === recent[2].f) {
      const other = queue.findIndex((e, k) => k > ni && !e.review && e.kind !== "learn" && formatOf(e) !== recent[2].f);
      if (other > 0) { paced.current = true; track("pace_change"); setQueue((q) => { const l = [...q]; l.splice(ni, 0, ...l.splice(other, 1)); return l; }); }
    }
    setSel(null); setPlaced([]); setTyped(""); setCheck(null); stage.current?.scrollTo({ top: 0 });
    if (ni >= queue.length) { finish(mistakes, correctFirst, bestCombo); return; }
    setIdx(ni);
  }, [hearts, check, idx, queue, finish, mistakes, correctFirst, bestCombo, maxMistakes, onFail]);

  // keyboard: 1-9 select, Enter check/continue, Escape quit
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (quitAsk || outOfHearts) return;
      const box = (e.target as HTMLElement)?.tagName;
      if (box === "TEXTAREA" || (box === "INPUT" && e.key !== "Enter")) return;
      if (e.key === "Enter") {
        if (!check && ex && SELF.has(ex.kind)) return; // these formats have their own buttons
        e.preventDefault();
        if (check) next(); else if (canCheck) doCheck();
        return;
      }
      if (e.key === "Escape") { setQuitAsk(true); return; }
      if (check || !ex) return;
      const letter = /^[a-e]$/i.test(e.key) && "options" in ex ? e.key.toLowerCase().charCodeAt(0) - 96 : 0;
      const n = letter || parseInt(e.key, 10);
      if (n >= 1 && n <= 9) {
        if (ex.kind === "word_bank" || ex.kind === "build") { const i = n - 1; if (i < ex.tiles.length && !placed.includes(i)) setPlaced((p) => [...p, i]); }
        else if (ex.kind === "tap_word") { if (n - 1 < ex.words.length) setSel(n - 1); }
        else if (ex.kind === "spot") { if (n - 1 <= ex.parts.length) setSel(n - 1); }
        else if ("options" in ex && n - 1 < ex.options.length) setSel(n - 1);
      }
      if (e.key === "Backspace" && (ex.kind === "word_bank" || ex.kind === "build")) setPlaced((p) => p.slice(0, -1));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [check, canCheck, doCheck, next, ex, placed, quitAsk, outOfHearts]);

  // the right answer must be visible next to the explanation, also on a small phone
  useEffect(() => { if (check) stage.current?.querySelector('[data-state="answer"], [data-state="correct"]')?.scrollIntoView({ block: "nearest", behavior: "smooth" }); }, [check]);
  // Arabic under English questions, for university students who switch it on
  const uni = store.profile.role === "university";
  const canTranslate = uni && !!ex && ex.kind === "concept" && isEnglish(ex.q);
  const arabic = useArabic(queue, idx, canTranslate && !!store.settings.translate);

  if (!ex) return null;
  const progress = Math.min(1, solved / total);

  return (
    <div data-own-top className="lesson flex h-dvh flex-col overflow-hidden">
      <header className="mx-auto flex w-full max-w-[1000px] shrink-0 items-center gap-3 px-3 pt-[max(12px,env(safe-area-inset-top))] sm:gap-4 sm:px-10 sm:pt-8">
        <button onClick={() => setQuitAsk(true)} aria-label="إنهاء الدرس" className="grid h-11 w-11 shrink-0 place-items-center rounded-xl text-muted hover:bg-surface"><X size={28} strokeWidth={3} /></button>
        <div className="h-3 flex-1 overflow-hidden rounded-full bg-locked" role="progressbar" aria-label="التقدّم بالدرس" aria-valuemin={0} aria-valuemax={total} aria-valuenow={solved}>
          <div className="h-full rounded-full bg-success-btn transition-[width] duration-300 ease-out" style={{ width: `${progress * 100}%` }} />
        </div>
        <span dir="ltr" className="shrink-0 text-[14px] font-extrabold tabular-nums text-muted">{Math.min(solved + (check === "correct" ? 0 : 1), total)} / {total}</span>
        {timeLimit ? (
          <span className="flex items-center gap-1 font-extrabold text-info"><Timer size={22} />{Math.floor((left ?? 0) / 60)}:{String((left ?? 0) % 60).padStart(2, "0")}</span>
        ) : maxMistakes !== undefined ? (
          <span className="flex items-center gap-1 text-[16px] font-extrabold text-accent" aria-label="الأخطاء المسموحة">{Array.from({ length: maxMistakes + 1 }).map((_, i) => <HeartIcon key={i} size={20} off={i < mistakes.length} />)}</span>
        ) : hearts && (hasSuper(store.sub) || store.unlimitedUntil > now) ? (
          <span className="flex items-center gap-1 font-extrabold text-heart" aria-label="قلوب غير محدودة"><HeartIcon size={26} /><span className="text-[28px] leading-none">∞</span></span>
        ) : hearts ? (
          <span className="flex items-center gap-1 text-[18px] font-extrabold text-heart" aria-label={`القلوب ${store.hearts}`}><HeartIcon size={26} />{store.hearts}</span>
        ) : null}
      </header>

      <main ref={stage} className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
        <div key={ex.id} className="q-in mx-auto flex min-h-full w-full max-w-[640px] flex-col justify-start px-4 py-5 sm:justify-center sm:py-8">
          {canTranslate && <TranslateSwitch state={arabic} />}
          <ExerciseView ar={arabic.data} typed={typed} setTyped={setTyped} judge={(ok) => doCheck(false, ok)} decide={(i) => { setSel(i); doCheck(false, "answer" in ex && i === ex.answer); }} ex={ex} sel={sel} setSel={(i) => { if (!check) { setSel(i); play("tap"); } }} placed={placed} setPlaced={(p) => { if (!check) { setPlaced(p); play("tap"); } }} check={check} />
        </div>
      </main>

      <footer className={`shrink-0 border-t-2 transition-colors duration-150 ${check === "correct" ? "border-success-line bg-success-soft" : check === "wrong" ? "border-danger-line bg-danger-soft" : "border-line bg-bg"}`}>
        <div className="mx-auto flex w-full max-w-[1000px] flex-col justify-center gap-3 px-4 pb-[max(14px,env(safe-area-inset-bottom))] pt-3.5 sm:min-h-[112px] sm:flex-row sm:items-center sm:justify-between sm:gap-8 sm:px-10 sm:py-5">
          {check ? (
            <>
              <div className="verdict min-h-0 flex-1" aria-live="assertive">
                <div className={`max-h-[28dvh] overflow-y-auto ${check === "correct" ? "text-success" : "text-danger"}`}>
                  <p className="flex items-center gap-2 text-[19px] font-extrabold">{check === "correct" ? <Check size={22} strokeWidth={3.5} /> : <X size={22} strokeWidth={3.5} />}{check === "correct" ? "إجابة صحيحة" : "إجابة خاطئة"}</p>
                  {check === "wrong" && !("tf" in ex && ex.tf) && ex.kind !== "concept" && <p dir="auto" className="mt-1 text-[16px] font-bold">{correctText(ex)}</p>}
                  {check === "wrong" && "tf" in ex && ex.tf && <p dir="auto" className="mt-1 text-[16px] font-bold">{correctText(ex)}</p>}
                  {(check === "wrong" || (uni && ex.kind === "concept")) && ["concept", "type", "recall", "spot"].includes(ex.kind) && !("tf" in ex && ex.tf) && ex.explain && !ex.explain.startsWith("الإجابة") && !arabic.data?.e && <p dir="auto" className="mt-1 text-[15px] leading-relaxed text-ink">{ex.explain}</p>}
                  {arabic.data?.e && <p dir="rtl" className="mt-1.5 text-[15px] leading-relaxed text-ink">{arabic.data.e}</p>}
                </div>
                <div className="mt-1.5 flex flex-wrap items-center gap-x-4 text-[14px] font-bold text-muted">
                  {check === "wrong" && <button onClick={() => setExplain(true)} className="min-h-9 text-info">اشرحلي غلطي</button>}
                  {check === "wrong" && ex.kind === "type" && typed.trim() && <button onClick={meantIt} className="min-h-9 text-info">جوابي بنفس المعنى</button>}
                  {onHide && ex.src && (hidden === ex.src
                    ? <span className="py-1.5">انحذف، وما راح يطلعلك مرة ثانية</span>
                    : <button onClick={() => { onHide(ex.src!); setHidden(ex.src!); }} className="flex min-h-9 items-center gap-1"><Flag size={14} />السؤال مو زين، احذفه</button>)}
                  {(ex.src || arabic.data) && <ReportAi text={`${questionText(ex)}\n${correctText(ex)}\n${arabic.data ? JSON.stringify(arabic.data) : ""}`} />}
                </div>
              </div>
              <button autoFocus className={`btn3d w-full shrink-0 sm:w-auto sm:min-w-[170px] ${check === "correct" ? "success" : "danger"}`} onClick={next}>تابع</button>
            </>
          ) : (
            <>
              {ex.kind === "learn" ? <><span /><button autoFocus className="btn3d w-full sm:w-auto sm:min-w-[190px]" onClick={pass}>فهمت</button></> : <div className="grid w-full grid-cols-[auto_1fr] gap-3 sm:flex sm:justify-between">
                <button className="btn3d secondary !text-muted sm:min-w-[150px]" onClick={() => doCheck(true)}>تخطٍّ</button>
                {!SELF.has(ex.kind) && !("swipe" in ex && ex.swipe) && <button className="btn3d sm:min-w-[150px]" disabled={!canCheck} onClick={() => doCheck()}>{examMode ? (idx + 1 >= queue.length ? "سلّم الامتحان" : "التالي") : "تحقّق"}</button>}
              </div>}
            </>
          )}
        </div>
      </footer>

      {explain && (
        <Modal onClose={() => setExplain(false)}>
          <p className="text-[20px] font-extrabold text-strong">الشرح</p>
          <AiExplain ex={ex} typed={typed} sel={sel} />
          <button autoFocus className="btn3d mt-6 w-full" onClick={() => setExplain(false)}>فهمت</button>
        </Modal>
      )}
      {quitAsk && (
        <Modal onClose={() => setQuitAsk(false)}>
          <Emblem pose="sad" size={88} className="mx-auto" />
          <p className="mt-4 text-[22px] font-extrabold text-strong">تطلع هسه؟</p>
          <p className="mt-1 text-muted">عادي. هذا الدرس يرجع من أوله لمن تكمله، والباقي كله محفوظ.</p>
          <button autoFocus className="btn3d info mt-6 w-full" onClick={() => setQuitAsk(false)}>أكمل الدرس</button>
          <button className="mt-3 w-full py-3 font-extrabold text-danger" onClick={() => onQuit(answers.current, Math.round((Date.now() - start) / 1000))}>إنهاء الدرس</button>
        </Modal>
      )}
      {outOfHearts && (
        <Modal onClose={() => {}}>
          <div className="flex justify-center gap-1">{Array.from({ length: 5 }).map((_, i) => (
            <motion.span key={i} initial={{ scale: 1.3, filter: "grayscale(0)" }} animate={{ scale: 1, filter: "grayscale(1)" }} transition={{ delay: 0.15 * i, duration: 0.3 }}><HeartIcon size={30} /></motion.span>
          ))}</div>
          <p className="mt-4 text-[22px] font-extrabold text-strong">خلصت قلوبك!</p>
          <p className="mt-1 text-muted">اشحن قلوبك بالجواهر أو ارجع بعد ما تتجدّد.</p>
          <button className="btn3d info mt-6 w-full" disabled={store.gems < REFILL_COST}
            onClick={() => { if (store.refillHearts()) { setOutOfHearts(false); next(); } }}>
            <HeartIcon size={20} />ملء القلوب · <GemIcon size={18} />{REFILL_COST}
          </button>
          {!FREE_FOR_ALL && <button className="btn3d gold mt-3 w-full" onClick={() => router.push("/super")}>قلوب غير محدودة مع Super</button>}
          <button className="mt-3 w-full py-3 font-extrabold text-muted" onClick={() => onQuit(answers.current, Math.round((Date.now() - start) / 1000))}>ليس الآن</button>
        </Modal>
      )}
    </div>
  );
}

type Arabic = { data: Translated | null; state: AiState | "loading" | "idle" };
/** Arabic for the question on screen. The next ones are asked for in the same request, so they appear at once. */
function useArabic(queue: Queued[], idx: number, on: boolean): Arabic {
  const [got, setGot] = useState<{ id: string; data: Translated | null; state: AiState } | null>(null);
  const ex = queue[idx];
  useEffect(() => {
    if (!on || !ex) return;
    let live = true;
    const list = queue.slice(idx).flatMap((e) => (e.kind === "concept" && !e.tf && isEnglish(e.q) ? [{ q: e.q, o: e.options, e: e.explain?.startsWith("الإجابة") ? "" : e.explain }] : []));
    if (ex.kind !== "concept") return;
    const first = { q: ex.q, o: ex.options, e: ex.explain?.startsWith("الإجابة") ? "" : ex.explain };
    void translate([first, ...list.filter((x) => x.q !== ex.q)]).then((r) => { if (live) setGot({ id: ex.id, ...r }); });
    return () => { live = false; };
  }, [on, ex, idx]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!on || !ex) return { data: null, state: "idle" };
  return got?.id === ex.id ? { data: got.data, state: got.state } : { data: null, state: "loading" };
}
function TranslateSwitch({ state }: { state: Arabic }) {
  const on = useApp((s) => !!s.settings.translate); const set = useApp((s) => s.setSettings);
  return (
    <div className="mb-3 flex items-center gap-3">
      <button aria-pressed={on} onClick={() => { set({ translate: !on }); if (!on) track("translate_on"); }} className={`flex min-h-10 items-center gap-2 rounded-xl border-2 px-3 text-[14px] font-extrabold ${on ? "border-info-line bg-info-soft text-info" : "border-line text-muted"}`}><Languages size={18} />{on ? "الترجمة شغّالة" : "ترجم للعربي"}</button>
      {on && !state.data && <span role="status" className="text-[14px] text-muted">{state.state === "loading" ? "نترجم…" : state.state === "declined" ? "شغّل الذكاء الاصطناعي من «ملفي» حتى نترجم." : state.state === "limit" ? "خلصت حصة الترجمة اليوم، ترجع باچر." : "ما وصلت الترجمة. تأكد من النت."}</span>}
    </div>
  );
}

/** «اشرح إجابتي»: the AI explains this very mistake; the written explanation is shown when it cannot answer. */
function AiExplain({ ex, typed, sel }: { ex: Exercise; typed: string; sel: number | null }) {
  const [out, setOut] = useState<{ why: string; remember: string } | "rules" | null>(null);
  useEffect(() => {
    let on = true;
    const mine = ex.kind === "type" ? typed : sel !== null && "options" in ex ? ex.options[sel] : sel !== null && ex.kind === "spot" ? ex.parts[sel] ?? "العبارة صحيحة" : "";
    void ask("explain", { text: `السؤال: ${questionText(ex)}\nالجواب الصحيح: ${correctText(ex)}\n${ex.explain ? `معلومة: ${ex.explain}\n` : ""}جواب الطالب: ${mine || "ما عرف"}`.slice(0, 1500) }).then(({ data }) => { if (on) setOut(data ?? "rules"); });
    return () => { on = false; };
  }, [ex, typed, sel]);
  if (!out) return <p className="mt-4 animate-pulse text-[17px] text-muted">نشوف وين صار الالتباس…</p>;
  return (
    <div className="mt-3 text-start text-[17px] leading-loose text-ink">
      <p>{out === "rules" ? explainText(ex) : out.why}</p>
      {out !== "rules" && out.remember && <p className="mt-3 rounded-xl bg-gold-soft px-3 py-2 font-bold text-gold">{out.remember}</p>}
      {out !== "rules" && <ReportAi text={`${questionText(ex)}\n${out.why}\n${out.remember}`} />}
    </div>
  );
}
function explainText(ex: Exercise) {
  const right = correctText(ex);
  if (!("words" in ex) && ex.kind !== "concept" && ex.kind !== "match") return `الإجابة الصحيحة: ${right}. ${ex.explain && !ex.explain.startsWith("الإجابة") ? ex.explain : ""}`;
  if (ex.kind === "concept") return `الإجابة الصحيحة هي «${right}». ${ex.explain && !ex.explain.startsWith("الإجابة") ? ex.explain : "راجع ملخص الوحدة بالدليل حتى تثبت المعلومة."}`;
  if (ex.kind === "match") return `الأزواج الصحيحة: ${right}.`;
  const w = ex.words[ex.target];
  return `الكلمة «${w}» في جملة «${ex.words.join(" ")}» إعرابها: ${ex.explain}. انتبه لموقعها بالجملة وللعامل اللي قبلها، لأنه هو اللي يحدد علامتها.`;
}

function correctText(ex: Exercise) {
  switch (ex.kind) {
    case "word_bank": return ex.answer.join(" ");
    case "match": return ex.pairs.map((p) => `${p.q} ← ${p.a}`).join("، ");
    case "concept": return ex.tf ? (ex.answer === 0 ? "العبارة صحيحة." : `العبارة خطأ. ${ex.explain ?? ""}`) : ex.options[ex.answer];
    case "learn": return ex.text;
    case "type": case "recall": return ex.answer;
    case "say": return ex.model;
    case "build": return ex.answer.join(" ");
    case "sort": return ex.bins.map((b, i) => `${b}: ${ex.items.filter((x) => x.bin === i).map((x) => x.t.split(" ⟵ ")[0]).join("، ")}`).join(" · ");
    case "spot": return ex.wrong === ex.parts.length ? "العبارة صحيحة، ما بيها غلط." : `الغلط «${ex.parts[ex.wrong]}»، والصحيح «${ex.fix}».`;
    case "tap_word": return `${ex.words[ex.target]} — ${ex.explain}`;
    default: return ex.options[ex.answer];
  }
}

export function Modal({ children, onClose }: { children: React.ReactNode; onClose: () => void }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [onClose]);
  return (
    <div role="dialog" aria-modal className="fixed inset-0 z-50 grid place-items-center bg-black/50 p-4" onClick={onClose}>
      <motion.div className="w-full max-w-sm rounded-3xl bg-bg p-6 text-center" initial={{ scale: 0.85, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ type: "spring", stiffness: 380, damping: 22 }} onClick={(e) => e.stopPropagation()}>{children}</motion.div>
    </div>
  );
}

function Label({ ex }: { ex: Exercise & { review?: boolean } }) {
  if (ex.review) return <p className="mb-2 flex items-center gap-2 text-[15px] font-extrabold text-gold"><RotateCcw size={18} />خطأ سابق</p>;
  if (ex.isNew) return <p className="mb-2 flex items-center gap-2 text-[15px] font-extrabold text-accent"><Sparkles size={18} />معلومة جديدة</p>;
  return null;
}

function ExerciseView({ ar, ex, sel, setSel, placed, setPlaced, check, typed, setTyped, judge, decide }: {
  ar: Translated | null; typed: string; setTyped: (t: string) => void; judge: (ok: boolean) => void; decide: (i: number) => void;
  ex: Queued; sel: number | null; setSel: (i: number) => void; placed: number[]; setPlaced: (p: number[]) => void; check: Check;
}) {
  const state = (i: number, answer: number) => {
    if (check && i === sel) return check === "correct" ? "correct" : "wrong";
    if (check === "wrong" && i === answer) return "answer"; // point at the right one
    if (check) return "dim";
    return sel === i ? "selected" : undefined;
  };

  if (ex.kind === "pick_irab" && ex.style === "dialog") {
    return (
      <div>
        <Label ex={ex} />
        <h1 className="text-[28px] font-extrabold text-strong">أكمل الحوار</h1>
        <div className="mt-6 flex items-center gap-3">
          <Emblem pose="think" size={64} />
          <Bubble tail="start" className="naskh text-[20px]">ما إعراب «<span className="text-accent">{ex.words[ex.target]}</span>» في: {ex.words.join(" ")}؟</Bubble>
        </div>
        <div className="mt-4 flex items-center justify-end gap-3">
          <Bubble tail="end" className="min-w-[110px] text-muted">{sel !== null ? <span className="text-strong">{ex.options[sel]}</span> : "＿＿＿＿"}</Bubble>
          <Avatar size={56} />
        </div>
        <Options options={ex.options} state={(i) => state(i, ex.answer)} onPick={setSel} />
      </div>
    );
  }
  if (ex.kind === "pick_irab") {
    return (
      <div>
        <Label ex={ex} />
        <h1 className="text-[28px] font-extrabold text-strong">ما إعراب الكلمة الملوّنة؟</h1>
        <div className="mt-6 flex items-end gap-3">
          <Bubble tail="bottom" className="w-full text-center"><Sentence words={ex.words} target={ex.target} /></Bubble>
        </div>
        <Options options={ex.options} state={(i) => state(i, ex.answer)} onPick={setSel} />
      </div>
    );
  }
  if (ex.kind === "learn") return <LearnCard ex={ex} />;
  if (ex.kind === "type") return <><Label ex={ex} /><TypeAnswer ex={ex} value={typed} set={(t) => { if (!check) setTyped(t); }} mark={check} /></>;
  if (ex.kind === "build") return <><Label ex={ex} /><BuildBoard ex={ex} placed={placed} setPlaced={setPlaced} mark={check} /></>;
  if (ex.kind === "sort") return <><Label ex={ex} /><SortBoard key={ex.id} ex={ex} done={setSel} /></>;
  if (ex.kind === "spot") return <><Label ex={ex} /><SpotMistake ex={ex} sel={sel} setSel={setSel} mark={check} /></>;
  if (ex.kind === "recall") return <><Label ex={ex} /><RecallCard key={ex.id} ex={ex} mark={check} judge={judge} /></>;
  if (ex.kind === "say") return <><Label ex={ex} /><SayIt key={ex.id} ex={ex} mark={check} judge={judge} /></>;
  if (ex.kind === "concept" && ex.swipe) return <><Label ex={ex} /><SwipeCard key={ex.id} ex={ex} sel={sel} mark={check} decide={decide} /></>;
  if (ex.kind === "match") return <MatchBoard key={ex.id} ex={ex} done={setSel} />;
  if (ex.kind === "concept" && ex.tf) {
    return (
      <div>
        <Label ex={ex} />
        <h1 className="text-[26px] text-strong">صح أم خطأ؟</h1>
        <p dir="auto" className={`mt-5 rounded-2xl bg-surface px-5 py-7 text-center font-bold leading-relaxed text-strong ${ex.q.length > 110 ? "text-[18px]" : "text-[22px]"}`}>{ex.q}</p>
        <div role="radiogroup" className="mt-6 grid grid-cols-2 gap-3">
          {ex.options.map((o, i) => (
            <button key={i} role="radio" aria-checked={sel === i} data-state={state(i, ex.answer)} onClick={() => setSel(i)} style={{ "--d": `${i * 60}ms` } as React.CSSProperties} className="choice settle flex flex-col items-center gap-2 py-6">
              {i === 0 ? <Check size={44} strokeWidth={3.5} className="text-success-btn" /> : <X size={44} strokeWidth={3.5} className="text-danger-btn" />}
              <span className="text-[20px] font-extrabold">{o}</span>
            </button>
          ))}
        </div>
      </div>
    );
  }
  if (ex.kind === "concept") {
    const en = isEnglish(ex.q);
    const grid = !ar && !en && ex.options.every((o) => o.length <= 14) && ex.options.length >= 3 && ex.options.length <= 4;
    return (
      <div>
        <Label ex={ex} />
        <h1 dir={en ? "ltr" : "auto"} className={`q leading-relaxed text-strong ${en ? "text-left font-bold" : "font-extrabold"} ${ex.q.length > 150 ? "text-[18px] sm:text-[19px]" : ex.q.length > 80 ? "text-[19px] sm:text-[21px]" : "text-[22px] sm:text-[25px]"}`}>{ex.q}</h1>
        {ar && <p dir="rtl" className="mt-2 text-[17px] leading-relaxed text-info">{ar.q}</p>}
        {grid ? (
          <div role="radiogroup" className={`mt-6 grid gap-3 ${ex.options.length === 4 ? "grid-cols-2" : "grid-cols-3"}`}>
            {ex.options.map((o, i) => (
              <button key={i} role="radio" aria-checked={sel === i} data-state={state(i, ex.answer)} onClick={() => setSel(i)} className="choice flex min-h-[84px] flex-col items-center justify-center gap-3 p-4">
                <span dir="auto" className="naskh text-[24px] font-bold">{o}</span>
                <span className="keyhint">{i + 1}</span>
              </button>
            ))}
          </div>
        ) : <Options options={ex.options} ar={ar?.o} en={en} state={(i) => state(i, ex.answer)} onPick={setSel} />}
      </div>
    );
  }
  if (ex.kind === "haraka") {
    const words = ex.words.map((w, i) => (i === ex.target ? "؟" : w));
    return (
      <div>
        <Label ex={ex} />
        <h1 className="text-[28px] font-extrabold text-strong">اختر الضبط الصحيح للكلمة</h1>
        <Sentence words={words} target={ex.target} mark="pill" className="mt-6" />
        <div role="radiogroup" className="mt-6 grid grid-cols-3 gap-3">
          {ex.options.map((o, i) => (
            <button key={i} role="radio" aria-checked={sel === i} data-state={state(i, ex.answer)} onClick={() => setSel(i)} className="choice flex flex-col items-center gap-5 p-5">
              <span className="naskh text-[34px] font-bold">{o}</span>
              <span className="keyhint">{i + 1}</span>
            </button>
          ))}
        </div>
      </div>
    );
  }
  if (ex.kind === "tap_word") {
    return (
      <div>
        <Label ex={ex} />
        <h1 className="text-[28px] font-extrabold text-strong">اضغط على الكلمة المطلوبة</h1>
        <p className="mt-2 text-[18px] text-muted">الكلمة التي إعرابها: <b className="text-strong">{ex.role}</b></p>
        <div role="radiogroup" className="mt-10 flex flex-wrap justify-center gap-3">
          {ex.words.map((w, i) => (
            <button key={i} role="radio" aria-checked={sel === i} data-state={check && i === sel ? (check === "correct" ? "correct" : "wrong") : sel === i ? "selected" : undefined}
              onClick={() => setSel(i)} className="choice naskh px-5 py-3 text-[28px] font-bold">{w}</button>
          ))}
        </div>
      </div>
    );
  }
  if (ex.kind !== "word_bank") return null;
  return (
    <div>
      <Label ex={ex} />
      <h1 className="text-[28px] font-extrabold text-strong">أعرب الكلمة الملوّنة</h1>
      <div className="mt-6 flex items-end gap-3">
        <Bubble tail="bottom" className="w-full text-center"><Sentence words={ex.words} target={ex.target} /></Bubble>
      </div>
      <LayoutGroup id={ex.id}>
        <div className="mt-4 flex min-h-[120px] flex-wrap content-start gap-2 border-y-2 border-line py-3 [background:repeating-linear-gradient(transparent,transparent_58px,var(--border)_58px,var(--border)_60px)]">
          {placed.map((ti, k) => (
            <motion.button layoutId={`tile-${ti}`} transition={{ type: "spring", stiffness: 520, damping: 34 }} key={ti} className="tile" onClick={() => setPlaced(placed.filter((_, j) => j !== k))}>{ex.tiles[ti]}</motion.button>
          ))}
        </div>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          {ex.tiles.map((t, i) => (
            <span key={i} className="relative">
              <span aria-hidden className="tile ghost pointer-events-none block">{t}</span>
              {!placed.includes(i) && (
                <motion.button layoutId={`tile-${i}`} transition={{ type: "spring", stiffness: 520, damping: 34 }} className="tile absolute inset-0" onClick={() => setPlaced([...placed, i])} aria-label={t}>{t}</motion.button>
              )}
            </span>
          ))}
        </div>
      </LayoutGroup>
    </div>
  );
}

/** Matching: pick a question, then its answer. Pairs lock when right; `done` gets the number of slips. */
function MatchBoard({ ex, done }: { ex: Extract<Exercise, { kind: "match" }>; done: (slips: number) => void }) {
  const [pick, setPick] = useState<{ side: "q" | "a"; i: number } | null>(null);
  const [locked, setLocked] = useState<number[]>([]);
  const [bad, setBad] = useState<string[]>([]);
  const slips = useRef(0);
  const tap = (side: "q" | "a", i: number) => {
    if (locked.includes(i) || bad.length) return;
    if (!pick || pick.side === side) { setPick({ side, i }); play("tap"); return; }
    setPick(null);
    if (pick.i === i) {
      const l = [...locked, i]; setLocked(l); play("correct");
      if (l.length === ex.pairs.length) done(slips.current);
    } else {
      slips.current += 1; play("wrong");
      setBad([`${pick.side}${pick.i}`, `${side}${i}`]); setTimeout(() => setBad([]), 450);
    }
  };
  const st = (side: "q" | "a", i: number) => locked.includes(i) ? "correct" : bad.includes(`${side}${i}`) ? "wrong" : pick?.side === side && pick.i === i ? "selected" : undefined;
  const card = (side: "q" | "a", i: number, text: string, k: number) => (
    <button key={side + i} data-state={st(side, i)} aria-disabled={locked.includes(i)} aria-pressed={pick?.side === side && pick.i === i} onClick={() => tap(side, i)} style={{ "--d": `${k * 50}ms` } as React.CSSProperties}
      className={`choice settle min-h-[76px] w-full px-3 py-3 text-center text-[16px] font-bold leading-snug transition-opacity ${text.length > 40 ? "!text-[14px]" : ""} ${locked.includes(i) ? "opacity-55" : ""}`}><span dir="auto">{text}</span></button>
  );
  return (
    <div>
      <h1 className="text-[28px] text-strong">وصّل كل سؤال بجوابه</h1>
      <p className="mt-1 text-muted">اضغط على السؤال وبعده على جوابه. مسموح لك بغلطة وحدة.</p>
      <div className="mt-6 grid grid-cols-[1.25fr_1fr] gap-3">
        <div className="flex flex-col gap-3">{ex.pairs.map((p, i) => card("q", i, p.q, i))}</div>
        <div className="flex flex-col gap-3">{ex.order.map((i, k) => card("a", i, ex.pairs[i].a, k + 1))}</div>
      </div>
    </div>
  );
}

const LETTERS = { en: "ABCDEF", ar: ["أ", "ب", "ج", "د", "هـ", "و"] };
/** Exam-style options: a letter that turns into ✓ or ✗ when the answer is checked. */
function Options({ options, ar, en, state, onPick }: { options: string[]; ar?: string[]; en?: boolean; state: (i: number) => string | undefined; onPick: (i: number) => void }) {
  return (
    <div role="radiogroup" dir={en ? "ltr" : "rtl"} className="mt-5 flex flex-col gap-2.5">
      {options.map((o, i) => { const st = state(i); return (
        <button key={i} role="radio" aria-checked={st === "selected"} data-state={st} onClick={() => onPick(i)} className="choice flex w-full items-center gap-3 px-3 py-3 text-[17px] font-medium leading-snug sm:px-4">
          <span className="opt-mark">{st === "correct" || st === "answer" ? <Tick /> : st === "wrong" ? <Cross /> : en ? LETTERS.en[i] : LETTERS.ar[i]}</span>
          <span className="min-w-0 flex-1 text-start"><span dir="auto" className="block break-words">{o}</span>{ar && <span dir="rtl" className="mt-0.5 block text-right text-[15px] text-info">{ar[i].replace(/\s*\([\x20-\x7e]+\)$/, "") || ar[i]}</span>}</span>
        </button>
      ); })}
    </div>
  );
}
const Tick = () => <svg aria-hidden width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round"><path className="draw" pathLength={1} d="M3.5 9.5 L7.5 13.5 L14.5 5" /></svg>;
const Cross = () => <svg aria-hidden width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round"><path className="draw" pathLength={1} d="M4.5 4.5 L13.5 13.5" /><path className="draw" style={{ animationDelay: "90ms" }} pathLength={1} d="M13.5 4.5 L4.5 13.5" /></svg>;

/** "review the lesson" list */
export function LessonReview({ items, mistakes }: { items: Exercise[]; mistakes: Exercise[] }) {
  const wrong = useMemo(() => new Set(mistakes.map((m) => m.id)), [mistakes]);
  return (
    <ul className="space-y-3">
      {items.map((e) => (
        <li key={e.id} className={`card border-b-4 p-4 ${wrong.has(e.id) ? "border-[var(--danger-line)]" : "border-[var(--success-line)]"}`}>
          <p dir="auto" className="naskh text-[20px] text-strong">{questionText(e)}</p>
          <p className="mt-1 text-[15px] text-muted">{"words" in e ? `«${e.words[e.target]}»: ${e.explain}` : correctText(e)}</p>
        </li>
      ))}
    </ul>
  );
}
