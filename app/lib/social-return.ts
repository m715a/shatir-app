// What the address says when a student comes back from Google or Apple. No other imports, so tests/social.mjs can run it.
export type Provider = "google" | "apple";
export type Return = { provider: Provider; code?: string; /** this Google/Apple account already has a Shatir account: sign in to it instead of joining it to the guest */ existing?: boolean; error?: string };
/** `address` is the part from "?" on, with the "#" part when there is one: errors can come in either. null = not such a return. */
export function readReturn(address: string): Return | null {
  const [q, h = ""] = address.replace(/^\?/, "").split("#"); const a = new URLSearchParams(q), b = new URLSearchParams(h), get = (k: string) => a.get(k) ?? b.get(k) ?? "";
  const provider = get("social"); if (provider !== "google" && provider !== "apple") return null;
  const why = get("error_code") || get("error");
  if (!why) { const code = get("code"); return code ? { provider, code } : null; }
  if (/^(identity_already_exists|email_exists|user_already_exists)$/.test(why) && !get("again")) return { provider, existing: true };
  return { provider, error: /access_denied|cancel/i.test(`${get("error")} ${why}`) ? "ما اكتمل الدخول. جرّب مرة ثانية من تريد." : "ما قدرنا نكمل الدخول. جرّب مرة ثانية أو استعمل الإيميل." };
}
