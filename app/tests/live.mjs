// Friends online: rooms, turns, the clock, points and prizes, on a throw-away database. Run from app/: node --no-warnings tests/live.mjs
import { localDb } from "./local-db.mjs";
let bad = 0; const ok = (name, c, got) => { console.log(c ? "PASS" : "FAIL", name, c ? "" : JSON.stringify(got) ?? ""); if (!c) bad++; };
const { db, as, user } = await localDb();
const fails = (p, re) => p.then(() => false, (e) => re.test(e.message) || Promise.reject(e));
const call = async (u, fn, args = {}) => { const k = Object.keys(args); return (await as(u, `select public.live_${fn}(${k.map((x, i) => `p_${x} => $${i + 1}`).join()}) r`, k.map((x) => (args[x] && typeof args[x] === "object" ? JSON.stringify(args[x]) : args[x]))))[0].r; };
const deck = (n) => Array.from({ length: n }, (_, i) => ({ q: `سؤال ${i}`, o: ["أ", "ب", "ج"], a: i % 3 }));
const race = (n = 10, minutes = 2) => ({ mode: "race", title: "الفيزياء", minutes, pages: null, deck: deck(n) }), book = (pages = 5, minutes = 10) => ({ mode: "read", title: "", minutes, pages, deck: null });
const name = (u, x) => db.query("update public.profiles set display_name = $2 where id = $1", [u, x]), gems = async (u) => (await db.query("select gems from public.wallets where user_id = $1", [u])).rows[0].gems;
const move = (code, secs) => db.query("update public.live_rooms set starts_at = starts_at - make_interval(secs => $2::int), ends_at = ends_at - make_interval(secs => $2::int) where code = $1", [code, secs]);
const rested = async (code) => { await db.query("update public.live_members set last_at = last_at - interval '1 minute', joined_at = joined_at - interval '1 minute' where room_id = (select id from public.live_rooms where code = $1)", [code]); await db.query("update public.live_rooms set starts_at = starts_at - interval '1 minute' where code = $1", [code]); };
const away = (u, secs) => db.query("update public.live_members set seen_at = now() - make_interval(secs => $2::int) where user_id = $1", [u, secs]);
const me = (v) => v.members.find((m) => m.me), fresh = () => db.query("delete from public.live_tries");
/** plays the whole race: `right` right answers first, the rest wrong */
const play = async (u, code, n, right) => { let r; for (let i = 0; i < n; i++) r = await call(u, "answer", { code, i, choice: i < right ? i % 3 : (i + 1) % 3 }); return r; };

const [ali, sara, omar, zed] = [await user("a@t.iq"), await user("s@t.iq"), await user("o@t.iq"), await user(null)];
await name(ali, "علي"); await name(sara, "سارة");

// ── room and code
const room = await call(ali, "create", race()), code = room.code;
ok("a room has a six-letter code and its owner inside", /^[A-HJKMNP-Z2-9]{6}$/.test(code) && room.host && room.members.length === 1 && room.total === 10, room);
ok("questions stay hidden before the start", room.deck === null && !JSON.stringify(await call(ali, "state", { code, deck: true })).includes("سؤال"));
ok("one student alone cannot start", await fails(call(ali, "start", { code }), /need two/));
ok("a wrong code is refused", (await call(sara, "join", { code: "ZZZZZZ" })).error === "no room");
ok("a friend joins, small letters too", (await call(sara, "join", { code: code.toLowerCase() })).members.length === 2);
ok("a guest may join a friend's room", (await call(zed, "join", { code })).members.length === 3);
ok("a stranger sees nothing", await fails(call(omar, "state", { code }), /no room/));
ok("only the owner starts, or removes someone", await fails(call(sara, "start", { code }), /not host/) && await fails(call(sara, "kick", { code, user: ali }), /not host/));
ok("a removed student is out and stays out", (await call(ali, "kick", { code, user: zed })).members.length === 2 && (await call(zed, "join", { code })).error === "cannot join" && await fails(call(zed, "state", { code }), /no room/));

// ── the race
let v = await call(ali, "start", { code });
ok("the race starts after a countdown", v.status === "run" && Date.parse(v.starts_at) > Date.parse(v.now) && Date.parse(v.ends_at) - Date.parse(v.starts_at) === 120000, v);
ok("the answers never leave the server", v.deck.length === 10 && v.deck.every((q) => !("a" in q)));
ok("nobody answers during the countdown", await fails(call(ali, "answer", { code, i: 0, choice: 0 }), /not running/));
await move(code, 4);
let a = await call(ali, "answer", { code, i: 0, choice: 0 }); ok("a fast right answer earns 100 and speed points", a.ok && a.answer === 0 && a.points > 100 && a.points <= 150 && me(a.room).done === 1, a);
ok("a question counts once, and none is skipped", await fails(call(ali, "answer", { code, i: 0, choice: 0 }), /wrong turn/) && await fails(call(ali, "answer", { code, i: 5, choice: 2 }), /wrong turn/));
await rested(code); a = await call(ali, "answer", { code, i: 1, choice: 1 }); ok("a slow one earns 100", a.points === 100, a);
await rested(code); a = await call(ali, "answer", { code, i: 2, choice: 2 }); ok("the third in a row earns 20 more", a.points === 120, a);
const before = me(a.room).score; a = await call(ali, "answer", { code, i: 3, choice: 1 }); ok("a wrong one takes 25, shows the right one and ends the row", !a.ok && a.answer === 0 && me(a.room).score === before - 25 && me(a.room).combo === 0, a);
v = await call(sara, "state", { code }); ok("a friend sees where the other one is", v.members.find((m) => m.name === "علي").done === 4 && me(v).done === 0);
a = await call(sara, "answer", { code, i: 0, choice: 2 }); ok("points never go under zero", me(a.room).score === 0);
for (let i = 4; i < 10; i++) await call(ali, "answer", { code, i, choice: i % 3 });
await move(code, 30); for (let i = 1; i < 10; i++) a = await call(sara, "answer", { code, i, choice: i < 4 ? i % 3 : (i + 1) % 3 });
ok("it ends when everybody finished", a.room.status === "done", a.room);
const w = a.room.members.find((m) => m.name === "علي"); ok("first gets 15 and a win, second gets 10", w.rank === 1 && w.gems === 15 && w.wins === 1 && me(a.room).rank === 2 && me(a.room).gems === 10, a.room.members);
ok("the wallets got the same", (await gems(ali)) === 515 && (await gems(sara)) === 510);
await call(ali, "state", { code }); await call(sara, "state", { code }); ok("a prize is given once", (await gems(ali)) === 515);

// ── another round, and the daily limit
ok("only the owner opens another round", await fails(call(sara, "again", { code, ...race() }), /not host/));
v = await call(ali, "again", { code, ...race(20, 3) }); ok("a new round starts clean, at 15 questions for 3 minutes", v.status === "lobby" && v.round === 2 && v.total === 15 && v.members.every((m) => m.done === 0 && m.score === 0), v);
for (let n = 0; n < 6; n++) { await call(ali, "start", { code }); await move(code, 40); await play(ali, code, 15, 15); await play(sara, code, 15, 3); if (n < 5) await call(ali, "again", { code, ...race(15, 3) }); }
ok("five prizes a day at most", (await gems(ali)) === 515 + 4 * 15 && (await gems(sara)) === 510 + 4 * 10, [await gems(ali), await gems(sara)]);

// ── no prize without real company
await db.query("delete from public.live_prizes"); let g = await gems(ali);
await call(ali, "again", { code, ...race() }); await call(ali, "start", { code }); await move(code, 40); await play(ali, code, 10, 10); await play(sara, code, 2, 2); await move(code, 120);
v = await call(ali, "state", { code }); ok("the clock ends it even if someone did not finish", v.status === "done" && me(v).rank === 1); ok("no prize against someone who did not play", (await gems(ali)) === g);
await call(ali, "again", { code, ...race() }); await call(ali, "start", { code }); await move(code, 10); await play(ali, code, 10, 10); await play(sara, code, 10, 10);
v = await call(ali, "state", { code }); ok("nor for a race finished in seconds", v.status === "done" && (await gems(ali)) === g, v.status);
ok("no answers after the end", await fails(call(ali, "answer", { code, i: 0, choice: 0 }), /not running/));

// ── people leaving
await call(ali, "again", { code, ...race() }); await call(ali, "start", { code }); await move(code, 40); await play(sara, code, 10, 5); await away(ali, 60);
v = await call(sara, "state", { code }); ok("a race does not wait for someone who disappeared", v.status === "done");
v = await call(sara, "state", { code }); ok("and the room gets a new owner", v.host, v.members);
await call(sara, "leave", { code }); v = await call(ali, "state", { code }); ok("when the owner leaves, the other one owns the room", v.host && !v.members.some((m) => m.name === "سارة" && m.here), v);
await call(ali, "leave", { code }); ok("the last one out closes it", (await db.query("select 1 from public.live_rooms")).rows.length === 0);

// ── reading together
await fresh(); const r2 = await call(sara, "create", book()), c2 = r2.code; ok("reading from a book needs no questions", r2.book && r2.total === 5); await call(omar, "join", { code: c2 }); await call(sara, "start", { code: c2 });
await move(c2, 5); v = await call(sara, "step", { code: c2 }); ok("a page cannot be read in a second", me(v).done === 0); await rested(c2); v = await call(sara, "step", { code: c2 }); ok("a page counts", me(v).done === 1 && me(v).score === 1);
ok("no race answers inside a reading room", await fails(call(sara, "answer", { code: c2, i: 1, choice: 0 }), /not running/));
g = [await gems(sara), await gems(omar)];
for (const u of [sara, omar]) while (me(await call(u, "state", { code: c2 })).done < (u === sara ? 5 : 4)) { await rested(c2); await call(u, "step", { code: c2 }); }
await away(omar, 200); v = await call(sara, "state", { code: c2 }); ok("a locked phone does not end the reading", v.status === "run");
await move(c2, 700); v = await call(omar, "state", { code: c2 }); ok("who reached the goal gets 10, the other nothing", v.status === "done" && (await gems(sara)) === g[0] + 10 && (await gems(omar)) === g[1], v.members);
v = await call(sara, "again", { code: c2, mode: "read", title: "x", minutes: 15, pages: null, deck: deck(12) }); await call(omar, "state", { code: c2 }); v = await call(sara, "start", { code: c2 }); ok("reading cards carry their answers", !v.book && v.deck.every((q) => "a" in q));

// ── what a phone may send
const refused = async (x, re) => fails(call(omar, "create", { ...race(), ...x }), re);
ok("bad settings are refused", await refused({ minutes: 60 }, /bad time/) && await refused({ mode: "chat" }, /bad mode/) && await refused({ deck: null }, /bad deck/) && await refused({ deck: deck(4) }, /few questions/) && await fails(call(omar, "create", book(500)), /bad pages/));
const dirty = [{ q: "x", o: ["a", "b"], a: 7 }, { q: "x", o: ["a"], a: 0 }, { q: "راسلني www.bad.com", o: ["a", "b"], a: 0 }, { q: "x", o: ["07701234567", "b"], a: 0 }, { q: 5, o: ["a", "b"], a: 0 }, { q: "x", o: [{}, "b"], a: 0 }, null, "x", { q: "x", o: ["a", "b"], a: "0" }];
const r3 = await call(omar, "create", { ...race(), title: "www.bad.com", deck: [...dirty, ...deck(6)] }); ok("broken questions, links and phone numbers are dropped", r3.total === 6 && r3.title === "", r3);
await call(omar, "leave", { code: c2 }).catch(() => {});
await as(sara, "select public.block_student($1, true)", [omar]); ok("a blocked student and the one who blocked never meet", (await call(sara, "join", { code: r3.code })).error === "cannot join");
v = await call(omar, "join", { code: c2 }); ok("both ways", v.error === "cannot join", v); await as(sara, "select public.block_student($1, false)", [omar]);
for (let i = 0; i < 8; i++) v = await call(await user(null), "join", { code: r3.code }); ok("eight at most", v.error === "full");
await call(omar, "react", { code: r3.code, n: 2 }); v = await call(omar, "state", { code: r3.code }); ok("a ready face reaches the room, and nothing else can", me(v).react === 2 && await fails(call(omar, "react", { code: r3.code, n: 9 }), /bad face/));
await fresh(); for (let i = 0; i < 60; i++) await call(sara, "join", { code: "ZZZZZZ" }); ok("codes cannot be guessed", await fails(call(sara, "join", { code: "ZZZZZZ" }), /too many/));
ok("no table and no inside helper is open", (await Promise.all(["select * from public.live_rooms", "select * from public.live_members", "insert into public.live_prizes values (auth.uid(), now()::date, 0)", `select public.live_tick('${ali}')`, "select public.live_cleanup()", `select public.live_view('${ali}', true)`, "select public.live_mine('x')"].map((q) => fails(as(sara, q), /permission denied/)))).every(Boolean));
ok("signed out: nothing", await fails(as(null, "select public.live_join('x')"), /permission denied/));
await db.query("update public.profiles set banned = true where id = $1", [omar]); ok("a suspended student is out", await fails(call(omar, "state", { code: r3.code }), /suspended/));
await db.query("update public.live_rooms set touched_at = now() - interval '4 hours'"); await db.query("select public.live_cleanup()"); ok("old rooms are cleaned", (await db.query("select 1 from public.live_rooms")).rows.length === 0);
console.log(bad ? `${bad} FAILED` : "all good"); process.exit(bad ? 1 : 0);
