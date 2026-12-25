"use client";
// Notes on this device (IndexedDB). A note is a small row plus one row per stroke or text box, so a page that keeps growing
// is saved piece by piece and never written again as a whole. Every change is also listed in "out" until the account has it (lib/notes-sync.ts).
import type { Item, View } from "./ink.ts";
import { dropFile, dropText } from "./textstore.ts";

export type Paper = "plain" | "lines" | "grid" | "dots";
export type Note = {
  id: string; title: string; kind: "paper" | "lecture"; paper: Paper; made: number; at: number;
  owner: string;                 // e-mail of the account that wrote it, "" while the student is a guest
  file?: string;                 // lecture: id of the file and its text in lib/textstore.ts
  fileName?: string; subject?: string;
  sizes?: [number, number][];    // page sizes as first measured: the ink must stay on the same words
  view?: View; thumb?: string; count?: number;
};
/** The note written on an uploaded lecture always has the same address. */
export const noteOfFile = (fileId: string) => `f-${fileId}`;
export const newNoteId = () => `n-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;

/** A change the account does not have yet. id "" is the note itself; "del": the moment the whole note was deleted. */
export type Out = { note: string; id: string; at: number; del?: number; owner?: string; file?: string };
let skew = 0, last = 0;
/** The server's clock, as far as we know it: a phone with a wrong clock must not lose to older writing. */
export const stamp = () => (last = Math.max(last + 1, Date.now() + skew));
export const setSkew = (serverNow: number) => { skew = serverNow - Date.now(); if (Math.abs(skew) < 1500) skew = 0; };
/** Called after every change on this device (lib/notes-live.ts listens). */
export const saved: { hook: (() => void) | null } = { hook: null };

let db: Promise<IDBDatabase> | null = null;
const open = () => (db ??= new Promise<IDBDatabase>((ok, bad) => {
  const r = indexedDB.open("shatir-notes", 2);
  r.onupgradeneeded = (e) => {
    if (e.oldVersion < 1) { r.result.createObjectStore("notes", { keyPath: "id" }); r.result.createObjectStore("items", { keyPath: ["note", "id"] }); }
    const out = r.result.createObjectStore("out", { keyPath: ["note", "id"] }); r.result.createObjectStore("meta");
    if (e.oldVersion === 1) for (const s of ["notes", "items"]) r.transaction!.objectStore(s).openKeyCursor().onsuccess = (ev) => { // written before notes could travel
      const c = (ev.target as IDBRequest<IDBCursor | null>).result; if (!c) return;
      const k = c.primaryKey as string | [string, string]; out.put(typeof k === "string" ? { note: k, id: "", at: stamp() } : { note: k[0], id: k[1], at: stamp() }); c.continue();
    };
  };
  r.onsuccess = () => { r.result.onversionchange = () => { r.result.close(); db = null; }; ok(r.result); }; r.onerror = () => bad(r.error);
}).catch((e) => { db = null; throw e; }));
const STORES = ["notes", "items", "out", "meta"];
/** Runs one transaction and waits until it is really on disk. */
async function tx<T>(mode: IDBTransactionMode, f: (notes: IDBObjectStore, items: IDBObjectStore, out: IDBObjectStore) => IDBRequest<T> | void): Promise<T | undefined> {
  const d = await open();
  return new Promise((ok, bad) => { const t = d.transaction(STORES, mode); const q = f(t.objectStore("notes"), t.objectStore("items"), t.objectStore("out")); t.oncomplete = () => ok(q ? q.result : undefined); t.onabort = t.onerror = () => bad(t.error); });
}
export const ask = <T,>(q: IDBRequest<T>) => new Promise<T>((ok, bad) => { q.onsuccess = () => ok(q.result); q.onerror = () => bad(q.error); });
/** Several steps that belong together: all of them happen or none. Only wait for requests of this transaction inside. */
export async function work<T>(mode: IDBTransactionMode, f: (s: Record<"notes" | "items" | "out" | "meta", IDBObjectStore>) => Promise<T>): Promise<T> {
  const t = (await open()).transaction(STORES, mode), done = new Promise<void>((ok, bad) => { t.oncomplete = () => ok(); t.onabort = t.onerror = () => bad(t.error); }); done.catch(() => {});
  try { const r = await f({ notes: t.objectStore("notes"), items: t.objectStore("items"), out: t.objectStore("out"), meta: t.objectStore("meta") }); await done; return r; }
  catch (e) { try { t.abort(); } catch { /* already over */ } throw e; }
}
export const allOf = (id: string) => IDBKeyRange.bound([id, ""], [id, "\uffff"]);

export async function listNotes(owner: string): Promise<Note[]> {
  const rows = ((await tx("readonly", (n) => n.getAll())) as Note[] | undefined) ?? [];
  const mine = rows.filter((r) => !r.owner || r.owner === owner);
  // notes written as a guest belong to the account made afterwards
  if (owner) { const free = mine.filter((r) => !r.owner); if (free.length) await tx("readwrite", (n) => { for (const r of free) n.put({ ...r, owner }); }); }
  return mine.sort((a, b) => b.at - a.at);
}
export async function getNote(id: string, owner: string): Promise<Note | null> { const n = (await tx("readonly", (s) => s.get(id))) as Note | undefined; return n && (!n.owner || n.owner === owner) ? n : null; }
export async function getItems(id: string): Promise<Item[]> {
  const rows = ((await tx("readonly", (_n, s) => s.getAll(allOf(id)))) ?? []) as (Item & { note?: string })[];
  return rows.map((r) => { const it = { ...r }; delete it.note; return it as Item; }).sort((a, b) => a.n - b.n);
}
export async function saveNote(note: Note, put: Item[] = [], del: string[] = []) {
  let news = put.length + del.length > 0;
  await tx("readwrite", (n, s, o) => {
    n.get(note.id).onsuccess = (e) => {
      const old = (e.target as IDBRequest<Note | undefined>).result; n.put(note);
      if (!news && old && old.at === note.at && old.thumb === note.thumb) return; // only moved around: nothing for the other devices
      news = true; o.get([note.id, ""]).onsuccess = (ev) => { const was = (ev.target as IDBRequest<Out | undefined>).result; o.put({ note: note.id, id: "", at: stamp(), ...(was?.del ? { del: was.del } : {}) }); };
    };
    for (const i of put) { s.put({ ...i, note: note.id }); o.put({ note: note.id, id: i.id, at: stamp() }); }
    for (const id of del) { s.delete([note.id, id]); o.put({ note: note.id, id, at: stamp() }); }
  });
  if (news) saved.hook?.();
}
/** `keepFile`: the lecture itself is still in «موادّي». */
export async function deleteNote(note: Note, keepFile: boolean) {
  await tx("readwrite", (n, s, o) => {
    n.delete(note.id); s.delete(allOf(note.id)); o.delete(allOf(note.id));
    if (note.owner) { const at = stamp(); o.put({ note: note.id, id: "", at, del: at, owner: note.owner, file: note.file }); }
  });
  saved.hook?.();
  if (note.file && !keepFile) { await dropFile(note.file); await dropText(note.file); }
}
/** A lecture was removed from «موادّي»: its file goes too, unless the student wrote on it. */
export async function releaseFile(fileId: string) {
  const n = await tx("readonly", (s) => s.get(noteOfFile(fileId))).catch(() => undefined) as Note | undefined;
  if (n?.count) return;
  if (n) await deleteNote(n, true);
  await dropFile(fileId); await dropText(fileId);
}
/** The account was deleted: so is everything it wrote on this device. */
export async function wipeNotes(owner: string) { for (const n of await listNotes(owner)) { await deleteNote(n, false); await tx("readwrite", (_n, _s, o) => { o.delete(allOf(n.id)); }); } }
