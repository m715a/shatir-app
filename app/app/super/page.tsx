"use client";
import Link, { useRouter } from "@/lib/nav";

import { useEffect, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { X, Check, Crown, CreditCard } from "lucide-react";
import { useApp, useHydrated, PLANS, tierOf, FREE_UNITS_PER_SUBJECT, SUB_GEMS, type PlanId } from "@/lib/store";
import { unitsAr } from "@/lib/ar";
import { track } from "@/lib/behavior";
import { APP_NAME, FREE_FOR_ALL, PLANS_ON } from "@/lib/brand";
import { refresh } from "@/lib/cloud";
import { useIsLocalhost, useSearch } from "@/lib/hooks";
import { checkPay, startPay } from "@/lib/pay";
import { Confetti } from "@/components/fx";
import { Rosette } from "@/components/glaze";
import { play } from "@/lib/sound";

const FREE = [FREE_FOR_ALL ? "كل الوحدات والامتحانات بكل المواد" : `أول ${unitsAr(FREE_UNITS_PER_SUBJECT)} من كل مادة، ووحدتين من مكانك بعد اختبار المستوى`, "الجلسات الهادية بدون قلوب", "خطة المعدل وامتحان اليوم", "رفع المحاضرات وتحويلها لدروس", "3 شروحات بالذكاء الاصطناعي باليوم"];
const PAID = [...(FREE_FOR_ALL ? [] : ["كل الوحدات بكل المواد", "تمرين خاص على أخطائك"]), "قلوب ما تخلص", `${SUB_GEMS.super} جوهرة هدية كل شهر`, "جواهر المهام والدروس ×2", "المستوى الأسطوري وإصلاح الشعلة بدون جواهر", "400 ملف بحسابك بدل 200", "15 شرح بالذكاء الاصطناعي باليوم، وقراءة محاضرات 4 مرات أكثر"];
const MAX = ["كلشي بـ Super", ...(FREE_FOR_ALL ? [] : ["امتحانات جامعية موقّتة"]), `${SUB_GEMS.max} جوهرة هدية كل شهر`, "جواهر المهام والدروس ×3", "800 ملف بحسابك", "أعلى حد للذكاء الاصطناعي: 150 شرح باليوم"];
const NOTE = {
  off: ["الدفع بالبطاقة يفتح قريبًا", "بعدنا نربط شركة الدفع. ما انسحب منك شي، وكل المجاني مفتوح إلك."],
  many: ["جرّبت هواي مرات", "انتظر ساعة وجرّب مرة ثانية. ما انسحب منك شي."],
  failed: ["ما فتحت صفحة الدفع", "ما انسحب منك شي. تأكد من الإنترنت وجرّب مرة ثانية."],
  waiting: ["ما وصلنا تأكيد الدفع", "إذا دفعت، يتفعّل اشتراكك وحده خلال دقائق. إذا انلغى الدفع أو ما كملته، ما انسحب منك شي."],
} as const;

export default function SuperPage() {
  const hydrated = useHydrated();
  const s = useApp();
  const router = useRouter();
  const [plan, setPlan] = useState<PlanId>("super_1m");
  const [pay, setPay] = useState<keyof typeof NOTE | null>(null);
  const [busy, setBusy] = useState(false);
  const back = useSearch().includes("pay=1"), account = s.cloud.online && !s.cloud.anonymous;
  const [done, setDone] = useState<string | null>(null);
  const isDev = useIsLocalhost();
  useEffect(() => { if (!PLANS_ON) router.replace("/learn"); }, [router]); // the phone apps sell nothing
  // back from Qi's page, or here again after closing it: did a payment arrive?
  useEffect(() => {
    if (!PLANS_ON || !account) return;
    let on = true;
    void checkPay().then(async (r) => { const paid = r.paid || (back && r.last); if (paid) await refresh().catch(() => {}); if (!on) return; if (paid) { play("levelUp"); setDone("وصل الدفع، واشتراكك شغّال. بالعافية!"); } else if (back) setPay("waiting"); });
    return () => { on = false; };
  }, [account, back]);
  useEffect(() => { const f = () => setBusy(false); window.addEventListener("pageshow", f); return () => window.removeEventListener("pageshow", f); }, []); // the back button brings this page back as it was
  if (!hydrated || !PLANS_ON) return null;
  const tier = tierOf(s.sub), chosen = PLANS[plan], isMax = chosen.tier === "max";
  const close = () => (window.history.length > 1 ? router.back() : router.push("/learn"));
  const go = async () => {
    track("pay_click", { plan });
    if (s.cloud.online && !account) { router.push("/signup"); return; } // a plan belongs to an account, a guest could lose it
    setBusy(true); const r = await startPay(plan);
    if (typeof r === "object") { window.location.href = r.url; return; }
    if (r === "account") { router.push("/signup"); return; }
    setBusy(false); setPay(r);
  };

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
            <button className="btn3d gold mt-6 w-full !min-h-[56px] !text-[17px]" disabled={busy} onClick={() => void go()}>{busy ? "نفتح صفحة الدفع…" : `اشترك بـ $${chosen.price}`}</button>
            <p className="mt-3 text-center text-[14px] leading-relaxed text-[#5d6580]">{`تدفع ${chosen.iqd.toLocaleString("en-US")} دينار بصفحة Qi Card. دفعة وحدة، وما يتجدد وحده.`}</p>
          </section>
        </div>
      </main>

      <AnimatePresence>
        {pay && (
          <motion.div role="dialog" aria-modal aria-label="الدفع" className="fixed inset-0 z-50 grid place-items-center bg-black/60 p-4" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setPay(null)}>
            <motion.div className="w-full max-w-sm rounded-3xl bg-bg p-6 text-center text-ink" initial={{ scale: 0.9 }} animate={{ scale: 1 }} onClick={(e) => e.stopPropagation()}>
              <CreditCard size={44} className="mx-auto text-accent" />
              <p className="mt-3 text-[20px] font-extrabold text-strong">{NOTE[pay][0]}</p>
              <p className="mt-2 text-muted">{NOTE[pay][1]}</p>
              {isDev && !s.cloud.online && <button className="btn3d mt-5 w-full" onClick={() => { s.subscribeDemo(plan); setPay(null); play("levelUp"); setDone(`تم تفعيل ${chosen.label} (تفعيل تجريبي للعرض).`); }}>تفعيل تجريبي (للعرض فقط)</button>}
              <button className="btn3d secondary mt-4 w-full" onClick={() => setPay(null)}>تمام</button>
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
