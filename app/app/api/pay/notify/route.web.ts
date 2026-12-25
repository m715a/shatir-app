// Qi calls this when a payment changes. The message is only a hint to look: what counts is Qi's own answer when we ask it (settle),
// so a forged message can do nothing. Anything but 200 makes Qi send it again.
import { payDesk, settle } from "@/lib/server/pay";
import type { Order } from "@/lib/server/qi";

export const maxDuration = 60;
export async function POST(req: Request) {
  const desk = payDesk(); if (!desk) return new Response(null, { status: 503 });
  if (Number(req.headers.get("content-length") ?? 0) > 20_000) return new Response(null, { status: 413 });
  const id = String(((await req.json().catch(() => null)) as { requestId?: unknown } | null)?.requestId ?? "");
  if (!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id)) return new Response(null, { status: 200 });
  try {
    const { data, error } = await desk.db.from("payments").select("id, amount, provider_id, status").eq("id", id).maybeSingle();
    if (error) throw new Error(error.message);
    if (data && data.status === "open") await settle(desk, data as Order);
    return new Response(null, { status: 200 });
  } catch (e) { console.error("pay notify", (e as Error).message); return new Response(null, { status: 500 }); }
}
