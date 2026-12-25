"use client";
import { unitsAr } from "@/lib/ar";
import Link from "@/lib/nav";
import { ArrowRight, Lock } from "lucide-react";
import { Bubble, ProgressBar } from "@/components/ui";
import { useApp } from "@/lib/store";
import { buildSubjectPath, nodeStates } from "@/lib/engine";

export default function Sections() { return <Inner />; }

function Inner() {
  const s = useApp();
  if (!s.profile.stage) return <p className="py-20 text-center text-muted">الأقسام متاحة لطلاب المدارس. موادّك الجامعية في صفحة موادّي.</p>;
  const path = buildSubjectPath(s.profile.stage, s.profile.branch, s.profile.subject ?? "arabic");
  const st = nodeStates(path, s.progress, s.placement);
  return (
    <div className="py-6">
      <Link href="/learn" className="mb-6 flex items-center gap-2 font-extrabold text-muted"><ArrowRight size={20} />رجوع</Link>
      <h1 className="sr-only">أقسام {path.course.title}</h1>
      <div className="space-y-4">
        {path.sections.map((sec, i) => {
          const nodes = sec.units.flatMap((u) => u.nodes);
          const done = nodes.filter((n) => st[n.id] === "done").length;
          const current = nodes.some((n) => st[n.id] === "active");
          const locked = !current && done === 0;
          return (
            <article key={sec.index} className={`flex items-center justify-between gap-4 rounded-2xl border-2 p-6 ${current ? "border-[var(--info-line)] bg-info-soft" : "border-line bg-surface"}`}>
              <div className="flex-1">
                <h2 className="display text-[24px] text-strong">القسم {i + 1}: {sec.title}</h2>
                {locked ? <p className="mt-1 flex items-center gap-1 text-muted"><Lock size={16} />{unitsAr(sec.units.length)}</p> : (
                  <div className="mt-3 flex items-center gap-3"><ProgressBar value={done / nodes.length} /><span className="text-[13px] font-bold text-muted">{Math.round((done / nodes.length) * 100)}%</span></div>
                )}
                <Link href={current || done === nodes.length || i === 0 ? "/learn" : `/lesson/jump-${path.course.id}-${sec.index}`} className={`btn3d mt-5 min-w-[200px] ${current ? "info" : "secondary"}`}>{current ? "تابع" : done === nodes.length ? "راجع" : `القفز إلى القسم ${i + 1}`}</Link>
                {!current && done < nodes.length && i > 0 && <p className="mt-2 text-[13px] text-muted">اختبار قصير: إذا نجحت (3 أخطاء كحد أقصى) تنفتح كل الأقسام اللي قبله.</p>}
              </div>
              <div className="hidden flex-col items-center gap-2 sm:flex">
                <Bubble tail="bottom" className="max-w-[200px] text-[15px]">{sec.canDo}</Bubble>
                
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
}
