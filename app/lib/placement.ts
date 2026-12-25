// Level test that adapts while the student answers (item response theory, Bayesian estimate).
// Every subject is a ladder from easy to hard: units of the earlier grades, then this year's units, in book order. After each answer the
// estimate of where the student stands moves, and the next question is taken from right there. Pure functions; no AI needed.
import { COURSES, type StageId } from "./curriculum";
import { asChoice, conceptEx, exercisesFromItem, type Exercise } from "./engine";
import { courseFor, metaOf, subjectsFor, type Branch, type SubjectId } from "./subjects";

export type Rung = { b: number; ex: Exercise; unit: string; unitKey?: string; unitAt?: number; thisYear: boolean };   // b: place on the ladder, 0 easy … 1 hard
export type Result = { subject: string; title: string; level: number; sure: number; asked: number; right: number; start?: string; startAt?: number; gaps: string[]; before?: boolean };
export type Placement = { at: number; results: Result[] };
export type Track = { subject: string; title: string; ladder: Rung[]; post: number[]; asked: { r: Rung; ok: boolean }[] };

const GRID = Array.from({ length: 41 }, (_, i) => i / 40);
const STAGES: StageId[] = ["mid3", "prep4", "prep5", "prep6"];
const STEEP = 9, SLIP = 0.05;

/** Starting belief from what the student said about themself (0 weak … 3 excellent). Kept wide, the answers decide. */
export function startTrack(subject: string, title: string, ladder: Rung[], said = 1): Track {
  const m = [0.38, 0.45, 0.5, 0.55][said] ?? 0.45;
  return { subject, title, ladder, post: normal(GRID.map((g) => Math.exp(-((g - m) ** 2) / (2 * 0.36 ** 2)))), asked: [] };
}
const normal = (p: number[]) => { const t = p.reduce((a, b) => a + b, 0) || 1; return p.map((x) => x / t); };
export const mean = (t: Track) => t.post.reduce((a, p, i) => a + p * GRID[i], 0);
export const spread = (t: Track) => { const m = mean(t); return Math.sqrt(t.post.reduce((a, p, i) => a + p * (GRID[i] - m) ** 2, 0)); };
const guess = (ex: Exercise) => (ex.kind === "concept" ? 1 / ex.options.length : 1 / 3);
const pRight = (theta: number, r: Rung) => { const g = guess(r.ex); return g + (1 - g - SLIP) / (1 + Math.exp(-STEEP * (theta - r.b))); };

/** `ms` below 1.5 s means nobody read the question: the answer counts for less. "I don't know" is honest, so no luck is assumed. */
export function answer(t: Track, r: Rung, ok: boolean, ms: number, dontKnow = false): Track {
  const trust = ms < 1500 && !dontKnow ? 0.35 : 1;
  const post = normal(t.post.map((p, i) => { const q = dontKnow ? 1 - (1 - SLIP) / (1 + Math.exp(-STEEP * (GRID[i] - r.b))) : ok ? pRight(GRID[i], r) : 1 - pRight(GRID[i], r); return p * q ** trust; }));
  return { ...t, post, asked: [...t.asked, { r, ok }] };
}
/** The unused question that tells the most about this student now. */
export function pick(t: Track, rnd: () => number = Math.random): Rung | null {
  const used = new Set(t.asked.map((a) => a.r.ex.src)), units = t.asked.map((a) => a.r.unit);
  let best: Rung | null = null, top = -Infinity;
  for (const r of t.ladder) {
    if (used.has(r.ex.src)) continue;
    const pr = t.post.reduce((a, p, i) => a + p * pRight(GRID[i], r), 0);
    const within = t.post.reduce((a, p, i) => { const q = pRight(GRID[i], r); return a + p * q * (1 - q); }, 0);
    const info = pr * (1 - pr) - within - units.filter((u) => u === r.unit).length * 0.03 + rnd() * 0.004; // how much the answer depends on the level
    if (info > top) { top = info; best = r; }
  }
  return best;
}
export const settled = (t: Track, max = 7) => t.asked.length >= max || (t.asked.length >= 4 && spread(t) < 0.11);

export function result(t: Track): Result {
  const level = mean(t);
  const gaps = [...new Set(t.asked.filter((a) => !a.ok && a.r.b <= level + 0.05).map((a) => a.r.unit))].slice(0, 3);
  const year = t.ladder.filter((r) => r.thisYear);
  const start = [...year].reverse().find((r) => r.b <= level - 0.04) ?? year[0]; // begin just below the estimate, so the first lessons succeed
  return { subject: t.subject, title: t.title, level, sure: Math.max(0, 1 - spread(t) / 0.3), asked: t.asked.length, right: t.asked.filter((a) => a.ok).length,
    start: start?.unitKey, startAt: start?.unitAt, gaps, before: year.length > 0 && level < year[0].b };
}

// ───────── school ─────────
export function schoolLadder(stage: StageId, branch: Branch | null, subject: SubjectId): Rung[] {
  const upTo = STAGES.slice(0, STAGES.indexOf(stage) + 1).filter((g) => subjectsFor(g, branch).includes(subject));
  const units = upTo.flatMap((g) => {
    const c = courseFor(g, subject, branch); let at = 0;
    return c.sections.flatMap((s, si) => (s.branchOnly && s.branchOnly !== branch ? [] : s.units.map((u, ui) => ({ g, u, at: at++, key: `${c.id}-s${s.key ?? si}-u${ui}` }))));
  });
  const n = Math.max(1, units.length - 1);
  return units.flatMap(({ g, u, key, at }, i) => {
    const roles = [...new Set(units.flatMap((x) => x.u.items.map((it) => it.i[0])))];
    const label = `${u.title}${g === stage ? "" : ` (${COURSES.find((c) => c.id === g)?.title ?? ""})`}`;
    return [...u.qs.map(conceptEx), ...u.items.map((it) => exercisesFromItem(it, roles, "b")[0])].filter((ex) => asChoice(ex)).map((ex) => ({ b: 0.06 + (0.88 * i) / n, ex, unit: label, unitKey: g === stage ? key : undefined, unitAt: at, thisYear: g === stage }));
  });
}
/** Subjects worth measuring first: they weigh most and have enough questions to measure. */
export function measurable(stage: StageId, branch: Branch | null) {
  return subjectsFor(stage, branch).map((id) => ({ id, title: metaOf(id).title, n: schoolLadder(stage, branch, id).length, w: metaOf(id).weight })).filter((x) => x.n >= 5).sort((a, b) => b.w - a.w);
}
// ───────── university: the questions come from the AI, already levelled 1–5 ─────────
export const majorLadder = (qs: { q: string; o: string[]; e?: string; level: number; topic: string }[]): Rung[] =>
  qs.map((q) => ({ b: 0.1 + (q.level - 1) * 0.2, ex: conceptEx({ q: q.q, o: q.o, e: q.e }), unit: q.topic || "عام", thisYear: true }));

export const band = (level: number) => (level < 0.3 ? "نبدأ من الأساس" : level < 0.5 ? "أساسك موجود" : level < 0.7 ? "مستواك جيد" : "مستواك قوي");
