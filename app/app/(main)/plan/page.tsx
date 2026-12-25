"use client";
import { daysAr } from "@/lib/ar";
import Link, { useRouter } from "@/lib/nav";
import { useEffect, useMemo, useState } from "react";

import { BookOpen, PenLine, Timer, Check, Target, CalendarDays, Settings2 } from "lucide-react";
import { PracticeCards } from "@/components/shell";
import { ProgressBar } from "@/components/ui";
import { useApp, dayDiff } from "@/lib/store";
import { useToday } from "@/lib/hooks";
import { metaOf, subjectsFor, type SubjectId } from "@/lib/subjects";
import { tasksFor, subjectProgress, predictedScore, defaultExamDate, WEEKDAYS, weekdayIndex } from "@/lib/planner";

export default function PlanPage() { return <Plan />; }

function Plan() {
  const s = useApp();
  const router = useRouter();
  const today = useToday();
  const [editing, setEditing] = useState(false);
  useEffect(() => { if (today && !s.plan.examDate) s.setPlan({ examDate: defaultExamDate(today) }); }, [today, s]);

  // eslint-disable-next-line react-hooks/exhaustive-deps
  const subs = useMemo(() => (s.profile.stage ? subjectsFor(s.profile.stage, s.profile.branch) : []), [s.profile.stage, s.profile.branch, s.contentVersion]);
  const tasks = useMemo(() => (today ? tasksFor(s, today) : []), [s, today]);
  const rows = useMemo(() => subs.map((sub) => ({ sub, ...subjectProgress(s, sub) })), [s, subs]);

  if (s.profile.role === "university") return <p className="py-20 text-center text-muted">خطة الجامعة داخل صفحة موادّي (طريقة القراءة لكل مادة).</p>;
  if (!today) return null;
  const done = s.plan.done[today] ?? [];
  const predicted = rows.length ? Math.round(rows.reduce((a, r) => a + predictedScore(r.coverage, r.acc), 0) / rows.length) : 0;
  const daysLeft = Math.max(0, dayDiff(today, s.plan.examDate || defaultExamDate(today)));
  const icon = (k: string) => (k === "read" ? <BookOpen size={22} /> : k === "lesson" ? <PenLine size={22} /> : <Timer size={22} />);

  return (
    <div className="space-y-8 py-6">
      <header className="flex items-center gap-4 brick rounded-2xl bg-accent p-6 text-white">
        <div className="flex-1">
          <h1 className="text-[26px] font-extrabold">خطتي نحو معدل <span dir="ltr">{s.plan.target}%</span></h1>
          <p className="mt-1 opacity-90">باقي {daysAr(daysLeft)} على الامتحانات · {s.plan.minutes} دقيقة يوميًا · {s.plan.mode === "auto" ? "خطة تلقائية" : "جدول من ترتيبي"}</p>
        </div>
      </header>

      <section className="grid grid-cols-2 gap-3">
        <div className="card p-4"><p className="text-[13px] font-bold text-muted">معدلك المتوقع (تقديري)</p><p dir="ltr" className={`text-end text-[30px] font-extrabold ${predicted >= s.plan.target ? "text-success" : "text-gold"}`}>{predicted}%</p></div>
        <div className="card p-4"><p className="text-[13px] font-bold text-muted">الفرق عن هدفك</p><p dir="ltr" className="text-end text-[30px] font-extrabold text-strong">{Math.max(0, s.plan.target - predicted)}%</p></div>
      </section>

      <div className="space-y-3 empty:hidden"><PracticeCards /></div>

      <section>
        <div className="flex items-center justify-between"><h2 className="display text-[24px] text-strong">مهام اليوم</h2><span className="font-bold text-muted">{done.length}/{tasks.length}</span></div>
        {tasks.length === 0 ? (
          <div className="card mt-3 p-6 text-center text-muted">{s.plan.mode === "manual" ? "ما رتّبت مواد لهذا اليوم. عدّل جدولك من الأسفل." : "أكملت كل المنهج! ركّز على امتحانات المراجعة."}</div>
        ) : (
          <ul className="mt-3 space-y-3">
            {tasks.map((t) => {
              const isDone = done.includes(t.id);
              const meta = metaOf(t.subject);
              return (
                <li key={t.id} className={`card flex items-center gap-4 p-4 ${isDone ? "opacity-60" : ""}`}>
                  <button aria-label={isDone ? "إلغاء الإنجاز" : "تم"} onClick={() => s.togglePlanTask(today, t.id)}
                    className={`grid h-9 w-9 shrink-0 place-items-center rounded-full border-2 ${isDone ? "border-success-btn bg-success-btn text-white" : "border-line"}`}>{isDone && <Check size={20} strokeWidth={3} />}</button>
                  <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl text-white" style={{ background: t.kind === "exam" ? "var(--danger-btn)" : meta.color }}>{icon(t.kind)}</span>
                  <div className="min-w-0 flex-1"><p className={`font-extrabold text-strong ${isDone ? "line-through" : ""}`}>{t.title}</p><p className="text-[13px] text-muted">{t.kind === "exam" ? "كل المواد" : meta.title} · {t.minutes} دقيقة</p></div>
                  {!isDone && <button className="btn3d !min-h-10 !px-4 text-[14px]" onClick={() => { if (t.kind === "read") s.togglePlanTask(today, t.id); else sessionStorage.setItem("planTask", t.id); router.push(t.href); }}>ابدأ</button>}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section>
        <h2 className="display text-[24px] text-strong">تقدّمك بكل مادة</h2>
        <ul className="mt-3 space-y-3">
          {rows.map((r) => (
            <li key={r.sub} className="card flex items-center gap-4 p-4">
              <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl text-[18px] font-extrabold text-white" style={{ background: metaOf(r.sub).color }}>{metaOf(r.sub).icon}</span>
              <div className="flex-1">
                <div className="flex justify-between"><p className="font-extrabold text-strong">{metaOf(r.sub).title}</p><p className="text-[13px] font-bold text-muted">{r.acc === null ? "لا توجد إجابات بعد" : `دقة ${Math.round(r.acc * 100)}%`} · متوقع {predictedScore(r.coverage, r.acc)}%</p></div>
                <ProgressBar value={r.coverage} className="mt-2 !h-3" />
              </div>
              <button className="font-bold text-info" onClick={() => { s.setProfile({ subject: r.sub }); router.push("/learn"); }}>افتح</button>
            </li>
          ))}
        </ul>
      </section>

      <section className="card p-5">
        <button onClick={() => setEditing(!editing)} className="flex w-full items-center justify-between text-[20px] font-extrabold text-strong" aria-expanded={editing}>
          <span className="flex items-center gap-2"><Settings2 />إعدادات الخطة</span><span className="text-info text-[15px]">{editing ? "إغلاق" : "تعديل"}</span>
        </button>
        {editing && <PlanSettings subs={subs} />}
      </section>
    </div>
  );
}

function PlanSettings({ subs }: { subs: SubjectId[] }) {
  const today = useToday();
  const s = useApp();
  const p = s.plan;
  return (
    <div className="mt-5 space-y-6">
      <div role="radiogroup" className="grid grid-cols-2 gap-3">
        {([["auto", "خطة تلقائية حسب معدلي", <Target key="a" />], ["manual", "أرتّب موادي بنفسي", <CalendarDays key="m" />]] as const).map(([k, l, ic]) => (
          <button key={k} role="radio" aria-checked={p.mode === k} data-state={p.mode === k ? "selected" : undefined} onClick={() => s.setPlan({ mode: k })} className="choice flex items-center gap-3 p-4 font-bold">{ic}{l}</button>
        ))}
      </div>
      <label className="block">
        <span className="font-bold text-strong">المعدل اللي تريده: {p.target}%</span>
        <input type="range" min={60} max={100} value={p.target} onChange={(e) => s.setPlan({ target: Number(e.target.value) })} className="mt-2 w-full accent-[var(--accent)]" />
      </label>
      <div className="grid grid-cols-2 gap-3">
        <label className="block"><span className="font-bold text-strong">موعد الامتحان</span>
          <input type="date" value={p.examDate} onChange={(e) => s.setPlan({ examDate: e.target.value })} className="mt-2 w-full rounded-xl border-2 border-line px-3 py-2" /></label>
        <label className="block"><span className="font-bold text-strong">دقائق المذاكرة يوميًا</span>
          <select value={p.minutes} onChange={(e) => s.setPlan({ minutes: Number(e.target.value) })} className="mt-2 w-full rounded-xl border-2 border-line bg-bg px-3 py-2">
            {[30, 45, 60, 90, 120, 180, 240].map((m) => <option key={m} value={m}>{m} دقيقة</option>)}
          </select></label>
      </div>
      {p.mode === "manual" && (
        <div>
          <p className="mb-2 font-bold text-strong">جدولي الأسبوعي</p>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[520px] text-center text-[13px]">
              <thead><tr><th />{WEEKDAYS.map((d) => <th key={d} className="p-1 font-bold text-muted">{d}</th>)}</tr></thead>
              <tbody>
                {subs.map((sub) => (
                  <tr key={sub} className="border-t-2 border-line">
                    <td className="p-2 text-start font-bold">{metaOf(sub).title}</td>
                    {WEEKDAYS.map((_, wi) => {
                      const list = p.weekly[String(wi)] ?? [];
                      const on = list.includes(sub);
                      return (<td key={wi} className="p-1"><input type="checkbox" aria-label={`${metaOf(sub).title} ${WEEKDAYS[wi]}`} checked={on}
                        onChange={() => s.setPlan({ weekly: { ...p.weekly, [String(wi)]: on ? list.filter((x) => x !== sub) : [...list, sub] } })} className="h-5 w-5 accent-[var(--accent)]" /></td>);
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-2 text-[13px] text-muted">اليوم {today ? WEEKDAYS[weekdayIndex(today)] : ""}.</p>
        </div>
      )}
      <Link href="/welcome?change=1" className="block font-bold text-info">تغيير الصف أو الفرع</Link>
    </div>
  );
}
