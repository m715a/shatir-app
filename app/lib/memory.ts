// Memory model (spaced repetition). Each unit has a half-life in days: after that many days without practice
// the student is expected to remember about half. A good review lengthens it, a poor one shortens it.
// Pure functions only; the store keeps the data on this device.
export type UnitMemory = { half: number; at: number; n: number };
type QMem = Record<string, { r: number; w: number; at: number }>;

const DAY = 86400000;
const MAX_QUESTIONS = 800;
export const FADING = 0.6;

/** 0…1: how much of the unit the student probably still remembers. */
export function recall(m: UnitMemory | undefined, now: number) {
  return m ? Math.pow(2, -Math.max(0, now - m.at) / (m.half * DAY)) : null;
}

export function nextMemory(m: UnitMemory | undefined, acc: number, now: number): UnitMemory {
  if (!m) return { half: acc >= 0.8 ? 3 : acc >= 0.5 ? 2 : 1, at: now, n: 1 };
  // cramming right after a lesson teaches little, so growth depends on how much had faded
  const faded = 1 - (recall(m, now) ?? 1);
  const half = acc >= 0.8 ? m.half * (1 + 1.6 * faded + 0.05) : acc >= 0.5 ? m.half : m.half * 0.6;
  return { half: Math.min(120, Math.max(1, half)), at: now, n: m.n + 1 };
}

export function rememberAnswers(q: QMem, answers: { src?: string; ok: boolean }[], now: number): QMem {
  const out = { ...q };
  for (const a of answers) {
    if (!a.src) continue;
    const p = out[a.src] ?? { r: 0, w: 0, at: 0 };
    out[a.src] = { r: p.r + (a.ok ? 1 : 0), w: p.w + (a.ok ? 0 : 1), at: now };
  }
  const keys = Object.keys(out);
  if (keys.length > MAX_QUESTIONS) keys.sort((a, b) => out[a].at - out[b].at).slice(0, keys.length - MAX_QUESTIONS).forEach((k) => { delete out[k]; });
  return out;
}

/** 0 = solid, 1 = weak, 0.5 = never asked. Used to pick questions. */
export function weaknessOf(q: QMem) {
  return (src: string) => { const m = q[src]; return m ? (m.w + 0.5) / (m.r + m.w + 1) : 0.5; };
}
