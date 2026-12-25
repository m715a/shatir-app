// Gems for playing, gems for subscribers and what gems buy, on a throw-away database. Run from app/: node --no-warnings tests/rewards.mjs
import { readFileSync } from "node:fs";
import { localDb } from "./local-db.mjs";
let bad = 0; const ok = (name, c, got) => { console.log(c ? "PASS" : "FAIL", name, c ? "" : JSON.stringify(got) ?? ""); if (!c) bad++; };
const { db, as, user } = await localDb(); const MB = 1048576;
const src = readFileSync(new URL("../lib/store.ts", import.meta.url), "utf8"), num = (re) => Number(re.exec(src)[1]);
const PLAY = JSON.parse(/PLAY_GEMS[^=]*= (\[\[.*?\]\])/.exec(src)[1]), GIFT = { super: num(/SUB_GEMS.*super: (\d+)/), max: num(/SUB_GEMS.*max: (\d+)/) }, TIMES = { free: 1, super: num(/GEM_TIMES.*super: (\d+)/), max: num(/GEM_TIMES.*max: (\d+)/) };
const ROOM = num(/ROOM_COST = (\d+)/), STUDY = num(/STUDY_COST = (\d+)/), ADD = num(/ROOM_ADD = (\d+)/), READ = num(/STUDY_ADD = (\d+)/);
const state = async (u) => (await as(u, "select public.get_my_state() s"))[0].s, gems = async (u) => (await state(u)).wallet.gems;
const fails = (p, re) => p.then(() => false, (e) => re.test(e.message) || Promise.reject(e)), buy = (u, item) => as(u, "select public.buy_item($1)", [item]);
const plan = (u, tier, days, source = "admin") => db.query("update public.subscriptions set tier = $2, until = now() + make_interval(days => $3::int), source = $4 where user_id = $1", [u, tier, days, source]);
let n = 0; const play = async (u, correct = 9) => {
  const id = (await as(u, "select public.start_lesson($1, 'uni') id", [`s-n${n++}`]))[0].id;
  await db.query("update public.lesson_sessions set started_at = now() - interval '5 minutes' where id = $1", [id]);
  return (await as(u, "select public.complete_lesson($1, 10, $2, $3, 2) r", [id, correct, 10 - correct]))[0].r;
};

for (const tier of ["free", "super", "max"]) {
  const u = await user(`${tier}@test.iq`); if (tier !== "free") await plan(u, tier, 30);
  const start = await gems(u), out = []; for (let i = 0; i < 12; i++) out.push(await play(u, i === 0 ? 10 : 9));
  ok(`${tier}: gems at the right lessons of the day only`, out.every((r, i) => r.play_gems === (PLAY.find(([k]) => k === i + 1)?.[1] ?? 0) * TIMES[tier]), out.map((r) => r.play_gems));
  ok(`${tier}: a clean lesson pays ${5 * TIMES[tier]}, quests ${10 * TIMES[tier]} each`, out[0].perfect_gems === 5 * TIMES[tier] && out.every((r) => r.gems_earned === r.quests_now.length * 10 * TIMES[tier]), out[0]);
  const sum = out.reduce((a, r) => a + r.play_gems + r.perfect_gems + r.gems_earned, 0); ok(`${tier}: the wallet got exactly what was shown`, (await gems(u)) === start + sum, [start, sum]);
}

const ali = await user("ali@test.iq"); ok("no plan, no gift", (await gems(ali)) === 500);
await plan(ali, "super", 60); ok("Super gives its gift", (await gems(ali)) === 500 + GIFT.super); ok("once, however often the app asks", (await gems(ali)) === 500 + GIFT.super);
await plan(ali, "free", 0); await gems(ali); await plan(ali, "super", 60); ok("stopping and starting again gives nothing new", (await gems(ali)) === 500 + GIFT.super);
await plan(ali, "max", 60); ok("moving up to Max pays the difference", (await gems(ali)) === 500 + GIFT.max);
await plan(ali, "super", 60); await gems(ali); await plan(ali, "max", 60); ok("down and up again pays nothing", (await gems(ali)) === 500 + GIFT.max);
await db.query("update public.subscriptions set gift_at = now() - interval '32 days' where user_id = $1", [ali]); ok("the next month pays again", (await gems(ali)) === 500 + 2 * GIFT.max);
await db.query("update public.subscriptions set gift_at = now() - interval '32 days', until = now() - interval '1 day' where user_id = $1", [ali]); ok("a finished plan does not", (await gems(ali)) === 500 + 2 * GIFT.max);
const tri = await user("tri@test.iq"); await plan(tri, "max", 7, "trial"); ok("a trial gives no gift", (await gems(tri)) === 500);
ok("students cannot call the gift or change a wallet", await fails(as(tri, "select public.give_monthly_gems($1)", [tri]), /permission denied/) && await fails(as(tri, "update public.wallets set room_packs = 4"), /permission denied/));

const omar = await user("omar@test.iq"), guest = await user(null); const set = (u, g) => db.query("update public.wallets set gems = $2 where user_id = $1", [u, g]);
const up = (u) => as(u, "insert into storage.objects (bucket_id, name) values ('materials', $1)", [`${u}/f${n++}`]).then(() => true, (e) => { if (!/row-level security/.test(e.message)) throw e; return false; });
const fill = async (u, count, mb) => { await db.query("delete from storage.objects"); await db.query("insert into storage.objects (bucket_id, name, metadata) select 'materials', $1 || '/x' || i, jsonb_build_object('size', $2::bigint) from generate_series(1, $3::int) i", [u, Math.round(mb * MB), count]); };
await fill(omar, 200, 0.01); ok("an account ends at 200 files", !(await up(omar)));
await set(omar, ROOM - 1); ok("room needs the full price", await fails(buy(omar, "room"), /not enough gems/)); await set(omar, ROOM * 5); await buy(omar, "room");
ok("room costs its price", (await gems(omar)) === ROOM * 4); ok("and opens more files", await up(omar)); await fill(omar, 200 + ADD, 0.01); ok("up to the new limit", !(await up(omar)));
await fill(omar, 10, 21); ok("more megabytes too", await up(omar)); await fill(omar, 10, 25.1); ok("up to the new limit in size", !(await up(omar)));
for (let i = 0; i < 3; i++) await buy(omar, "room"); ok("four times at most", await fails(buy(omar, "room"), /max room/)); ok("the refused one is free", (await gems(omar)) === ROOM);
await plan(omar, "max", 30); await fill(omar, 999, 0.01); ok("Max with everything holds 1000", await up(omar)); await fill(omar, 1000, 0.01); ok("and stops there", !(await up(omar)));
await fill(guest, 9, 4.3); ok("a guest still has 10 files and 40 MB", await up(guest)); await fill(guest, 2, 20); ok("a guest stops at 40 MB", !(await up(guest))); await fill(guest, 10, 0.1); ok("a guest stops at 10 files", !(await up(guest)));

const read = async (u) => (await as(u, "select public.ai_take('study') r"))[0].r, zed = await user("zed@test.iq"); let got = 0; while ((await read(zed)).ok) got++;
await set(zed, STUDY * 3); await buy(zed, "study"); let more = 0; while ((await read(zed)).ok) more++;
ok(`${READ} more lecture parts today`, got === 10 && more === READ, [got, more]); ok("other AI tasks keep their limit", (await as(zed, "select public.ai_take('coach') r"))[0].r.left === 2);
await buy(zed, "study"); ok("twice a day at most", await fails(buy(zed, "study"), /max today/) && (await gems(zed)) === STUDY);
await db.query("update public.wallets set study_day = study_day - 1 where user_id = $1", [zed]); ok("tomorrow the extra is gone", !(await read(zed)).ok); await buy(zed, "study"); ok("and can be bought again", (await state(zed)).wallet.study_packs === 1);
console.log(bad ? `${bad} failed` : "all good"); process.exit(bad ? 1 : 0);
