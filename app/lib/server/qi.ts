// Qi Card's payment gateway (https://developers-gate.qi.iq). The student types the card on Qi's page, never on ours.
type Env = Record<string, string | undefined>;
export type Order = { id: string; amount: number; provider_id: string | null };
export type QiPayment = { requestId?: string; paymentId?: string; status?: string; canceled?: boolean; amount?: number; confirmedAmount?: number; currency?: string; formUrl?: string };

const onQi = (u: string | undefined) => { try { const x = new URL(u ?? ""); return x.protocol === "https:" && x.hostname.endsWith(".qi.iq"); } catch { return false; } };
/** null until every key is there. The test gateway takes a card number anyone can read in Qi's guide, so the live site refuses it. */
export function qiConfig(env: Env) {
  const api = env.QI_API_URL?.trim().replace(/\/+$/, ""), user = env.QI_USERNAME?.trim(), pass = env.QI_PASSWORD?.trim(), terminal = env.QI_TERMINAL_ID?.trim();
  if (!api || !user || !pass || !terminal || !onQi(api)) return null;
  if (/sandbox|uat|test/i.test(new URL(api).hostname) && env.NODE_ENV === "production") return null;
  return { api, headers: { "content-type": "application/json", "X-Terminal-Id": terminal, Authorization: `Basic ${Buffer.from(`${user}:${pass}`).toString("base64")}` } };
}
type Config = NonNullable<ReturnType<typeof qiConfig>>;

async function call(c: Config, path: string, body?: object): Promise<QiPayment> {
  const r = await fetch(c.api + path, { method: body ? "POST" : "GET", headers: c.headers, body: body && JSON.stringify(body), signal: AbortSignal.timeout(20_000), cache: "no-store", redirect: "error" });
  const j = await r.json().catch(() => null);
  if (!r.ok || !j?.paymentId) throw new Error(`qi ${r.status} code ${j?.error?.code ?? "?"}`); // no keys and no personal data in the log
  return j;
}
/** Opens a payment and returns Qi's page for it. Nothing about the student is sent. */
export async function openPayment(c: Config, o: { id: string; amount: number }, site: string) {
  const p = await call(c, "/payment", { requestId: o.id, amount: o.amount, currency: "IQD", locale: "ar_IQ", finishPaymentUrl: `${site}/super?pay=1`, notificationUrl: `${site}/api/pay/notify` });
  if (p.requestId !== o.id || !onQi(p.formUrl)) throw new Error("qi answered for something else");
  return { paymentId: p.paymentId!, url: p.formUrl! };
}
export const readPayment = (c: Config, paymentId: string) => call(c, `/payment/${encodeURIComponent(paymentId)}/status`);
/** Did Qi take the whole amount, for this very order? */
export function isPaid(o: Order, p: QiPayment) {
  return p.status === "SUCCESS" && !p.canceled && p.requestId === o.id && p.paymentId === o.provider_id && p.currency === "IQD"
    && Number(p.amount) === o.amount && (p.confirmedAmount == null || Number(p.confirmedAmount) >= o.amount);
}
