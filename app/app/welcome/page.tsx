"use client";
import { MajorPicker } from "@/components/major-picker";
import { setMajorCloud } from "@/lib/cloud";
import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "@/lib/nav";
import { ArrowRight, MoreHorizontal, GraduationCap, Trophy, Clock, Brain, BookOpenCheck, Target, BarChart3, Compass, FileUp, Flame, Leaf } from "lucide-react";
import { useApp, useHydrated } from "@/lib/store";
import { buildPath } from "@/lib/engine";
import { branchesFor, subjectsFor, metaOf } from "@/lib/subjects";
import { defaultExamDate } from "@/lib/planner";
import { baghdadDay } from "@/lib/store";
import type { StageId } from "@/lib/curriculum";
import { Bubble, Emblem, Logo, ProgressBar } from "@/components/ui";
import { Splash } from "@/components/shell";
import { Typewriter } from "@/components/fx";
import { track } from "@/lib/behavior";
import { useSearch } from "@/lib/hooks";

type Step = "stage" | "major" | "branch" | "target" | "reason" | "focus" | "level" | "start";

const STAGES: { id: StageId | "uni"; title: string; sub: string; n: string }[] = [
  { id: "mid3", title: "الثالث المتوسط", sub: "كل مواد الثالث المتوسط", n: "٣" },
  { id: "prep4", title: "الرابع الإعدادي", sub: "أحيائي، تطبيقي أو أدبي", n: "٤" },
  { id: "prep5", title: "الخامس الإعدادي", sub: "أحيائي، تطبيقي أو أدبي", n: "٥" },
  { id: "prep6", title: "السادس الإعدادي", sub: "سنة الوزاري", n: "٦" },
  { id: "uni", title: "أنا طالب جامعي", sub: "ارفع موادّك وذاكر بالذكاء الاصطناعي", n: "" },
];

export default function Welcome() {
  const hydrated = useHydrated();
  const router = useRouter();
  const s = useApp();
  const [step, setStep] = useState<Step>("stage");
  const [loading, setLoading] = useState(false);
  const changing = useSearch().includes("change=1");
  const [choice, setChoice] = useState<string>("");
  const [major, setMajor] = useState("");
  // Enter presses the step's main button (when it is enabled)
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key !== "Enter" || (e.target as HTMLElement)?.tagName === "BUTTON") return;
      const b = document.querySelector<HTMLButtonElement>("[data-primary]:not(:disabled)");
      if (b) { e.preventDefault(); b.click(); }
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, []);

  const checkedOnce = useRef(false);
  useEffect(() => {
    if (!hydrated || checkedOnce.current) return;
    checkedOnce.current = true;
    if (useApp.getState().onboarded && !window.location.search.includes("change=1")) router.replace("/learn");
  }, [hydrated, router]);

  const steps: Step[] = useMemo(() => {
    const base: Step[] = ["stage"];
    if (s.profile.role === "university") base.push("major");
    if (s.profile.stage && s.profile.stage !== "mid3") base.push("branch");
    if (changing) return base;
    return [...base, "reason", "focus", "level", ...(s.profile.role === "school" ? ["target" as Step] : []), "start"];
  }, [s.profile.role, s.profile.stage, changing]);

  const i = steps.indexOf(step);
  useEffect(() => { if (hydrated && !changing) track("onb_step", { step, i }); }, [hydrated, changing, step, i]);
  if (!hydrated) return <Splash />;
  const go = (to?: Step) => { setChoice(""); const n = to ?? steps[i + 1]; if (n) setStep(n); else finish(); };
  const back = () => { setChoice(""); if (i > 0) setStep(steps[i - 1]); else router.push("/"); };

  function finish(how = choice) {
    s.finishOnboarding(); track("onb_done", { how });
    const p = useApp.getState().profile;
    if (changing) router.push(p.role === "university" ? "/uni" : "/learn");
    else if (how === "place") router.push("/placement");
    else if (p.role === "university") router.push("/uni");
    else { useApp.setState({ calmDay: baghdadDay() }); router.push(`/lesson/${buildPath(p.stage!, p.branch).nodes[0].id}?calm=1`); } // the first lesson is read, not tested
  }

  if (step === "stage") {
    return (
      <div className="min-h-dvh">
        <header className="flex justify-center py-6"><Logo /></header>
        <main className="mx-auto max-w-[1000px] px-4 pb-16">
          <h1 className="mb-10 text-center text-[28px] font-extrabold text-strong">شنو تدرس هالسنة؟</h1>
          {loading ? (
            <div className="flex justify-center gap-2 py-24" aria-label="جارٍ التحميل">{[0, 1, 2].map((k) => <span key={k} className="h-4 w-4 animate-bounce rounded-full bg-locked-lip" style={{ animationDelay: `${k * 120}ms` }} />)}</div>
          ) : (
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
              {STAGES.map((g) => (
                <button key={g.id} className="choice flex flex-col items-center gap-3 px-3 py-6 text-center"
                  onClick={() => {
                    if (g.id === "uni") s.setProfile({ role: "university", stage: null, branch: null });
                    else s.setProfile({ role: "school", stage: g.id, branch: null, subject: "arabic" });
                    setLoading(true);
                    setTimeout(() => { setLoading(false); setStep(g.id === "uni" ? "major" : g.id !== "mid3" ? "branch" : changing ? "stage" : "reason"); if (changing && g.id === "mid3") { s.finishOnboarding(); router.push("/learn"); } }, 250);
                  }}>
                  {g.id === "uni" ? (
                    <span className="grid h-[72px] w-[96px] place-items-center rounded-xl bg-accent-soft text-accent"><GraduationCap size={44} /></span>
                  ) : (
                    <span className="grid h-[72px] w-[96px] place-items-center rounded-xl bg-accent text-[40px] font-extrabold text-on-accent shadow-[inset_0_-6px_0_var(--accent-lip)]">{g.n}</span>
                  )}
                  <span className="text-[17px] font-extrabold text-strong">{g.title}</span>
                  <span className="text-[13px] text-muted">{g.sub}</span>
                </button>
              ))}
            </div>
          )}
        </main>
      </div>
    );
  }

  const ask = (text: string) => (
    <div className="mx-auto mb-8 flex w-full max-w-[860px] items-center gap-4 px-4">
      <Emblem pose="think" size={72} />
      <Bubble tail="start" className="text-[19px] font-medium" key={text}><Typewriter text={text} /></Bubble>
    </div>
  );
  const options = (items: { key: string; label: string; icon?: React.ReactNode; tag?: string }[], cols = 2) => (
    <div role="radiogroup" className={`mx-auto grid w-full max-w-[640px] gap-3 px-4 ${cols === 2 ? "sm:grid-cols-2" : ""}`}>
      {items.map((o) => (
        <button key={o.key} role="radio" aria-checked={choice === o.key} data-state={choice === o.key ? "selected" : undefined} onClick={() => setChoice(o.key)}
          className="choice flex items-center gap-4 px-5 py-4 text-[17px] font-bold">
          {o.icon}<span className="flex-1">{o.label}</span>{o.tag && <span className="text-[15px] font-medium text-muted">{o.tag}</span>}
        </button>
      ))}
    </div>
  );

  let body: React.ReactNode = null;
  let canGo = true;
  let onGo = () => go();
  const cta = "تابع";
  switch (step) {
    case "major":
      body = (<>{ask("شنو تخصصك بالجامعة؟")}
        <div className="mx-auto w-full max-w-[560px] px-4">
          <MajorPicker value={major} onChange={setMajor} autoFocus />
          <p className="mt-3 text-[15px] text-muted">بعدها ترفع ملازمك ومحاضراتك، والذكاء الاصطناعي يحوّلها لدروس وأسئلة وامتحانات.</p>
        </div></>);
      canGo = major.trim().length >= 2;
      onGo = () => { s.setProfile({ major: major.trim() }); if (s.cloud.online) void setMajorCloud(major.trim()).catch(() => {}); go(); };
      break;
    case "branch": {
      const opts = s.profile.stage ? branchesFor(s.profile.stage) : [];
      body = (<>{ask("شنو فرعك؟")}{options(opts.map((b) => ({ key: b.id, label: b.label, icon: b.id === "literary" ? <BookOpenCheck className="text-accent" /> : <Brain className={b.id === "applied" ? "text-danger" : "text-info"} /> })), 1)}
        {choice && s.profile.stage && <p className="mx-auto mt-4 max-w-[640px] px-4 text-[15px] text-muted">موادّك: {subjectsFor(s.profile.stage, choice as "scientific").map((x) => metaOf(x).title).join("، ")}</p>}</>);
      canGo = !!choice;
      onGo = () => { s.setProfile({ branch: choice as "scientific" | "applied" | "literary" }); if (changing) { s.finishOnboarding(); router.push("/learn"); } else go(); };
      break;
    }
    case "target":
      body = (<>{ask("شكد معدل تريد تجيب هالسنة؟ راح أبنيلك خطة يومية لكل المواد.")}{options([
        { key: "100", label: "100% — أريد الأول!", icon: <Trophy className="text-gold-btn" /> }, { key: "95", label: "95% فما فوق", icon: <Target className="text-danger" /> },
        { key: "90", label: "90% فما فوق", icon: <Target className="text-accent" /> }, { key: "80", label: "80% فما فوق", icon: <Target className="text-info" /> },
        { key: "70", label: "70% — أريد أنجح بأمان", icon: <Target className="text-success" /> },
      ], 1)}</>);
      canGo = !!choice;
      onGo = () => { s.setPlan({ target: Number(choice), mode: "auto", examDate: defaultExamDate(baghdadDay()) }); go(); };
      break;
    case "reason":
      body = (<>{ask(s.profile.role === "university" ? "شنو أكثر شي تحتاجه؟" : "ليش تريد تقوّي مستواك؟")}{options(s.profile.role === "university" ? [
        { key: "exams", label: "أستعد للامتحانات", icon: <Target className="text-danger" /> }, { key: "understand", label: "أفهم المادة صح", icon: <Brain className="text-accent" /> },
        { key: "time", label: "أنظّم وقت المذاكرة", icon: <Clock className="text-info" /> }, { key: "other", label: "غير ذلك", icon: <MoreHorizontal className="text-muted" /> },
      ] : [
        { key: "ministerial", label: "أستعد للامتحان الوزاري", icon: <Target className="text-danger" /> }, { key: "grades", label: "أرفع درجاتي بالمواد", icon: <Trophy className="text-gold-btn" /> },
        { key: "understand", label: "أفهم الدروس مو بس أحفظها", icon: <Brain className="text-accent" /> }, { key: "daily", label: "أتمرّن كل يوم شوية", icon: <Clock className="text-info" /> },
        { key: "other", label: "غير ذلك", icon: <MoreHorizontal className="text-muted" /> },
      ])}</>);
      canGo = !!choice; onGo = () => { s.setProfile({ reason: choice }); go(); };
      break;
    case "focus":
      body = (<>{ask("بصراحة، شكد تقدر تقرأ قبل ما تملّ؟ نسوي الجلسة على قدك.")}{options([
        { key: "3", label: "3 دقايق وأضوج", icon: <Leaf className="text-success" /> }, { key: "5", label: "حوالي 5 دقايق", icon: <Clock className="text-info" /> },
        { key: "10", label: "10 دقايق عادي", icon: <Clock className="text-accent" /> }, { key: "15", label: "ربع ساعة وأكثر", icon: <Flame className="text-streak" /> },
      ], 1)}</>);
      canGo = !!choice; onGo = () => { s.setProfile({ focus: choice, dailyGoal: { "3": 5, "5": 10, "10": 15 }[choice] ?? 20 }); go(); };
      break;
    case "level":
      body = (<>{ask(s.profile.role === "university" ? "شلون مستواك بالمذاكرة المنظّمة؟" : "شلون مستواك الدراسي هسه؟")}{options([
        { key: "0", label: "ضعيف، أحتاج أبدأ من الأساس", icon: <Bars n={1} /> }, { key: "1", label: "متوسط، أفهم بس أنسى", icon: <Bars n={2} /> },
        { key: "2", label: "جيد، أحتاج تمرين أكثر", icon: <Bars n={3} /> }, { key: "3", label: "ممتاز، أريد أثبّت وأراجع", icon: <Bars n={4} /> },
      ], 1)}</>);
      canGo = !!choice; onGo = () => { s.setProfile({ level: choice }); go(); };
      break;
    case "start":
      body = (<>{ask(s.profile.role === "university" ? "كلشي جاهز. شلون تحب نبدأ؟" : "كلشي جاهز. منين نبدأ؟")}{options([
        { key: "place", label: s.profile.role === "university" ? `اختبرني بأساسيات ${s.profile.major || "تخصصي"}` : "شوف مستواي بموادي أنا، 3 دقايق تقريبًا", icon: <Compass className="text-info" size={32} /> },
        s.profile.role === "university" ? { key: "upload", label: "أرفع أول محاضرة", icon: <FileUp className="text-accent" size={32} /> } : { key: "zero", label: "من أول درس بالمنهج، بهدوء", icon: <BarChart3 className="text-gold-btn" size={32} /> },
      ], 1)}
        <p className="mx-auto mt-4 max-w-[640px] px-4 text-center text-[15px] text-muted">الاختبار بدون درجات ولا قلوب. السؤال الجاي يتغيّر حسب جوابك، وتقدر تطلع منه بأي وقت.</p></>);
      canGo = !!choice; onGo = () => finish(choice);
      break;
  }
  return frame(body);

  function frame(content: React.ReactNode) {
    return (
      <div className="flex min-h-dvh flex-col">
        <header className="mx-auto flex w-full max-w-[1000px] items-center gap-4 px-4 pt-6 sm:px-10">
          <button onClick={back} aria-label="رجوع" className="text-locked-lip hover:text-muted"><ArrowRight size={28} strokeWidth={3} /></button>
          <ProgressBar value={(i + 1) / steps.length} className="flex-1" />
        </header>
        <main className="flex flex-1 flex-col justify-center py-8" key={step}>{content}</main>
        <footer className="border-t-2 border-line">
          <div className="mx-auto flex min-h-[96px] max-w-[1000px] items-center justify-end px-4 sm:px-10">
            <button autoFocus data-primary className="btn3d w-full sm:w-auto sm:min-w-[150px]" disabled={!canGo} onClick={onGo}>{cta}</button>
          </div>
        </footer>
      </div>
    );
  }
}

function Bars({ n }: { n: number }) {
  return (
    <span className="flex h-6 items-end gap-[3px]" aria-hidden>
      {[1, 2, 3, 4].map((k) => <span key={k} className={`w-[5px] rounded-sm ${k <= n ? "bg-info-btn" : "bg-info-soft"}`} style={{ height: 6 + k * 4 }} />)}
    </span>
  );
}
