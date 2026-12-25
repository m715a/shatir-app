"use client";
import { AnimatePresence } from "framer-motion";
import Link from "@/lib/nav";
import { answerAi, laterAi, useAiAsking } from "@/lib/consent";
import { useApp } from "@/lib/store";
import { Sheet } from "./uni";

/** Asked once, the first time something would be sent to the AI. */
export function AiConsent() {
  const open = useAiAsking(); const uni = useApp((s) => s.profile.role === "university");
  return (
    <AnimatePresence>{open && (
      <Sheet title="نستعمل الذكاء الاصطناعي؟" onClose={laterAi}>
        <p className="leading-loose">حتى نكتبلك أسئلة وشرح ونترجم، لازم نرسل لشركة ثانية:</p>
        <ul className="list-disc ps-6 leading-loose"><li>نص المحاضرة اللي ترفعها</li><li>السؤال وجوابك عليه</li><li>أرقام دراستك، مثل نسبة إجاباتك وتخصصك</li></ul>
        <p className="mt-3 leading-loose">تستلمها شركة <bdi>OpenRouter</bdi> ومزوّدي النماذج اللي تشتغل وياهم{uni && <>، وأحيانًا <bdi>Google Gemini</bdi></>}. ما نرسل اسمك ولا إيميلك. لا ترفع ملف بيه معلومات شخصية.</p>
        <p className="mt-3 text-[14px] text-muted">إذا ما توافق، التطبيق يبقى يشتغل بأسئلة أبسط. تقدر تغيّر رأيك من «ملفي». <Link href="/about#privacy" onClick={laterAi} className="font-bold text-info">سياسة الخصوصية</Link></p>
        <button autoFocus className="btn3d mt-5 w-full" onClick={() => answerAi(true)}>أوافق</button>
        <button className="mt-2 w-full py-3 font-extrabold text-muted" onClick={() => answerAi(false)}>لا، بدون ذكاء اصطناعي</button>
      </Sheet>)}</AnimatePresence>
  );
}
