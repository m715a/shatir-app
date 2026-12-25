import type { Placement } from "./placement";
// Study planner: from a target average + exam date (auto) or a weekly timetable (manual)
// to concrete daily tasks per subject: read the unit guide, do the next lesson, take the daily exam.
import { buildSubjectPath, conceptEx, exercisesFromItem, nodeStates, shuffle, type Exercise } from "./engine";
import { metaOf, subjectsFor, type SubjectId } from "./subjects";
import { dayDiff } from "./store";
import type { StageId } from "./curriculum";

export type Task = { id: string; subject: SubjectId; kind: "read" | "lesson" | "exam"; title: string; href: string; minutes: number };

type PlanState = {
  placement?: Placement | null;
  profile: { stage: StageId | null; branch: "scientific" | "applied" | "literary" | null };
  plan: { mode: "auto" | "manual"; target: number; examDate: string; minutes: number; weekly: Record<string, SubjectId[]>; done: Record<string, string[]> };
  progress: Record<string, number>;
  stats: Record<string, { answered: number; correct: number; lessons: number }>;
};

export function weekdayIndex(day: string) { return (new Date(day + "T00:00:00Z").getUTCDay() + 1) % 7; } // 0 = Saturday
export const WEEKDAYS = ["السبت", "الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة"];

export function defaultExamDate(today: string) {
  const y = Number(today.slice(0, 4)) + (Number(today.slice(5, 7)) >= 7 ? 1 : 0);
  return `${y}-06-15`; // ministerial exams usually start mid-June
}

export function subjectProgress(s: PlanState, subject: SubjectId) {
  const path = buildSubjectPath(s.profile.stage!, s.profile.branch, subject);
  const lessons = path.nodes.filter((n) => n.type !== "chest");
  const st = nodeStates(path, s.progress, s.placement);
  const done = lessons.filter((n) => st[n.id] === "done").length;
  const active = path.nodes.find((n) => st[n.id] === "active");
  const unit = active ? path.units.find((u) => u.key === active.unitKey) : null;
  const stats = s.stats[path.course.id];
  const acc = stats && stats.answered ? stats.correct / stats.answered : null;
  return { path, total: lessons.length, done, coverage: lessons.length ? done / lessons.length : 0, active, unit, acc };
}

/** Rough estimate shown as "تقديري": coverage and accuracy so far. */
export function predictedScore(coverage: number, acc: number | null) {
  return Math.round(40 + 60 * Math.sqrt(coverage) * (acc ?? 0.6));
}

export function tasksFor(s: PlanState, day: string): Task[] {
  if (!s.profile.stage) return [];
  const all = subjectsFor(s.profile.stage, s.profile.branch);
  const slots = Math.max(1, Math.floor(s.plan.minutes / 25));
  let chosen: SubjectId[];
  if (s.plan.mode === "manual") {
    chosen = (s.plan.weekly[String(weekdayIndex(day))] ?? []).filter((x) => all.includes(x));
  } else {
    const daysLeft = Math.max(1, dayDiff(day, s.plan.examDate || defaultExamDate(day)));
    const gapFactor = Math.max(0.6, s.plan.target / 85);
    const scored = all.map((sub) => {
      const p = subjectProgress(s, sub);
      const remaining = p.total - p.done;
      const weakness = 1.25 - (p.acc ?? 0.65);
      return { sub, need: (remaining / daysLeft) * metaOf(sub).weight * weakness * gapFactor, remaining };
    }).filter((x) => x.remaining > 0);
    // rotate ties by weekday so the student doesn't see the same subjects every day
    const rot = weekdayIndex(day);
    scored.sort((a, b) => b.need - a.need || ((all.indexOf(a.sub) + rot) % all.length) - ((all.indexOf(b.sub) + rot) % all.length));
    chosen = scored.slice(0, Math.min(scored.length, Math.max(1, Math.ceil(slots / 2) + (s.plan.target >= 95 ? 1 : 0)))).map((x) => x.sub);
  }
  const tasks: Task[] = [];
  for (const sub of chosen) {
    const p = subjectProgress(s, sub);
    const title = metaOf(sub).title;
    if (p.unit) tasks.push({ id: `${day}:${sub}:read`, subject: sub, kind: "read", title: `اقرأ ملخص «${p.unit.title}»`, href: `/guidebook/${p.unit.key}`, minutes: 10 });
    if (p.active) tasks.push({ id: `${day}:${sub}:lesson`, subject: sub, kind: "lesson", title: `درس ${title}: ${p.unit?.title ?? ""}`, href: `/lesson/${p.active.id}`, minutes: 15 });
  }
  if (chosen.length) tasks.push({ id: `${day}:exam`, subject: chosen[0], kind: "exam", title: "امتحان اليوم (حتى 10 أسئلة من موادك)", href: `/lesson/daily-${day}`, minutes: 10 });
  return tasks;
}

/** 10 questions from the units the student has reached in today's subjects (or all subjects). */
export function dailyExam(s: PlanState, day: string): Exercise[] {
  if (!s.profile.stage) return [];
  const subs = [...new Set(tasksFor(s, day).map((t) => t.subject))];
  const list = subs.length ? subs : subjectsFor(s.profile.stage, s.profile.branch);
  const pool: Exercise[] = [];
  for (const sub of list) {
    const p = subjectProgress(s, sub);
    const reached = p.path.units.slice(0, Math.max(1, (p.unit ? p.path.units.indexOf(p.unit) : 0) + 1));
    const roles = [...new Set(reached.flatMap((u) => u.def.items.map((i) => i.i[0])))];
    for (const u of reached) {
      pool.push(...u.def.qs.map(conceptEx));
      u.def.items.forEach((it) => pool.push(exercisesFromItem(it, roles, "b")[0]));
    }
  }
  return shuffle(pool).slice(0, 10);
}
