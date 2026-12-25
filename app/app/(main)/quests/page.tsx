"use client";
import { hoursAr, gemsAr, lessonsAr } from "@/lib/ar";
import { Zap, BookCheck, Flame, Timer, Clock, Trophy, Swords } from "lucide-react";
import Link from "@/lib/nav";
import { useNow, useToday } from "@/lib/hooks";
import { Emblem, ProgressBar, GemIcon } from "@/components/ui";
import { useApp, questList, tierOf, GEM_TIMES, PLAY_GEMS, QUEST_GEMS, MONTHLY_TARGET, MONTHLY_GEMS } from "@/lib/store";

export default function Quests() { return <Inner />; }

function Inner() {
  const s = useApp();
  const times = GEM_TIMES[tierOf(s.sub)];
  const now = useNow();
  const today = useToday();
  const hoursLeft = now ? (() => { const ms = now + 3 * 3600e3; const end = Math.ceil(ms / 86400e3) * 86400e3; return Math.ceil((end - ms) / 3600e3); })() : null;
  const t = s.today.day === today ? s.today : { xp: 0, lessons: 0, bestCombo: 0 };
  const vals: Record<string, number> = { xp: t.xp, lessons: t.lessons, combo: t.bestCombo };
  const play = PLAY_GEMS.find(([n]) => t.lessons < n) ?? PLAY_GEMS[PLAY_GEMS.length - 1]; // the next prize for playing more
  const icons: Record<string, React.ReactNode> = { xp: <Zap size={34} className="text-gold-btn" fill="currentColor" />, lessons: <BookCheck size={34} className="text-success-btn" />, combo: <Flame size={34} className="text-streak" fill="currentColor" /> };
  return (
    <div className="py-6">
      <div className="flex items-center justify-between brick rounded-2xl bg-accent p-6 text-white">
        <div><h1 className="text-[26px] font-extrabold">مهام اليوم</h1><p className="mt-1 max-w-[260px] opacity-90">أنجز المهام واجمع جواهر. تتجدد المهام كل يوم.</p></div>
        <Emblem pose="cheer" size={88} />
      </div>
      <div className="mt-8 flex items-center justify-between"><h2 className="display text-[24px] text-strong">المهام اليومية</h2>{hoursLeft !== null && <span className="flex items-center gap-1 font-bold text-gold-btn"><Clock size={18} />{hoursAr(hoursLeft)}</span>}</div>
      <div className="card mt-4 divide-y-2 divide-line">
        {questList(s.profile.dailyGoal).map((q) => (
          <div key={q.key} className="flex items-center gap-4 p-5">
            {icons[q.key]}
            <div className="flex-1">
              <p className="mb-2 font-extrabold text-strong">{q.title}</p>
              <div className="relative"><ProgressBar value={Math.min(1, vals[q.key] / q.target)} combo={5} /><span dir="ltr" className="absolute inset-0 grid place-items-center text-[12px] font-bold text-gold">{Math.min(vals[q.key], q.target)} / {q.target}</span></div>
            </div>
            <span className="flex items-center gap-1 font-bold text-gem"><GemIcon size={18} />{QUEST_GEMS * times}</span>
          </div>
        ))}
        <div className="flex items-center gap-4 p-5">
          <Trophy size={34} className="text-gold-btn" />
          <div className="flex-1">
            <p className="mb-2 font-extrabold text-strong">العب أكثر: كمّل {lessonsAr(play[0])} اليوم</p>
            <div className="relative"><ProgressBar value={Math.min(1, t.lessons / play[0])} combo={5} /><span dir="ltr" className="absolute inset-0 grid place-items-center text-[12px] font-bold text-gold">{Math.min(t.lessons, play[0])} / {play[0]}</span></div>
          </div>
          <span className="flex items-center gap-1 font-bold text-gem"><GemIcon size={18} />{play[1] * times}</span>
        </div>
      </div>
      <MonthlyChallenge />
      <Link href="/live" className="card mt-4 flex items-center gap-4 p-5 hover:bg-surface">
        <span className="brick grid h-16 w-16 shrink-0 place-items-center rounded-2xl bg-accent text-white"><Swords size={32} /></span>
        <span className="flex-1"><span className="display block text-[22px] text-strong">تحدّي الأصدقاء</span><span className="text-muted">سباق أسئلة أو قراءة سوية أونلاين، وتشوفون بعض وين وصلتوا.</span></span>
      </Link>
      <Link href="/sprint" className="card mt-4 flex items-center gap-4 p-5 hover:bg-surface">
        <span className="brick grid h-16 w-16 shrink-0 place-items-center rounded-2xl bg-info-btn text-white"><Timer size={32} /></span>
        <span className="flex-1"><span className="display block text-[22px] text-strong">سباق 60 ثانية</span><span className="text-muted">أسئلة سريعة من اللي درسته. {s.sprintBest ? `رقمك القياسي ${s.sprintBest}.` : "سجّل أول رقم قياسي."}</span></span>
      </Link>
    </div>
  );
}

const MONTHS = ["كانون الثاني", "شباط", "آذار", "نيسان", "أيار", "حزيران", "تموز", "آب", "أيلول", "تشرين الأول", "تشرين الثاني", "كانون الأول"];
function MonthlyChallenge() {
  const s = useApp();
  const month = useToday().slice(0, 7);
  if (!month) return null;
  const m = s.monthly?.month === month ? s.monthly : { quests: 0, done: false, badges: s.monthly?.badges ?? [] };
  const name = MONTHS[Number(month.slice(5, 7)) - 1];
  return (
    <section className="mt-8">
      <h2 className="display text-[24px] text-strong">تحدي شهر {name}</h2>
      <div className="card mt-4 flex items-center gap-4 p-5">
        <span className={`grid h-16 w-16 shrink-0 place-items-center rounded-2xl text-[30px] ${m.done ? "bg-gold-btn" : "bg-accent-soft"}`}>{m.done ? "🏅" : "🎯"}</span>
        <div className="flex-1">
          <p className="mb-2 font-extrabold text-strong">أنجز {MONTHLY_TARGET} مهمة يومية هذا الشهر</p>
          <div className="relative"><ProgressBar value={Math.min(1, m.quests / MONTHLY_TARGET)} combo={5} /><span dir="ltr" className="absolute inset-0 grid place-items-center text-[12px] font-bold text-gold">{Math.min(m.quests, MONTHLY_TARGET)} / {MONTHLY_TARGET}</span></div>
          <p className="mt-2 text-[13px] text-muted">{m.done ? "حصلت على شارة هذا الشهر!" : `الجائزة: شارة الشهر + ${gemsAr(MONTHLY_GEMS * GEM_TIMES[tierOf(s.sub)])}`}</p>
        </div>
      </div>
      {m.badges.length > 0 && <p className="mt-3 text-muted">شاراتك: {m.badges.map((b) => MONTHS[Number(b.slice(5, 7)) - 1] + " " + b.slice(0, 4)).join("، ")}</p>}
    </section>
  );
}
