"use client";
import { useState } from "react";
import { Snowflake, Infinity as Inf, Rocket, Crown, FolderPlus, FileText } from "lucide-react";
import Link from "@/lib/nav";
import { PLANS_ON } from "@/lib/brand";
import { useNow, useToday } from "@/lib/hooks";
import { GemIcon, HeartIcon } from "@/components/ui";
import { useApp, REFILL_COST, FREEZE_COST, MAX_HEARTS, UNLIMITED_COST, XP_BOOST_COST, PLANS, SUB_GEMS, ROOM_COST, ROOM_ADD, ROOM_MAX, STUDY_COST, STUDY_ADD, STUDY_MAX, hasSuper } from "@/lib/store";

export default function Shop() { return <Inner />; }

function Inner() {
  const s = useApp();
  const [msg, setMsg] = useState<string | null>(null);
  const flash = (m: string) => { setMsg(m); setTimeout(() => setMsg(null), 2200); };
  const now = useNow();
  const today = useToday(), read = s.studyPacks.day === today ? s.studyPacks.n : 0;
  const left = (until: number) => Math.max(0, Math.round((until - now) / 60000));
  return (
    <div className="py-6">
      <div className="flex items-center justify-between"><h1 className="text-[26px] font-extrabold text-strong">المتجر</h1><span className="flex items-center gap-1 text-[20px] font-extrabold text-gem"><GemIcon />{s.gems}</span></div>
      <p className="mt-1 text-muted">اجمع الجواهر من المهام اليومية، الصناديق، الدروس بلا أخطاء، وإنجازات الشعلة. وكل ما تلعب أكثر باليوم تكسب أكثر.</p>
      {PLANS_ON && <Link href="/super" className="mt-6 flex flex-wrap items-center gap-4 rounded-2xl bg-[linear-gradient(160deg,#0e1f63,#1f3fb5)] p-5 text-white shadow-[0_4px_0_#0e1f63]">
        <span className="grid h-14 w-14 shrink-0 place-items-center rounded-2xl bg-white/15 text-[#ffd35c]"><Crown size={30} /></span>
        <span className="min-w-0 flex-1 basis-[180px]"><span className="block text-[18px] font-extrabold">Super و Max</span><span className="text-[14px] text-white/85">قلوب غير محدودة، ولحد {SUB_GEMS.max} جوهرة هدية كل شهر، ومساحة رفع أكبر. من {PLANS.super_1m.price}$ بالشهر.</span></span>
        <span className="btn3d white !min-h-10 w-full !px-4 text-[14px] sm:w-auto">شوف الخطط</span>
      </Link>}
      <h2 className="mt-8 border-b-2 border-line pb-3 display text-[24px] text-strong">القلوب</h2>
{hasSuper(s.sub) ? (
        <div className="flex items-center gap-4 border-b-2 border-line py-6"><div className="grid w-20 place-items-center"><HeartIcon size={56} /></div><div className="flex-1"><p className="text-[18px] font-extrabold text-strong">قلوب غير محدودة ∞</p><p className="mt-1 text-muted">مشمولة باشتراكك. اغلط وتعلّم براحتك.</p></div></div>
      ) : (<>
            <Row icon={<HeartIcon size={56} />} title="ملء القلوب" desc="رجّع قلوبك كاملة حتى تتعلّم بدون خوف من الأخطاء."
        action={<button className="btn3d secondary" disabled={s.hearts >= MAX_HEARTS || s.gems < REFILL_COST} onClick={() => s.refillHearts() && flash("رجعت قلوبك كاملة!")}>
          {s.hearts >= MAX_HEARTS ? "ممتلئة" : <><GemIcon size={18} /><span className="text-gem">{REFILL_COST}</span></>}</button>} />
      <Row icon={<Inf size={56} className="text-accent" />} title={<>قلوب غير محدودة لساعة {left(s.unlimitedUntil) > 0 && <span className="mr-2 rounded-lg bg-accent-soft px-2 py-0.5 text-[13px] text-accent">فعّالة · {left(s.unlimitedUntil)} د</span>}</>} desc="اغلط براحتك، ما تخسر قلوب لمدة ساعة كاملة."
        action={<button className="btn3d secondary" disabled={s.gems < UNLIMITED_COST} onClick={() => s.buyUnlimited() && flash("قلوب غير محدودة لمدة ساعة!")}><GemIcon size={18} /><span className="text-gem">{UNLIMITED_COST}</span></button>} />
      </>)}
      <h2 className="mt-8 border-b-2 border-line pb-3 display text-[24px] text-strong">المعزّزات</h2>
      <Row icon={<Rocket size={56} className="text-gold-btn" />} title={<>مضاعف XP {left(s.xpBoostUntil) > 0 && <span className="mr-2 rounded-lg bg-gold-soft px-2 py-0.5 text-[13px] text-gold">فعّال · {left(s.xpBoostUntil)} د</span>}</>} desc="ضاعف نقاط XP لكل الدروس خلال 15 دقيقة، وتقدّم بالدوري أسرع."
        action={<button className="btn3d secondary" disabled={s.gems < XP_BOOST_COST} onClick={() => s.buyXpBoost() && flash("مضاعف XP شغّال 15 دقيقة!")}><GemIcon size={18} /><span className="text-gem">{XP_BOOST_COST}</span></button>} />
      <h2 className="mt-8 border-b-2 border-line pb-3 display text-[24px] text-strong">رفع المواد</h2>
      <Row icon={<FileText size={56} className="text-info-btn" />} title={<>قراءة أكثر اليوم <span dir="ltr" className="mr-2 inline-block rounded-lg bg-success-soft px-2 py-0.5 text-[13px] text-success">{read} / {STUDY_MAX}</span></>} desc={`الذكاء الاصطناعي يقرا ${STUDY_ADD} أجزاء زيادة من محاضراتك اليوم ويكتب منها أسئلة.`}
        action={<button className="btn3d secondary" disabled={!s.cloud.online || read >= STUDY_MAX || s.gems < STUDY_COST} onClick={() => s.buyStudy() && flash("زاد حد القراءة لليوم")}>
          {read >= STUDY_MAX ? "وصلت الحد" : <><GemIcon size={18} /><span className="text-gem">{STUDY_COST}</span></>}</button>} />
      <Row icon={<FolderPlus size={56} className="text-success-btn" />} title={<>مساحة رفع أكبر <span dir="ltr" className="mr-2 inline-block rounded-lg bg-success-soft px-2 py-0.5 text-[13px] text-success">{s.roomPacks} / {ROOM_MAX}</span></>} desc={`${ROOM_ADD} ملف و${ROOM_ADD} ميغا زيادة تنحفظ بحسابك، وتبقى إلك دائمًا.`}
        action={<button className="btn3d secondary" disabled={!s.cloud.online || s.roomPacks >= ROOM_MAX || s.gems < ROOM_COST} onClick={() => s.buyRoom() && flash("كبرت مساحة الرفع")}>
          {s.roomPacks >= ROOM_MAX ? "كاملة" : <><GemIcon size={18} /><span className="text-gem">{ROOM_COST}</span></>}</button>} />
      <h2 className="mt-8 border-b-2 border-line pb-3 display text-[24px] text-strong">حماية الشعلة</h2>
      <Row icon={<Snowflake size={56} className="text-gem" />} title={<>جمّاد الشعلة <span dir="ltr" className="mr-2 inline-block rounded-lg bg-success-soft px-2 py-0.5 text-[13px] text-success">{s.freezes} / 2</span></>} desc="يحافظ على شعلتك إذا غبت يومًا كاملًا."
        action={<button className="btn3d secondary" disabled={s.freezes >= 2 || s.gems < FREEZE_COST} onClick={() => s.buyFreeze() && flash("تم تجهيز جمّاد الشعلة")}>
          {s.freezes >= 2 ? "مجهّز" : <><GemIcon size={18} /><span className="text-gem">{FREEZE_COST}</span></>}</button>} />
      {msg && <div role="status" className="fixed bottom-24 left-1/2 z-40 -translate-x-1/2 rounded-2xl bg-[#141b3c] px-5 py-3 font-bold text-white anim-rise">{msg}</div>}
    </div>
  );
}

function Row({ icon, title, desc, action }: { icon: React.ReactNode; title: React.ReactNode; desc: string; action: React.ReactNode }) {
  return (
    <div className="flex items-center gap-3 border-b-2 border-line py-6 sm:gap-5">
      <div className="grid w-14 shrink-0 place-items-center sm:w-20 [&>svg]:h-11 [&>svg]:w-11 sm:[&>svg]:h-14 sm:[&>svg]:w-14">{icon}</div>
      <div className="min-w-0 flex-1"><p className="text-[18px] font-extrabold text-strong">{title}</p><p className="mt-1 text-muted">{desc}</p></div>
      {action}
    </div>
  );
}
