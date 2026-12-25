// The only door to the AI. A request needs a signed-in student (guest or account) and a free place in today's allowance (ai_take in the database).
import { createServerClient } from "@supabase/ssr";
import { createClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import { aiConfigured, askAI } from "@/lib/server/providers";
import { TASKS, type TaskName } from "@/lib/server/tasks";

export const maxDuration = 60;
const no = (status: number, error: string) => Response.json({ error }, { status });
/** The phone apps call from their own address and prove who they are with a key in the request, never with the website's cookie. */
const APPS = new Set(["https://localhost", "capacitor://localhost"]);
const cors = (origin: string) => ({ "access-control-allow-origin": origin, "access-control-allow-headers": "authorization, content-type", "access-control-allow-methods": "POST", "access-control-max-age": "86400", vary: "origin" });
export function OPTIONS(req: Request) { const o = req.headers.get("origin") ?? ""; return new Response(null, APPS.has(o) ? { status: 204, headers: cors(o) } : { status: 403 }); }
export async function POST(req: Request) {
  const o = req.headers.get("origin") ?? "", app = APPS.has(o), res = await answer(req, app);
  if (app) for (const [k, v] of Object.entries(cors(o))) res.headers.set(k, v);
  return res;
}

async function answer(req: Request, app: boolean) {
  if (!aiConfigured()) return Response.json({ configured: false }); // the app then works by rules only
  const origin = req.headers.get("origin");
  if (!app && origin && (!URL.canParse(origin) || new URL(origin).host !== req.headers.get("host"))) return no(403, "origin");
  if (Number(req.headers.get("content-length") ?? 0) > 80_000) return no(413, "too long");
  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  const name = String(body?.task ?? "");
  if (!body || !Object.hasOwn(TASKS, name)) return no(400, "bad task");
  const task = TASKS[name as TaskName];
  if (typeof body.text !== "string" || !body.text.trim() || body.text.length > task.max) return no(400, "bad input");

  const key = /^Bearer (\S+)$/.exec(req.headers.get("authorization") ?? "")?.[1]; if (app && (!key || name === "admin")) return no(401, "sign in");
  const jar = await cookies();
  const sb = app ? createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, { global: { headers: { Authorization: `Bearer ${key}` } }, auth: { persistSession: false, autoRefreshToken: false } }) : createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, {
    ...(name === "admin" ? { cookieOptions: { name: "shatir-admin" } } : {}), // the dashboard has its own session (lib/supabase/client.ts)
    cookies: { getAll: () => jar.getAll(), setAll: (all) => all.forEach((c) => jar.set(c.name, c.value, c.options)) },
  });
  const { data: { user } } = await (app ? sb.auth.getUser(key) : sb.auth.getUser());
  if (!user) return no(401, "sign in");
  const { data: slot, error } = await sb.rpc("ai_take", { p_task: task.quota });
  if (error) return no(403, "not allowed");
  if (!slot?.ok) return Response.json({ error: slot?.why ?? "limit", tier: slot?.tier }, { status: 429 });

  const out = await askAI({ system: task.system, user: task.user(body), schema: task.schema, maxTokens: task.tokens, adult: slot.role === "university" }, (v) => task.check(v, body) as object | null);
  return out ? Response.json({ ...out, left: slot.left }) : no(502, "ai failed");
}
