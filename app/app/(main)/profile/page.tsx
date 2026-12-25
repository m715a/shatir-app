"use client";
import { forgetBehavior } from "@/lib/behavior";

import Link, { useRouter } from "@/lib/nav";
import { useState } from "react";
import { Zap, Trophy, BookCheck, Pencil, Award } from "lucide-react";
import { Avatar, StreakIcon } from "@/components/ui";
import { AvatarPicker } from "@/components/avatar-picker";
import { PLANS_ON } from "@/lib/brand";
import { AiSwitch, ReminderSwitch } from "@/components/native-settings";
import { useApp, LEAGUES, tierOf, PLANS } from "@/lib/store";
import { Crown } from "lucide-react";
import { subjectPaths, buildSubjectPath, getCourse, nodeStates } from "@/lib/engine";
import { metaOf, subjectsFor } from "@/lib/subjects";
import { Wall } from "@/components/coach";
import { signOutCloud, deleteAccountCloud, saveIdentity } from "@/lib/cloud";
import { AnimatePresence } from "framer-motion";
import { ChangeForm } from "@/components/password";
import { Sheet } from "@/components/uni";

export default function Profile() { return <Inner />; }

function Inner() {
  const s = useApp();
  const on = (k: "haptics" | "dark" | "reducedMotion" | "personal") => (k === "personal" ? s.settings?.personal !== false : !!s.settings?.[k]);
  const router = useRouter();
  const [edit, setEdit] = useState(false); const [saving, setSaving] = useState(false); const [allAch, setAllAch] = useState(false); const [pwOpen, setPwOpen] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const [name, setName] = useState(s.profile.name);
  const [avatar, setAvatar] = useState(s.profile.avatar);
  const stats = [
    { icon: <StreakIcon size={28} />, v: s.streak, l: `أيام الشعلة (الأطول ${s.longestStreak})` },
    { icon: <Zap size={28} className="text-gold-btn" fill="currentColor" />, v: s.xp, l: "مجموع XP" },
    { icon: <Trophy size={28} className="text-gold-btn" />, v: s.lessonsDone >= 3 ? LEAGUES[s.tier] : "—", l: "الدوري الحالي" },
    { icon: <BookCheck size={28} className="text-success-btn" />, v: s.lessonsDone, l: "دروس مكتملة" },
  ];
  // 12 achievements, each with 3 levels
  const lvl = (v: number, steps: number[]) => { const l = steps.filter((x) => v >= x).length; const next = steps[Math.min(l, steps.length - 1)]; return { l, p: l >= steps.length ? 1 : v / next, next }; };
  const subjectsTouched = Object.keys(s.stats).filter((k) => k.includes("_")).length;
  const totalAnswered = Object.values(s.stats).reduce((a, x) => a + x.correct, 0);
  const ach = [
    { t: "مشتعل", d: "أطول شعلة", v: s.longestStreak, steps: [7, 30, 100] },
    { t: "بلا أخطاء", d: "دروس بدقة 100%", v: s.perfectLessons, steps: [5, 25, 100] },
    { t: "جامع النقاط", d: "مجموع XP", v: s.xp, steps: [500, 2500, 10000] },
    { t: "المجتهد", d: "دروس مكتملة", v: s.lessonsDone, steps: [10, 50, 200] },
    { t: "شامل", d: "مواد درستها", v: subjectsTouched, steps: [2, 4, 7] },
    { t: "الدقيق", d: "إجابات صحيحة", v: totalAnswered, steps: [100, 500, 2000] },
    { t: "أسطوري", d: "وحدات أسطورية", v: Object.keys(s.legendary ?? {}).length, steps: [1, 5, 15] },
    { t: "صاحب الهمة", d: "تحديات شهرية", v: s.monthly?.badges?.length ?? 0, steps: [1, 3, 6] },
    { t: "المنافس", d: "أعلى دوري", v: s.tier + 1, steps: [3, 6, 10] },
    { t: "المخطط", d: "مهام الخطة المنجزة", v: Object.values(s.plan.done).reduce((a, x) => a + x.length, 0), steps: [10, 50, 200] },
    { t: "الثري", d: "جواهر", v: s.gems, steps: [1000, 3000, 10000] },
    { t: "المراجع", d: "أخطاء صحّحتها", v: Math.max(0, (s.stats["mistakes"]?.correct ?? 0)), steps: [10, 50, 200] },
  ].map((a) => ({ ...a, ...lvl(a.v, a.steps) }));
  const near = [...ach].sort((a, b) => (b.p < 1 ? b.p : -1) - (a.p < 1 ? a.p : -1)).slice(0, 4); // the ones closest to their next level
  return (
    <div className="py-6">
      <div className="flex items-center gap-6 border-b-2 border-line pb-8">
        <Avatar size={110} />
        <div className="flex-1">
          <h1 className="text-[26px] font-extrabold text-strong">{s.profile.name || "زائر"}</h1>
          <p className="text-muted">{s.profile.role === "university" ? `طالب جامعي · ${s.profile.major}` : s.profile.stage ? getCourse(s.profile.stage).title + (s.profile.branch ? ` · ${s.profile.branch === "literary" ? "أدبي" : s.profile.branch === "applied" ? "تطبيقي" : "علمي"}` : "") : ""}</p>
          {!s.hasAccount && <Link href="/signup" className="mt-2 inline-block font-bold text-info">أنشئ حسابًا وضع صورتك</Link>}
        </div>
        <button onClick={() => { setAvatar(s.profile.avatar); setName(s.profile.name); setMsg(null); setEdit(!edit); }} aria-label="تعديل الملف" className="btn3d secondary !min-h-11 !px-3"><Pencil size={18} /></button>
      </div>
      {edit && (
        <form className="card mt-6 space-y-4 p-5" onSubmit={async (e) => {
          e.preventDefault(); if (saving) return;
          setSaving(true); setMsg(null);
          const err = await saveIdentity(name.trim(), avatar);
          setSaving(false); setMsg(err ? { ok: false, t: err } : { ok: true, t: "انحفظ ملفك." });
          if (!err) setEdit(false);
        }}>
          <AvatarPicker value={avatar} onChange={setAvatar} name={name} />
          <label className="block"><span className="font-bold text-strong">الاسم</span>
            <input value={name} onChange={(e) => setName(e.target.value)} maxLength={40} className="mt-2 w-full rounded-2xl border-2 border-line bg-surface px-4 py-3 outline-none focus:border-info" /></label>
          <button className="btn3d w-full" disabled={saving}>{saving ? "نحفظ…" : "حفظ"}</button>
        </form>
      )}
      {msg && <p role={msg.ok ? "status" : "alert"} className={`mt-4 rounded-2xl p-3 text-center font-bold ${msg.ok ? "bg-success-soft text-success" : "bg-danger-soft text-danger"}`}>{msg.t}</p>}
      <MyWall />
      {(PLANS_ON || tierOf(s.sub) !== "free") && <SubscriptionCard />}
      <h2 className="mt-8 display text-[24px] text-strong">إحصائياتي</h2>
      <div className="mt-4 grid grid-cols-2 gap-3">
        {stats.map((x) => (<div key={x.l} className="card flex items-center gap-3 p-4">{x.icon}<div><p className="text-[20px] font-extrabold text-strong">{x.v}</p><p className="text-[13px] text-muted">{x.l}</p></div></div>))}
      </div>
      <button onClick={() => setAllAch(true)} className="card mt-8 block w-full p-4 text-start hover:bg-surface">
        <span className="flex items-center justify-between"><b className="display text-[24px] font-normal text-strong">الإنجازات</b><span className="font-bold text-info">الكل ({ach.reduce((a, x) => a + x.l, 0)} من {ach.length * 3})</span></span>
        <span className="mt-3 grid grid-cols-4 gap-2">{near.map((a) => <Badge key={a.t} a={a} />)}</span>
      </button>
      <AnimatePresence>{pwOpen && s.cloud.email && <Sheet title="تغيير كلمة المرور" onClose={() => setPwOpen(false)}><ChangeForm email={s.cloud.email} onDone={() => void signOutCloud()} /></Sheet>}</AnimatePresence>
      <AnimatePresence>{allAch && (
        <Sheet title="الإنجازات" onClose={() => setAllAch(false)}>
          <div className="grid grid-cols-3 gap-x-2 gap-y-5 sm:grid-cols-4">{ach.map((a) => <Badge key={a.t} a={a} full />)}</div>
        </Sheet>
      )}</AnimatePresence>
      <h2 className="mt-10 display text-[24px] text-strong">الإعدادات</h2>
      <div className="card mt-4 divide-y-2 divide-line">
        <label className="flex items-center justify-between p-4"><span className="font-bold">الهدف اليومي</span>
          <select value={s.profile.dailyGoal} onChange={(e) => s.setProfile({ dailyGoal: Number(e.target.value) })} className="rounded-xl border-2 border-line bg-bg px-3 py-2 font-bold">
            {[5, 10, 15, 20].map((m) => <option key={m} value={m}>{m} {m <= 10 ? "دقائق" : "دقيقة"}</option>)}
          </select></label>
        {([["haptics", "الاهتزاز", "اهتزاز خفيف بالجوال عند الإجابة"], ["dark", "الوضع الليلي", "ألوان داكنة مريحة للعين"], ["reducedMotion", "تقليل الحركة", "يوقف الأنيميشن والقصاصات"], ["personal", "تخصيص التجربة", "نتعلم من طريقة دراستك حتى نضبط طول الدروس ونوعها. إذا طفيته ينمسح اللي جمعناه"]] as const).map(([k, t, d]) => (
          <label key={k} className="flex cursor-pointer items-center justify-between gap-4 p-4">
            <span><span className="block font-bold text-strong">{t}</span><span className="text-[13px] text-muted">{d}</span></span>
            <button type="button" role="switch" aria-checked={on(k)} aria-label={t} onClick={() => (k === "personal" && s.settings?.personal !== false ? forgetBehavior() : s.setSettings({ [k]: !on(k) }))}
              className={`relative h-8 w-14 shrink-0 rounded-full transition-colors ${on(k) ? "bg-accent" : "bg-locked"}`}>
              <span className={`absolute top-1 h-6 w-6 rounded-full bg-white shadow transition-all ${on(k) ? "right-7" : "right-1"}`} />
            </button>
          </label>
        ))}
        <AiSwitch /><ReminderSwitch />
        {s.profile.role === "school" && <Link href="/welcome?change=1" className="block p-4 font-bold text-info">تغيير الصف أو الفرع</Link>}
        {s.profile.role === "school" && <p className="p-4 text-[13px] text-muted">موادّك: {Object.keys(s.stats).filter((k) => k.includes("_")).map((k) => metaOf(k.split("_").slice(1).join("_")).title).filter(Boolean).join("، ") || "ابدأ أول درس"}</p>}
        {s.cloud.online && s.hasAccount && <p className="p-4 text-[13px] text-muted">مسجّل بـ <span dir="ltr">{s.cloud.email}</span></p>}
        {s.cloud.online && s.hasAccount && s.cloud.email && !s.cloud.noPassword && <button onClick={() => setPwOpen(true)} className="block w-full p-4 text-start font-bold text-strong">تغيير كلمة المرور</button>}
        {s.cloud.online && s.hasAccount && <button onClick={() => void signOutCloud()} className="block w-full p-4 text-start font-bold text-info">تسجيل الخروج</button>}
        {s.cloud.online
          ? <button onClick={() => { if (confirm("راح ينحذف حسابك وكل تقدّمك وملفاتك نهائيًا من الخادم، وما يرجع. متأكد؟")) void deleteAccountCloud(); }} className="block w-full p-4 text-start font-bold text-danger">حذف حسابي نهائيًا</button>
          : <button onClick={() => { if (confirm("راح ينمسح كل تقدّمك على هذا الجهاز. متأكد؟")) { s.resetAll(); router.push("/"); } }} className="block w-full p-4 text-start font-bold text-danger">مسح التقدّم والبدء من جديد</button>}
      </div>
    </div>
  );
}

type Ach = { t: string; d: string; v: number; l: number; p: number; next: number };
/** One achievement: a medal, its level and how far the next one is. */
function Badge({ a, full }: { a: Ach; full?: boolean }) {
  return (
    <span className="flex min-w-0 flex-col items-center text-center">
      <span className={`grid h-12 w-12 place-items-center rounded-2xl ${a.l ? "bg-gold-btn text-[#2b1d00]" : "bg-locked text-muted"}`}><Award size={24} /></span>
      <span className="mt-1.5 text-[13px] font-extrabold leading-tight text-strong">{a.t}</span>
      {full && <span className="text-[12px] leading-tight text-muted">{a.d}</span>}
      <span className="mt-1.5 h-1.5 w-12 overflow-hidden rounded-full bg-locked"><span className="block h-full rounded-full bg-gold-btn" style={{ width: `${Math.min(1, a.p) * 100}%` }} /></span>
      <span dir="ltr" className="mt-1 text-[12px] font-bold text-muted">{a.p >= 1 ? "✓" : `${a.v} / ${a.next}`}</span>
    </span>
  );
}

function MyWall() {
  const s = useApp(); const [all, setAll] = useState(false);
  const courses = s.profile.role === "university"
    ? s.subjects.flatMap((x) => subjectPaths(x).map((path) => ({ path, progress: x.progress, name: x.title })))
    : s.profile.stage ? subjectsFor(s.profile.stage, s.profile.branch).map((sub) => ({ path: buildSubjectPath(s.profile.stage!, s.profile.branch, sub), progress: s.progress, name: metaOf(sub).title })) : [];
  const bricks = courses.flatMap(({ path, progress, name }) => {
    const st = nodeStates(path, progress);
    return path.units.flatMap((u) => u.nodes.filter((n) => n.type !== "chest").map((n) => ({ key: n.id, color: u.color, lip: u.lip, review: n.type === "review", done: st[n.id] === "done", title: `${name}: ${u.title}` })));
  });
  if (!bricks.length) return null;
  const done = bricks.filter((r) => r.done).length;
  // two rows are enough here: the ones being built now. The whole wall opens on tap.
  const at = Math.max(0, Math.min(Math.floor(Math.max(0, bricks.findIndex((b) => !b.done)) / 13) * 13, bricks.length - 26));
  return (
    <section className="card mt-6 p-4">
      <div className="mb-3 flex items-center justify-between"><h2 className="display text-[24px] text-strong">جداريتي</h2><p className="font-bold text-muted"><span className="text-accent">{done}</span> من {bricks.length} درس</p></div>
      <Wall bricks={all ? bricks : bricks.slice(at, at + 26)} />
      {bricks.length > 26 && <button aria-expanded={all} onClick={() => setAll(!all)} className="mt-1 min-h-11 w-full font-bold text-info">{all ? "صغّرها" : "شوف الجدارية كاملة"}</button>}
    </section>
  );
}

function SubscriptionCard() {
  const s = useApp();
  const tier = tierOf(s.sub);
  return (
    <section className="mt-8">
      <h2 className="display text-[24px] text-strong">اشتراكي</h2>
      <div className="card mt-4 flex items-center gap-4 p-5">
        <span className={`grid h-14 w-14 shrink-0 place-items-center rounded-2xl ${tier === "free" ? "bg-surface text-muted" : "bg-[linear-gradient(160deg,#142a80,#1f3fb5)] text-[#ffd35c]"}`}><Crown size={28} /></span>
        <div className="flex-1">
          <p className="font-extrabold text-strong">{tier === "free" ? "الخطة المجانية" : `${tier === "max" ? "Max" : "Super"}${s.sub.plan ? ` — ${PLANS[s.sub.plan].label.split("— ")[1]}` : ""}`}</p>
          <p className="text-[13px] text-muted">{tier === "free" ? "كل الدروس مفتوحة إلك." : `${s.sub.renews ? "يتجدد" : "ينتهي"} بتاريخ ${new Date(s.sub.until).toLocaleDateString("ar-IQ")}${s.sub.demo ? " · تفعيل تجريبي" : ""}`}</p>
        </div>
        {!s.sub.renews
          ? PLANS_ON && <Link href="/super" className="btn3d gold !min-h-10 !px-4 text-[14px]">{tier === "free" ? "ترقية" : "تمديد"}</Link>
          : <button className="btn3d secondary !min-h-10 !px-4 text-[14px] !text-danger" onClick={() => { if (confirm("يتوقف التجديد، ويبقى اشتراكك شغّال لآخر يوم. تلغي؟")) s.cancelSub(); }}>إلغاء</button>}
      </div>
    </section>
  );
}
