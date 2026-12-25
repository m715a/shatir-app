"use client";
// Flashcards from the definitions of the open lecture. A card you know comes back later and later (1, 3, 7, 16, 35 days).
import { useRouter } from "@/lib/nav";
import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowRight, RotateCw } from "lucide-react";
import { FileSwitcher, useSubject } from "@/components/uni";
import { Rosette } from "@/components/glaze";
import { activeFile, shuffle } from "@/lib/engine";
import { CARD_DAYS, useApp } from "@/lib/store";
import { countAr, daysAr } from "@/lib/ar";
import { play } from "@/lib/sound";
import { track } from "@/lib/behavior";

type Term = { t: string; d: string; page: number };
const cAr = (n: number) => countAr(n, ["بطاقة واحدة", "بطاقتين", "بطاقات", "بطاقة"]);

export default function Cards() {
  const router = useRouter(); const sub = useSubject(); const file = sub ? activeFile(sub) : null;
  return (
    <div className="space-y-5 py-5">
      <button onClick={() => router.push("/uni")} className="flex items-center gap-2 font-extrabold text-muted"><ArrowRight size={20} />موادّي</button>
      <h1 className="text-[32px] text-strong">بطاقات المصطلحات</h1>
      <FileSwitcher />
      {sub && file ? <Deck key={file.id} subId={sub.id} terms={file.units.flatMap((u) => u.terms ?? [])} /> : <p className="py-16 text-center text-muted">ارفع محاضرة أول حتى تطلع بطاقاتها.</p>}
    </div>
  );
}

function Deck({ subId, terms }: { subId: string; terms: Term[] }) {
  const grade = useApp((s) => s.gradeCard); const cards = useApp((s) => s.cards);
  const keyOf = (t: string) => `${subId}:${t}`;
  const due = (all: boolean) => { const c = useApp.getState().cards ?? {}, now = Date.now(); return shuffle(terms.filter((x) => all || (c[keyOf(x.t)]?.due ?? 0) <= now)); };
  const [queue, setQueue] = useState(() => due(false)); const [i, setI] = useState(0);
  const [open, setOpen] = useState(false); const [known, setKnown] = useState(0);
  useEffect(() => { track("cards_open"); }, []);
  const card = queue[i]; const box = card ? cards?.[keyOf(card.t)]?.box ?? 0 : 0;
  const answer = (g: 0 | 1 | 2) => {
    if (!card) return;
    grade(keyOf(card.t), g); play("tap");
    if (g === 0) setQueue([...queue, card]); else setKnown(known + 1);
    setOpen(false); setI(i + 1);
  };
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (["1", "2", "3"].includes(e.key) && open) { answer((Number(e.key) - 1) as 0 | 1 | 2); return; }
      if (e.key === " " && (e.target as HTMLElement).tagName !== "BUTTON") { e.preventDefault(); setOpen((v) => !v); }
    };
    window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k);
  });
  if (!terms.length) return <p className="py-16 text-center text-muted">ما لقينا تعاريف واضحة بهاي المحاضرة. جرّب محاضرة ثانية.</p>;
  if (!card) return (
    <div className="flex flex-col items-center py-12 text-center">
      <Rosette size={120} bloom petals={Array.from({ length: 8 }, () => "var(--gold-btn)")} center="var(--accent)" />
      <h2 className="display mt-6 text-[28px] text-strong">{known ? `راجعت ${cAr(known)}` : "ماكو بطاقات لليوم"}</h2>
      <p className="mt-1 text-muted">كل بطاقة ترجعلك قبل ما تنساها.</p>
      <button className="btn3d mt-6 px-8" onClick={() => { setQueue(due(true)); setI(0); setKnown(0); setOpen(false); }}><RotateCw size={19} />راجع الكل هسه</button>
    </div>
  );
  const later = (g: 1 | 2) => { const d = CARD_DAYS[Math.min(5, box + (g === 2 ? 1 : 0))]; return d ? `بعد ${daysAr(d)}` : "اليوم"; };
  return (
    <div>
      <div className="mb-3 flex items-center gap-3">
        <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-locked"><div className="h-full origin-right rounded-full bg-accent transition-transform duration-300" style={{ transform: `scaleX(${i / queue.length})` }} /></div>
        <span className="text-[14px] font-extrabold text-muted">باقي {queue.length - i}</span>
      </div>
      <div className="relative">
        <AnimatePresence mode="popLayout" initial={false}>
          <motion.button key={i} onClick={() => setOpen(!open)} aria-label={open ? "إخفاء التعريف" : `اقلب البطاقة: ${card.t}`} className="block w-full [perspective:1200px]"
            initial={{ x: -60, opacity: 0 }} animate={{ x: 0, opacity: 1 }} exit={{ x: 60, opacity: 0 }} transition={{ type: "spring", stiffness: 340, damping: 32 }}>
            <div className="flip relative h-[300px]" style={{ transform: open ? "rotateY(180deg)" : "none" }}>
              <div className="absolute inset-0 grid place-items-center rounded-3xl bg-accent p-6 text-white shadow-[0_6px_0_var(--accent-lip)]">
                <p dir="auto" className="display text-center text-[32px] leading-snug">{card.t}</p>
                <span className="absolute bottom-5 text-[14px] font-bold opacity-85">تذكّر المعنى واقلبها</span>
              </div>
              <div className="absolute inset-0 grid place-items-center overflow-y-auto rounded-3xl border-2 border-line bg-bg p-6 [transform:rotateY(180deg)]">
                <div className="text-center"><p dir="auto" className="text-[15px] font-extrabold text-accent">{card.t}</p><p dir="auto" className="mt-2 text-[20px] font-bold leading-relaxed text-strong first-letter:uppercase">{card.d}</p><p className="mt-3 text-[13px] font-bold text-muted">صفحة {card.page}</p></div>
              </div>
            </div>
          </motion.button>
        </AnimatePresence>
      </div>
      <div className="mt-7 min-h-[76px]">
        {open ? (
          <div className="grid grid-cols-3 gap-2.5">
            <button className="btn3d danger !flex-col !gap-0 !px-2" onClick={() => answer(0)}>نسيتها<small className="text-[12px] font-bold">ترجع هسه</small></button>
            <button className="btn3d secondary !flex-col !gap-0 !px-2" onClick={() => answer(1)}>صعبة<small className="text-[12px] font-bold text-muted">{later(1)}</small></button>
            <button className="btn3d success !flex-col !gap-0 !px-2" onClick={() => answer(2)}>عرفتها<small className="text-[12px] font-bold">{later(2)}</small></button>
          </div>
        ) : <button className="btn3d w-full" onClick={() => setOpen(true)}>اقلب البطاقة</button>}
      </div>
    </div>
  );
}
