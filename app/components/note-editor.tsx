"use client";
// The writing screen: an endless sheet, or the pages of a lecture with room to write on them and all around them.
import { useRouter } from "@/lib/nav";
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { AnimatePresence } from "framer-motion";
import { ArrowRight, ChevronDown, ChevronUp, Copy, Download, Eraser, Hand, Highlighter, Maximize, Minus, MoreHorizontal, MousePointer2, PenLine, Pencil, Plus, Printer, Redo2, StickyNote, Trash2, Type, Undo2 } from "lucide-react";
import { Board, inkColor, type Tool } from "@/lib/board";
import { BASE, INK, LINE, MARK, padOf, type Box } from "@/lib/ink.ts";
import type { Pages } from "@/lib/lecture-pages";
import { deleteNote, type Paper } from "@/lib/notes";
import { useNoteSync } from "@/lib/notes-live";
import { NATIVE } from "@/lib/native";
import { pdfOf } from "@/lib/pdf-out";
import { giveFile } from "@/lib/share";
import { useApp } from "@/lib/store";
import { Sheet, chip, field } from "./uni";

const TOOLS: [Tool, string, typeof PenLine][] = [["hand", "تحريك", Hand], ["pen", "قلم", PenLine], ["hl", "تظليل", Highlighter], ["erase", "ممحاة", Eraser], ["text", "كتابة", Type], ["sticky", "ورقة لاصقة", StickyNote], ["select", "تحديد", MousePointer2]];
const PAPERS: [Paper, string][] = [["lines", "مسطّرة"], ["grid", "مربعات"], ["dots", "نقاط"], ["plain", "سادة"]];
const NAMES: Record<string, string> = { ink: "أسود", blue: "أزرق", teal: "فيروزي", red: "أحمر", green: "أخضر", gold: "ذهبي", yellow: "أصفر", mint: "أخضر فاتح", sky: "سماوي", rose: "وردي" };
const icon = "grid h-11 w-11 shrink-0 place-items-center rounded-xl text-strong hover:bg-surface disabled:text-locked-lip disabled:hover:bg-transparent";
const floating = "rounded-[22px] bg-bg shadow-[0_0_0_2px_var(--border),0_10px_28px_rgba(12,18,48,.2)]";

export function NoteEditor({ board, pages }: { board: Board; pages: Pages | null }) {
  const router = useRouter(); const s = useSyncExternalStore(board.subscribe, board.read, board.read);
  const dark = useApp((x) => x.settings?.dark ?? false); const uploads = useApp((x) => x.subjects);
  const sync = useNoteSync(); const [panel, setPanel] = useState<null | "menu" | "rename" | "delete">(null); const [name, setName] = useState(s.note.title); const [busy, setBusy] = useState<string | null>(null);
  const wrap = useRef<HTMLDivElement>(null), pagesEl = useRef<HTMLDivElement>(null), base = useRef<HTMLCanvasElement>(null), live = useRef<HTMLCanvasElement>(null), boxes = useRef<HTMLDivElement>(null);
  const night = dark && s.note.kind === "paper", lecture = s.note.kind === "lecture";

  useLayoutEffect(() => board.mount({ wrap: wrap.current!, pages: pagesEl.current!, base: base.current!, live: live.current!, boxes: boxes.current! }), [board]);
  useEffect(() => { board.setDark(dark); }, [board, dark]);
  useEffect(() => { if (pages) board.setPages(pages); }, [board, pages]);
  useEffect(() => { board.look(); }, [board, s.items, s.sel, s.tool]);

  const leave = async () => { await board.flush(true); router.push("/notes"); };
  const remove = async () => { await board.flush(); await deleteNote(s.note, uploads.some((x) => x.uploads.some((u) => u.id === s.note.file))); router.replace("/notes"); };
  const fail = () => { setBusy("ما ضبطت. جرّب مرة ثانية."); setTimeout(() => setBusy(null), 2500); };
  const save = async () => {
    setPanel(null); const b = await board.png().catch(() => null); if (!b) { fail(); return; }
    await giveFile(b, `${s.note.title}.png`).catch(fail);
  };
  const print = async () => {
    setPanel(null); setBusy("نجهّز الصفحات…");
    try {
      const sheets = await board.sheetsForPrint((n, all) => setBusy(`نجهّز الصفحة ${n} من ${all}`));
      if (NATIVE) { // a phone app cannot print a page by itself: it makes the PDF, and the phone's share sheet saves or prints it
        const pics = await Promise.all(sheets.map(async (blob) => { const i = await createImageBitmap(blob); const p = { blob, w: i.width, h: i.height }; i.close(); return p; }));
        const pdf = await pdfOf(pics); setBusy(null); await giveFile(pdf, `${s.note.title}.pdf`); return;
      }
      const urls = sheets.map((b) => URL.createObjectURL(b));
      const f = document.createElement("iframe"); f.style.cssText = "position:fixed;width:0;height:0;border:0;inset:0"; document.body.append(f); const d = f.contentDocument!;
      d.title = s.note.title; const st = d.createElement("style"); st.textContent = "@page{margin:8mm}body{margin:0}img{display:block;margin:auto;max-width:100%;max-height:277mm;break-after:page;break-inside:avoid}img:last-child{break-after:auto}"; d.head.append(st);
      await Promise.all(urls.map((u) => { const i = d.createElement("img"); i.src = u; d.body.append(i); return i.decode(); }));
      setBusy(null); f.contentWindow!.focus(); f.contentWindow!.print(); setTimeout(() => { f.remove(); urls.forEach((u) => URL.revokeObjectURL(u)); }, 60000);
    } catch (e) { console.warn("print failed", e); fail(); }
  };

  const one = s.sel.length === 1 ? s.items.find((i) => i.id === s.sel[0]) : undefined; const picked = one && one.t !== "s" ? one : null;
  const marks = s.tool === "hl" || s.tool === "sticky" || one?.t === "k" || (one?.t === "s" && one.k === "hl");
  const showColors = s.sel.length > 0 || ["pen", "hl", "text", "sticky"].includes(s.tool);
  const current = one ? one.c : { pen: s.pen, hl: s.mark, text: s.textC, sticky: s.stickyC }[s.tool as "pen"];
  const color = (c: string) => { if (s.sel.length) board.patchSel((i) => ((i.t === "k" || (i.t === "s" && i.k === "hl")) === c in MARK ? { ...i, c } : i)); else board.set(s.tool === "pen" ? { pen: c } : s.tool === "hl" ? { mark: c } : s.tool === "text" ? { textC: c } : { stickyC: c }); };
  const widths = s.sel.length ? null : s.tool === "pen" ? { list: [2, 3, 5, 9], now: s.penW, set: (w: number) => board.set({ penW: w }) } : s.tool === "hl" ? { list: [14, 22, 36], now: s.markW, set: (w: number) => board.set({ markW: w }) } : null;

  return (
    <div data-own-top className="fixed inset-0 overflow-hidden overscroll-none bg-bg">
      <div ref={wrap} data-board dir="ltr" className="absolute inset-0 touch-none select-none overflow-hidden" style={{ cursor: s.tool === "hand" ? "grab" : s.tool === "select" ? "default" : s.tool === "text" || s.tool === "sticky" ? "text" : "crosshair", WebkitUserSelect: "none", WebkitTouchCallout: "none" } as React.CSSProperties}>
        <div ref={pagesEl} className="absolute left-0 top-0 origin-top-left" />
        <canvas ref={base} className={`pointer-events-none absolute inset-0 h-full w-full ${night ? "" : "mix-blend-multiply"}`} />
        <div ref={boxes} className="pointer-events-none absolute left-0 top-0 origin-top-left">
          {s.items.map((i) => (i.t === "s" ? null : <TextBox key={i.id} b={i} board={board} night={night} edit={s.edit === i.id} sel={picked?.id === i.id} />))}
        </div>
        <canvas ref={live} className={`pointer-events-none absolute inset-0 h-full w-full ${night ? "" : "mix-blend-multiply"}`} />
      </div>

      <header className="pointer-events-none absolute inset-x-0 top-0 flex items-start justify-between gap-2 p-3 pt-[max(12px,env(safe-area-inset-top))]">
        <div className={`pointer-events-auto flex min-w-0 items-center p-1 ${floating}`}>
          <button aria-label="رجوع لملاحظاتي" onClick={() => void leave()} className={icon}><ArrowRight size={24} strokeWidth={2.6} /></button>
          <button onClick={() => { setName(s.note.title); setPanel("rename"); }} className="min-w-0 rounded-xl px-2 py-1 text-start hover:bg-surface">
            <span dir="auto" className="block max-w-[34vw] truncate text-[15px] font-extrabold leading-tight text-strong sm:max-w-[320px]">{s.note.title}</span>
            <span role="status" className={`block text-[12px] font-bold leading-tight ${s.save === "bad" ? "text-danger" : "text-muted"}`}>{s.save === "ok" ? (sync === "ok" || sync === "file" ? "محفوظ بحسابك" : sync === "full" ? "محفوظ بالجهاز فقط" : "محفوظ") : s.save === "wait" ? "نحفظ…" : "ما انحفظ، ذاكرة الجهاز ممتلئة"}</span>
          </button>
        </div>
        <div className={`pointer-events-auto flex shrink-0 items-center p-1 ${floating}`}>
          <button aria-label="تراجع" disabled={!s.undo} onClick={board.undo} className={icon}><Undo2 size={22} /></button>
          <button aria-label="إعادة" disabled={!s.redo} onClick={board.redo} className={icon}><Redo2 size={22} /></button>
          <button aria-label="خيارات الورقة" onClick={() => setPanel("menu")} className={icon}><MoreHorizontal size={24} /></button>
        </div>
      </header>

      <div className="pointer-events-none absolute bottom-[calc(max(10px,env(safe-area-inset-bottom))+140px)] flex flex-col items-center gap-2 [inset-inline-end:12px] md:bottom-4">
        {lecture && pages && pages.sizes.length > 1 && (
          <div className={`pointer-events-auto flex flex-col items-center p-1 ${floating}`}>
            <button aria-label="الصفحة السابقة" disabled={s.page === 0} onClick={() => board.goPage(s.page - 1)} className={icon}><ChevronUp size={22} /></button>
            <span className="text-center text-[13px] font-extrabold leading-tight text-strong">{s.page + 1}<span className="block text-[11px] font-bold text-muted">من {pages.sizes.length}</span></span>
            <button aria-label="الصفحة التالية" disabled={s.page >= pages.sizes.length - 1} onClick={() => board.goPage(s.page + 1)} className={icon}><ChevronDown size={22} /></button>
          </div>
        )}
        <div className={`pointer-events-auto flex flex-col items-center p-1 ${floating}`}>
          <button aria-label="تكبير" onClick={() => board.zoom(1.25)} className={`${icon} max-md:hidden`}><Plus size={22} /></button>
          <button aria-label={lecture ? "الصفحة على قد الشاشة" : "رجّعني لكتابتي"} title={lecture ? "الصفحة على قد الشاشة" : "رجّعني لكتابتي"} onClick={() => board.fit()} className={`${icon} !h-12`}><span className="grid place-items-center gap-0.5"><Maximize size={18} /><span dir="ltr" className="text-[11px] font-extrabold leading-none">{Math.round(s.zoom * 100)}%</span></span></button>
          <button aria-label="تصغير" onClick={() => board.zoom(0.8)} className={`${icon} max-md:hidden`}><Minus size={22} /></button>
        </div>
      </div>

      <div className="pointer-events-none absolute inset-x-0 bottom-[max(10px,env(safe-area-inset-bottom))] flex flex-col items-center gap-2 px-3">
        {busy && <p role="status" className="pointer-events-auto rounded-2xl bg-[#141b3c] px-5 py-3 font-bold text-white">{busy}</p>}
        {showColors && (
          <div className={`settle pointer-events-auto flex max-w-full items-center gap-0.5 overflow-x-auto p-1.5 no-bar ${floating}`}>
            {Object.keys(marks ? MARK : INK).map((c) => (
              <button key={c} aria-label={NAMES[c]} aria-pressed={current === c} onClick={() => color(c)} className="grid h-10 w-8 shrink-0 sm:w-9 place-items-center rounded-xl hover:bg-surface">
                <span className={`h-6 w-6 rounded-full ${current === c ? "outline-[3px] outline-offset-2 outline-accent [outline-style:solid]" : ""}`} style={{ background: inkColor(c, night), boxShadow: "inset 0 0 0 1px rgba(12,18,48,.14)" }} />
              </button>
            ))}
            {widths && <><span aria-hidden className="mx-1 h-6 w-0.5 shrink-0 rounded bg-line" />{widths.list.map((w, i) => <button key={w} aria-label={`سمك ${i + 1}`} aria-pressed={widths.now === w} onClick={() => widths.set(w)} className={`grid h-10 w-8 shrink-0 sm:w-9 place-items-center rounded-xl ${widths.now === w ? "bg-accent-soft" : "hover:bg-surface"}`}><span className="rounded-full bg-[var(--text-strong)]" style={{ width: 4 + i * 4, height: 4 + i * 4 }} /></button>)}</>}
            {s.sel.length > 0 && (<>
              <span aria-hidden className="mx-1 h-6 w-0.5 shrink-0 rounded bg-line" />
              {picked && <><button aria-label="عدّل الكتابة" onClick={() => board.set({ edit: picked.id, sel: [] })} className={`${icon} !h-10 !w-10`}><Pencil size={19} /></button>
                <button aria-label="صغّر الخط" onClick={() => board.patchSel((i) => (i.t === "s" ? i : { ...i, s: Math.max(4, i.s / 1.2), w: i.w / 1.2 }))} className={`${icon} !h-10 !w-10 text-[14px] font-extrabold`}>أ−</button>
                <button aria-label="كبّر الخط" onClick={() => board.patchSel((i) => (i.t === "s" ? i : { ...i, s: i.s * 1.2, w: i.w * 1.2 }))} className={`${icon} !h-10 !w-10 text-[17px] font-extrabold`}>أ+</button></>}
              <button aria-label="كرّر" onClick={board.copySel} className={`${icon} !h-10 !w-10`}><Copy size={19} /></button>
              <button aria-label="احذف المحدد" onClick={board.removeSel} className={`${icon} !h-10 !w-10 !text-danger`}><Trash2 size={19} /></button>
            </>)}
          </div>
        )}
        <div role="toolbar" aria-label="أدوات الكتابة" className={`pointer-events-auto flex p-1.5 ${floating}`}>
          {TOOLS.map(([t, label, Icon]) => <button key={t} aria-label={label} title={label} aria-pressed={s.tool === t} onClick={() => board.setTool(t)} className={`grid h-[50px] w-[46px] place-items-center rounded-2xl transition-colors sm:w-[54px] ${s.tool === t ? "brick bg-accent text-white" : "text-muted hover:bg-surface hover:text-strong"}`}><Icon size={24} strokeWidth={2.3} /></button>)}
        </div>
      </div>

      <AnimatePresence>
        {panel === "menu" && (
          <Sheet key="m" title={lecture ? "خيارات الملزمة" : "خيارات الورقة"} onClose={() => setPanel(null)}>
            {!lecture && <div className="mb-3"><p className="mb-2 font-extrabold text-strong">شكل الورقة</p><div role="radiogroup" aria-label="شكل الورقة" className="flex flex-wrap gap-2">{PAPERS.map(([p, l]) => <button key={p} role="radio" aria-checked={s.note.paper === p} onClick={() => board.setPaper(p)} className={chip(s.note.paper === p)}>{l}</button>)}</div></div>}
            <ul className="-mx-2">
              <Row icon={<Pencil size={21} />} label="غيّر الاسم" go={() => { setName(s.note.title); setPanel("rename"); }} />
              {lecture ? pages && <Row icon={<Printer size={21} />} label="اطبعها أو احفظها PDF ويا ملاحظاتك" go={() => void print()} /> : s.items.length > 0 && <Row icon={<Download size={21} />} label="احفظ الورقة كلها كصورة" go={() => void save()} />}
              <Row bad icon={<Trash2 size={21} />} label={lecture ? "احذف ملاحظاتي على الملزمة" : "احذف الورقة"} go={() => setPanel("delete")} />
            </ul>
            <p className="mt-3 text-[14px] leading-relaxed text-muted">إصبع واحد يكتب، وبإصبعين تتحرك وتكبّر. وإذا عندك قلم إلكتروني، القلم يكتب وإصبعك يحرّك الورقة. {sync === "off" ? "ملاحظاتك محفوظة على هذا الجهاز." : "ملاحظاتك محفوظة بحسابك، وتلگاها بكل أجهزتك."}</p>
          </Sheet>
        )}
        {panel === "rename" && (
          <Sheet key="r" title="اسم الورقة" onClose={() => setPanel(null)}>
            <form onSubmit={(e) => { e.preventDefault(); if (name.trim()) { board.setNote({ title: name.trim() }); setPanel(null); } }} className="space-y-4">
              <input autoFocus aria-label="اسم الورقة" dir="auto" value={name} maxLength={80} onChange={(e) => setName(e.target.value)} className={field} /><button className="btn3d w-full" disabled={!name.trim()}>احفظ الاسم</button>
            </form>
          </Sheet>
        )}
        {panel === "delete" && (
          <Sheet key="d" title={`حذف «${s.note.title}»؟`} onClose={() => setPanel(null)}>
            <p className="text-muted">{lecture ? "تنحذف كل كتابتك على هذه الملزمة، وما ترجع." : "تنحذف الورقة وكل اللي بيها، وما ترجع."}</p>
            <div className="mt-5 grid grid-cols-2 gap-3"><button className="btn3d secondary" onClick={() => setPanel(null)}>لا، خليها</button><button className="btn3d danger" onClick={() => void remove()}>احذف</button></div>
          </Sheet>
        )}
      </AnimatePresence>
    </div>
  );
}
const Row = ({ icon: i, label, go, bad }: { icon: React.ReactNode; label: string; go: () => void; bad?: boolean }) => <li><button onClick={go} className={`flex min-h-[52px] w-full items-center gap-3 rounded-xl px-3 text-start text-[17px] font-bold hover:bg-surface ${bad ? "text-danger" : "text-strong"}`}>{i}{label}</button></li>;

function TextBox({ b, board, night, edit, sel }: { b: Box; board: Board; night: boolean; edit: boolean; sel: boolean }) {
  const k = b.s / BASE; const [draft, setDraft] = useState(b.text); const [was, setWas] = useState(edit); const area = useRef<HTMLTextAreaElement>(null);
  if (was !== edit) { setWas(edit); if (edit) setDraft(b.text); }
  useLayoutEffect(() => { const a = area.current; if (edit && a) { a.focus({ preventScroll: true }); a.setSelectionRange(a.value.length, a.value.length); } }, [edit]);
  const look = "col-start-1 row-start-1 m-0 min-h-[1.55em] w-full resize-none overflow-hidden whitespace-pre-wrap border-0 bg-transparent p-0 text-start font-semibold outline-none [overflow-wrap:anywhere]";
  const pull = (e: React.PointerEvent) => {
    e.stopPropagation(); const from = e.clientX, w = b.w, el = e.currentTarget as HTMLElement; el.setPointerCapture(e.pointerId); board.mark();
    el.onpointermove = (m) => board.widen(b.id, w + (m.clientX - from) / board.view.z, false);
    el.onpointerup = el.onpointercancel = () => { el.onpointermove = el.onpointerup = el.onpointercancel = null; board.widen(b.id, 0, true); };
  };
  return (
    <div data-id={b.id} className="absolute origin-top-left rounded-xl" style={{ left: b.x, top: b.y, width: b.w / k, transform: `scale(${k})`, padding: padOf(b), fontSize: BASE, lineHeight: LINE, color: b.t === "k" ? "#2b2410" : inkColor(b.c, night), background: b.t === "k" ? MARK[b.c] : undefined, boxShadow: b.t === "k" ? "0 3px 12px rgba(12,18,48,.18)" : edit ? "0 0 0 2px var(--info-line)" : undefined }}>
      <div className="grid" dir="auto">
        <div dir="auto" aria-hidden={edit} className={look} style={{ visibility: edit ? "hidden" : "visible" }}>{(edit ? draft : b.text) + (edit ? " " : "")}</div>
        {edit && <textarea ref={area} dir="auto" aria-label="اكتب ملاحظتك" value={draft} placeholder="اكتب هنا" onChange={(e) => { setDraft(e.target.value); board.typing(b.id, e.target.value); }} onBlur={() => { if (board.read().edit === b.id) board.finish(); }} onKeyDown={(e) => { if (e.key === "Escape") e.currentTarget.blur(); }} className={`${look} pointer-events-auto h-full select-text placeholder:text-current placeholder:opacity-50`} style={{ lineHeight: LINE }} />}
      </div>
      {sel && <span data-ui role="slider" aria-label="عرض المربع" aria-valuenow={Math.round(b.w)} tabIndex={-1} onPointerDown={pull} className="pointer-events-auto absolute -right-4 top-1/2 grid h-11 w-8 -translate-y-1/2 cursor-ew-resize touch-none place-items-center"><span className="h-7 w-2.5 rounded-full border-2 border-white bg-accent" /></span>}
    </div>
  );
}
