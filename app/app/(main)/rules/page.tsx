"use client";
import Link from "@/lib/nav";
import { useApp } from "@/lib/store";
import { buildPath, nodeStates } from "@/lib/engine";

const SIGNS: { title: string; tiles: [string, string][] }[] = [
  { title: "علامات الإعراب الأصلية", tiles: [["ـُـ", "الرفع: الضمة"], ["ـَـ", "النصب: الفتحة"], ["ـِـ", "الجر: الكسرة"], ["ـْـ", "الجزم: السكون"]] },
  { title: "العلامات الفرعية", tiles: [["ـا", "المثنى: رفع بالألف"], ["ـو", "جمع المذكر: رفع بالواو"], ["ـي", "المثنى والجمع: نصب وجر بالياء"], ["أبو", "الأسماء الخمسة: رفع بالواو"], ["ـَـ", "الممنوع من الصرف: جر بالفتحة"], ["ـنَ", "الأفعال الخمسة: رفع بثبوت النون"], ["✕ن", "الأفعال الخمسة: نصب وجزم بحذف النون"], ["✕ي", "المعتل الآخر: جزم بحذف حرف العلة"]] },
  { title: "المرفوعات والمنصوبات", tiles: [["فاعل", "مرفوع"], ["مبتدأ", "مرفوع"], ["خبر", "مرفوع"], ["اسم كان", "مرفوع"], ["خبر إنّ", "مرفوع"], ["مفعول به", "منصوب"], ["حال", "منصوب"], ["تمييز", "منصوب"], ["خبر كان", "منصوب"], ["اسم إنّ", "منصوب"], ["مفعول مطلق", "منصوب"], ["مستثنى بإلا", "منصوب (في التام المثبت)"]] },
];

export default function Rules() { return <Inner />; }

function Inner() {
  const s = useApp();
  const path = s.profile.stage ? buildPath(s.profile.stage, s.profile.branch) : null;
  const active = path ? path.nodes.find((n) => nodeStates(path, s.progress, s.placement)[n.id] === "active") : null;
  return (
    <div className="py-6">
      <div className="text-center">
        <h1 className="text-[28px] font-extrabold text-strong">جدول الإعراب السريع</h1>
        <p className="mt-2 text-muted">ارجع له كلما احترت بعلامة أو موقع.</p>
        {active && <Link href={`/lesson/${active.id}`} className="btn3d info mt-6 w-full max-w-[330px]">تمرين سريع +10 XP</Link>}
      </div>
      {SIGNS.map((g) => (
        <section key={g.title} className="mt-10">
          <div className="mb-4 flex items-center gap-4 text-muted"><span className="h-0.5 flex-1 bg-line" /><h2 className="font-extrabold text-strong">{g.title}</h2><span className="h-0.5 flex-1 bg-line" /></div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {g.tiles.map(([big, small], i) => (
              <div key={i} className="choice flex flex-col items-center gap-1 px-2 py-4 text-center">
                <span className="naskh text-[24px] font-bold text-strong">{big}</span>
                <span className="text-[13px] text-muted">{small}</span>
                <span className="mt-2 h-2 w-12 rounded-full bg-locked" />
              </div>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
