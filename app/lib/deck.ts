// Short questions with options for the fast modes: the 60-second sprint and the friends' room.
import { asChoice, conceptEx, exercisesFromItem, shuffle, subjectQuestions, activeFile, type Exercise } from "./engine";
import { subjectProgress } from "./planner";
import { subjectsFor } from "./subjects";
import { weaknessOf } from "./memory";
import { useApp } from "./store";

export type Q = { id: string; q: string; hint?: string; options: string[]; answer: number; src?: string };

function toQ(e: Exercise): Q | null {
  if (e.kind === "concept") {
    const right = e.options[e.answer];
    const options = shuffle([right, ...shuffle(e.options.filter((o) => o !== right)).slice(0, 2)]);
    return { id: e.id, q: e.q, options, answer: options.indexOf(right), src: e.src };
  }
  const c = asChoice(e); return c && { id: e.id, src: e.src, ...c };
}

/** Questions from reached units: the open subject plus every subject already started, weak ones first. With `only`: that subject alone.
 * `atLeast`: a new student has reached too little for a room, so the next units help until there are that many. */
export function buildDeck(only?: string, atLeast = 0): Q[] {
  const s = useApp.getState();
  const pool: Exercise[] = [];
  if (s.profile.role === "university") {
    const sub = s.subjects.find((x) => x.id === (only ?? s.activeSubjectId)) ?? s.subjects[0];
    if (sub) {
      const f = activeFile(sub);
      pool.push(...subjectQuestions(sub, f ? [f.id] : undefined).filter((q) => q.q.length <= 150 && q.o.every((o) => o.length <= 70)).map(conceptEx)); // short enough to read in a race
    }
  } else if (s.profile.stage) {
    for (const sub of subjectsFor(s.profile.stage, s.profile.branch)) {
      if (only && sub !== only) continue;
      const p = subjectProgress(s, sub);
      if (!only && !p.done && sub !== s.profile.subject) continue;
      const reached = p.path.units.slice(0, (p.unit ? p.path.units.indexOf(p.unit) : p.path.units.length - 1) + 1);
      const roles = [...new Set(p.path.units.flatMap((u) => u.def.items.map((i) => i.i[0])))];
      const add = (u: (typeof reached)[number]) => { pool.push(...u.def.qs.map(conceptEx)); u.def.items.forEach((it) => pool.push(exercisesFromItem(it, roles, "a")[0])); };
      const from = pool.length; reached.forEach(add);
      for (const u of p.path.units.slice(reached.length)) { if (pool.length - from >= atLeast) break; add(u); }
    }
  }
  const weak = weaknessOf(s.qmem ?? {}); const seen = new Set<string>();
  return pool.filter((e) => !seen.has(e.src ?? e.id) && !!seen.add(e.src ?? e.id)).map((e) => ({ e, r: weak(e.src ?? "") + Math.random() }))
    .sort((a, b) => b.r - a.r).map((x) => toQ(x.e)).filter((q): q is Q => !!q);
}
