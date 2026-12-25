// Orders in our database + payments at Qi. Uses the database's secret key, so it must never be imported by a page.
import { createClient } from "@supabase/supabase-js";
import { isPaid, qiConfig, readPayment, type Order } from "./qi";

/** null until the owner has added the keys: the page then says that paying opens soon. */
export function payDesk() {
  const qi = qiConfig(process.env), url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.SUPABASE_SECRET_KEY;
  return qi && url && key ? { qi, db: createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } }) } : null;
}
export type Desk = NonNullable<ReturnType<typeof payDesk>>;
/** Asks Qi about one order and turns the plan on if the money is there. */
export async function settle(d: Desk, o: Order) {
  if (!o.provider_id || !isPaid(o, await readPayment(d.qi, o.provider_id))) return false;
  const { error } = await d.db.rpc("pay_settle", { p_order: o.id, p_provider_id: o.provider_id });
  if (error) throw new Error(`settle: ${error.message}`);
  return true;
}
