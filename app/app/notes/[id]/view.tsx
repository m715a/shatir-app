"use client";
import { useRouteId, useRouter } from "@/lib/nav";
import { useEffect, useRef, useState } from "react";
import { NoteEditor } from "@/components/note-editor";
import { Splash } from "@/components/shell";
import { ACCEPT } from "@/lib/extract";
import { titleFromFile } from "@/lib/ar";
import { Board } from "@/lib/board";
import { bootCloud, fetchMaterial } from "@/lib/cloud";
import { openPages, type Pages } from "@/lib/lecture-pages";
import { getItems, getNote, noteOfFile, stamp, type Note } from "@/lib/notes";
import { fetchNoteFile, onNews, syncNow } from "@/lib/notes-live";
import { useApp, useHydrated } from "@/lib/store";
import { putFile } from "@/lib/textstore";

export default function NotePage() {
  const id = useRouteId("id"); const router = useRouter(); const hydrated = useHydrated();
  const [board, setBoard] = useState<Board | null>(null); const [pages, setPages] = useState<Pages | null>(null); const [lost, setLost] = useState<null | "file" | "note">(null); const [round, setRound] = useState(0);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!hydrated) return; let live = true; let b: Board | null = null; let p: Pages | null = null; let off = () => {};
    void (async () => {
      const st = useApp.getState(); if (!st.onboarded) { router.replace("/"); return; }
      const owner = st.hasAccount ? st.profile.email : "";
      let note = await getNote(id, owner);
      if (!note && owner) { await bootCloud(); await syncNow(); note = await getNote(id, owner); } // written on another device
      const sub = st.subjects.find((x) => x.uploads.some((u) => noteOfFile(u.id) === id)), up = sub?.uploads.find((u) => noteOfFile(u.id) === id);
      if (!note && up) note = { id, kind: "lecture", title: titleFromFile(up.name) || up.name, paper: "plain", made: stamp(), at: Date.now(), owner, file: up.id, fileName: up.name, subject: sub!.title } satisfies Note;
      if (!note) { if (live) setLost("note"); return; }
      const items = await getItems(id); if (!live) return;
      b = new Board(note, items);
      if (note.kind === "lecture") {
        p = await openPages(note.file!, note.fileName ?? "", note.sizes, async () => { await bootCloud(); return (sub && (await fetchMaterial(sub.id, note!.fileName ?? "", note!.file!).catch(() => null))) || fetchNoteFile(note!.file!, note!.fileName ?? "").catch(() => null); });
        if (!live) { p?.close(); return; }
        if (!p) { setLost("file"); return; }
        setPages(p);
      }
      if (!live) return;
      off = onNews((n) => { if (n.note !== id) return; if (n.gone) { b!.close(); router.replace("/notes"); } else b!.merge(n); });
      for (const i of [await getItems(id)]) b.merge({ note: id, put: i.filter((x) => !items.some((y) => y.id === x.id)), del: [] }); // arrived while the pages were opening
      setBoard(b); void syncNow();
    })().catch((e) => { console.warn("note not opened", e); if (live) setLost("file"); });
    return () => { live = false; off(); void b?.flush(true).then(() => p?.close()); };
  }, [hydrated, id, router, round]);

  const again = async (f: File) => { const n = (await getNote(id, useApp.getState().profile.email))?.file ?? id.slice(2); await putFile(n, f); setLost(null); setRound((r) => r + 1); };
  if (lost) return (
    <div className="grid min-h-dvh place-items-center p-8 text-center"><div className="max-w-sm">
      <h1 className="text-[28px] text-strong">{lost === "file" ? "الملزمة مو على هذا الجهاز" : "هذه الورقة مو موجودة"}</h1>
      <p className="mt-2 text-muted">{lost === "file" ? "اختر نفس الملف مرة ثانية، وكل كتابتك ترجع فوقه بمكانها." : "يمكن انحذفت، أو انكتبت على جهاز ثاني."}</p>
      {lost === "file" && <><button className="btn3d mt-6 w-full" onClick={() => input.current?.click()}>اختر الملف</button><input ref={input} type="file" accept={ACCEPT} aria-label="اختر الملزمة" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) void again(f); }} /></>}
      <button className="btn3d secondary mt-3 w-full" onClick={() => router.push("/notes")}>ملاحظاتي</button>
    </div></div>
  );
  return board ? <NoteEditor key={id} board={board} pages={pages} /> : <Splash line="نفتح الورقة…" />;
}
