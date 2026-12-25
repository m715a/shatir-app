// Security test against the live Supabase project, using only the PUBLIC key (what any student has).
// Run: node supabase/tests/security-test.mjs   (from the project root; reads app/.env.local)
// Creates two anonymous test users, tries to cheat with them, then deletes them.
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
const require = createRequire(new URL("../../app/package.json", import.meta.url));
const { createClient } = require("@supabase/supabase-js");

const env = Object.fromEntries(readFileSync(new URL("../../app/.env.local", import.meta.url), "utf8")
  .split(/\r?\n/).filter((l) => l && !l.startsWith("#")).map((l) => l.split("=").map((x) => x.trim())));
const URL_ = env.NEXT_PUBLIC_SUPABASE_URL, KEY = env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
const mk = () => createClient(URL_, KEY, { auth: { persistSession: false, autoRefreshToken: false } });

let pass = 0, fail = 0;
const ok = (name, cond, extra = "") => { cond ? pass++ : fail++; console.log(`${cond ? "PASS" : "FAIL"}  ${name}${extra ? "  — " + extra : ""}`); };
const expectError = async (name, p) => { const { error, data } = await p; ok(name, !!error || (Array.isArray(data) && data.length === 0), error ? error.message.slice(0, 80) : `data=${JSON.stringify(data)?.slice(0, 80)}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const a = mk(), b = mk(), anon = mk();
const ra = await a.auth.signInAnonymously(); const rb = await b.auth.signInAnonymously();
ok("anonymous sign-in works", !ra.error && !rb.error, ra.error?.message || rb.error?.message);
const ida = ra.data.user.id, idb = rb.data.user.id;

// 1. state is created by the server
const s0 = await a.rpc("get_my_state");
ok("new user gets profile + wallet (500 gems, 5 hearts)", s0.data?.wallet?.gems === 500 && s0.data?.wallet?.hearts === 5, s0.error?.message);

// 2. direct writes to the economy are impossible
await expectError("cannot UPDATE own gems directly", a.from("wallets").update({ gems: 999999 }).eq("user_id", ida).select());
await expectError("cannot INSERT progress directly", a.from("progress").insert({ user_id: ida, node_id: "x-n0", count: 9 }).select());
await expectError("cannot UPDATE own subscription", a.from("subscriptions").update({ tier: "max" }).eq("user_id", ida).select());
await expectError("cannot make self admin", a.from("profiles").update({ is_admin: true }).eq("id", ida).select());
await expectError("cannot un-ban self / set banned column", a.from("profiles").update({ banned: false }).eq("id", ida).select());
const nameUpd = await a.from("profiles").update({ display_name: "اختبار" }).eq("id", ida).select();
ok("CAN update own display name", !nameUpd.error && nameUpd.data?.length === 1, nameUpd.error?.message);

// 3. another student's data is invisible
const peek = await a.from("wallets").select("*").eq("user_id", idb);
ok("cannot read another student's wallet", !peek.error && peek.data.length === 0);
const peekP = await a.from("profiles").select("*").eq("id", idb);
ok("cannot read another student's profile", !peekP.error && peekP.data.length === 0);
await expectError("cannot change another student's name", a.from("profiles").update({ display_name: "hacked" }).eq("id", idb).select());
await expectError("cannot read lesson sessions table", a.from("lesson_sessions").select("*"));
await expectError("cannot read league table directly", a.from("league_members").select("*"));

// 4. signed-out visitors get nothing
await expectError("signed-out cannot call get_my_state", anon.rpc("get_my_state"));
const anonW = await anon.from("wallets").select("*");
ok("signed-out cannot read wallets", !!anonW.error || anonW.data.length === 0);

// 5. admin functions refuse students
await expectError("student cannot call admin_stats", a.rpc("admin_stats"));
await expectError("student cannot give gems", a.rpc("admin_adjust_gems", { p_user: ida, p_delta: 5000 }));
await expectError("student cannot write content", a.from("content_units").insert({ stage: "prep6", subject_key: "physics", title: "hack" }).select());

// 6. lesson anti-cheat
const sid = (await a.rpc("start_lesson", { p_node: "prep6_arabic-s0-u0-n0", p_kind: "lesson" })).data;
ok("start_lesson returns a session", !!sid);
await expectError("finishing a lesson instantly is rejected (too fast)", a.rpc("complete_lesson", { p_session: sid, p_total: 10, p_correct: 10, p_mistakes: 0, p_best_combo: 10 }));
await expectError("impossible result rejected (correct > total)", a.rpc("complete_lesson", { p_session: sid, p_total: 5, p_correct: 50, p_mistakes: 0, p_best_combo: 5 }));
await expectError("someone else's session rejected", b.rpc("complete_lesson", { p_session: sid, p_total: 4, p_correct: 4, p_mistakes: 0, p_best_combo: 4 }));
await expectError("bad node id rejected", a.rpc("start_lesson", { p_node: "../../etc", p_kind: "lesson" }));
ok("exam opens without a subscription (free for all, migration 8)", !(await a.rpc("start_lesson", { p_node: "exam-x", p_kind: "exam" })).error);
console.log("…waiting 9s like a real student answering 4 questions");
await sleep(9000);
const done = await a.rpc("complete_lesson", { p_session: sid, p_total: 4, p_correct: 4, p_mistakes: 0, p_best_combo: 4 });
ok("honest lesson completes on the server", !done.error && done.data?.xp === 15, done.error?.message || `xp=${done.data?.xp}`);
ok("server set streak to 1", done.data?.streak_after === 1);
await expectError("same session cannot be claimed twice", a.rpc("complete_lesson", { p_session: sid, p_total: 4, p_correct: 4, p_mistakes: 0, p_best_combo: 4 }));

// 6b. quests: a 5-answer combo completes the "combo" quest (+10 gems) — regression test
const sid2 = (await a.rpc("start_lesson", { p_node: "prep6_arabic-s0-u0-n1", p_kind: "lesson" })).data;
console.log("…waiting 11s for a second honest lesson");
await sleep(11000);
const d2 = await a.rpc("complete_lesson", { p_session: sid2, p_total: 5, p_correct: 5, p_mistakes: 0, p_best_combo: 5 });
ok("combo quest completes and pays gems", !d2.error && d2.data?.quests_now?.includes("combo") && d2.data?.gems_earned >= 10, d2.error?.message || JSON.stringify(d2.data?.quests_now));
ok("two lessons today also complete the 'lessons' quest", !d2.error && d2.data?.quests_now?.includes("lessons"));

// 7. shop prices enforced on the server
const before = (await a.rpc("get_my_state")).data.wallet.gems;
const buy = await a.rpc("buy_item", { p_item: "freeze" });
ok("buying a streak freeze costs exactly 200", !buy.error && buy.data.wallet.gems === before - 200, buy.error?.message);
await expectError("unknown shop item rejected", a.rpc("buy_item", { p_item: "free_gems" }));
const chest1 = await a.rpc("open_chest", { p_node: "prep6_arabic-s0-u0-n2" });
const chest2 = await a.rpc("open_chest", { p_node: "prep6_arabic-s0-u0-n2" });
ok("chest pays once (15-25), second time 0", chest1.data >= 15 && chest1.data <= 25 && chest2.data === 0, `${chest1.data} then ${chest2.data}`);
await expectError("guest cannot start a free trial (needs account)", a.rpc("start_trial", { p_tier: "max" }));

// 8. majors: normalisation joins spellings
const m1 = await a.rpc("set_major", { p_name: "الهندسة المدنية" });
const m2 = await b.rpc("set_major", { p_name: "هندسه  مدنيه" });
ok("two spellings of one major become the same major", !m1.error && !m2.error && m1.data.id === m2.data.id, m1.error?.message || m2.error?.message);
const sm = await b.rpc("search_majors", { q: "مدني" });
ok("search_majors suggests it", !sm.error && sm.data.some((x) => x.id === m1.data.id));

// 9. AI allowance, behaviour data, billing (migration 6)
await expectError("student cannot use the admin analysis", a.rpc("ai_take", { p_task: "admin" }).then((r) => (r.data?.ok === false ? { error: { message: r.data.why } } : r)));
const three = []; for (let i = 0; i < 4; i++) three.push((await a.rpc("ai_take", { p_task: "explain" })).data?.ok);
ok("free student gets 3 explanations a day", JSON.stringify(three) === "[true,true,true,false]", JSON.stringify(three));
ok("events can be sent", !(await a.rpc("log_events", { p_events: [{ n: "screen", p: { path: "/test", s: 2 }, ago: 0 }] })).error);
await expectError("events cannot be read by a student", a.from("events").select("*"));
await a.rpc("save_signals", { p: { signals: { sessions: 1 } } });
const other = await b.from("learner_signals").select("*"); ok("another student's signals are invisible", !other.error && other.data.length === 0, other.error?.message);
await expectError("student cannot see the owner's insights", a.rpc("admin_insights", { p_days: 7 }));
await expectError("student cannot fake a payment", a.rpc("billing_apply", { p_event: "x", p_user: ida, p_kind: "paid", p_plan: "max_1m", p_until: "2030-01-01", p_renews: true, p_ref: "x" }));

// 10. notes and uploads (migrations 9 and 10)
await expectError("guests cannot send notes to the server", a.rpc("push_notes", { p: [{ id: "n-t", made: 1, edited: 1, data: {}, items: [] }] }));
await expectError("notes cannot be read directly", a.from("notes").select("*")); await expectError("nor their ink", a.from("note_items").select("*"));
await expectError("signed-out cannot pull notes", anon.rpc("pull_notes", { p_after: 0, p_limit: 10 }));
const file = () => new File(["test"], "t.txt", { type: "text/plain" }), put = (c, folder, i) => c.storage.from("materials").upload(`${folder}/sec-${i}.txt`, file(), { contentType: "text/plain" });
await expectError("nobody uploads into another folder", put(b, ida, 0));
const ups = []; for (let i = 0; i < 11; i++) ups.push(!(await put(a, ida, i)).error);
ok("a guest can upload ten files and no more", ups.slice(0, 10).every(Boolean) && !ups[10], ups.join());
await a.storage.from("materials").remove(ups.map((_, i) => `${ida}/sec-${i}.txt`));
ok("test files are gone", (await a.storage.from("materials").list(ida)).data?.length === 0);

// clean up the two test users
await a.rpc("delete_my_account"); await b.rpc("delete_my_account");
const gone = await a.rpc("get_my_state");
ok("account deletion really deletes", !!gone.error || gone.data === null);
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
