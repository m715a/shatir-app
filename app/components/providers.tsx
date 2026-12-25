"use client";
// Applies user settings app-wide (dark theme, reduced motion), connects to the server and measures time per screen.
import { MotionConfig } from "framer-motion";
import { usePathname } from "next/navigation";
import dynamic from "next/dynamic";
import { useEffect } from "react";
import { flush, sawPage, track } from "@/lib/behavior";
import { deviceNow } from "@/lib/device";
import { useApp, useHydrated } from "@/lib/store";
import { bootCloud } from "@/lib/cloud";
import { NATIVE } from "@/lib/native";
import { AiConsent } from "./ai-consent";

const NativeShell = NATIVE ? dynamic(() => import("./native-shell"), { ssr: false }) : () => null;

/** "/lesson/prep6-s0-u1-n2" → "/lesson": which page, never which content. */
const screenOf = (p: string) => (/^\/(lesson|guidebook|notes)\//.test(p) ? "/" + p.split("/")[1] : p).slice(0, 39);

function useScreenTime() {
  const path = screenOf(usePathname());
  useEffect(() => {
    let from = Date.now(), open = true;
    const leave = (last: boolean) => { if (open) { const s = Math.round((Date.now() - from) / 1000); if (s >= 1) { track("screen", { path, s: Math.min(s, 3600), last: String(last) }); sawPage(path, Math.min(s, 3600)); } open = false; } };
    const vis = () => { if (document.visibilityState === "hidden") { leave(true); void flush(); } else if (!open) { from = Date.now(); open = true; } };
    document.addEventListener("visibilitychange", vis);
    return () => { document.removeEventListener("visibilitychange", vis); leave(false); };
  }, [path]);
}

/** The dashboard gets none of this: no guest account, no usage tracking, no student settings. */
export function Providers({ children }: { children: React.ReactNode }) {
  return /^\/(admin|reset)(\/|$)/.test(usePathname()) ? children : <StudentApp>{children}</StudentApp>;
}
function StudentApp({ children }: { children: React.ReactNode }) {
  const dark = useApp((s) => s.settings?.dark ?? false);
  const reduce = useApp((s) => s.settings?.reducedMotion ?? false);
  const hydrated = useHydrated();
  useScreenTime();
  useEffect(() => {
    if (!hydrated) return; // before that the inline script in layout.tsx has already set the right theme
    document.documentElement.classList.toggle("dark", dark);
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", dark ? "#131416" : "#ffffff");
  }, [dark, hydrated]);
  useEffect(() => { document.documentElement.classList.toggle("reduce-motion", reduce); }, [reduce]);
  useEffect(() => { if (hydrated) { const d = deviceNow(); track("open", { device: d.kind, app: String(d.app) }); } }, [hydrated]);
  // connect to the server once the local cache has loaded (guest session first, account later)
  useEffect(() => { if (hydrated) void bootCloud(); }, [hydrated]);
  return <MotionConfig reducedMotion={reduce ? "always" : "user"}>{children}<AiConsent /><NativeShell /></MotionConfig>;
}
