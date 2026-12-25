// Carries notes between this device and the account. No React and no Supabase in here: tests/sync.mjs runs it with two devices and a real Postgres.
// The rule: every stroke and text box travels alone, the newest change of each one wins, and a deleted note stays deleted.
import type { Item } from "./ink.ts";
import { allOf, ask, listNotes, setSkew, work, type Note, type Out } from "./notes.ts";
import { dropFile, dropText, getFile } from "./textstore.ts";

type Sent = { id: string; made: number; edited: number; deleted?: boolean; data?: Partial<Note>; items?: { id: string; edited: number; data: Omit<Item, "id"> | null }[] };
export type Row = { note: string; id?: string; made?: number; edited: number; deleted: boolean; reborn?: number; data: Record<string, unknown> | null };
export type Remote = {
  push(p: Sent[]): Promise<{ from: number; to: number; now: number; gone: string[] }>;
  pull(after: number): Promise<{ rows: Row[]; to: number; more: boolean; now: number }>;
  /** Keeps the lecture under a note. True when the account has it (or can never have it). */
  keep(file: File, id: string): Promise<boolean>;
  drop(id: string): Promise<void>;
};
/** What arrived for one note, for a sheet that is open right now. */
export type News = { note: string; gone?: boolean; meta?: Note; put: Item[]; del: string[] };

const MAX_CHARS = 900_000, MAX_ITEMS = 1000;
/** The part of a note that belongs on every device. Where the student was looking does not. */
const share = (n: Note): Partial<Note> => ({ title: n.title, kind: n.kind, paper: n.paper, at: n.at, file: n.file, fileName: n.fileName, subject: n.subject, sizes: n.sizes, count: n.count, thumb: n.thumb && n.thumb.length < 60_000 ? n.thumb : undefined });

/** The next load that fits in one request, and which entries of "out" it settles. */
const load = (owner: string) => work("readonly", async (s) => {
  const outs = (await ask(s.out.getAll())) as Out[]; const by = new Map<string, Out[]>(); for (const o of outs) by.set(o.note, [...(by.get(o.note) ?? []), o]);
  const send: Sent[] = [], done: Out[] = [], files: string[] = []; let chars = 0, items = 0;
  for (const [id, list] of by) {
    if (chars > MAX_CHARS || items >= MAX_ITEMS || send.length > 60) break;
    const note = (await ask(s.notes.get(id))) as Note | undefined, head = list.find((o) => !o.id);
    if ((note ? note.owner : head?.owner) !== owner) continue;
    if (head?.del) { send.push({ id, made: head.del, edited: head.del, deleted: true }); if (head.file) files.push(head.file); }
    if (!note) { if (head) done.push(head); continue; }
    const row: Sent = { id, made: note.made, edited: head?.at ?? 0, data: share(note), items: [] }; send.push(row); if (head) done.push(head); chars += JSON.stringify(row.data).length;
    for (const o of list) {
      if (!o.id) continue; if (chars > MAX_CHARS || items >= MAX_ITEMS) break;
      const it = (await ask(s.items.get([id, o.id]))) as (Item & { note?: string }) | undefined; let data = null;
      if (it) { const rest: Partial<Item> & { note?: string } = { ...it }; delete rest.id; delete rest.note; data = rest as Omit<Item, "id">; }
      const size = data ? JSON.stringify(data).length : 40; done.push(o); if (size > 900_000) continue; // no hand writes that much in one line
      row.items!.push({ id: o.id, edited: o.at, data }); chars += size; items++;
    }
  }
  return { send, done, files };
});
/** An entry changed again while it was on its way stays in the list. */
const settle = (done: Out[], key: string, from: number, to: number) => work("readwrite", async (s) => {
  for (const o of done) { const now = (await ask(s.out.get([o.note, o.id]))) as Out | undefined; if (now?.at === o.at) s.out.delete([o.note, o.id]); else if (now?.del && now.del === o.del && now.at !== now.del) s.out.put({ note: now.note, id: "", at: now.at }); }
  const at = ((await ask(s.meta.get(key))) as number | undefined) ?? 0; if (at === from) s.meta.put(to, key); // nobody else wrote: our own ink need not come back
});
async function forget(id: string, before: number) {
  const n = await work("readwrite", async (s) => { const n = (await ask(s.notes.get(id))) as Note | undefined; if (!n || n.made > before) return null; s.notes.delete(id); s.items.delete(allOf(id)); s.out.delete(allOf(id)); return n; });
  if (n?.file?.startsWith("n-")) { await dropFile(n.file); await dropText(n.file); } // a file from «موادّي» belongs there
  return !!n;
}
const receive = (rows: Row[], to: number, key: string, owner: string) => work("readwrite", async (s) => {
  const news = new Map<string, News>(), of = (id: string) => news.get(id) ?? news.set(id, { note: id, put: [], del: [] }).get(id)!; const gone: [string, number][] = [];
  for (const r of rows) {
    if (r.reborn) { // deleted and written again elsewhere: what this device still has is the old one
      const old = (await ask(s.notes.get(r.note))) as Note | undefined;
      if (old && old.made <= r.reborn) { for (const k of (await ask(s.items.getAllKeys(allOf(r.note)))) as [string, string][]) of(r.note).del.push(k[1]); s.notes.delete(r.note); s.items.delete(allOf(r.note)); s.out.delete(allOf(r.note)); }
    }
    const mine = (await ask(s.out.get([r.note, r.id ?? ""]))) as Out | undefined;
    if (r.id === undefined) {
      if (r.deleted) { gone.push([r.note, r.edited]); continue; }
      if (mine && (mine.del || mine.at >= r.edited)) continue;
      const old = (await ask(s.notes.get(r.note))) as Note | undefined, meta = { ...(old?.view ? { view: old.view } : {}), ...r.data, id: r.note, made: r.made!, owner } as Note;
      s.notes.put(meta); s.out.delete([r.note, ""]); if (meta.file) s.meta.put(true, "file:" + meta.file); of(r.note).meta = meta;
    } else {
      const head = (await ask(s.out.get([r.note, ""]))) as Out | undefined; if (head?.del || (mine && mine.at >= r.edited)) continue;
      if (r.data) { const it = { ...r.data, id: r.id } as unknown as Item; s.items.put({ ...it, note: r.note }); of(r.note).put.push(it); } else { s.items.delete([r.note, r.id]); of(r.note).del.push(r.id); }
      if (mine) s.out.delete([r.note, r.id]);
    }
  }
  s.meta.put(to, key); return { news: [...news.values()], gone };
});

/** One full round: ours up, then everybody's down. `uid` keeps the place of each account on this device. */
export async function syncNotes(owner: string, uid: string, remote: Remote, tell: (n: News) => void): Promise<void> {
  const key = "seq:" + uid; await listNotes(owner); // notes written before the account was made join it
  for (let i = 0; i < 500; i++) {
    const { send, done, files } = await load(owner); if (!send.length) break;
    const r = await remote.push(send); setSkew(r.now); await settle(done, key, r.from, r.to);
    for (const f of files) await remote.drop(f).catch(() => {});
    for (const id of r.gone) if (await forget(id, Infinity)) tell({ note: id, gone: true, put: [], del: [] });
  }
  for (let more = true; more; ) {
    const at = await work("readonly", async (s) => ((await ask(s.meta.get(key))) as number | undefined) ?? 0);
    const r = await remote.pull(at); setSkew(r.now); more = r.more; if (!r.rows.length) break;
    const { news, gone } = await receive(r.rows, r.to, key, owner); news.forEach(tell);
    for (const [id, when] of gone) if (await forget(id, when)) tell({ note: id, gone: true, put: [], del: [] });
  }
  for (const n of await listNotes(owner)) { // the lectures themselves, one at a time
    if (n.kind !== "lecture" || !n.file || !(n.count || n.file.startsWith("n-"))) continue; const k = "file:" + n.file;
    if (await work("readonly", (s) => ask(s.meta.get(k)))) continue; const f = await getFile(n.file);
    if (f && (await remote.keep(f, n.file).catch(() => false))) await work("readwrite", async (s) => { s.meta.put(true, k); });
  }
}
