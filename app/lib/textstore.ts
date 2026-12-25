"use client";
// Full text of uploaded lectures lives in IndexedDB. localStorage holds about 5 MB for the whole app,
// so one big lecture there could stop everything else (progress, settings) from being saved.
const mem = new Map<string, string>();
let db: Promise<IDBDatabase | null> | null = null;
function open() {
  return (db ??= new Promise((res) => {
    try {
      const r = indexedDB.open("shatir-files", 1);
      r.onupgradeneeded = () => r.result.createObjectStore("text");
      r.onsuccess = () => res(r.result);
      r.onerror = () => res(null);
    } catch { res(null); }
  }));
}
const run = <T,>(mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T>) => open().then((d) => new Promise<T | undefined>((res) => {
  if (!d) return res(undefined);
  try { const q = f(d.transaction("text", mode).objectStore("text")); q.onsuccess = () => res(q.result); q.onerror = () => res(undefined); } catch { res(undefined); }
}));
export async function putText(id: string, text: string) { mem.set(id, text); await run("readwrite", (s) => s.put(text, id)); }
export async function getText(id: string): Promise<string> { const m = mem.get(id); if (m !== undefined) return m; const t = ((await run("readonly", (s) => s.get(id))) as string | undefined) ?? ""; if (t) mem.set(id, t); return t; }
export async function dropText(id: string) { mem.delete(id); await run("readwrite", (s) => s.delete(id)); }

// The file itself is kept too: a closed tab never means uploading again, and notes are written on its real pages.
const files = new Map<string, File>();
export async function putFile(id: string, f: File) { files.set(id, f); await run("readwrite", (s) => s.put(f, `file:${id}`)); }
export async function getFile(id: string): Promise<File | null> { return files.get(id) ?? ((await run("readonly", (s) => s.get(`file:${id}`))) as File | undefined) ?? null; }
export async function dropFile(id: string) { files.delete(id); await run("readwrite", (s) => s.delete(`file:${id}`)); }
