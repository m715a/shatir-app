"use client";
import Link, { useRouteId } from "@/lib/nav";

import { ArrowRight } from "lucide-react";
import { Bubble, Sentence } from "@/components/ui";
import { useApp } from "@/lib/store";
import { subjectPath, studyFiles, secOfNode, pathForCourseId, courseIdOfNode } from "@/lib/engine";

export default function Guidebook() { return <Inner />; }

function Inner() {
  const unit = useRouteId("unit");
  const s = useApp();
  const sub = s.subjects.find((x) => unit.startsWith(x.id + "-"));
  const path = sub ? subjectPath(sub, unit) : pathForCourseId(courseIdOfNode(unit), s.profile.branch);
  const u = path?.units.find((x) => x.key === unit);
  if (!u) return <p className="py-20 text-center text-muted">ما لقينا هذا الدليل.</p>;
  const terms = sub ? studyFiles(sub).find((f) => f.sec === secOfNode(unit))?.units[u.unitIndex]?.terms ?? [] : [];
  return (
    <div className="py-6">
      <Link href="/learn" className="mb-6 flex items-center gap-2 font-extrabold text-muted"><ArrowRight size={20} />رجوع</Link>
      <header className="flex items-center justify-between gap-4 border-b-2 border-line pb-6">
        <div><h1 className="text-[28px] font-extrabold text-strong">دليل الوحدة {u.unitIndex + 1}</h1><p className="mt-1 text-muted">{path!.course.title} · ملخص الوحدة وأهم ما تحتاجه</p></div>
        
      </header>
      <section className="py-6">
        <p className="text-[13px] font-extrabold text-info">الملخص</p>
        <h2 dir="auto" className="mt-1 text-[22px] font-extrabold text-strong">{u.title}</h2>
        <p dir="auto" className="mt-3 text-[18px] leading-loose text-ink">{u.def.rule}</p>
        {terms.length > 0 && <><p className="mt-8 text-[13px] font-extrabold text-info">المصطلحات</p><dl className="mt-2 divide-y-2 divide-line">{terms.map((x) => <div key={x.t} className="py-3"><dt dir="auto" className="font-extrabold text-strong">{x.t}</dt><dd dir="auto" className="mt-0.5 text-ink">{x.d}</dd><dd className="text-[13px] font-bold text-muted">صفحة {x.page}</dd></div>)}</dl></>}
      </section>
      <section className="space-y-4 border-t-2 border-line py-6">
        {u.def.items.length > 0 && <p className="text-[13px] font-extrabold text-info">أمثلة معربة</p>}
        {u.def.items.map((it, i) => (
          <div key={i} className="flex justify-end">
            <Bubble tail="end" className="w-full max-w-[460px]">
              <Sentence words={it.s.split(" ")} target={it.t} className="!text-[22px]" />
              <p className="mt-1 text-[15px] text-muted"><b className="text-strong">{it.s.split(" ")[it.t]}:</b> {it.i.join(" ")}</p>
            </Bubble>
          </div>
        ))}
        {u.def.qs.length > 0 && (
          <div className="pt-4">
            <p className="text-[13px] font-extrabold text-info">أسئلة للمراجعة</p>
            <ul className="mt-2 space-y-2">{u.def.qs.map((q, i) => <li key={i} className="card p-3"><p dir="auto" className="font-bold text-strong">{q.q}</p><p dir="auto" className="text-[15px] text-success">{q.o[0]}</p></li>)}</ul>
          </div>
        )}
      </section>
    </div>
  );
}
