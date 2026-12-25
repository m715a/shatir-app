// Paying with Qi Card: which answers count as money, and what a settled order gives. No network. Run from app/: node --no-warnings tests/pay.mjs
import { isPaid, openPayment, qiConfig, readPayment } from "../lib/server/qi.ts";
import { PLANS } from "../lib/plans.ts";
import { localDb } from "./local-db.mjs";
let bad = 0; const ok = (name, c, got) => { console.log(c ? "PASS" : "FAIL", name, c ? "" : JSON.stringify(got) ?? ""); if (!c) bad++; };

const live = { QI_API_URL: "https://pay.qi.iq/api/v1/", QI_USERNAME: "u", QI_PASSWORD: "p", QI_TERMINAL_ID: "1", NODE_ENV: "production" }, box = "https://uat-sandbox-3ds-api.qi.iq/api/v1";
ok("all keys: open", qiConfig(live)?.api === "https://pay.qi.iq/api/v1"); ok("one key missing: closed", ["QI_API_URL", "QI_USERNAME", "QI_PASSWORD", "QI_TERMINAL_ID"].every((k) => qiConfig({ ...live, [k]: " " }) === null));
ok("the live site refuses the test gateway", qiConfig({ ...live, QI_API_URL: box }) === null && qiConfig({ ...live, QI_API_URL: box, NODE_ENV: "development" }) !== null);
ok("keys go to Qi only", ["https://qi.iq.evil.com/api", "https://evilqi.iq/api", "http://pay.qi.iq/api", "nonsense"].every((u) => qiConfig({ ...live, QI_API_URL: u }) === null));

const o = { id: "a", amount: 6500, provider_id: "p" }, good = { requestId: "a", paymentId: "p", status: "SUCCESS", canceled: false, amount: 6500.0, currency: "IQD" };
ok("the real answer counts", isPaid(o, good) && isPaid(o, { ...good, confirmedAmount: 6500 }));
for (const [n, x] of Object.entries({ "not finished": { status: "CREATED" }, failed: { status: "FAILED" }, "bank refused": { status: "AUTHENTICATION_FAILED" }, cancelled: { canceled: true }, "less money": { amount: 65 }, "less confirmed": { confirmedAmount: 65 }, "another currency": { currency: "USD" }, "another order": { requestId: "b" }, "another payment": { paymentId: "q" } })) ok(`${n}: no plan`, !isPaid(o, { ...good, ...x }));

const real = globalThis.fetch, c = qiConfig(live); let sent; const answer = (status, body) => { globalThis.fetch = async (url, init) => { sent = { url, init }; return Response.json(body, { status }); }; };
const fails = (p) => p.then(() => false, () => true);
answer(200, { ...good, status: "CREATED", formUrl: "https://pay.qi.iq/x" }); const opened = await openPayment(c, o, "https://site.test"), body = JSON.parse(sent.init.body);
ok("opens on Qi's page", opened.url === "https://pay.qi.iq/x" && opened.paymentId === "p" && body.amount === 6500 && body.currency === "IQD" && body.requestId === "a"); ok("nothing about the student is sent", !/customer|email|user/i.test(sent.init.body), sent.init.body);
answer(200, { ...good, formUrl: "https://evil.com/x" }); ok("a page that is not Qi's is refused", await fails(openPayment(c, o, "https://site.test"))); answer(400, { error: { code: 27 } }); ok("wrong keys: an error, not a payment", await fails(readPayment(c, "p"))); globalThis.fetch = real;

const { db, as, user } = await localDb(); let n = 0;
const q = async (sql, a) => (await db.query(sql, a)).rows[0], sub = (u) => q("select tier, plan, source, renews, round(extract(epoch from until - now()) / 86400) d from public.subscriptions where user_id = $1", [u]);
const open = async (u, plan) => { const { id } = await q("select public.pay_open($1, $2, $3) id", [u, plan, PLANS[plan].iqd]), p = "qi" + n++; await db.query("update public.payments set provider_id = $2 where id = $1", [id, p]); return { id, p }; };
const settle = async ({ id, p }) => (await q("select public.pay_settle($1, $2) r", [id, p])).r, near = (a, b) => Math.abs(Number(a) - b) <= 2;
const ali = await user("ali@test.iq"), first = await open(ali, "super_1m");
ok("nothing before the money", (await sub(ali)).tier === "free"); ok("settled once", (await settle(first)) === true && (await settle(first)) === false); let s = await sub(ali);
ok("Super for a month, does not renew by itself", s.tier === "super" && s.source === "payment" && s.renews === false && near(s.d, 30), s);
ok("the gift of gems arrives", (await as(ali, "select public.get_my_state() s"))[0].s.wallet.gems === 1500);
await settle(await open(ali, "super_1m")); s = await sub(ali); ok("paying again adds a month", s.tier === "super" && near(s.d, 61), s);
await settle(await open(ali, "max_2m")); s = await sub(ali); ok("moving up keeps the value of what was left", s.tier === "max" && near(s.d, 61 + 30), s);
await settle(await open(ali, "super_1m")); s = await sub(ali); ok("Super during Max never takes Max away", s.tier === "max" && near(s.d, 61 + 30 + 15), s);
const zed = await user("zed@test.iq"), z = await open(zed, "max_1m"); ok("another payment cannot settle an order", await fails(settle({ id: z.id, p: "other" })) && (await sub(zed)).tier === "free");
ok("a guest cannot open an order", await fails(open(await user(null), "super_1m"))); for (let i = 0; i < 9; i++) await open(zed, "super_1m"); ok("ten tries an hour", await fails(open(zed, "super_1m")));
ok("students cannot read payments, open or settle", (await Promise.all(["select * from public.payments", `select public.pay_open('${ali}', 'max_2m', 1)`, `select public.pay_settle('${z.id}', '${z.p}')`, `select public.billing_apply('x', '${ali}', 'paid', 'max_2m', now(), false, 'x')`].map((x) => fails(as(ali, x))))).every(Boolean));
await db.query("delete from auth.users where id = $1", [zed]); ok("money for a deleted account is kept on record", (await settle(z)) === false && (await q("select status, user_id from public.payments where id = $1", [z.id])).status === "paid");
console.log(bad ? `${bad} failed` : "all good"); process.exit(bad ? 1 : 0);
