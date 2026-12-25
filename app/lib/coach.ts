// The coach: looks at the student's real numbers (streak, memory, accuracy, exam date) and says what to do next, and why.
// Plain rules, no AI and no network, so every suggestion can be explained.
import { courseIdOfNode, nodeStates, pathForCourseId, studyFiles, subjectPath, type Path } from "./engine";
import { FADING, recall } from "./memory";
import { metaOf, subjectsFor, parseCourseId, type SubjectId } from "./subjects";
import { defaultExamDate, subjectProgress } from "./planner";
import { baghdadDay, dayDiff, unitPaid, useApp } from "./store";
import { daysAr, lessonsAr } from "./ar";

export type Advice = { id: string; tone: "streak" | "memory" | "weak" | "pace" | "next" | "change"; title: string; why: string; cta: string; href: string; subject?: SubjectId };
type S = ReturnType<typeof useApp.getState>;

function pathOf(s: S, unitKey: string): { path: Path; progress: Record<string, number>; uni: boolean } | null {
  const sub = s.subjects.find((x) => unitKey.startsWith(x.id + "-"));
  if (sub) return { path: subjectPath(sub, unitKey), progress: sub.progress, uni: true };
  const path = pathForCourseId(courseIdOfNode(unitKey), s.profile.branch);
  return path ? { path, progress: s.progress, uni: false } : null;
}

export type UnitRecall = { key: string; title: string; value: number; href: string; subject?: SubjectId };
/** Every unit studied on this device with its estimated recall, weakest first. */
export function recallList(s: S, now: number): UnitRecall[] {
  const out: UnitRecall[] = [];
  for (const [key, m] of Object.entries(s.memory ?? {})) {
    const p = pathOf(s, key); if (!p) continue;
    const subject = p.uni ? undefined : parseCourseId(key)?.subject;
    if (!p.uni && (parseCourseId(key)?.stage !== s.profile.stage)) continue; // student moved to another stage
    const u = p.path.units.find((x) => x.key === key); if (!u) continue;
    if (!p.uni && unitPaid(u, s)) continue;
    const st = nodeStates(p.path, p.progress, s.placement);
    const node = u.nodes.find((n) => n.type === "review" && st[n.id] === "done") ?? u.nodes.find((n) => n.type === "lesson" && st[n.id] === "done") ?? u.nodes.find((n) => st[n.id] === "active" && n.type !== "chest");
    if (!node) continue;
    out.push({ key, title: u.title, value: recall(m, now) ?? 1, href: `/lesson/${node.id}`, subject });
  }
  return out.sort((a, b) => a.value - b.value);
}

/** The next lesson on the path the student is on. */
export function nextLesson(s: S): Advice | null {
  let next: Advice | null = null;
  const uniSub = s.profile.role === "university" ? s.subjects.find((x) => x.id === s.activeSubjectId) ?? s.subjects[0] : null;
  if (uniSub && studyFiles(uniSub).length) {
    const path = subjectPath(uniSub); const st = nodeStates(path, uniSub.progress);
    const n = path.nodes.find((x) => st[x.id] === "active"); const u = path.units.find((x) => x.key === n?.unitKey);
    if (n && u) next = { id: "next", tone: "next", title: `كمّل: ${u.title}`, why: `هذا الدرس التالي بمادة ${uniSub.title}.`, cta: "ابدأ", href: `/lesson/${n.id}` };
  } else if (s.profile.role !== "university" && s.profile.stage) {
    const sub = s.profile.subject ?? "arabic"; const p = subjectProgress(s, sub);
    if (p.active && p.unit && !unitPaid(p.unit, s)) next = { id: "next", tone: "next", title: `كمّل: ${p.unit.title}`, why: `هذا الدرس التالي بمادة ${metaOf(sub).title}، وخلّصت ${Math.round(p.coverage * 100)}% منها.`, cta: "ابدأ", href: `/lesson/${p.active.id}`, subject: sub };
  }
  return next;
}

/** Something other than the usual lesson: what the AI picked from this student's habits, else the activity they left alone the longest. */
export function changeOfPace(s: S, now: number): Advice | null {
  if (s.settings?.personal === false || s.lessonsDone < 1) return null;
  const uni = s.profile.role === "university"; const sub = uni ? s.subjects.find((x) => x.id === s.activeSubjectId) ?? s.subjects[0] : null;
  const ready = !!sub && studyFiles(sub).length > 0; const calm = nextLesson(s);
  const all: Record<string, Omit<Advice, "id" | "tone"> & { page: string; on: boolean }> = {
    mcq: { page: "/uni/mcq", on: ready, title: "10 أسئلة جديدة من محاضرتك", why: "أسئلة مثل الامتحان، ما شايفها قبل.", cta: "جرّبها", href: "/uni/mcq" },
    cards: { page: "/uni/cards", on: ready && studyFiles(sub!).some((f) => f.units.some((u) => u.terms?.length)), title: "بطاقات سريعة", why: "دقيقتين تثبّت بيها المصطلحات.", cta: "افتحها", href: "/uni/cards" },
    sprint: { page: "/sprint", on: true, title: "سباق 60 ثانية", why: s.sprintBest ? `رقمك ${s.sprintBest}. تكسره اليوم؟` : "أسئلة سريعة ضد الوقت.", cta: "سابق", href: "/sprint" },
    calm: { page: "calm", on: !!calm, title: "جلسة قراءة هادية", why: "فكرة صغيرة وسؤال سهل، بلا قلوب.", cta: "اقرأ", href: `${calm?.href}?calm=1` },
    plan: { page: "/plan", on: !uni, title: "امتحان اليوم", why: "أسئلة قصيرة من كل موادك.", cta: "شوفه", href: "/plan" },
  };
  const seen = (page: string) => (page === "calm" ? (s.signals.calm ? now - 86400000 : 0) : s.signals.places?.[page]?.[2] ?? 0);
  const note = s.signals.note; const said = note?.next ? all[note.next] : undefined;
  const pick = said?.on && seen(said.page) < note!.at ? { ...said, why: note!.why || said.why } : Object.values(all).filter((x) => x.on && now - seen(x.page) > 20 * 3600e3).sort((a, b) => seen(a.page) - seen(b.page))[0];
  return pick ? { id: "change", tone: "change", title: pick.title, why: pick.why, cta: pick.cta, href: pick.href } : null;
}

export function adviceFor(s: S, now: number): Advice[] {
  const out: Advice[] = [];
  const today = baghdadDay(now);
  const hour = new Date(now + 3 * 3600e3).getUTCHours();

  const next = nextLesson(s);

  if (s.streak >= 2 && s.lastActiveDay && dayDiff(s.lastActiveDay, today) === 1 && hour >= 17 && next)
    out.push({ id: "streak", tone: "streak", title: `شعلة ${daysAr(s.streak)} بخطر`, why: `ما ذاكرت اليوم بعد، وباقي ${24 - hour <= 1 ? "أقل من ساعة" : `${24 - hour} ساعات`} لنهاية اليوم. درس واحد يكفي.`, cta: "أنقذها", href: next.href, subject: next.subject });

  const fading = recallList(s, now).filter((u) => u.value < FADING).slice(0, 2);
  for (const u of fading)
    out.push({ id: "mem-" + u.key, tone: "memory", title: `راجع: ${u.title}`, why: `آخر مرة ذاكرتها قبل ${daysAr(Math.max(1, Math.round((now - s.memory[u.key].at) / 86400000)))}، وتقديرنا تتذكر منها ${Math.round(u.value * 100)}% بس.`, cta: "راجع", href: u.href, subject: u.subject });

  if (s.profile.role !== "university" && s.profile.stage) {
    const rows = subjectsFor(s.profile.stage, s.profile.branch).map((sub) => ({ sub, st: s.stats[`${s.profile.stage}_${sub}`] })).filter((r) => r.st && r.st.answered >= 15 && r.st.correct / r.st.answered < 0.7);
    const weak = rows.sort((a, b) => a.st.correct / a.st.answered - b.st.correct / b.st.answered)[0];
    if (weak && !fading.some((f) => f.subject === weak.sub)) {
      const p = subjectProgress(s, weak.sub);
      if (p.unit) out.push({ id: "weak", tone: "weak", title: `قوّي ${metaOf(weak.sub).title}`, why: `دقتك بيها ${Math.round((weak.st.correct / weak.st.answered) * 100)}%، وهي الأضعف بين موادك. ابدأ بملخص الوحدة.`, cta: "اقرأ الملخص", href: `/guidebook/${p.unit.key}`, subject: weak.sub });
    }
    if (s.lessonsDone >= 3) {
      const left = subjectsFor(s.profile.stage, s.profile.branch).reduce((a, sub) => { const p = subjectProgress(s, sub); return a + p.total - p.done; }, 0);
      const days = Math.max(1, dayDiff(today, s.plan.examDate || defaultExamDate(today)));
      const need = Math.ceil(left / days);
      if (need >= 2) out.push({ id: "pace", tone: "pace", title: `تحتاج ${lessonsAr(need)} باليوم`, why: `باقي ${daysAr(days)} على الامتحان و${lessonsAr(left)} من المنهج.`, cta: "شوف الخطة", href: "/plan" });
    }
  }
  if (next && !out.some((a) => a.href === next!.href)) out.push(next);
  const change = changeOfPace(s, now);
  // after two lessons in a day something different comes first; before that it waits in second place
  if (change) out.splice(s.today.day === today && s.today.lessons >= 2 ? 0 : Math.min(1, out.length), 0, change);
  return out.slice(0, 4);
}
