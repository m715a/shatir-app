"use client";
import Link, { useRouter } from "@/lib/nav";
import { useEffect } from "react";

import { useApp, useHydrated } from "@/lib/store";
import { LogoMark } from "@/components/ui";
import { GlazeWall } from "@/components/glaze";
import { APP_NAME, APP_TAGLINE } from "@/lib/brand";
import { motion } from "framer-motion";

export default function Landing() {
  const hydrated = useHydrated();
  const onboarded = useApp((s) => s.onboarded);
  const router = useRouter();
  useEffect(() => { if (hydrated && onboarded) router.replace("/learn"); }, [hydrated, onboarded, router]);

  return (
    <div className="flex min-h-dvh flex-col bg-bg md:flex-row">
      <div className="relative h-[44vh] shrink-0 overflow-hidden md:h-auto md:w-[54%]">
        <div className="absolute inset-0 md:hidden"><GlazeWall cols={8} rows={7} /></div>
        <div className="absolute inset-0 hidden md:block"><GlazeWall cols={10} rows={11} /></div>
        <motion.div className="absolute inset-0 grid place-items-center" initial={{ scale: 0.4, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ delay: 0.75, type: "spring", stiffness: 220, damping: 15 }}>
          <span className="grid place-items-center rounded-[34px] bg-bg p-5 shadow-[0_10px_0_#0e1f63,0_26px_50px_rgba(8,14,50,.5)] md:p-7"><LogoMark size={150} className="h-[110px] w-[110px] md:h-[170px] md:w-[170px]" /></span>
        </motion.div>
      </div>
      <main className="flex flex-1 flex-col items-center justify-center px-6 pb-10 pt-6 text-center md:items-start md:px-14 md:text-start">
        <h1 className="settle text-[64px] !leading-none text-accent md:text-[96px]" style={delay(300)}>{APP_NAME}</h1>
        <p className="display settle mt-3 text-[27px] text-strong md:text-[36px]" style={delay(400)}>{APP_TAGLINE}</p>
        <p className="settle mt-2 max-w-[400px] text-[17px] leading-relaxed text-muted" style={delay(500)}>من الثالث المتوسط للسادس الإعدادي، وللجامعة. دروس قصيرة، ومدرّب يعرف شنو نسيت ويذكّرك بيه.</p>
        <div className="settle mt-6 w-full max-w-[340px]" style={delay(600)}>
          <Link href="/welcome" className="btn3d w-full !min-h-[56px] !text-[18px]">ابدأ مجانًا</Link>
          <Link href="/signup?mode=login" className="btn3d secondary mt-3 w-full !text-accent">عندي حساب</Link>
        </div>
      </main>
    </div>
  );
}

const delay = (ms: number) => ({ "--d": `${ms}ms` }) as React.CSSProperties;
