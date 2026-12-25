// Content added by admins from the dashboard (Supabase tables content_subjects / content_units / content_questions).
// Merged into the built-in curriculum: remote units are APPENDED after the built-in ones, so existing
// lesson ids (and students' progress) never shift. Cached in localStorage so it works offline.
import type { Concept, StageId, UnitDef } from "./curriculum";

export type RemoteSubject = { key: string; title: string; icon: string; color: string; stages: string[]; branches: string[] };
export type RemoteUnit = { id: string; stage: StageId; branch: string | null; subject_key: string; title: string; rule: string; position: number; qs: Concept[] };
type Data = { subjects: RemoteSubject[]; units: RemoteUnit[] };

const CACHE_KEY = "shatir-content-v1";
let data: Data = { subjects: [], units: [] };
let loaded = false;

function ensure() {
  if (loaded || typeof window === "undefined") return;
  loaded = true;
  try { const raw = localStorage.getItem(CACHE_KEY); if (raw) data = JSON.parse(raw) as Data; } catch { /* ignore broken cache */ }
}

export function setRemoteContent(next: Data) {
  data = next; loaded = true;
  try { localStorage.setItem(CACHE_KEY, JSON.stringify(next)); } catch { /* storage full: keep in memory */ }
}

export function remoteSubject(key: string): RemoteSubject | undefined { ensure(); return data.subjects.find((s) => s.key === key); }

/** Published custom subjects for a stage (and branch, when the subject is limited to some branches). */
export function remoteSubjectsFor(stage: StageId, branch: string | null): string[] {
  ensure();
  return data.subjects.filter((s) => s.stages.includes(stage) && (!s.branches.length || !branch || s.branches.includes(branch))).map((s) => s.key);
}

/** Extra units for a stage + subject (null branch on a unit = every branch). */
export function remoteUnitsFor(stage: StageId, subject: string, branch: string | null): UnitDef[] {
  ensure();
  return data.units
    .filter((u) => u.stage === stage && u.subject_key === subject && (!u.branch || !branch || u.branch === branch))
    .sort((a, b) => a.position - b.position)
    .map((u) => ({ title: u.title, rule: u.rule || "شرح هذه الوحدة يضيفه المدرّس.", examples: [], items: [], qs: u.qs }));
}

/** Darker shade of a hex colour (for the 3D "lip" under buttons). */
export function darken(hex: string, f = 0.75) {
  const n = parseInt(hex.slice(1), 16);
  const c = (v: number) => Math.round(v * f).toString(16).padStart(2, "0");
  return `#${c((n >> 16) & 255)}${c((n >> 8) & 255)}${c(n & 255)}`;
}
