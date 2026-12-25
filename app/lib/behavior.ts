"use client";
// Learns how each student studies, from what they do, not from what they type. Two outputs:
//   • signals: a small summary kept with the student. The app adapts lesson length, exercise formats and reminders to it.
//   • events: screen times, finished and abandoned lessons, for the owner's dashboard. No names, no typed text.
// Both stop when the student turns personalisation off in their profile.
import { useApp } from "./store";
import type { Format, Mix } from "./engine";
import { deviceNow } from "./device";

/** kinds: [asked, right, total ms, finished-with] · pos: accuracy by place in the lesson · quits: question at which lessons were left */
export type Signals = {
  kinds: Partial<Record<Format, [number, number, number]>>; hours: Record<string, number>; pos: [number, number][]; quits: number[];
  sessions: number; secs: number; calm: number;
  /** page → [visits, seconds, last visit] · recent: formats of the last lesson, so the next one feels different */
  places?: Record<string, [number, number, number]>; recent?: Format[];
  note?: { text: string; tip: string; minutes: number; more: string[]; less: string[]; next?: string; why?: string; at: number; n: number };
};
export type Answer = { f: Format; ok: boolean; ms: number };
type Ev = { n: string; p?: Record<string, unknown>; t: number };
type Sender = { events: (l: { n: string; p?: object; ago: number }[]) => Promise<boolean>; signals: (d: object) => Promise<void>; forget: () => Promise<void> };

let sender: Sender | null = null, queue: Ev[] = [], timer: ReturnType<typeof setTimeout> | null = null;
const on = () => useApp.getState().settings?.personal !== false;
export function setSender(s: Sender) { sender = s; void flush(); }

export function track(n: string, p?: Record<string, unknown>) {
  if (typeof window === "undefined" || !on()) return;
  queue.push({ n, p, t: Date.now() }); if (queue.length > 200) queue = queue.slice(-200);
  timer ??= setTimeout(() => { timer = null; void flush(); }, 12_000);
}
export async function flush() {
  if (!sender || !queue.length) return;
  const batch = queue.slice(0, 40); queue = queue.slice(40);
  const sent = await sender.events(batch.map((e) => ({ n: e.n, p: e.p, ago: Math.round((Date.now() - e.t) / 1000) }))).catch(() => false);
  if (!sent && queue.length < 160) queue = [...batch, ...queue]; else if (queue.length) await flush();
}

/** Which pages this student uses and for how long: shapes what the app offers next. */
export function sawPage(path: string, secs: number) {
  if (!on()) return;
  useApp.setState(({ signals: s }) => { const old = s.places?.[path] ?? [0, 0, 0]; return { signals: { ...s, places: { ...s.places, [path]: [old[0] + 1, old[1] + secs, Date.now()] } } }; });
}

const saveSignals = () => { const { signals, placement } = useApp.getState(); void sender?.signals({ signals, placement }).catch(() => {}); };
export const syncSignals = () => { if (on()) saveSignals(); };

export function forgetBehavior() {
  queue = [];
  useApp.setState({ signals: { kinds: {}, hours: {}, pos: [], quits: [], sessions: 0, secs: 0, calm: 0 } });
  useApp.getState().setSettings({ personal: false });
  void sender?.forget();
}

/** Called when a lesson ends or is left. `at` = questions answered before leaving. */
export function recordLesson(kind: string, answers: Answer[], o: { done: boolean; secs: number; calm: boolean }) {
  if (!on()) return;
  const k: Record<string, [number, number, number]> = {};
  for (const a of answers) { const x = (k[a.f] ??= [0, 0, 0]); x[0]++; if (a.ok) x[1]++; x[2] += Math.min(120_000, Math.round(a.ms)); }
  const hour = String(new Date(Date.now() + 3 * 3600e3).getUTCHours());
  useApp.setState(({ signals: s }) => {
    const kinds = { ...s.kinds };
    for (const [f, v] of Object.entries(k)) { const old = kinds[f as Format] ?? [0, 0, 0]; const keep = old[0] > 120 ? 0.7 : 1; kinds[f as Format] = [0, 1, 2].map((i) => Math.round(old[i] * keep + v[i])) as [number, number, number]; }
    const pos = s.pos.map((x) => [...x] as [number, number]);
    answers.slice(0, 20).forEach((a, i) => { pos[i] ??= [0, 0]; if (pos[i][0] > 60) pos[i] = [30, Math.round(pos[i][1] / 2)]; pos[i][0]++; if (a.ok) pos[i][1]++; });
    return { signals: { ...s, kinds, pos, hours: { ...s.hours, [hour]: (s.hours[hour] ?? 0) + 1 }, sessions: s.sessions + (o.done ? 1 : 0), secs: s.secs + o.secs, calm: s.calm + (o.calm && o.done ? 1 : 0), recent: answers.map((a) => a.f).slice(-14), quits: o.done ? s.quits : [...s.quits, answers.length].slice(-12) } };
  });
  track(o.done ? "lesson_done" : "lesson_quit", { kind, at: answers.length, right: answers.filter((a) => a.ok).length, s: Math.round(o.secs), kinds: k, ...(o.calm ? { calm: "true" } : {}) });
  saveSignals();
}

/** Questions after which this student's answers get clearly worse, or null when there is not enough to say. */
export function tiresAt(s: Signals): number | null {
  const start = s.pos.slice(0, 4).reduce((a, [n, r]) => [a[0] + n, a[1] + r], [0, 0]);
  if (start[0] < 16) return null;
  for (let i = 5; i < s.pos.length - 1; i++) {
    const n = s.pos[i][0] + s.pos[i + 1][0], r = s.pos[i][1] + s.pos[i + 1][1];
    if (n >= 8 && r / n < start[1] / start[0] - 0.2) return i;
  }
  return null;
}
const mid = (l: number[]) => [...l].sort((a, b) => a - b)[Math.floor(l.length / 2)];
export const minutesFor = (s: Signals, focus: string) => s.note?.minutes ?? (Number(focus) || 5);

/** The lesson that suits this student: short when they tire or leave early, longer when they ask for it and hold on. */
export function mixFor(s: Signals, focus: string): Mix {
  let size = { "3": 6, "5": 8, "10": 10, "15": 13 }[focus] ?? 9;
  const tired = tiresAt(s); if (tired) size = Math.min(size, tired + 1);
  if (s.quits.length >= 3 && s.quits.length * 3 > s.sessions) size = Math.min(size, Math.max(5, mid(s.quits) + 1)); // leaves often: end before that point
  size = Math.max(5, size);
  const weight = (f: Format) => {
    const [n, r] = s.kinds[f] ?? [0, 0, 0];
    let w = n < 3 ? 0.12 : 0;                                 // something new is worth trying
    if (n >= 6) { const acc = r / n; w += acc < 0.35 ? -0.18 : acc < 0.75 ? 0.1 : -0.04; } // most is learned where it is hard but possible
    w -= Math.min(0.24, (s.recent ?? []).filter((x) => x === f).length * 0.05); // never the same lesson twice in a row
    if (s.note?.more.includes(f)) w += 0.22;
    if (s.note?.less.includes(f)) w -= 0.28;
    return w;
  };
  return { size, weight };
}

/** What the AI gets to write the personal note: numbers only. */
export function signalsText() {
  const { signals: s, profile: p, placement, streak, stats } = useApp.getState();
  return JSON.stringify({
    role: p.role, stage: p.stage, branch: p.branch, major: p.role === "university" ? p.major : undefined, goal: p.reason, says_focus_minutes: p.focus,
    formats: Object.fromEntries(Object.entries(s.kinds).map(([k, [n, r, ms]]) => [k, { asked: n, right_pct: Math.round((r / Math.max(1, n)) * 100), avg_seconds: Math.round(ms / Math.max(1, n) / 1000) }])),
    study_hours: s.hours, finished: s.sessions, left_early_at_question: s.quits, tires_after_question: tiresAt(s), calm_sessions: s.calm, streak, device: deviceNow().kind,
    pages: Object.fromEntries(Object.entries(s.places ?? {}).sort((a, b) => b[1][1] - a[1][1]).slice(0, 10).map(([k, [n, sec]]) => [k, { visits: n, minutes: Math.round(sec / 60) }])),
    subjects: Object.fromEntries(Object.entries(stats).filter(([k]) => /_[a-z]/.test(k)).map(([k, v]) => [k, { answered: v.answered, right_pct: Math.round((v.correct / Math.max(1, v.answered)) * 100) }])),
    placement: placement?.results.map((r) => ({ subject: r.title, level_pct: Math.round(r.level * 100) })),
  }).slice(0, 3400);
}
