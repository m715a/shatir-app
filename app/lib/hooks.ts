"use client";
// Small browser-only hooks built on useSyncExternalStore, so values read from the
// clock or the address bar are SSR-safe and stay current without setState-in-effect.
import { useSyncExternalStore } from "react";
import { baghdadDay } from "./store";

// One shared clock (ticks every 15s while anything is subscribed).
let clockNow = 0;
const clockSubs = new Set<() => void>();
let clockTimer: ReturnType<typeof setInterval> | null = null;
function subscribeClock(cb: () => void) {
  clockSubs.add(cb);
  if (!clockTimer) {
    clockNow = Date.now();
    clockTimer = setInterval(() => { clockNow = Date.now(); clockSubs.forEach((f) => f()); }, 15000);
  }
  return () => { clockSubs.delete(cb); if (!clockSubs.size && clockTimer) { clearInterval(clockTimer); clockTimer = null; } };
}
const clockSnapshot = () => clockNow || (clockNow = Date.now());

/** Current time in ms, refreshed every 15 seconds. 0 during server render. */
export function useNow() {
  return useSyncExternalStore(subscribeClock, clockSnapshot, () => 0);
}

/** Today's date in Baghdad ("YYYY-MM-DD"); "" during server render. Rolls over at midnight. */
export function useToday() {
  const now = useNow();
  return now ? baghdadDay(now) : "";
}

const noSubscribe = () => () => {};
/** window.location.search on the client, "" on the server. */
export function useSearch() {
  return useSyncExternalStore(noSubscribe, () => window.location.search, () => "");
}
/** true when the page is served from a local dev host. */
export function useIsLocalhost() {
  return useSyncExternalStore(noSubscribe, () => ["localhost", "127.0.0.1"].includes(window.location.hostname), () => false);
}
