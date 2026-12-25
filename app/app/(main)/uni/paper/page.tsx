"use client";
// A printable question paper made from the quiz maker's choices, with the answer key on its own page.
import { useRouter } from "@/lib/nav";
import { useState } from "react";
import { ArrowRight, Printer } from "lucide-react";
import { NATIVE } from "@/lib/native";
import { useSubject } from "@/components/uni";
import { shuffle, subjectQuestions } from "@/lib/engine";
import { readQuizPlan } from "@/lib/quizplan";
import { EXAM_KINDS } from "@/lib/study/quiz";
import type { Subject } from "@/lib/store";

export default function Paper() { const sub = useSubject(); return sub ? <Page sub={sub} /> : null; }

function Page({ sub }: { sub: Subject }) {
  const router = useRouter();
  const [qs] = useState(() => {
    const p = readQuizPlan(sub.id);
    const all = subjectQuestions(sub, p.files), mine = all.filter((q) => p.picked?.includes(q.q));
    const pool = mine.length ? mine : all.filter((q) => EXAM_KINDS.includes(q.kind ?? "own"));
    return shuffle(pool).slice(0, p.count).map((q) => ({ q: q.q, right: q.o[0], o: shuffle(q.o) }));
  });
  return (
    <div className="py-5 print:p-0 print:text-black">
      <div className="mb-6 flex items-center justify-between print:hidden">
        <button onClick={() => router.push("/uni/mcq")} className="flex items-center gap-2 font-extrabold text-muted"><ArrowRight size={20} />رجوع</button>
        {!NATIVE && <button className="btn3d !min-h-11" onClick={() => window.print()}><Printer size={19} />اطبع أو احفظ PDF</button>}
      </div>
      <h1 className="text-center text-[28px] text-strong print:text-black">أسئلة {sub.title}</h1>
      <p className="mb-6 mt-3 flex justify-between border-b-2 border-line pb-3 text-[15px]"><span>الاسم: ........................</span><span>الدرجة: ...... / {qs.length}</span></p>
      <ol className="space-y-5">
        {qs.map((q, i) => (
          <li key={q.q} className="break-inside-avoid">
            <p dir="auto" className="font-bold">{i + 1}. {q.q}</p>
            <ol className="mt-1.5 grid gap-1 sm:grid-cols-2 print:grid-cols-2">{q.o.map((o, j) => <li key={o} dir="auto">{"ABCDEF"[j]}) {o}</li>)}</ol>
          </li>
        ))}
      </ol>
      <section className="mt-10 border-t-2 border-line pt-5 print:break-before-page print:border-0">
        <h2 className="display text-[22px] text-strong print:text-black">مفتاح الأجوبة</h2>
        <p dir="ltr" className="mt-2 flex flex-wrap gap-x-5 gap-y-1 font-bold">{qs.map((q, i) => <span key={q.q}>{i + 1}-{"ABCDEF"[q.o.indexOf(q.right)]}</span>)}</p>
      </section>
    </div>
  );
}
