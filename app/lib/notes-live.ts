"use client";
// When notes travel: shortly after writing, when the app is opened or comes back, and every half minute while notes are on screen.
import { useSyncExternalStore } from "react";
import { saved } from "./notes";
import { syncNotes, type News, type Remote } from "./notes-sync";
import { useApp } from "./store";
import { supabase, supabaseConfigured } from "./supabase/client";

/** file: the writing is in the account, a lecture file is not (no room left). off: a guest, or no server. wait: no connection, the notes are safe on this device. */
export type SyncState = "off" | "busy" | "ok" | "wait" | "full" | "file";
let state: SyncState = "off", missing = false, again = false, running = false, timer: ReturnType<typeof setTimeout> | null = null, started = false;
const subs = new Set<() => void>(), readers = new Set<(n: News) => void>();
const set = (s: SyncState) => { if (s !== state) { state = s; subs.forEach((f) => f()); } };
export const useNoteSync = () => useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f); }; }, () => state, () => "off" as SyncState);
/** News from other devices, and from other tabs of this one. */
export const onNews = (f: (n: News) => void) => { readers.add(f); return () => { readers.delete(f); }; };
const channel = typeof BroadcastChannel === "undefined" ? null : new BroadcastChannel("shatir-notes");
if (channel) channel.onmessage = (e) => readers.forEach((f) => f(e.data as News));
const tell = (n: News) => { readers.forEach((f) => f(n)); channel?.postMessage(n); };

const refused = new Set<string>(); // no room for these files: not sent again every half minute, only after the next start
const LIMIT = 25 * 1024 * 1024; // same as the "materials" bucket
const clean = (n: string) => n.replace(/[^\w.\-]+/g, "_").slice(-80);
const TYPES: Record<string, string> = { pdf: "application/pdf", doc: "application/msword", ppt: "application/vnd.ms-powerpoint", txt: "text/plain", md: "text/plain", png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp", docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation" };
const list = async (uid: string) => { const { data, error } = await supabase().storage.from("materials").list(uid, { limit: 1000, sortBy: { column: "created_at", order: "desc" } }); if (error) throw error; return data as { name: string }[]; };
const remote = (uid: string): Remote => {
  const sb = supabase(), call = async (name: string, args: object) => { const { data, error } = await sb.rpc(name, args); if (error) throw error; return data; };
  return {
    push: (p) => call("push_notes", { p }), pull: (after) => call("pull_notes", { p_after: after, p_limit: 400 }),
    async keep(file, id) {
      if (file.size > LIMIT) return true; if (refused.has(id)) return false; if ((await list(uid)).some((f) => f.name.includes(`-${id}-`))) return true;
      const type = TYPES[file.name.split(".").pop()?.toLowerCase() ?? ""] ?? file.type;
      const { error } = await sb.storage.from("materials").upload(`${uid}/note-${Date.now()}-${id}-${clean(file.name)}`, new File([file], "f", { type }), { contentType: type });
      if (error && /row-level security/i.test(error.message)) refused.add(id); return !error;
    },
    async drop(id) { const old = (await list(uid)).filter((f) => f.name.startsWith("note-") && f.name.includes(`-${id}-`)); if (old.length) await sb.storage.from("materials").remove(old.map((f) => `${uid}/${f.name}`)); },
  };
};
/** The lecture under a note, from the account. */
export async function fetchNoteFile(id: string, name: string): Promise<File | null> {
  if (!useApp.getState().cloud.online) return null; const sb = supabase(), uid = (await sb.auth.getSession()).data.session?.user.id; if (!uid) return null;
  const hit = (await list(uid)).find((f) => f.name.includes(`-${id}-`)); if (!hit) return null;
  const { data } = await sb.storage.from("materials").download(`${uid}/${hit.name}`); return data ? new File([data], name || hit.name, { type: data.type }) : null;
}

export async function syncNow(): Promise<void> {
  if (timer) { clearTimeout(timer); timer = null; }
  const s = useApp.getState(); if (!supabaseConfigured || !s.hasAccount || missing) { set("off"); return; }
  if (!s.cloud.online || !navigator.onLine) { set("wait"); return; }
  if (running) { again = true; return; } running = true; if (state !== "ok" && state !== "file") set("busy");
  try {
    const user = (await supabase().auth.getSession()).data.session?.user, owner = s.profile.email;
    if (!user || user.email !== owner) { set("wait"); return; } // signing in or out right now
    const run = () => syncNotes(owner, user.id, remote(user.id), tell);
    if (navigator.locks) await navigator.locks.request("shatir-notes-sync", run); else await run();
    set(refused.size ? "file" : "ok");
  } catch (e) {
    const m = String((e as { message?: string })?.message ?? e), code = (e as { code?: string })?.code;
    if (code === "PGRST202") { missing = true; set("off"); console.warn("notes stay on this device: migration 9 is not on the server yet"); } // until the next start
    else { set(/notes full/.test(m) ? "full" : "wait"); console.warn("notes not synced", m); }
  } finally { running = false; if (again) { again = false; soon(); } }
}
const soon = (ms = 2000) => { if (!timer) timer = setTimeout(() => void syncNow(), ms); };

export function startNoteSync() {
  if (!started) {
    started = true; saved.hook = () => soon();
    addEventListener("online", () => soon(300)); document.addEventListener("visibilitychange", () => soon(document.hidden ? 0 : 300));
    setInterval(() => { if (!document.hidden && /^\/notes(\/|$)/.test(location.pathname)) soon(0); }, 30_000);
    useApp.subscribe((a, b) => { if (a.hasAccount !== b.hasAccount || a.profile.email !== b.profile.email || a.cloud.online !== b.cloud.online) soon(100); });
  }
  void syncNow();
}
