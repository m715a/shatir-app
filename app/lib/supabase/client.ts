"use client";
// Browser Supabase client (one per tab). Uses the public URL + publishable key from .env.local.
// Data safety comes from Row Level Security in the database, never from hiding this key.
import { createBrowserClient } from "@supabase/ssr";
import { createClient } from "@supabase/supabase-js";
import { NATIVE } from "../native";

export const supabaseConfigured = Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY);

/** The dashboard keeps its own session in its own cookie, so the owner can be a student in the app and the admin here at the same time. */
export const ADMIN_COOKIE = "shatir-admin";
export const inAdmin = () => typeof location !== "undefined" && /^\/admin(\/|$)/.test(location.pathname);

const clients: { app?: ReturnType<typeof createBrowserClient>; admin?: ReturnType<typeof createBrowserClient> } = {};
export function supabase() {
  if (!supabaseConfigured) throw new Error("Supabase is not configured (.env.local)");
  // iPhone apps cannot keep cookies for their own pages, so the phone apps keep the session in local storage
  if (NATIVE) return (clients.app ??= createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, { auth: { storageKey: "shatir-session", detectSessionInUrl: false, flowType: "pkce" } }));
  const area = inAdmin() ? "admin" : "app";
  return (clients[area] ??= createBrowserClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    { isSingleton: false, auth: { detectSessionInUrl: !/[?&]social=/.test(location.search) }, /* lib/social.ts reads that address itself: a cancelled Google page must not sign the guest out */ ...(area === "admin" ? { cookieOptions: { name: ADMIN_COOKIE } } : {}) }));
}
