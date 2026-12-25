"use client";
// The student's side of paying: ask our server for Qi's page, and ask it again after coming back.
import type { PlanId } from "./plans";
const post = async (body: object) => { const r = await fetch("/api/pay", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), signal: AbortSignal.timeout(55_000) }); return { status: r.status, data: (await r.json().catch(() => ({}))) as { url?: string; paid?: boolean; last?: string; configured?: boolean } }; };
/** Qi's page for this plan. "off": paying is not open yet. "failed": try again. */
export async function startPay(plan: PlanId): Promise<{ url: string } | "off" | "account" | "many" | "failed"> {
  try { const { status, data } = await post({ plan }); return data.configured === false ? "off" : data.url?.startsWith("https://") ? { url: data.url } : status === 401 ? "account" : status === 429 ? "many" : "failed"; } catch { return "failed"; }
}
/** paid: a payment was found just now and its plan is on. last: how the newest one stands. */
export async function checkPay() { try { const { data } = await post({ check: true }); return { paid: data.paid === true, last: data.last === "paid" }; } catch { return { paid: false, last: false }; } }
