// Upload allowance and two-step admin sign-in, on a throw-away database. Run from app/: node --no-warnings tests/security.mjs
import { localDb } from "./local-db.mjs";
let bad = 0; const ok = (name, c) => { console.log(c ? "PASS" : "FAIL", name); if (!c) bad++; };
const { db, as, user } = await localDb(); const MB = 1048576;
const works = (p) => p.then(() => true, (e) => { if (!/row-level security|admins only|permission denied/.test(e.message)) throw e; return false; });
let n = 0; const up = (who, bucket, folder = who) => works(as(who, "insert into storage.objects (bucket_id, name) values ($1, $2)", [bucket, `${folder}/f${n++}`]));
const fill = (who, bucket, count, mb) => db.query("insert into storage.objects (bucket_id, name, metadata) select $1, $2 || '/x' || i, jsonb_build_object('size', $3::bigint) from generate_series(1, $4::int) i", [bucket, who, Math.round(mb * MB), count]);
const empty = () => db.query("delete from storage.objects");

const guest = await user(null), ali = await user("ali@test.iq"), omar = await user("omar@test.iq"), boss = await user("boss@test.iq");
ok("a guest can upload a lecture", await up(guest, "materials")); await fill(guest, "materials", 2, 20); ok("but not without end (size)", !(await up(guest, "materials")));
await empty(); await fill(guest, "materials", 10, 0.1); ok("nor in thousands of small files", !(await up(guest, "materials")));
await fill(ali, "materials", 9, 20); ok("an account has much more room", await up(ali, "materials")); await fill(ali, "materials", 0, 0); await db.query("update storage.objects set metadata = jsonb_build_object('size', $2::bigint) where name like $1 || '/%'", [ali, 25 * MB]); ok("which ends too", !(await up(ali, "materials")));
ok("a full student does not stop another", await up(omar, "materials")); ok("nobody writes into another folder", !(await up(omar, "materials", ali)));
await as(ali, "delete from storage.objects where name like $1 || '/%'", [ali]); ok("deleting files gives the room back", await up(ali, "materials"));
await fill(ali, "avatars", 10, 0.1); ok("profile photos end at ten", !(await up(ali, "avatars")) && (await up(omar, "avatars")));
await db.query("update public.profiles set banned = true where id = $1", [omar]); ok("a banned student cannot upload", !(await up(omar, "materials")));
ok("signed-out visitors cannot ask", !(await works(as(null, "select public.storage_room('materials')"))));

await db.query("update public.profiles set is_admin = true where id = $1", [boss]);
const stats = (who, aal) => works(as(who, "select public.admin_stats()", [], aal)), write = (aal) => works(as(boss, "insert into public.content_subjects (key, title) values ($1, 'فحص')", ["kk" + n++], aal));
ok("an admin without two steps still gets in", await stats(boss)); ok("a student never does, whatever the level", !(await stats(ali)) && !(await stats(ali, "aal2")));
await db.query("insert into auth.mfa_factors (user_id, status) values ($1, 'unverified')", [boss]); ok("a half-finished setup locks nobody out", await stats(boss));
await db.query("update auth.mfa_factors set status = 'verified'"); ok("with two steps the password alone is refused", !(await stats(boss)) && !(await write())); ok("and the code opens it", (await stats(boss, "aal2")) && (await write("aal2")));
console.log(bad ? `${bad} failed` : "all good"); process.exit(bad ? 1 : 0);
