"use client";
// Level test. School: the student picks subjects of their own stage and branch; university: the AI writes questions for their major.
// The next question depends on the last answer (lib/placement.ts), so a strong and a weak student never see the same test.
import { useRouter } from "@/lib/nav";
import { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Check, X } from "lucide-react";
import { ask, type AiState } from "@/lib/ai";
import { countAr } from "@/lib/ar";
import { signalsText, syncSignals, track } from "@/lib/behavior";
import { nextLesson } from "@/lib/coach";
import { asChoice } from "@/lib/engine";
import { answer, band, majorLadder, measurable, pick, result, schoolLadder, settled, startTrack, type Result, type Rung, type Track } from "@/lib/placement";
import { play } from "@/lib/sound";
import { baghdadDay, dayDiff, useApp, useHydrated } from "@/lib/store";
import { metaOf, type SubjectId } from "@/lib/subjects";
import { Rosette } from "@/components/glaze";
import { Splash } from "@/components/shell";

const PER_SUBJECT = 7, UNI_MAX = 10, MOST = 4;
const clock = () => Date.now();
type Live = { tracks: Track[]; at: number; rung: Rung };

export default function PlacementPage() {
  const hydrated = useHydrated(); const s = useApp(); const router = useRouter();
  const uni = s.profile.role === "university";
  const list = useMemo(() => (hydrated && !uni && s.profile.stage ? measurable(s.profile.stage, s.profile.branch) : []), [hydrated, uni, s.profile.stage, s.profile.branch]);
  const [chosen, setChosen] = useState<SubjectId[] | null>(null);
  const [course, setCourse] = useState("");
  const [busy, setBusy] = useState(false);
  const [why, setWhy] = useState<AiState | null>(null);
  const [live, setLive] = useState<Live | null>(null);
  const [done, setDone] = useState<Result[] | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const asked = useRef(0);
  useEffect(() => { asked.current = Date.now(); }, [live]);
  useEffect(() => { if (hydrated && !s.onboarded) router.replace("/welcome"); }, [hydrated, s.onboarded, router]);

  if (!hydrated || !s.onboarded) return <Splash />;
  const home = uni ? "/uni" : "/learn";
  const picked = chosen ?? list.slice(0, 2).map((x) => x.id);
  const said = Number(s.profile.level || 1);

  const open = (tracks: Track[], from: number): boolean => {
    for (let i = from; i < tracks.length; i++) { const rung = pick(tracks[i]); if (rung) { setLive({ tracks, at: i, rung }); return true; } }
    return false;
  };
  const start = async () => {
    track("place_start", { n: uni ? 1 : picked.length });
    if (!uni) { open(picked.map((id) => startTrack(id, metaOf(id).title, schoolLadder(s.profile.stage!, s.profile.branch, id), said)), 0); return; }
    setBusy(true); setWhy(null);
    const { data, state } = await ask("placement", { text: `Major: ${s.profile.major}\nCourse: ${course.trim() || "the basics every student of this major needs"}` });
    setBusy(false);
    if (data) open([startTrack("major", course.trim() || s.profile.major, majorLadder(data.questions), said)], 0); else setWhy(state);
  };

  const finish = (tracks: Track[]) => {
    const results = tracks.filter((t) => t.asked.length > 0).map(result);
    if (!results.length) { router.push(home); return; }
    useApp.setState({ placement: { at: clock(), results }, calmDay: baghdadDay() });
    if (!uni) s.setProfile({ subject: results[0].subject as SubjectId });
    track("place_done", { n: results.length, asked: results.reduce((a, r) => a + r.asked, 0) });
    syncSignals(); setLive(null); setDone(results); play("complete");
    if (s.settings?.personal !== false) void ask("coach", { text: signalsText() }).then(({ data }) => {
      if (!data) return;
      setNote(data.note);
      useApp.setState((st) => ({ signals: { ...st.signals, note: { text: data.note, tip: data.tip, minutes: data.minutes, more: data.more, less: data.less, at: clock(), n: st.signals.sessions } } }));
    });
  };
  const reply = (option: number | null) => {
    if (!live) return;
    const q = asChoice(live.rung.ex)!;
    const next = answer(live.tracks[live.at], live.rung, option === q.answer, clock() - asked.current, option === null);
    const tracks = live.tracks.map((t, i) => (i === live.at ? next : t));
    play("tap");
    if (!open(tracks, settled(next, uni ? UNI_MAX : PER_SUBJECT) ? live.at + 1 : live.at)) finish(tracks);
  };

  if (done) return <Results results={done} note={note} uni={uni} onGo={() => { const n = nextLesson(useApp.getState()); router.push(!uni && n ? `${n.href}?calm=1` : home); }} onPick={(r) => s.setProfile({ subject: r.subject as SubjectId })} />;

  if (live) {
    const t = live.tracks[live.at], q = asChoice(live.rung.ex)!, max = uni ? UNI_MAX : PER_SUBJECT;
    return (
      <div className="mx-auto flex min-h-dvh max-w-[640px] flex-col px-4 pb-[max(20px,env(safe-area-inset-bottom))] pt-6">
        <header className="flex items-center gap-4">
          <button onClick={() => finish(live.tracks)} aria-label="إنهاء الاختبار" className="text-locked-lip hover:text-muted"><X size={28} strokeWidth={3} /></button>
          <div className="flex flex-1 gap-2" role="img" aria-label={`${t.title}، السؤال ${t.asked.length + 1}`}>
            {live.tracks.map((x, i) => (
              <span key={x.subject} className="h-3 flex-1 overflow-hidden rounded-full bg-locked"><span className="block h-full rounded-full bg-info-btn transition-[width] duration-500" style={{ width: i < live.at ? "100%" : i > live.at ? "0%" : `${Math.max(6, (t.asked.length / max) * 100)}%` }} /></span>
            ))}
          </div>
        </header>
        <AnimatePresence mode="wait">
          <motion.main key={live.rung.ex.id} initial={{ x: -40, opacity: 0 }} animate={{ x: 0, opacity: 1 }} exit={{ x: 40, opacity: 0 }} transition={{ duration: 0.2 }} className="flex flex-1 flex-col justify-center py-8">
            <p className="font-extrabold text-info">{t.title}</p>
            {q.hint && <p className="naskh mt-2 text-[26px] leading-[2] text-strong">{q.hint}</p>}
            <h1 dir="auto" className={`q mt-1 font-extrabold leading-snug text-strong ${q.q.length > 120 ? "text-[20px]" : "text-[24px]"}`}>{q.q}</h1>
            <div className="mt-6 grid gap-3">
              {q.options.map((o, i) => <button key={i} dir="auto" onClick={() => reply(i)} style={{ "--d": `${i * 50}ms` } as React.CSSProperties} className="choice settle px-5 py-4 text-[18px] font-bold">{o}</button>)}
            </div>
          </motion.main>
        </AnimatePresence>
        <button onClick={() => reply(null)} className="btn3d secondary w-full !text-muted">ما أعرف، كمّل</button>
      </div>
    );
  }

  const last = s.placement?.at; const soon = last ? 14 - dayDiff(baghdadDay(last), baghdadDay()) : 0;
  return (
    <div className="mx-auto flex min-h-dvh max-w-[560px] flex-col justify-center px-5 py-10 text-center">
      <Rosette size={110} bloom petals={Array.from({ length: 8 }, (_, i) => (i % 2 ? "var(--info-btn)" : "var(--accent)"))} className="mx-auto" />
      <h1 className="mt-6 text-[32px] text-strong">خلّينا نعرف منين تبدأ</h1>
      {soon > 0 ? (
        <><p className="mt-2 text-muted">سويت الاختبار قريب. تقدر تعيده بعد {countAr(soon, ["يوم", "يومين", "أيام", "يوم"])}، حتى يبين الفرق.</p><button className="btn3d mt-8 w-full" onClick={() => router.push(home)}>رجوع</button></>
      ) : (
        <>
          {uni ? (
            <>
              <p className="mt-2 leading-relaxed text-muted">الذكاء الاصطناعي يكتب أسئلة على {s.profile.major}. اكتب مادة معينة، أو خلّيها فارغة للأساسيات.</p>
              <input value={course} onChange={(e) => setCourse(e.target.value)} maxLength={80} dir="auto" aria-label="المادة" placeholder="مثلًا: تشريح، دوائر كهربائية" className="mt-6 w-full rounded-2xl border-2 border-line bg-surface px-5 py-4 text-center text-[18px] font-bold outline-none focus:border-accent" />
              {why && <p role="alert" className="mt-4 rounded-2xl bg-gold-soft p-4 font-bold text-gold">{why === "limit" ? "وصلت لحد الاختبارات اليوم." : "ما قدرنا نجهز الاختبار هسه."} ماكو مشكلة: نعرف مستواك من جواباتك على محاضراتك.</p>}
            </>
          ) : (
            <>
              <p className="mt-2 leading-relaxed text-muted">اختار المواد اللي تهمك، لحد {MOST}. كل مادة 4 إلى {PER_SUBJECT} أسئلة، وتتغيّر حسب جوابك.</p>
              <div className="mt-6 flex flex-wrap justify-center gap-2">
                {list.map((x) => { const on = picked.includes(x.id); return (
                  <button key={x.id} aria-pressed={on} onClick={() => setChosen(on ? picked.filter((y) => y !== x.id) : picked.length < MOST ? [...picked, x.id] : picked)} data-state={on ? "selected" : undefined} className="choice flex items-center gap-2 px-4 py-2.5 font-extrabold">{on && <Check size={18} strokeWidth={3.5} />}{x.title}</button>
                ); })}
              </div>
              {!list.length && <p className="mt-4 font-bold text-muted">ماكو أسئلة كافية لموادك بعد، نبدأ من أول درس.</p>}
            </>
          )}
          <button className="btn3d mt-8 w-full !min-h-[56px]" disabled={busy || (!uni && !picked.length)} onClick={() => void start()}>{busy ? "نكتب أسئلتك…" : why ? "حاول مرة ثانية" : "ابدأ"}</button>
          <button className="mt-3 py-3 font-bold text-muted" onClick={() => router.push(home)}>مو هسه</button>
        </>
      )}
    </div>
  );
}

function Results({ results, note, uni, onGo, onPick }: { results: Result[]; note: string | null; uni: boolean; onGo: () => void; onPick: (r: Result) => void }) {
  const [first, setFirst] = useState(results[0].subject);
  return (
    <div className="mx-auto flex min-h-dvh max-w-[600px] flex-col justify-center px-4 py-10">
      <h1 className="text-center text-[34px] text-strong">هذا مكانك اليوم</h1>
      <p className="mt-1 text-center text-muted">تقدير من جواباتك، ويتعدّل كل ما تدرس.</p>
      <div className="mt-7 space-y-3" role={uni ? undefined : "radiogroup"}>
        {results.map((r, i) => (
          <motion.button key={r.subject} role={uni ? undefined : "radio"} aria-checked={uni ? undefined : first === r.subject} disabled={uni} onClick={() => { setFirst(r.subject); onPick(r); }} data-state={!uni && results.length > 1 && first === r.subject ? "selected" : undefined}
            initial={{ opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.15 + i * 0.15 }} className="choice block w-full p-4">
            <span className="flex items-baseline justify-between gap-3"><b className="text-[19px] text-strong">{r.title}</b><span className="font-extrabold text-info">{band(r.level)}</span></span>
            <span className="mt-2 block h-3 overflow-hidden rounded-full bg-locked"><motion.span className="block h-full rounded-full bg-info-btn" initial={{ width: 0 }} animate={{ width: `${Math.round(r.level * 100)}%` }} transition={{ delay: 0.4 + i * 0.15, duration: 0.8 }} /></span>
            <span className="mt-2 block text-[14px] leading-relaxed text-muted">
              جاوبت {r.right} من {r.asked}.{r.sure < 0.45 ? " التقدير أولي لأن الأسئلة قليلة." : ""}{r.before ? " نحتاج نقوّي أساس السنين السابقة، ونبدأ من أول وحدة." : ""}
              {r.gaps.length > 0 && <> راجع: {r.gaps.join("، ")}.</>}
            </span>
          </motion.button>
        ))}
      </div>
      {note && <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="mt-4 rounded-2xl bg-info-soft p-4 font-bold leading-relaxed text-info">{note}</motion.p>}
      <button autoFocus className="btn3d mt-7 w-full !min-h-[56px]" onClick={onGo}>{uni ? "ارفع أول محاضرة" : "ابدأ أول جلسة من مكاني"}</button>
      {!uni && results.length > 1 && <p className="mt-3 text-center text-[14px] text-muted">اضغط على المادة اللي تريد تبدأ بيها.</p>}
    </div>
  );
}
