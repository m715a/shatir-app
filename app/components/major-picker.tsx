"use client";
// University major input with live suggestions from majors other students already chose,
// so everyone in the same major lands in the same competition (the server also merges spellings).
import { useEffect, useState } from "react";
import { GraduationCap, Users } from "lucide-react";
import { useApp } from "@/lib/store";
import { searchMajors } from "@/lib/cloud";

export function MajorPicker({ value, onChange, autoFocus }: { value: string; onChange: (v: string) => void; autoFocus?: boolean }) {
  const online = useApp((s) => s.cloud.online);
  const [list, setList] = useState<{ id: string; name: string; students: number }[]>([]);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!online) return;
    const q = value.trim();
    const t = setTimeout(() => { void searchMajors(q).then(setList); }, q ? 250 : 0);
    return () => clearTimeout(t);
  }, [value, online]);

  const exact = list.some((m) => m.name.trim() === value.trim());
  return (
    <div className="relative">
      <label htmlFor="major" className="mb-2 block font-bold text-strong">التخصص</label>
      <input id="major" autoFocus={autoFocus} value={value} autoComplete="off" role="combobox" aria-expanded={open && list.length > 0} aria-controls="major-list"
        onChange={(e) => { onChange(e.target.value); setOpen(true); }} onFocus={() => setOpen(true)} onBlur={() => setTimeout(() => setOpen(false), 150)}
        placeholder="مثلًا: هندسة مدنية، طب أسنان، قانون…" maxLength={60}
        className="w-full rounded-2xl border-2 border-line bg-surface px-4 py-4 text-[17px] outline-none focus:border-info" />
      {open && list.length > 0 && (
        <ul id="major-list" role="listbox" className="card absolute inset-x-0 top-full z-30 mt-2 max-h-72 overflow-y-auto py-2 shadow-[0_12px_32px_rgba(20,20,40,.14)]">
          <li className="px-4 pb-1 text-[13px] font-bold text-muted">{value.trim() ? "تخصصات موجودة تشبه اللي كتبته:" : "التخصصات الأكثر طلابًا:"}</li>
          {list.map((m) => (
            <li key={m.id} role="option" aria-selected={m.name === value}>
              <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => { onChange(m.name); setOpen(false); }}
                className="flex w-full items-center gap-3 px-4 py-3 text-start hover:bg-surface">
                <GraduationCap size={20} className="shrink-0 text-accent" />
                <span className="flex-1 font-bold text-strong">{m.name}</span>
                <span className="flex items-center gap-1 text-[13px] text-muted"><Users size={14} />{m.students}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {online && value.trim().length >= 2 && !exact && list.length === 0 && (
        <p className="mt-2 text-[14px] text-muted">ما لكينا هذا التخصص. راح ننشئه، وأي طالب يكتبه بعدك يدخل وياك بنفس المنافسة.</p>
      )}
    </div>
  );
}
