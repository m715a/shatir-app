"use client";
import { gemsAr, lessonsAr } from "@/lib/ar";
import Link, { useRouter } from "@/lib/nav";
import { motion } from "framer-motion";
import { APP_NAME, FREE_FOR_ALL, SUPPORT_EMAIL } from "@/lib/brand";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Home, BookMarked, Trophy, Target, Store, UserRound, MoreHorizontal, Lock, Plus, Infinity as Inf, FolderUp, Settings, LifeBuoy, LogIn, RotateCcw, CalendarCheck, NotebookPen } from "lucide-react";
import { useApp, useHydrated, questList, MAX_HEARTS, HEART_REGEN_MS, REFILL_COST, REPAIR_COST, dayDiff, isHappyHour, LEAGUES, tierOf, hasSuper, canUse } from "@/lib/store";
import { Crown } from "lucide-react";
import { metaOf, subjectsFor } from "@/lib/subjects";
import { getCourse } from "@/lib/engine";
import { useNow, useToday } from "@/lib/hooks";
import { daysAr } from "@/lib/ar";
import { signOutCloud } from "@/lib/cloud";
import { CoachCard } from "./coach";
import { DotsLoader } from "./glaze";
import { GemIcon, HeartIcon, Logo, StreakIcon, ProgressBar, Avatar } from "./ui";

const WEEK = ["س", "ح", "ن", "ث", "ر", "خ", "ج"]; // Sat..Fri

export function useNav() {
  const role = useApp((s) => s.profile.role);
  return [
    { href: "/learn", label: "تعلّم", short: "تعلّم", icon: Home },
    role === "university" ? { href: "/uni", label: "موادّي", short: "موادّي", icon: FolderUp } : { href: "/plan", label: "خطتي", short: "خطتي", icon: CalendarCheck },
    { href: "/leaderboard", label: "المتصدرون", short: "الدوري", icon: Trophy },
    { href: "/quests", label: "المهام", short: "المهام", icon: Target },
    { href: "/shop", label: "المتجر", short: "المتجر", icon: Store },
    { href: "/profile", label: "ملفي", short: "ملفي", icon: UserRound },
  ];
}

/** Index of the open tab. It moves the moment a tab is pressed, before the page has loaded. */
function useActiveTab(nav: { href: string }[]) {
  const path = usePathname();
  const [tapped, setTapped] = useState<{ href: string; from: string } | null>(null);
  const at = tapped && tapped.from === path ? tapped.href : path;
  return { active: nav.findIndex((n) => at.startsWith(n.href)), go: (href: string) => setTapped({ href, from: path }) };
}

const NOTES = { href: "/notes", label: "ملاحظاتي", short: "ملاحظاتي", icon: NotebookPen };
function SideNav() {
  const main = useNav(); const nav = [...main.slice(0, 2), NOTES, ...main.slice(2)];
  const { active: at, go } = useActiveTab(nav);
  const [more, setMore] = useState(false);
  const reset = useApp((s) => s.resetAll);
  const hasAccount = useApp((s) => s.hasAccount);
  const online = useApp((s) => s.cloud.online);
  const router = useRouter();
  return (
    <nav aria-label="القائمة الرئيسية" className="print:!hidden sticky top-0 hidden h-screen shrink-0 flex-col gap-2 border-l-2 border-line px-4 py-6 [@media(max-height:620px)]:overflow-y-auto [@media(max-height:620px)]:py-2 md:flex md:w-[88px] xl:w-[256px]">
      <Link href="/learn" className="mb-6 px-2 xl:px-4"><span className="xl:hidden"><Logo compact /></span><span className="hidden xl:inline"><Logo /></span></Link>
      <div className="relative flex flex-col gap-2">
        <span aria-hidden className="nav-pill brick absolute inset-x-0 top-0 h-[54px] rounded-xl bg-accent" style={{ transform: `translate3d(0, ${Math.max(0, at) * 62}px, 0)`, opacity: at < 0 ? 0 : 1 }} />
        {nav.map((n, i) => {
          const Icon = n.icon; const active = i === at;
          return (
            <Link key={n.href} href={n.href} onClick={(e) => { if (!e.metaKey && !e.ctrlKey) go(n.href); }} aria-current={active ? "page" : undefined}
              className={`nav-tab relative flex h-[54px] items-center gap-4 rounded-xl px-3.5 ${active ? "text-white" : "text-muted hover:text-strong"}`}>
              <span className="nav-ico">{n.href === "/profile" ? <Avatar size={28} /> : <Icon size={28} strokeWidth={2.4} />}</span><span className="hidden text-[17px] font-extrabold xl:inline">{n.label}</span>
            </Link>
          );
        })}
      </div>
      <div className="relative" onMouseLeave={() => setMore(false)}>
        <button onClick={() => setMore((v) => !v)} onMouseEnter={() => setMore(true)} aria-expanded={more}
          className="flex h-[52px] w-full items-center gap-4 rounded-xl border-2 border-transparent px-3 font-bold text-muted hover:bg-surface">
          <MoreHorizontal size={28} /><span className="hidden text-[15px] xl:inline">المزيد</span>
        </button>
        {more && (
          <div className="card absolute bottom-0 right-full z-40 mr-2 w-60 overflow-hidden py-2 shadow-[0_12px_32px_rgba(20,20,40,.16)] xl:right-auto xl:left-full xl:mr-0 xl:ml-2">
            <Link href="/profile" className="flex items-center gap-3 px-4 py-3 font-bold text-muted hover:bg-surface"><Settings size={20} />الإعدادات</Link>
            <Link href="/rules" className="flex items-center gap-3 px-4 py-3 font-bold text-muted hover:bg-surface"><BookMarked size={20} />جدول الإعراب</Link>
            <a href={SUPPORT_EMAIL ? `mailto:${SUPPORT_EMAIL}` : "/about#contact"} className="flex items-center gap-3 px-4 py-3 font-bold text-muted hover:bg-surface"><LifeBuoy size={20} />المساعدة</a>
            {hasAccount && online
              ? <button onClick={() => void signOutCloud()} className="flex w-full items-center gap-3 px-4 py-3 font-bold text-muted hover:bg-surface"><LogIn size={20} />تسجيل الخروج</button>
              : <Link href="/signup?mode=login" className="flex items-center gap-3 px-4 py-3 font-bold text-muted hover:bg-surface"><LogIn size={20} />تسجيل الدخول</Link>}
            {!online && <button onClick={() => { reset(); router.push("/"); }} className="flex w-full items-center gap-3 px-4 py-3 font-bold text-danger hover:bg-surface"><RotateCcw size={20} />البدء من جديد</button>}
          </div>
        )}
      </div>
    </nav>
  );
}

/** Six equal slots and one pill that only slides (no width changes), so it stays smooth on weak phones too. */
function BottomNav() {
  const nav = useNav();
  const { active, go } = useActiveTab(nav);
  return (
    <nav aria-label="القائمة" className="fixed inset-x-3 bottom-[max(10px,env(safe-area-inset-bottom))] z-30 rounded-[22px] bg-bg p-1.5 shadow-[0_0_0_2px_var(--border),0_10px_28px_rgba(12,18,48,.2)] md:hidden print:hidden">
      <div className="relative flex">
        <span aria-hidden className="nav-pill absolute inset-y-0 start-0 w-1/6 px-0.5" style={{ transform: `translate3d(${Math.max(0, active) * -100}%, 0, 0)`, opacity: active < 0 ? 0 : 1 }}>
          <span className="brick block h-full rounded-2xl bg-accent" />
        </span>
        {nav.map((n, i) => {
          const Icon = n.icon; const on = i === active;
          return (
            <Link key={n.href} href={n.href} onClick={(e) => { go(n.href); if (on && !e.defaultPrevented) window.scrollTo({ top: 0, behavior: "smooth" }); }} aria-label={n.label} aria-current={on ? "page" : undefined}
              className={`nav-tab relative flex h-[54px] w-1/6 flex-col items-center justify-center ${on ? "text-white" : "text-muted"}`}>
              <span className="nav-ico" data-on={on || undefined}>{n.href === "/profile" ? <Avatar size={26} /> : <Icon size={25} strokeWidth={2.4} />}</span>
              <span className="nav-label text-[11px] font-extrabold leading-none" data-on={on || undefined}>{n.short}</span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}

function HoverChip({ trigger, children, label }: { trigger: ReactNode; children: ReactNode; label: string }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const close = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("click", close);
    return () => document.removeEventListener("click", close);
  }, []);
  return (
    <div ref={ref} onMouseEnter={() => setOpen(true)} onMouseLeave={() => setOpen(false)}>
      <button aria-label={label} aria-expanded={open} onClick={() => setOpen(true)} onFocus={() => setOpen(true)}
        className={`flex h-11 items-center gap-1.5 rounded-xl px-1.5 text-[16px] font-extrabold hover:bg-surface min-[420px]:gap-2 min-[420px]:px-3 min-[420px]:text-[17px] ${open ? "bg-surface" : ""}`}>{trigger}</button>
      {open && (
        <motion.div initial={{ opacity: 0, y: -6, scale: 0.97 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={{ duration: 0.16, ease: [0.2, 0.8, 0.2, 1] }}
          className="absolute inset-x-0 top-full z-40 mt-1 max-h-[min(80vh,560px)] overflow-y-auto overflow-x-hidden rounded-2xl border-2 border-line bg-bg shadow-[0_12px_32px_rgba(20,20,40,.16)]" style={{ transformOrigin: "top center" }}>
          {children}
        </motion.div>
      )}
    </div>
  );
}

/** "3 ساعات" / "45 دقيقة" until the next heart, or null when full. */
function useHeartsCountdown() {
  const { hearts, heartsAt } = useApp();
  const now = useNow();
  if (hearts >= MAX_HEARTS || !now) return null;
  const ms = Math.max(0, heartsAt + HEART_REGEN_MS - now);
  if (ms < 3600000) { const m = Math.max(1, Math.ceil(ms / 60000)); return m <= 10 ? `${m} دقائق` : `${m} دقيقة`; }
  const h = Math.ceil(ms / 3600000);
  return h === 1 ? "ساعة" : h === 2 ? "ساعتين" : h <= 10 ? `${h} ساعات` : `${h} ساعة`;
}

export function StatsBar() {
  const s = useApp();
  const regen = useHeartsCountdown();
  const now = useNow();
  const today = useToday();
  const infinite = hasSuper(s.sub) || s.unlimitedUntil > now;
  const courseLabel = s.profile.role === "university" ? (s.subjects.find((x) => x.id === s.activeSubjectId)?.title ?? "موادّي") : s.profile.stage ? getCourse(s.profile.stage).short : "";
  const meta = metaOf(s.profile.subject ?? "arabic");
  const mySubjects = s.profile.stage ? subjectsFor(s.profile.stage, s.profile.branch) : [];
  const weekDays = !today ? [] : (() => {
    const d = new Date(today + "T00:00:00Z");
    const back = (d.getUTCDay() + 1) % 7;
    return WEEK.map((w, i) => {
      const day = new Date(d.getTime() + (i - back) * 86400000).toISOString().slice(0, 10);
      return { w, active: s.activeDays.includes(day), isToday: day === today };
    });
  })();
  const router = useRouter();
  return (
    <div className="relative flex items-center justify-between gap-1">
      {FREE_FOR_ALL ? (
        <Link href="/notes" aria-label="ملاحظاتي" className="flex h-9 items-center gap-1.5 rounded-xl bg-[linear-gradient(160deg,#142a80,#1f3fb5)] px-2.5 text-[13px] font-extrabold text-white shadow-[0_3px_0_#0e1f63] lg:hidden">
          <NotebookPen size={16} className="text-[#ffd35c]" /><span className="max-[379px]:hidden">ملاحظات</span>
        </Link>
      ) : tierOf(s.sub) === "free" && (
        <Link href="/super" aria-label="Super" className="flex h-9 items-center gap-1 rounded-xl bg-[linear-gradient(160deg,#142a80,#1f3fb5)] px-2.5 text-[13px] font-extrabold text-white shadow-[0_3px_0_#0e1f63] lg:hidden">
          <Crown size={16} className="text-[#ffd35c]" /><span className="max-[379px]:hidden">Super</span>
        </Link>
      )}
      <HoverChip label="المادة" trigger={s.profile.role === "university" ? <span className="grid h-7 min-w-7 place-items-center rounded-lg bg-accent px-1.5 text-[13px] text-on-accent">جامعة</span> : <span className="grid h-8 min-w-8 place-items-center rounded-lg px-1.5 text-[15px] text-white" style={{ background: meta.color, boxShadow: `inset 0 -3px 0 ${meta.lip}` }}>{meta.icon}</span>}>
        <div className="p-4">
          <p className="mb-2 text-[13px] font-bold text-muted">{s.profile.role === "university" ? "موادّي" : "موادّي الدراسية"}</p>
          {s.profile.role === "university" ? (
            <>
              {s.subjects.map((x) => (
                <button key={x.id} onClick={() => { s.setActiveSubject(x.id); router.push("/learn"); }} className={`mb-1 flex w-full items-center gap-3 rounded-xl px-3 py-3 font-bold ${x.id === s.activeSubjectId ? "bg-info-soft text-info" : "hover:bg-surface"}`}>{x.title}</button>
              ))}
              <Link href="/uni" className="flex items-center gap-3 rounded-xl px-3 py-3 font-bold text-muted hover:bg-surface"><Plus size={20} className="rounded-md border-2 border-line" />إضافة مادة</Link>
            </>
          ) : (
            <>
              <p className="mb-2 text-[13px] text-muted">{courseLabel && getCourse(s.profile.stage!).title}</p>
              <div className="max-h-[50vh] overflow-y-auto">
                {mySubjects.map((sub) => (
                  <button key={sub} onClick={() => { s.setProfile({ subject: sub }); router.push("/learn"); }} className={`mb-1 flex w-full items-center gap-3 rounded-xl px-3 py-2.5 font-bold ${sub === s.profile.subject ? "bg-info-soft text-info" : "hover:bg-surface"}`}>
                    <span className="grid h-8 w-8 place-items-center rounded-lg text-white" style={{ background: metaOf(sub).color }}>{metaOf(sub).icon}</span>{metaOf(sub).title}
                  </button>
                ))}
              </div>
              <Link href="/welcome?change=1" className="mt-1 flex items-center gap-3 rounded-xl px-3 py-3 font-bold text-muted hover:bg-surface"><Plus size={20} className="rounded-md border-2 border-line" />تغيير الصف أو الفرع</Link>
            </>
          )}
        </div>
      </HoverChip>
      <HoverChip label={`الشعلة ${s.streak}`} trigger={<><StreakIcon off={s.lastActiveDay !== today} /><span className={s.lastActiveDay === today ? "text-streak" : "text-muted"}>{s.streak}</span></>}>
        <div className="rounded-t-[14px] bg-streak p-5 text-white">
          <p className="text-[22px] font-extrabold">{s.streak === 0 ? "ما عندك شعلة بعد" : `شعلة ${daysAr(s.streak)}`}</p>
          <p className="mt-1 text-[15px] font-medium opacity-95">{s.lastActiveDay === today ? "أبقيت الشعلة مشتعلة اليوم. أحسنت!" : "أكمل درسًا اليوم حتى لا تنطفئ شعلتك."}</p>
          <div className="mt-4 flex justify-between rounded-xl bg-bg p-3">
            {weekDays.map((d, i) => (
              <div key={i} className="flex flex-col items-center gap-1">
                <span className={`text-[13px] font-bold ${d.isToday ? "text-streak" : "text-muted"}`}>{d.w}</span>
                <span className={`h-7 w-7 rounded-full ${d.active ? "bg-streak" : "bg-locked"}`} />
              </div>
            ))}
          </div>
        </div>
        <div className="p-4 text-[15px]">
          {s.lostStreak && dayDiff(s.lostStreak.day, today) <= 2 && (
            <div className="mb-3 rounded-xl bg-gold-soft p-3">
              <p className="font-bold text-gold">ضاعت شعلة {daysAr(s.lostStreak.value)}!</p>
              <button className="btn3d gold mt-2 w-full" disabled={s.gems < REPAIR_COST} onClick={() => s.repairStreak()}>رجّعها · <GemIcon size={18} />{REPAIR_COST}</button>
            </div>
          )}
          <p className="font-bold text-strong">جمّدات الشعلة: {s.freezes}/2</p>
          <p className="text-muted">تحمي شعلتك إذا فاتك يوم واحد.</p>
          <Link href="/shop" className="btn3d info mt-3 w-full">إلى المتجر</Link>
        </div>
      </HoverChip>
      <HoverChip label={`الجواهر ${s.gems}`} trigger={<><GemIcon /><span className="text-gem">{s.gems >= 10000 ? `${Math.floor(s.gems / 1000)}K` : s.gems}</span></>}>
        <div className="flex items-center gap-4 p-5">
          <div className="grid h-20 w-20 place-items-center rounded-2xl bg-info-soft"><GemIcon size={44} /></div>
          <div><p className="text-[20px] font-extrabold text-strong">الجواهر</p><p className="text-muted">لديك {gemsAr(s.gems)}</p><Link href="/shop" className="font-bold text-info">افتح المتجر</Link></div>
        </div>
      </HoverChip>
      <HoverChip label={infinite ? "قلوب غير محدودة" : `القلوب ${s.hearts}`} trigger={<><HeartIcon off={!infinite && s.hearts === 0} /><span className="text-heart">{infinite ? <span className="text-[22px] leading-none">∞</span> : s.hearts}</span></>}>
        {infinite ? (
          <div className="p-5 text-center">
            <p className="text-[20px] font-extrabold text-strong">قلوب غير محدودة</p>
            <div className="my-3 flex justify-center"><HeartIcon size={48} /></div>
            <p className="font-bold text-muted">{hasSuper(s.sub) ? "مشمولة باشتراكك. اغلط وتعلّم براحتك." : "فعّالة لحد ما يخلص الوقت."}</p>
          </div>
        ) : (
        <div className="p-5 text-center">
          <p className="text-[20px] font-extrabold text-strong">القلوب</p>
          <div className="my-3 flex justify-center gap-2">{Array.from({ length: MAX_HEARTS }).map((_, i) => <HeartIcon key={i} size={30} off={i >= s.hearts} />)}</div>
          <p className="font-bold text-strong">{s.hearts >= MAX_HEARTS ? "قلوبك ممتلئة. يلا نتعلّم!" : <>قلب جديد خلال <span className="text-danger">{regen}</span></>}</p>
          <div className="mt-4 space-y-2 text-start">
            <button disabled={s.hearts >= MAX_HEARTS || s.gems < REFILL_COST} onClick={() => s.refillHearts()} className="choice flex w-full items-center justify-between px-4 py-3 disabled:opacity-50">
              <span className="flex items-center gap-2 font-bold"><HeartIcon size={20} />ملء القلوب</span><span className="flex items-center gap-1 font-bold text-gem"><GemIcon size={18} />{REFILL_COST}</span>
            </button>
            <Link href="/shop" className="choice flex w-full items-center justify-between px-4 py-3">
              <span className="flex items-center gap-2 font-bold"><Inf size={20} className="text-accent" />قلوب غير محدودة لساعة</span><span className="flex items-center gap-1 font-bold text-gem"><GemIcon size={18} />450</span>
            </Link>
            <Link href="/learn" className="choice flex w-full items-center gap-2 px-4 py-3 font-bold"><HeartIcon size={20} />تمرّن على درس مكتمل لتكسب قلبًا</Link>
          </div>
        </div>
        )}
      </HoverChip>
    </div>
  );
}

/** Happy hour, streak repair offer and "practise my mistakes". */
/** Super promo card — desktop side column only, free users only (right under the stats). */
function SuperPromo() {
  const s = useApp();
  if (FREE_FOR_ALL) return (
    <section className="card p-5">
      <div className="flex items-start gap-4">
        <div className="flex-1">
          <h2 className="display text-[22px] text-strong">ملاحظاتي</h2>
          <p className="mt-1 text-[15px] leading-snug text-muted">ورقة ما تخلص، واكتب فوق ملازمك مباشرة.</p>
        </div>
        <span className="grid h-16 w-16 shrink-0 place-items-center rounded-2xl bg-[linear-gradient(160deg,#142a80,#1f3fb5)] text-[#ffd35c] shadow-[0_4px_0_#0e1f63]"><NotebookPen size={34} /></span>
      </div>
      <Link href="/notes" className="btn3d mt-5 w-full">افتح ملاحظاتي</Link>
    </section>
  );
  if (tierOf(s.sub) !== "free") return null;
  return (
    <section className="card p-5">
      <div className="flex items-start gap-4">
        <div className="flex-1">
          <h2 className="display text-[22px] text-strong">افتح كل المنهج</h2>
          <p className="mt-1 text-[15px] leading-snug text-muted">كل الوحدات، قلوب ما تخلص، وتمرين خاص على أخطائك.</p>
        </div>
        <span className="grid h-16 w-16 shrink-0 place-items-center rounded-2xl bg-[linear-gradient(160deg,#142a80,#1f3fb5)] text-[#ffd35c] shadow-[0_4px_0_#0e1f63]"><Crown size={34} /></span>
      </div>
      <Link href="/super" className="btn3d mt-5 w-full">شوف الخطتين</Link>
    </section>
  );
}

/** Happy hour, streak repair and "practise my mistakes" — shown in the desktop side column and on the plan page. */
export function PracticeCards() {
  const s = useApp();
  const now = useNow();
  const today = useToday();
  const happy = now > 0 && isHappyHour(now);
  const bank = s.mistakeBank?.length ?? 0;
  const canRepair = s.lostStreak && today && dayDiff(s.lostStreak.day, today) <= 2;
  return (
    <>
      {happy && <section className="card flex items-center gap-3 border-gold-btn bg-gold-soft p-4"><span className="text-[28px]">⚡</span><div><p className="font-extrabold text-gold">ساعة السعادة!</p><p className="text-[13px] text-gold">XP مضاعف لكل الدروس لحد الساعة 9 بالليل.</p></div></section>}
      {canRepair && (
        <section className="card p-4">
          <p className="font-extrabold text-strong">ضاعت شعلتك ({daysAr(s.lostStreak!.value)})</p>
          <p className="text-[13px] text-muted">عندك فرصة ترجعها خلال يومين.</p>
          <button className="btn3d gold mt-3 w-full" disabled={!hasSuper(s.sub) && s.gems < REPAIR_COST} onClick={() => s.repairStreak()}>إصلاح الشعلة · {hasSuper(s.sub) ? "مجانًا" : <><GemIcon size={18} />{REPAIR_COST}</>}</button>
        </section>
      )}
      {bank > 0 && (
        <section className="card flex items-center gap-3 p-4">
          <span className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-danger-soft text-[22px] font-extrabold text-danger">{bank}</span>
          <div className="flex-1"><p className="font-extrabold text-strong">تمرّن على أخطائك</p><p className="text-[13px] text-muted">راجع الأسئلة اللي غلطت بيها</p></div>
          <Link href={canUse("super", s.sub) ? "/lesson/mistakes" : "/super"} className="btn3d !min-h-10 !px-4 text-[14px]">{canUse("super", s.sub) ? "ابدأ" : <><Crown size={16} />Super</>}</Link>
        </section>
      )}
    </>
  );
}

function Rail() {
  const s = useApp();
  const quests = questList(s.profile.dailyGoal);
  const today = useToday();
  const t = s.today.day === today ? s.today : { xp: 0, lessons: 0, bestCombo: 0 };
  const q = quests[0];
  return (
    <aside className="sticky top-0 hidden h-screen w-[368px] shrink-0 flex-col gap-5 overflow-y-auto px-6 py-5 lg:flex print:!hidden [&>*]:shrink-0">
      <StatsBar />
      <SuperPromo />
      <CoachCard />
      {s.lessonsDone < 3 ? (
        <section className="card p-5">
          <h2 className="display text-[22px] text-strong">افتح لوحة المتصدرين!</h2>
          <div className="mt-4 flex items-center gap-4">
            <div className="grid h-14 w-12 place-items-center rounded-xl bg-locked text-locked-lip"><Lock size={24} /></div>
            <p className="text-muted">أكمل {lessonsAr(3 - s.lessonsDone)} بعد حتى تبدأ المنافسة</p>
          </div>
        </section>
      ) : (
        <section className="card p-5">
          <div className="flex items-center justify-between"><h2 className="display text-[22px] text-strong">الدوري {LEAGUES[s.tier]}</h2><Link href="/leaderboard" className="font-bold text-info">عرض الدوري</Link></div>
          <p className="mt-3 text-muted">جمعت {s.weekXp} XP هذا الأسبوع.</p>
        </section>
      )}
      <section className="card p-5">
        <div className="flex items-center justify-between"><h2 className="display text-[22px] text-strong">مهام اليوم</h2><Link href="/quests" className="font-bold text-info">عرض الكل</Link></div>
        <div className="mt-4 flex items-center gap-4">
          <span className="text-[34px]" aria-hidden>⚡</span>
          <div className="flex-1">
            <p className="mb-2 font-bold text-strong">{q.title}</p>
            <div className="relative"><ProgressBar value={Math.min(1, t.xp / q.target)} combo={5} /><span dir="ltr" className="absolute inset-0 grid place-items-center text-[12px] font-bold text-gold">{Math.min(t.xp, q.target)} / {q.target}</span></div>
          </div>
        </div>
      </section>
      {!s.hasAccount && (
        <section className="card p-5">
          <h2 className="display text-[22px] text-strong">احفظ تقدّمك بحساب مجاني</h2>
          <Link href="/signup" className="btn3d mt-4 w-full">إنشاء حساب</Link>
          <Link href="/signup?mode=login" className="btn3d info mt-3 w-full">تسجيل الدخول</Link>
        </section>
      )}
      <footer className="flex flex-wrap justify-center gap-x-4 gap-y-1 px-4 text-[13px] font-bold text-muted">
        <Link href="/about">عن {APP_NAME}</Link><Link href="/about#privacy">الخصوصية</Link><Link href="/about#terms">الشروط</Link>
      </footer>
    </aside>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const rail = !usePathname().startsWith("/leaderboard");
  const hydrated = useHydrated();
  const onboarded = useApp((s) => s.onboarded);
  const regen = useApp((s) => s.regenHearts);
  const router = useRouter();
  useEffect(() => { if (hydrated && !onboarded) router.replace("/"); }, [hydrated, onboarded, router]);
  useEffect(() => { if (hydrated) regen(); }, [hydrated, regen]);
  if (!hydrated || !onboarded) return <Splash />;
  return (
    <div className="flex min-h-dvh">
      <SideNav />
      <main className="flex min-w-0 flex-1 justify-center gap-12 pb-28 md:pb-0">
        <div className="w-full max-w-[600px] px-4 pt-0 md:px-6">
          <div className="sticky top-0 z-20 -mx-4 border-b-2 border-line bg-bg px-2 py-2 lg:hidden print:hidden"><StatsBar /></div>
          {children}
        </div>
        {rail && <Rail />}
      </main>
      <BottomNav />
    </div>
  );
}

export const LOADING_TIPS = [
  "المراجعة بعد يوم من الدرس تثبّت المعلومة أكثر من ساعة دراسة بليلة الامتحان.",
  "١٥ دقيقة كل يوم أحسن من ٣ ساعات بيوم واحد بالأسبوع.",
  "إذا غلطت بسؤال، راح يرجعلك بآخر الدرس حتى تثبّته.",
  "حل أسئلة السنوات السابقة من أقوى طرق التحضير للوزاري.",
  "النوم الكافي قبل الامتحان يحسّن التركيز والتذكّر.",
  "اشرح الدرس بصوت عالي كأنك تدرّس غيرك، وراح تحفظه أسرع.",
  "الشعلة تكبر كل يوم تكمل بيه درس. لا تخليها تنطفي!",
];

/** Loading screen shown before a lesson starts: centred emblem, "loading" and a study tip. */
export function Splash({ line = LOADING_TIPS[0] }: { line?: string }) {
  return (
    <div className="grid min-h-dvh place-items-center bg-bg p-8 text-center">
      <div className="flex flex-col items-center gap-5">
        <DotsLoader size={104} />
        <p className="settle max-w-sm text-[19px] font-bold leading-relaxed text-strong">{line}</p>
      </div>
    </div>
  );
}
