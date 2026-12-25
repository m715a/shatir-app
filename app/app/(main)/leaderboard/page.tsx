"use client";
// Online competition: my weekly league group (up to 30 students of the same stage — or the same university major —
// in the same league), plus the whole cohort's ranking this week. Offline it falls back to demo rivals.
import Link from "@/lib/nav";
import { useEffect, useState } from "react";
import { AnimatePresence } from "framer-motion";
import { Lock, MoreVertical, Shield, Users, Trophy, Clock } from "lucide-react";
import { Avatar } from "@/components/ui";
import { Sheet } from "@/components/uni";
import { blockStudent, reportStudent } from "@/lib/reports";
import { useApp, LEAGUES, LEAGUE_COLORS, SEED_RIVALS } from "@/lib/store";
import { getCourse } from "@/lib/engine";
import { getLeague, getCohortBoard, type LeagueRow } from "@/lib/cloud";
import { lessonsAr, daysAr, hoursAr } from "@/lib/ar";
import { useNow } from "@/lib/hooks";
import type { StageId } from "@/lib/curriculum";

export default function Leaderboard() { return <Inner />; }

type League = Awaited<ReturnType<typeof getLeague>>;
type Board = Awaited<ReturnType<typeof getCohortBoard>>;

function Inner() {
  const s = useApp();
  const online = s.cloud.online;
  const [tab, setTab] = useState<"league" | "cohort">("league");
  const [league, setLeague] = useState<League>(null);
  const [board, setBoard] = useState<Board>(null);
  const [loading, setLoading] = useState(true);
  const now = useNow(); const [again, setAgain] = useState(0); const reload = () => setAgain((n) => n + 1);

  useEffect(() => {
    if (!online) return;
    let alive = true;
    const load = () => Promise.all([getLeague(), getCohortBoard()]).then(([l, b]) => { if (alive) { setLeague(l); setBoard(b); setLoading(false); } });
    void load();
    const t = setInterval(load, 30_000);                       // live-ish: refresh every 30 seconds
    return () => { alive = false; clearInterval(t); };
  }, [online, s.weekXp, again]);

  const tier = online ? league?.tier ?? s.tier : s.tier;
  const locked = s.lessonsDone < 3;
  const noCohort = online && !loading && !league?.cohort;
  const cohortLabel = board?.cohort?.startsWith("stage:") ? `كل طلاب ${getCourse(board.cohort.slice(6) as StageId).title}` : board?.label ? `كل طلاب ${board.label}` : "مرحلتي";
  const leagueRows: LeagueRow[] = online
    ? league?.rows ?? []
    : [...SEED_RIVALS.map((r) => ({ ...r, me: false, avatar: "" })), { name: s.profile.name || "أنت", xp: s.weekXp, me: true, avatar: "" }].sort((a, b) => b.xp - a.xp);
  const msLeft = league?.week_ends ? Date.parse(league.week_ends) - now : 0;
  const left = msLeft > 86_400_000 ? daysAr(Math.floor(msLeft / 86_400_000)) : msLeft > 0 ? hoursAr(Math.max(1, Math.ceil(msLeft / 3_600_000))) : "";

  return (
    <div className="py-8">
      <div className="flex items-start justify-center gap-0.5 pb-2 sm:gap-1" aria-hidden>
        {LEAGUE_COLORS.map((c, i) => (
          <Shield key={i} fill={i <= tier ? c : "var(--locked)"} color={i <= tier ? c : "var(--locked-lip)"} className={`shrink-0 ${i === tier ? "h-14 w-14 sm:h-16 sm:w-16" : "mt-4 h-[26px] w-[26px] sm:h-[34px] sm:w-[34px]"}`} />
        ))}
      </div>

      {locked ? (
        <div className="mt-6 text-center">
          <h1 className="text-[26px] font-extrabold text-strong">افتح لوحة المتصدرين!</h1>
          <p className="mt-2 text-muted">أكمل {lessonsAr(3 - s.lessonsDone)} بعد حتى تبدأ المنافسة.</p>
          <Link href="/learn" className="btn3d secondary mt-6 min-w-[220px]">ابدأ درسًا الآن</Link>
          <div className="mt-10 space-y-5 opacity-60" aria-hidden>{[0, 1, 2, 3, 4].map((k) => <div key={k} className="flex items-center gap-4"><span className="h-3 w-3 rounded-full bg-locked" /><span className="h-12 w-12 rounded-full bg-locked" /><span className="h-3 flex-1 rounded-full bg-locked" /><span className="h-3 w-12 rounded-full bg-locked" /></div>)}</div>
          <div className="card mt-10 flex items-center gap-4 p-5 text-start"><Lock className="shrink-0 text-muted" /><p className="text-muted">كل XP تجمعه بالدروس يدخل بالدوري الأسبوعي. تنافس ويا طلاب مرحلتك، أو طلاب تخصصك إذا جنت بالجامعة.</p></div>
        </div>
      ) : online && !s.hasAccount ? (
        <div className="mt-6 text-center">
          <h1 className="text-[26px] font-extrabold text-strong">سوِّ حساب حتى تنافس</h1>
          <p className="mx-auto mt-2 max-w-sm text-muted">اسمك وصورتك يطلعون للطلاب الثانيين باللوحة. تقدمك يبقى محفوظ.</p>
          <Link href="/signup" className="btn3d mt-6 min-w-[220px]">إنشاء حساب</Link>
        </div>
      ) : noCohort ? (
        <div className="mt-6 text-center">
          <h1 className="text-[26px] font-extrabold text-strong">حدّد مرحلتك أو تخصصك</h1>
          <p className="mt-2 text-muted">المنافسة تكون ويا طلاب نفس المرحلة، أو نفس التخصص بالجامعة.</p>
          <Link href="/welcome?change=1" className="btn3d secondary mt-6 min-w-[220px]">تحديد</Link>
        </div>
      ) : (
        <>
          <div className="mx-auto mt-4 grid max-w-md grid-cols-2 gap-2 rounded-2xl border-2 border-line p-1" role="tablist">
            {([["league", `الدوري ${LEAGUES[tier]}`, Trophy], ["cohort", cohortLabel, Users]] as const).map(([k, label, Icon]) => (
              <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)}
                className={`flex items-center justify-center gap-2 truncate rounded-xl px-3 py-2.5 text-[14px] font-extrabold ${tab === k ? "bg-info-soft text-info" : "text-muted"}`}>
                <Icon size={18} className="shrink-0" /><span className="truncate">{label}</span>
              </button>
            ))}
          </div>

          {tab === "league" ? (
            <>
              <h1 className="mt-5 text-center text-[26px] font-extrabold text-strong">الدوري {LEAGUES[tier]}</h1>
              <p className="text-center text-muted">أعلى 7 يترقّون، وآخر 5 ينزلون، نهاية كل أسبوع</p>
              {left && <p className="mt-1 flex items-center justify-center gap-1 text-[14px] font-bold text-gold-btn"><Clock size={16} />باقي {left}</p>}
              {s.leagueNote && <div role="status" className="mx-auto mt-4 flex max-w-md items-center justify-between rounded-2xl bg-gold-soft px-4 py-3 font-bold text-gold">{s.leagueNote}<button onClick={s.dismissLeagueNote} aria-label="إغلاق" className="text-muted">✕</button></div>}
              {online && loading ? <Skeleton /> : leagueRows.length === 0 || (leagueRows.length === 1 && leagueRows[0].xp === 0) ? (
                <p className="card mx-auto mt-8 max-w-md p-5 text-center text-muted">كمّل درس حتى تدخل دوري هذا الأسبوع وتشوف منافسينك.</p>
              ) : (
                <Rows rows={leagueRows} zones={leagueRows.length >= 10} onChange={reload} />
              )}
            </>
          ) : (
            <>
              <h1 className="mt-5 text-center text-[24px] font-extrabold text-strong">{cohortLabel}</h1>
              <p className="text-center text-muted">ترتيب هذا الأسبوع{board?.total ? ` · ${board.total} طالب` : ""}</p>
              {board?.my_rank && <p className="mx-auto mt-3 w-fit rounded-2xl bg-info-soft px-4 py-2 font-extrabold text-info">ترتيبك: {board.my_rank}</p>}
              {loading ? <Skeleton /> : (board?.rows.length ?? 0) === 0
                ? <p className="card mx-auto mt-8 max-w-md p-5 text-center text-muted">محد جمع XP هذا الأسبوع بعد. كون أنت الأول!</p>
                : <Rows rows={board!.rows} zones={false} onChange={reload} />}
            </>
          )}
        </>
      )}
    </div>
  );
}

/** Report or block another student. */
function StudentSheet({ r, onClose, onChange }: { r: LeagueRow; onClose: () => void; onChange: () => void }) {
  const [msg, setMsg] = useState<string | null>(null); const [busy, setBusy] = useState(false);
  const run = async (job: Promise<boolean>, ok: string) => { setBusy(true); const done = await job; setBusy(false); setMsg(done ? ok : "ما ضبطت. تأكد من النت وجرّب مرة ثانية."); if (done) onChange(); };
  return (
    <Sheet title={r.name} onClose={onClose}>
      {msg ? <><p role="status" className="py-4 text-center font-bold text-strong">{msg}</p><button className="btn3d w-full" onClick={onClose}>تمام</button></> : (
        <div className="space-y-3">
          {!r.blocked && ["الاسم مسيء", "الصورة مسيئة", "يغش بالنقاط"].map((why) => <button key={why} disabled={busy} className="btn3d secondary w-full" onClick={() => void run(reportStudent(r.id!, why), "وصلنا بلاغك. نراجعه بأقرب وقت.")}>بلّغ: {why}</button>)}
          <button disabled={busy} className="btn3d danger w-full" onClick={() => void run(blockStudent(r.id!, !r.blocked), r.blocked ? "رفعت الحظر." : "انحظر. ما راح تشوف اسمه ولا صورته بعد.")}>{r.blocked ? "ارفع الحظر" : "احظر هذا الطالب"}</button>
        </div>)}
    </Sheet>
  );
}

function Rows({ rows, zones, onChange }: { rows: LeagueRow[]; zones: boolean; onChange: () => void }) {
  const [pick, setPick] = useState<LeagueRow | null>(null);
  return (<>
    <AnimatePresence>{pick && <StudentSheet r={pick} onClose={() => setPick(null)} onChange={onChange} />}</AnimatePresence>
    <ol className="mt-6">
      {rows.map((r, i) => {
        const rank = r.rank ?? i + 1;
        const up = zones && i < 7, down = zones && i >= rows.length - 5;
        return (
          <li key={`${rank}-${r.name}-${i}`} className={`flex items-center gap-4 rounded-2xl px-4 py-3 ${r.me ? "bg-info-soft" : ""}`}>
            <span className={`w-7 text-center font-extrabold ${up ? "text-success-btn" : down ? "text-danger" : "text-muted"}`}>{rank}</span>
            {r.me ? <Avatar size={44} /> : <Avatar size={44} src={r.avatar || "color:#1f3fb5"} name={r.name} />}
            <span className={`flex-1 truncate font-bold ${r.me ? "text-info" : "text-strong"}`}>{r.me ? "أنت" : r.name}</span>
            <span className="font-bold text-muted" dir="ltr">{r.xp} XP</span>
            {r.id && !r.me && <button onClick={() => setPick(r)} aria-label={`خيارات ${r.name}`} className="-me-2 grid h-9 w-7 shrink-0 place-items-center text-muted"><MoreVertical size={18} /></button>}
          </li>
        );
      })}
    </ol>
  </>);
}

function Skeleton() {
  return <div className="mt-8 space-y-5" aria-busy>{[0, 1, 2, 3].map((k) => <div key={k} className="flex animate-pulse items-center gap-4"><span className="h-12 w-12 rounded-full bg-locked" /><span className="h-3 flex-1 rounded-full bg-locked" /><span className="h-3 w-12 rounded-full bg-locked" /></div>)}</div>;
}
