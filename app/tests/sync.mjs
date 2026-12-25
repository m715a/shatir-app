// Notes on two devices of one student, through the real database functions. Run from app/: node --no-warnings tests/sync.mjs
import { registerHooks } from "node:module";
import { isDeepStrictEqual } from "node:util";
import { IDBFactory, IDBKeyRange } from "fake-indexeddb";
import { localDb } from "./local-db.mjs";
registerHooks({ resolve(s, c, next) { const r = next(s, c), d = c.parentURL && new URL(c.parentURL).searchParams.get("d"); return d && r.url.startsWith("file:") ? { ...r, url: `${r.url}?d=${d}` } : r; } }); // each device gets its own copy of the code
globalThis.IDBKeyRange = IDBKeyRange;
let bad = 0; const ok = (name, c, extra = "") => { console.log(c ? "PASS" : "FAIL", name, c ? "" : extra); if (!c) bad++; };
const fails = async (name, p, why) => { try { await p; ok(name, false, "it was allowed"); } catch (e) { ok(name, why.test(e.message), e.message); } };

const { db, as, user } = await localDb(); ok("every migration runs, in order", true);
const ALI = "ali@test.iq", ali = await user(ALI), omar = await user("omar@test.iq"), guest = await user(null);
const cloudFiles = new Map(); let pushes = 0, sent = 0, got = 0;
async function device(name, email = ALI, uid = ali, disk = new IDBFactory()) {
  globalThis.indexedDB = disk;
  const notes = await import(`../lib/notes.ts?d=${name}`), { syncNotes } = await import(`../lib/notes-sync.ts?d=${name}`), files = await import(`../lib/textstore.ts?d=${name}`);
  await notes.listNotes(""); await files.getFile("x"); // opens this device's own storage
  const d = { ...notes, files, off: 0, news: [], during: null };
  const remote = {
    push: async (p) => { pushes++; sent += p.reduce((n, x) => n + (x.items?.length ?? 0), 0); await d.during?.(); return (await as(uid, "select public.push_notes($1::jsonb) r", [JSON.stringify(p)]))[0].r; },
    pull: async (a) => { const r = (await as(uid, "select public.pull_notes($1, 400) r", [a]))[0].r; got += r.rows.length; return r; },
    keep: async (f, id) => { cloudFiles.set(id, f); return true; }, drop: async (id) => { cloudFiles.delete(id); },
  };
  d.sync = () => syncNotes(email, uid, remote, (n) => d.news.push(n));
  return d;
}
const T = Date.now(), pen = (id, n = 1, x = 0) => ({ id, n, t: "s", k: "pen", c: "ink", w: 3, p: [x, 0, x + 10, 10.25] });
const paper = (id, more = {}) => ({ id, title: "ورقة", kind: "paper", paper: "lines", made: T, at: T, owner: ALI, ...more });
const ids = async (d, id) => (await d.getItems(id)).map((i) => i.id).sort().join();

const A = await device("A"), B = await device("B");
// a note written as a guest joins the account
await A.saveNote(paper("n-one", { owner: "", view: { x: 1, y: 2, z: 3 } }), [pen("a1"), pen("a2", 2)]); await A.sync(); await B.sync();
ok("writing on the phone appears on the tablet, exactly", isDeepStrictEqual(await B.getItems("n-one"), await A.getItems("n-one")) && (await ids(B, "n-one")) === "a1,a2");
ok("the title comes along, the place on the screen does not", (await B.getNote("n-one", ALI)).title === "ورقة" && !(await B.getNote("n-one", ALI)).view && (await A.getNote("n-one", ALI)).view.z === 3);
got = 0; await A.sync(); ok("a device is not sent its own ink back", got === 0, String(got));
const quiet = pushes; await A.saveNote({ ...(await A.getNote("n-one", ALI)), view: { x: 9, y: 9, z: 1 } }); await A.sync(); ok("only moving around sends nothing", pushes === quiet);
// both write while apart
await A.saveNote(paper("n-one", { at: T + 5 }), [pen("a3", 3)]); await B.saveNote(paper("n-one", { at: T + 6, title: "فيزياء" }), [pen("b1", 3)], ["a1"]);
await A.sync(); await B.sync(); await A.sync();
ok("ink from both devices is kept, erased ink is gone", (await ids(A, "n-one")) === "a2,a3,b1" && (await ids(B, "n-one")) === "a2,a3,b1", await ids(A, "n-one"));
ok("the newest title wins on both", (await A.getNote("n-one", ALI)).title === "فيزياء" && (await B.getNote("n-one", ALI)).title === "فيزياء");
ok("an open sheet is told what arrived", A.news.some((n) => n.put.some((i) => i.id === "b1") && n.del.includes("a1")));
// the same text changed on both: the later one
await A.saveNote(paper("n-one", { at: T + 7 }), [pen("a2", 2, 100)]); await new Promise((r) => setTimeout(r, 15)); await B.saveNote(paper("n-one", { at: T + 8 }), [pen("a2", 2, 200)]);
await B.sync(); await A.sync(); await B.sync(); ok("the same line moved on both: the later change wins everywhere", (await A.getItems("n-one")).find((i) => i.id === "a2").p[0] === 200 && (await B.getItems("n-one")).find((i) => i.id === "a2").p[0] === 200);
// written while a push is on its way
await A.saveNote(paper("n-one", { at: T + 9 }), [pen("a4", 4)]); A.during = async () => { A.during = null; await A.saveNote(paper("n-one", { at: T + 10 }), [pen("a4", 4, 777), pen("a5", 5)]); };
await A.sync(); await B.sync(); ok("writing during a sync is not lost", (await B.getItems("n-one")).find((i) => i.id === "a4").p[0] === 777 && (await ids(B, "n-one")).includes("a5"));
// the connection drops in the middle
await A.saveNote(paper("n-one", { at: T + 11 }), [pen("a6", 6)]); A.during = async () => { A.during = null; throw new Error("offline"); };
await A.sync().catch(() => {}); await A.sync(); await B.sync(); ok("after a lost connection it is sent again", (await ids(B, "n-one")).includes("a6"));
// a phone whose clock is one hour behind
const real = Date.now, late = () => real() - 3_600_000, D = await device("D"); await D.sync(); D.setSkew(late() + 3_600_000 * 2); // what a server one hour ahead of this phone tells it
Date.now = late; await D.saveNote(paper("n-one", { at: T + 12 }), [pen("a6", 6, 555)]); Date.now = real; await D.sync(); await A.sync(); await B.sync();
ok("a phone with a wrong clock can still change older ink", (await A.getItems("n-one")).find((i) => i.id === "a6").p[0] === 555);
// deleting
await A.sync(); await A.deleteNote(await A.getNote("n-one", ALI), false); await B.saveNote(paper("n-one", { at: T + 13 }), [pen("late", 9)]); await A.sync(); await B.sync(); await A.sync();
ok("a deleted note goes everywhere and does not come back", !(await A.getNote("n-one", ALI)) && !(await B.getNote("n-one", ALI)) && B.news.some((n) => n.gone));
// a lecture note always has the same address: delete it, then write again
const lec = (more) => paper("f-lec", { kind: "lecture", file: "lec", fileName: "l.pdf", count: 1, sizes: [[800, 1100]], ...more }); await A.files.putFile("lec", new File(["pdf"], "l.pdf"));
await A.saveNote(lec(), [pen("x1")]); await A.sync(); await B.sync(); ok("the lecture file itself is kept in the account", cloudFiles.has("lec") && (await B.getNote("f-lec", ALI)).sizes[0][1] === 1100);
await A.deleteNote(await A.getNote("f-lec", ALI), true); await A.saveNote(lec({ made: A.stamp() }), [pen("x2")]); await A.sync(); await B.sync();
ok("deleted and written again: only the new ink", (await ids(B, "f-lec")) === "x2" && (await ids(A, "f-lec")) === "x2", await ids(B, "f-lec"));
// a big sheet
const many = Array.from({ length: 3000 }, (_, i) => ({ ...pen("m" + i, i), p: Array.from({ length: 60 }, (_, k) => i + k / 4) })); await A.saveNote(paper("n-big"), many); let t0 = Date.now(); await A.sync(); const up = Date.now() - t0;
const C = await device("C"); t0 = Date.now(); await C.sync(); ok(`3000 strokes reach a new device (up ${up} ms, down ${Date.now() - t0} ms)`, (await C.getItems("n-big")).length === 3000 && (await ids(C, "f-lec")) === "x2");
await C.saveNote(paper("n-big", { at: T + 20 }), [pen("one-more", 9999)]); sent = 0; await C.sync(); ok("after that one stroke sends one stroke", sent === 1, String(sent));
// a device that already had notes before they could travel (storage version 1)
const disk = new IDBFactory(), old = await new Promise((r, j) => { const q = disk.open("shatir-notes", 1); q.onupgradeneeded = () => { q.result.createObjectStore("notes", { keyPath: "id" }); q.result.createObjectStore("items", { keyPath: ["note", "id"] }); }; q.onsuccess = () => r(q.result); q.onerror = () => j(q.error); });
const v1 = Array.from({ length: 1500 }, (_, i) => pen("v" + i, i));
await new Promise((r, j) => { const t = old.transaction(["notes", "items"], "readwrite"); for (const n of ["n-v1", "n-v1b"]) { t.objectStore("notes").put(paper(n, { owner: "", view: { x: 5, y: 6, z: 2 } })); for (const i of v1) t.objectStore("items").put({ ...i, note: n }); } t.oncomplete = r; t.onabort = () => j(t.error); }); old.close();
const E = await device("E", ALI, ali, disk), kept = await E.getItems("n-v1");
ok("notes from the older version survive the upgrade untouched", (await E.listNotes("")).length === 2 && kept.length === 1500 && v1.every((i) => isDeepStrictEqual(kept.find((k) => k.id === i.id)?.p, i.p)) && (await E.getNote("n-v1", "")).view.z === 2);
await E.sync(); await A.sync(); ok("and then they travel too", (await A.getItems("n-v1")).length === 1500 && (await A.getItems("n-v1b")).length === 1500);
// somebody else on the same tablet, and strangers
await B.saveNote(paper("n-omar", { owner: "omar@test.iq" }), [pen("o1")]); await B.sync(); ok("another account's note on this device is not sent with mine", !(await db.query("select 1 from public.notes where user_id = $1 and id = 'n-omar'", [ali])).rows.length);
const O = await device("O", "omar@test.iq", omar); await O.sync(); ok("another student gets nothing of mine", (await O.listNotes("omar@test.iq")).length === 0);
await fails("the tables cannot be read directly", as(ali, "select * from public.notes"), /permission denied/); await fails("nor the ink", as(ali, "select * from public.note_items"), /permission denied/);
await fails("nor written directly", as(omar, "insert into public.notes (user_id, id, made, edited, seq) values ($1, 'n-x', 1, 1, 1)", [ali]), /permission denied/);
const one = (x = {}) => JSON.stringify([{ id: "n-z", made: T, edited: T, data: {}, items: [], ...x }]); const push = (u, p) => as(u, "select public.push_notes($1::jsonb)", [p]);
await fails("signed-out visitors cannot send", push(null, one()), /permission denied/); await fails("nor read", as(null, "select public.pull_notes(0)"), /permission denied/);
await fails("guests keep notes on their device", push(guest, one()), /account needed/); await fails("strange ids are refused", push(ali, one({ id: "../x" })), /check constraint|bad/);
await fails("a huge request is refused", push(ali, one({ data: { t: "x".repeat(200_000) } })), /bad note/);
await db.query("update public.notes set bytes = 30000001 where user_id = $1 and id = 'n-big'", [ali]); await fails("the allowance has an end", push(ali, one({ items: [{ id: "q", edited: T, data: { a: 1 } }] })), /notes full/);
await push(ali, JSON.stringify([{ id: "n-big", made: T, edited: T, data: {}, items: [{ id: "m1", edited: Date.now(), data: null }] }])); ok("erasing still works when it is full", true);
await as(ali, "select public.delete_my_account()"); ok("deleting the account deletes its notes", !(await db.query("select 1 from public.notes where user_id = $1", [ali])).rows.length && !(await db.query("select 1 from public.note_items where user_id = $1", [ali])).rows.length);
console.log(bad ? `${bad} failed` : "all good"); process.exit(bad ? 1 : 0);
