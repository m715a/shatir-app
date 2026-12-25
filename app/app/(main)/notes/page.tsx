"use client";
// «ملاحظاتي»: endless sheets, and lectures the student writes on. Open to school and university students alike.
import Link, { useRouter } from "@/lib/nav";

import { useEffect, useRef, useState } from "react";
import { FileText, NotebookPen, Plus } from "lucide-react";
import { ACCEPT } from "@/lib/extract";
import { titleFromFile } from "@/lib/ar";
import { listNotes, newNoteId, noteOfFile, saveNote, stamp, type Note } from "@/lib/notes";
import { onNews, useNoteSync } from "@/lib/notes-live";
import { useApp } from "@/lib/store";
import { putFile } from "@/lib/textstore";

const SYNC = { off: "", busy: "نزامن ملاحظاتك…", ok: "محفوظة بحسابك، وتلگاها بكل أجهزتك.", wait: "محفوظة على هذا الجهاز، وتنتقل لحسابك من يرجع النت.", file: "كتابتك محفوظة بحسابك، بس ملف الملزمة بقى على هذا الجهاز لأن مساحة حسابك امتلت.", full: "مساحة ملاحظاتك بالحساب ممتلئة. الجديد محفوظ على هذا الجهاز فقط، احذف أوراق ما تحتاجها." };
const day = (t: number) => new Date(t).toLocaleDateString("ar-IQ", { day: "numeric", month: "long" });

export default function Notes() {
  const router = useRouter(); const owner = useApp((s) => (s.hasAccount ? s.profile.email : "")); const subjects = useApp((s) => s.subjects);
  const [notes, setNotes] = useState<Note[] | null>(null); const [bad, setBad] = useState<string | null>(null); const input = useRef<HTMLInputElement>(null);
  const [round, setRound] = useState(0); const sync = useNoteSync(); const guest = useApp((s) => s.cloud.online && !s.hasAccount);
  useEffect(() => { let live = true; listNotes(owner).then((l) => { if (live) setNotes(l); }).catch(() => { if (live) { setNotes([]); setBad("المتصفح ما يسمح بالحفظ على هذا الجهاز. إذا فاتح نافذة خفية، افتح التطبيق بنافذة عادية."); } }); return () => { live = false; }; }, [owner, round]);
  useEffect(() => { let t: ReturnType<typeof setTimeout>; const off = onNews(() => { clearTimeout(t); t = setTimeout(() => setRound((r) => r + 1), 250); }); return () => { off(); clearTimeout(t); }; }, []);

  const make = async (n: Pick<Note, "title" | "kind" | "paper"> & Partial<Note>) => {
    const id = n.id ?? newNoteId(), now = stamp();
    try { await saveNote({ made: now, at: now, owner, ...n, id }); void navigator.storage?.persist?.(); router.push(`/notes/${id}`); }
    catch { setBad("ما كدرنا نحفظ. تأكد أكو مساحة فارغة بالجهاز."); }
  };
  const onFile = async (f: File) => { const id = newNoteId(); await putFile(id, f); await make({ id, kind: "lecture", paper: "plain", title: titleFromFile(f.name) || "ملزمة", file: id, fileName: f.name }); };
  const waiting = subjects.flatMap((s) => s.uploads.filter((u) => u.status === "ready" && !notes?.some((n) => n.id === noteOfFile(u.id))).map((u) => ({ u, s })));

  return (
    <div className="space-y-6 py-5">
      <div><h1 className="text-[32px] text-strong">ملاحظاتي</h1><p className="text-muted">اكتب بإيدك أو بالكيبورد. الورقة تكبر وياك وما تخلص.</p>
        {guest ? <p className="mt-1 text-[14px] text-muted">محفوظة على هذا الجهاز. <Link href="/signup" className="font-extrabold text-accent">سوّ حساب</Link> حتى تلگاها بكل أجهزتك.</p>
          : sync !== "off" && <p role="status" className={`mt-1 text-[14px] ${sync === "full" ? "font-bold text-danger" : "text-muted"}`}>{SYNC[sync]}</p>}</div>
      <div className="grid gap-3 sm:grid-cols-2">
        <button className="btn3d !min-h-[58px] !text-[17px]" onClick={() => void make({ kind: "paper", paper: "lines", title: `ورقة ${day(Date.now())}` })}><Plus size={22} />ورقة جديدة</button>
        <button className="btn3d info !min-h-[58px] !text-[17px]" onClick={() => input.current?.click()}><FileText size={21} />افتح ملزمة واكتب عليها</button>
        <input ref={input} type="file" accept={ACCEPT} aria-label="اختر ملزمة" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void onFile(f); }} />
      </div>
      {bad && <p role="alert" className="rounded-2xl bg-danger-soft p-4 font-bold text-danger">{bad}</p>}
      {notes && notes.length > 0 && (
        <ul className="grid grid-cols-2 gap-3">
          {notes.map((n) => (
            <li key={n.id}><Link href={`/notes/${n.id}`} className="choice block h-full overflow-hidden">
              <span className="grid aspect-[8/5] place-items-center overflow-hidden border-b-2 border-line bg-surface text-locked-lip">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {n.thumb ? <img src={n.thumb} alt="" className="h-full w-full object-cover" /> : n.kind === "lecture" ? <FileText size={40} /> : <NotebookPen size={40} />}
              </span>
              <span className="block p-3"><span dir="auto" className="line-clamp-2 break-words text-start font-extrabold leading-snug text-strong">{n.title}</span><span className="mt-0.5 block text-[13px] text-muted">{n.kind === "lecture" ? "ملزمة" : "ورقة"}، {day(n.at)}</span></span>
            </Link></li>
          ))}
        </ul>
      )}
      {waiting.length > 0 && (
        <section>
          <h2 className="display text-[24px] text-strong">محاضراتك</h2>
          <ul className="mt-3 space-y-3">{waiting.map(({ u, s }) => (
            <li key={u.id}><Link href={`/notes/${noteOfFile(u.id)}`} className="choice flex items-center gap-3 p-4">
              <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-surface text-muted"><FileText size={22} /></span>
              <span className="min-w-0 flex-1"><span className="line-clamp-2 break-words font-extrabold leading-snug text-strong"><bdi>{u.name.replace(/\.[a-z0-9]{2,5}$/i, "")}</bdi></span><span className="block text-[14px] text-muted">{s.title}</span></span>
              <NotebookPen size={21} className="shrink-0 text-accent" />
            </Link></li>
          ))}</ul>
        </section>
      )}
    </div>
  );
}
