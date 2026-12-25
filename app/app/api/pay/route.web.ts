// { plan }: opens a payment and answers with Qi's page. { check: true }: asks Qi about this student's unpaid orders (they came back, or Qi's message got lost).
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { PLANS, type PlanId } from "@/lib/plans";
import { payDesk, settle } from "@/lib/server/pay";
import { openPayment, type Order } from "@/lib/server/qi";

export const maxDuration = 60;
const no = (status: number, error: string) => Response.json({ error }, { status });
export async function POST(req: Request) {
  const desk = payDesk(); if (!desk) return Response.json({ configured: false });
  const origin = req.headers.get("origin") ?? ""; // browsers always send it with a POST
  if (!URL.canParse(origin) || new URL(origin).host !== req.headers.get("host")) return no(403, "origin");
  if (Number(req.headers.get("content-length") ?? 0) > 1000) return no(413, "too long");
  const body = (await req.json().catch(() => null)) as { plan?: unknown; check?: unknown } | null;
  const jar = await cookies();
  const sb = createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, { cookies: { getAll: () => jar.getAll(), setAll: (all) => all.forEach((c) => jar.set(c.name, c.value, c.options)) } });
  const { data: { user } } = await sb.auth.getUser();
  if (!user || user.is_anonymous) return no(401, "account required");

  if (body?.check === true) {
    const { data, error } = await desk.db.from("payments").select("id, amount, provider_id, status").eq("user_id", user.id).not("provider_id", "is", null)
      .gt("created_at", new Date(Date.now() - 3 * 86400_000).toISOString()).order("created_at", { ascending: false }).limit(5);
    if (error) return no(502, "try again");
    const done = await Promise.all((data as (Order & { status: string })[]).map((o) => o.status === "open" && settle(desk, o).catch((e) => { console.error("pay check", e.message); return false; })));
    return Response.json({ paid: done.some(Boolean), last: done[0] ? "paid" : data[0]?.status ?? "open" }); // last: the newest one, which Qi's message may have settled before the student was back;
  }
  const plan = String(body?.plan ?? ""); if (!Object.hasOwn(PLANS, plan)) return no(400, "bad plan");
  const amount = PLANS[plan as PlanId].iqd; // the price is ours, never the browser's
  const { data: id, error } = await desk.db.rpc("pay_open", { p_user: user.id, p_plan: plan, p_amount: amount });
  if (error) return /too many/.test(error.message) ? no(429, "too many") : no(403, "not allowed");
  try {
    const p = await openPayment(desk.qi, { id, amount }, origin);
    const { error: e } = await desk.db.from("payments").update({ provider_id: p.paymentId }).eq("id", id); if (e) throw new Error(e.message); // without it the money could not be matched: do not send the student to pay
    return Response.json({ url: p.url });
  } catch (e) { console.error("pay open", (e as Error).message, ((e as Error).cause as { code?: string } | undefined)?.code ?? ""); return no(502, "qi failed"); }
}
