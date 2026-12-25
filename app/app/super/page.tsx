"use client";
import Link, { useRouter } from "@/lib/nav";

import { useEffect, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { X, Check, Crown, CreditCard, Bell, Unlock } from "lucide-react";
import { useApp, useHydrated, PLANS, tierOf, TRIAL_DAYS, FREE_UNITS_PER_SUBJECT, SUB_GEMS, type PlanId } from "@/lib/store";
import { daysAr, unitsAr } from "@/lib/ar";
import { track } from "@/lib/behavior";
import { APP_NAME, FREE_FOR_ALL, PLANS_ON } from "@/lib/brand";
import { useIsLocalhost } from "@/lib/hooks";
import { Confetti } from "@/components/fx";
import { Rosette } from "@/components/glaze";
import { play } from "@/lib/sound";

const FREE = [FREE_FOR_ALL ? "كل الوحدات والامتحانات بكل المواد" : `أول ${unitsAr(FREE_UNITS_PER_SUBJECT)} من كل مادة، ووحدتين من مكانك بعد اختبار المستوى`, "الجلسات الهادية بدون قلوب", "خطة المعدل وامتحان اليوم", "رفع المحاضرات وتحويلها لدروس", "3 شروحات بالذكاء الاصطناعي باليوم"];
const PAID = [...(FREE_FOR_ALL ? [] : ["كل الوحدات بكل المواد", "تمرين خاص على أخطائك"]), "قلوب ما تخلص", `${SUB_GEMS.super} جوهرة هدية كل شهر`, "جواهر المهام والدروس ×2", "المستوى الأسطوري وإصلاح الشعلة بدون جواهر", "400 ملف بحسابك بدل 200", "15 شرح بالذكاء الاصطناعي باليوم، وقراءة محاضرات 4 مرات أكثر"];
const MAX = ["كلشي بـ Super", ...(FREE_FOR_ALL ? [] : ["امتحانات جامعية موقّتة"]), `${SUB_GEMS.max} جوهرة هدية كل شهر`, "جواهر المهام والدروس ×3", "800 ملف بحسابك", "أعلى حد للذكاء الاصطناعي: 150 شرح باليوم"];
const span = (id: PlanId) => (PLANS[id].months === 2 ? "كل شهرين" : "بالشهر");

export default function SuperPage() {
  const hydrated = useHydrated();
  const s = useApp();
  const router = useRouter();
  const [plan, setPlan] = useState<PlanId>("super_1m");
  const [pay, setPay] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const isDev = useIsLocalhost();
  useEffect(() => { if (!PLANS_ON) router.replace("/learn"); }, [router]); // the phone apps sell nothing
  if (!hydrated || !PLANS_ON) return null;
  const tier = tierOf(s.sub), chosen = PLANS[plan], isMax = chosen.tier === "max", trial = tier === "free" && !s.sub?.trialUsed;
  const close = () => (window.history.length > 1 ? router.back() : router.push("/learn"));
  const go = () => { track("pay_click", { plan, trial: String(trial) }); setPay(true); };

  return (
    <div className="min-h-dvh bg-[linear-gradient(160deg,#0e1f63_0%,#142a80_45%,#1f3fb5_100%)] text-white">
      {done && <Confetti count={70} />}
      <div className="mx-auto flex max-w-[860px] items-center justify-between px-4 pt-6">
        <button onClick={close} aria-label="إغلاق" className="text-white/70 hover:text-white"><X size={30} strokeWidth={3} /></button>
        <span className="display text-[24px]">{APP_NAME}</span><span className="w-8" />
      </div>
      <main className="mx-auto max-w-[860px] px-4 pb-16">
        <div className="mt-6 flex flex-col items-center text-center">
          <Rosette size={96} bloom petals={Array.from({ length: 8 }, (_, i) => (i % 2 ? "#f5b324" : "#35b3c0"))} />
          <h1 className="mt-4 text-[36px] leading-tight md:text-[46px]">اقرأ براحتك، كل المنهج مفتوح</h1>
          <p className="mt-2 max-w-md text-white/85">المجاني يبقى إلك دائمًا. المدفوع للي يريد يكمل بدون توقف.</p>
          {tier !== "free" && <p className="mt-4 inline-flex items-center gap-2 rounded-2xl bg-white/15 px-4 py-2 font-bold"><Check size={18} />مشترك بـ {tier === "max" ? "Max" : "Super"} لحد {new Date(s.sub.until).toLocaleDateString("ar-IQ")}{s.sub.demo ? " (تفعيل تجريبي)" : ""}</p>}
        </div>

        <div className="mt-8 grid items-start gap-4 md:grid-cols-2">
          <section className="rounded-3xl border-2 border-white/20 bg-white/10 p-6 max-md:order-2">
            <h2 className="display text-[26px]">الخطة المجانية</h2>
            <p className="mt-1 text-[28px] font-extrabold" dir="ltr">$0</p>
            <ul className="mt-4 space-y-3">{FREE.map((t) => <li key={t} className="flex gap-3 leading-snug"><Check size={20} strokeWidth={3} className="mt-0.5 shrink-0 text-white/70" />{t}</li>)}</ul>
          </section>
          <section className="rounded-3xl bg-white p-6 text-[#333a58] shadow-[0_8px_0_#0a1748]">
            <h2 className="display flex items-center gap-2 text-[26px] text-[#141b3c]"><Crown className="text-[#c78309]" />الخطة المدفوعة</h2>
            <div role="radiogroup" aria-label="اختر الخطة" className="mt-4 space-y-2">
              {(Object.keys(PLANS) as PlanId[]).map((id) => { const p = PLANS[id], on = plan === id; return (
                <button key={id} role="radio" aria-checked={on} onClick={() => { setPlan(id); play("tap"); }} className={`flex w-full items-center gap-3 rounded-2xl border-2 px-4 py-3 text-start transition-colors ${on ? "border-[#1f3fb5] bg-[#e5ebfe]" : "border-[#e0e4f1]"}`}>
                  <span className={`grid h-6 w-6 shrink-0 place-items-center rounded-full border-2 ${on ? "border-[#1f3fb5] bg-[#1f3fb5] text-white" : "border-[#7f87a3]"}`}>{on && <Check size={15} strokeWidth={4} />}</span>
                  <span className="flex-1 font-extrabold text-[#141b3c]">{p.tier === "max" ? "Max" : "Super"} <span className="font-bold text-[#5d6580]">{p.months === 2 ? "شهرين" : "شهر"}</span></span>
                  {p.was && <span className="text-[#5d6580] line-through" dir="ltr">${p.was}</span>}<b className="text-[20px] text-[#141b3c]" dir="ltr">${p.price}</b>
                </button>); })}
            </div>
            <ul key={String(isMax)} className="mt-5 space-y-3">{(isMax ? MAX : PAID).map((t, i) => <motion.li key={t} initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: i * 0.05 }} className="flex gap-3 font-bold leading-snug"><Check size={20} strokeWidth={3} className="mt-0.5 shrink-0 text-[#3b8f1c]" />{t}</motion.li>)}</ul>
            <button className="btn3d gold mt-6 w-full !min-h-[56px] !text-[17px]" onClick={go}>{trial ? `جرّب ${daysAr(TRIAL_DAYS)} مجانًا` : `اشترك بـ $${chosen.price}`}</button>
            <p className="mt-3 text-center text-[14px] leading-relaxed text-[#5d6580]">{trial ? `بعد ${daysAr(TRIAL_DAYS)}: $${chosen.price} ${span(plan)}، ويتجدد تلقائيًا لحد ما تلغي. هدية الجواهر تنزل من أول دفعة.` : `يتجدد تلقائيًا ${span(plan)} لحد ما تلغي.`}</p>
          </section>
        </div>

        {trial && (
          <section className="mt-10">
            <h2 className="display text-center text-[26px]">شلون تمشي التجربة</h2>
            <ol className="mx-auto mt-4 grid max-w-[720px] gap-3 sm:grid-cols-3">
              {([[<Unlock key="a" />, "اليوم", "تضيف بطاقتك وينفتح كلشي. ما ينسحب شي."], [<Bell key="b" />, `اليوم ${TRIAL_DAYS - 2}`, "نذكّرك قبل ما تخلص التجربة."], [<CreditCard key="c" />, `اليوم ${TRIAL_DAYS}`, `يبدأ الاشتراك بـ $${chosen.price}. إذا لغيت قبله ما تدفع شي.`]] as const).map(([ic, t, d]) => (
                <li key={t} className="flex gap-3 rounded-2xl bg-white/10 p-4"><span className="text-[#ffd35c]">{ic}</span><span><b className="block">{t}</b><span className="text-[15px] text-white/85">{d}</span></span></li>
              ))}
            </ol>
          </section>
        )}
      </main>

      <AnimatePresence>
        {pay && (
          <motion.div role="dialog" aria-modal aria-label="الدفع" className="fixed inset-0 z-50 grid place-items-center bg-black/60 p-4" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setPay(false)}>
            <motion.div className="w-full max-w-sm rounded-3xl bg-bg p-6 text-center text-ink" initial={{ scale: 0.9 }} animate={{ scale: 1 }} onClick={(e) => e.stopPropagation()}>
              <CreditCard size={44} className="mx-auto text-accent" />
              <p className="mt-3 text-[20px] font-extrabold text-strong">الدفع بالبطاقة يفتح قريبًا</p>
              <p className="mt-2 text-muted">التجربة والاشتراك يحتاجون بطاقة، وبعدنا نربط شركة الدفع. ما انسحب منك شي، وكل المجاني مفتوح إلك.</p>
              {isDev && !s.cloud.online && <button className="btn3d mt-5 w-full" onClick={() => { s.subscribeDemo(plan); setPay(false); play("levelUp"); setDone(`تم تفعيل ${chosen.label} (تفعيل تجريبي للعرض).`); }}>تفعيل تجريبي (للعرض فقط)</button>}
              <button className="btn3d secondary mt-4 w-full" onClick={() => setPay(false)}>تمام</button>
            </motion.div>
          </motion.div>
        )}
        {done && (
          <motion.div role="status" className="fixed inset-x-4 bottom-6 z-50 mx-auto max-w-md rounded-2xl bg-white p-4 text-center font-extrabold text-[#141b3c] shadow-2xl" initial={{ y: 80 }} animate={{ y: 0 }} exit={{ y: 80 }}>{done}<Link href="/learn" className="btn3d mt-3 w-full">يلا نقرأ</Link></motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
