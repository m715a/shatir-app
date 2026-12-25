"use client";
// Nothing a student writes or uploads goes to an AI company before they say yes (App Store 5.1.2). The answer lives on this device and can be
// changed in the profile page. Without it every AI feature falls back to the built-in rules.
import { useSyncExternalStore } from "react";
const KEY = "shatir-ai-ok"; type Answer = "yes" | "no" | null;
const subs = new Set<() => void>(); const tell = () => subs.forEach((f) => f());
export const aiAnswer = (): Answer => { try { const v = localStorage.getItem(KEY); return v === "yes" || v === "no" ? v : null; } catch { return null; } };
let waiting: ((ok: boolean) => void)[] = [];
export function answerAi(ok: boolean) { try { localStorage.setItem(KEY, ok ? "yes" : "no"); } catch { /* private mode: asked again next time */ } const w = waiting; waiting = []; tell(); w.forEach((f) => f(ok)); }
/** quiet: a background request, which never opens the question. */
export function aiAllowed(quiet = false): Promise<boolean> {
  const a = aiAnswer(); if (a) return Promise.resolve(a === "yes"); if (quiet || !subs.size) return Promise.resolve(false);
  return new Promise((done) => { waiting.push(done); tell(); });
}
/** Closed without an answer: no for now, asked again next time. */
export function laterAi() { const w = waiting; waiting = []; tell(); w.forEach((f) => f(false)); }
const sub = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };
export const useAiAsking = () => useSyncExternalStore(sub, () => waiting.length > 0, () => false);
export const useAiAnswer = () => useSyncExternalStore(sub, aiAnswer, () => null);
