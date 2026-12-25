import { COURSES, UNIT_COLORS, UNIT_LIPS, type CourseDef, type Item, type Concept, type StageId, type UnitDef } from "./curriculum";

export type NodeType = "lesson" | "chest" | "review";
export type PathNode = { id: string; type: NodeType; required: number; unitKey: string; posInUnit: number };
export type PathUnit = {
  key: string; sectionIndex: number; unitIndex: number; globalIndex: number;
  title: string; color: string; lip: string; def: UnitDef; nodes: PathNode[];
};
export type PathSection = { index: number; title: string; canDo: string; units: PathUnit[] };
export type Path = { course: CourseDef; sections: PathSection[]; units: PathUnit[]; nodes: PathNode[] };

export const SESSIONS_PER_LESSON_NODE = 2;
const NODE_PATTERN: NodeType[] = ["lesson", "lesson", "chest", "lesson", "review"];

export function getCourse(id: StageId) {
  return COURSES.find((c) => c.id === id) ?? COURSES[0];
}

/** Arabic grammar path of a stage (kept for older callers). */
export function buildPath(stage: StageId, branch: Branch | null): Path {
  return buildSubjectPath(stage, branch, "arabic");
}

export function buildPathFromCourse(course: CourseDef, branch: Branch | null): Path {
  const stage = course.id;
  const sections: PathSection[] = [];
  const units: PathUnit[] = [];
  let g = 0;
  course.sections.forEach((s, si) => {
    if (s.branchOnly && branch !== s.branchOnly) return;
    const no = s.key ?? si;
    const sec: PathSection = { index: no, title: s.title, canDo: s.canDo, units: [] };
    s.units.forEach((u, ui) => {
      const key = `${stage}-s${no}-u${ui}`;
      const pu: PathUnit = {
        key, sectionIndex: no, unitIndex: ui, globalIndex: g, title: u.title,
        color: UNIT_COLORS[g % UNIT_COLORS.length], lip: UNIT_LIPS[g % UNIT_LIPS.length], def: u,
        nodes: NODE_PATTERN.map((type, i) => ({
          id: `${key}-n${i}`, type, unitKey: key, posInUnit: i,
          required: type === "lesson" ? SESSIONS_PER_LESSON_NODE : 1,
        })),
      };
      g++;
      sec.units.push(pu);
      units.push(pu);
    });
    sections.push(sec);
  });
  return { course, sections, units, nodes: units.flatMap((u) => u.nodes) };
}

/** active: the lesson to do now · open: can be done, nobody is waiting for it (units before the placement start, chests) */
export type NodeState = "done" | "active" | "open" | "locked";
type Placed = { results: { start?: string; startAt?: number }[] } | null;
/** Unit where the level test placed this student in the course, if any. */
export const startOf = (courseId: string, placement?: Placed) => placement?.results.find((r) => r.start?.replace(/-s[^-]*-u\d+$/, "") === courseId);
export function nodeStates(path: Path, progress: Record<string, number>, placement?: Placed) {
  const out: Record<string, NodeState> = {};
  const from = startOf(path.course.id, placement)?.start;
  let activeFound = false, before = !!from && path.units.some((u) => u.key === from), earlier = true; // earlier: every step before this one in the unit is done
  for (const n of path.nodes) {
    if (n.posInUnit === 0) { earlier = true; if (n.unitKey === from) before = false; }
    const done = (progress[n.id] ?? 0) >= n.required;
    if (done) out[n.id] = "done";
    else if (n.type === "chest") out[n.id] = earlier ? "open" : "locked"; // a gift never blocks the next lesson
    else if (before) out[n.id] = "open";
    else if (!activeFound) { out[n.id] = "active"; activeFound = true; }
    else out[n.id] = "locked";
    if (!done && n.type !== "chest") earlier = false;
  }
  if (!activeFound) { const first = path.nodes.find((n) => out[n.id] === "open" && n.type !== "chest"); if (first) out[first.id] = "active"; } // finished from the start point on: go back to what was skipped
  return out;
}
/** Formats that can be shown as a plain question with options (sprint, level test). */
export function asChoice(e: Exercise): { q: string; hint?: string; options: string[]; answer: number } | null {
  if (e.kind === "concept") return { q: e.q, options: e.options, answer: e.answer };
  return e.kind === "pick_irab" ? { q: `أعرب «${e.words[e.target]}»`, hint: e.words.join(" "), options: e.options, answer: e.answer } : null;
}

// ---------- exercises ----------
/** src: stable key of the question behind an exercise (memory of right/wrong answers is kept per src). */
export type Exercise = { id: string; isNew?: boolean; explain?: string; src?: string } & (
  | { kind: "pick_irab"; style: "bubble" | "dialog"; words: string[]; target: number; options: string[]; answer: number }
  | { kind: "tap_word"; words: string[]; target: number; role: string }
  | { kind: "word_bank"; words: string[]; target: number; tiles: string[]; answer: string[] }
  | { kind: "haraka"; words: string[]; target: number; options: string[]; answer: number }
  | { kind: "concept"; q: string; options: string[]; answer: number; tf?: boolean; swipe?: boolean }
  | { kind: "learn"; text: string; title?: string }                                                    // one idea to read, never scored
  | { kind: "type"; q: string; answer: string }                                                        // write the answer
  | { kind: "build"; q: string; tiles: string[]; answer: string[] }                                    // put the pieces in order
  | { kind: "sort"; q: string; bins: string[]; items: { t: string; bin: number; src: string }[] }      // each card to its place
  | { kind: "spot"; parts: string[]; wrong: number; fix: string; claim: string }                       // tap the wrong part (wrong = parts.length: nothing is wrong)
  | { kind: "recall"; q: string; answer: string }                                                      // remember, reveal, judge yourself
  | { kind: "say"; q: string; model: string }                                                          // explain in your own words
  | { kind: "match"; pairs: { q: string; a: string; src: string }[]; order: number[] }
);
/** What the student is asked, as plain text (review list, reports). */
export function questionText(e: Exercise): string {
  switch (e.kind) {
    case "concept": case "type": case "build": case "sort": case "recall": case "say": return e.q;
    case "match": return "وصّل كل سؤال بجوابه";
    case "learn": return e.text;
    case "spot": return e.claim;
    default: return e.words.join(" ");
  }
}
/** Name of the exercise format, used for the student's preferences and the owner's numbers. */
export type Format = "concept" | "tf" | "swipe" | "match" | "type" | "build" | "sort" | "spot" | "recall" | "say" | "irab" | "haraka" | "learn";
export const formatOf = (e: Exercise): Format => e.kind === "concept" ? (e.swipe ? "swipe" : e.tf ? "tf" : "concept") : e.kind === "pick_irab" || e.kind === "tap_word" || e.kind === "word_bank" ? "irab" : e.kind;
/** Every question key inside an exercise (boards carry several). */
export const srcsOf = (e: Exercise): string[] => (e.kind === "match" ? e.pairs.map((p) => p.src) : e.kind === "sort" ? e.items.map((p) => p.src) : e.src ? [e.src] : []);
/** Matching allows one slip; more than that counts as a wrong answer. */
export const MATCH_SLIPS = 1;

const CYCLES: string[][] = [
  ["مرفوع", "منصوب", "مجرور"],
  ["منصوبة", "مرفوعة", "مجرورة"],
  ["وعلامة رفعه", "وعلامة نصبه", "وعلامة جره"],
  ["وعلامة نصبها", "وعلامة رفعها", "وعلامة جرها"],
  ["الضمة الظاهرة", "الفتحة الظاهرة", "الكسرة الظاهرة"],
  ["في محل رفع", "في محل نصب", "في محل جر"],
  ["مبني على الفتح", "مبني على الضم", "مبني على السكون"],
  ["مبنية على السكون", "مبنية على الفتح", "مبنية على الضم"],
  ["الواو لأنه جمع مذكر سالم", "الياء لأنه جمع مذكر سالم", "الألف لأنه مثنى"],
  ["الألف لأنه مثنى", "الياء لأنه مثنى", "الواو لأنه جمع مذكر سالم"],
  ["الياء لأنه مثنى", "الألف لأنه مثنى", "الياء لأنه جمع مذكر سالم"],
  ["الياء لأنه جمع مذكر سالم", "الواو لأنه جمع مذكر سالم", "الياء لأنه مثنى"],
  ["الواو لأنه من الأسماء الخمسة", "الألف لأنه من الأسماء الخمسة", "الياء لأنه من الأسماء الخمسة"],
  ["الألف لأنه من الأسماء الخمسة", "الياء لأنه من الأسماء الخمسة", "الواو لأنه من الأسماء الخمسة"],
  ["الياء لأنه من الأسماء الخمسة", "الواو لأنه من الأسماء الخمسة", "الألف لأنه من الأسماء الخمسة"],
  ["السكون", "حذف حرف العلة", "الضمة الظاهرة"],
  ["حذف حرف العلة", "السكون", "حذف النون لأنه من الأفعال الخمسة"],
  ["ثبوت النون لأنه من الأفعال الخمسة", "حذف النون لأنه من الأفعال الخمسة", "الضمة الظاهرة"],
  ["حذف النون لأنه من الأفعال الخمسة", "ثبوت النون لأنه من الأفعال الخمسة", "السكون"],
  ["الفتحة نيابة عن الكسرة لأنه ممنوع من الصرف", "الكسرة الظاهرة", "الفتحة الظاهرة"],
  ["لا محل له من الإعراب", "في محل رفع", "في محل نصب"],
];

function shiftChunk(c: string, by: number) {
  for (const cyc of CYCLES) {
    const i = cyc.indexOf(c);
    if (i >= 0) return cyc[(i + by) % cyc.length];
  }
  return c;
}
function mutate(chunks: string[], by: number) {
  return chunks.map((c, i) => (i === 0 ? c : shiftChunk(c, by)));
}
const join = (c: string[]) => c.join(" ");

export function shuffle<T>(arr: T[]): T[] {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
const uid = () => Math.random().toString(36).slice(2, 10);

function optionsFor(item: Item, rolePool: string[]) {
  const correct = join(item.i);
  const set = new Set<string>([correct]);
  set.add(join(mutate(item.i, 1)));
  set.add(join(mutate(item.i, 2)));
  const otherRole = shuffle(rolePool.filter((r) => r !== item.i[0]))[0];
  if (otherRole) set.add(join([otherRole, ...item.i.slice(1)]));
  const final = shuffle([...set].slice(0, 3));
  return { options: final, answer: final.indexOf(correct) };
}

const HARAKAT = ["ُ", "َ", "ِ"];
function harakaEx(item: Item): Exercise | null {
  if (!item.h) return null;
  const words = item.s.split(" ");
  const w = words[item.t];
  if (!w.endsWith(item.h)) return null;
  const stem = w.slice(0, -1);
  const marks = item.h === "ْ" ? ["ْ", "ُ", "َ"] : HARAKAT;
  const options = shuffle(marks.map((m) => stem + m));
  return { id: uid(), kind: "haraka", words, target: item.t, options, answer: options.indexOf(w), explain: join(item.i) };
}

export function exercisesFromItem(item: Item, rolePool: string[], pick: "a" | "b" | "c"): Exercise[] {
  const words = item.s.split(" ");
  const explain = join(item.i);
  const { options, answer } = optionsFor(item, rolePool);
  const src = `${item.s}|${item.t}`;
  const out: Exercise[] = [];
  out.push({ id: uid(), kind: "pick_irab", style: pick === "b" ? "dialog" : "bubble", words, target: item.t, options, answer, explain });
  if (pick === "a") out.push({ id: uid(), kind: "tap_word", words, target: item.t, role: item.i[0], explain });
  else {
    const extra = shuffle(
      [...new Set([...mutate(item.i, 1), ...mutate(item.i, 2), shuffle(rolePool)[0]].filter((c) => c && !item.i.includes(c)))],
    ).slice(0, 3);
    out.push({ id: uid(), kind: "word_bank", words, target: item.t, tiles: shuffle([...item.i, ...extra]), answer: item.i, explain });
  }
  const h = harakaEx(item);
  if (h) out.push(h);
  out.forEach((e) => { e.src = src; });
  return out;
}

export function conceptEx(c: Concept): Exercise {
  const options = shuffle(c.o);
  return { id: uid(), kind: "concept", q: c.q, options, answer: options.indexOf(c.o[0]), explain: c.e ? (c.page && c.kind !== "own" ? `${c.e} (صفحة ${c.page} من ملفك)` : c.e) : `الإجابة: ${c.o[0]}`, src: c.q };
}

const GAP = /_{2,}|＿{2,}/;
/** The question turned into a statement that contains `pick`, cut around it. Null when the question cannot be read as a statement. */
function claimParts(c: Concept, pick: string): [string, string, string] | null {
  if (/[؟?]\s*$/.test(c.q) || (c.kind && c.kind !== "gap" && c.kind !== "number")) return null; // a direct question can't be turned into a claim
  const q = c.q.replace(/^(أكمل الفراغ|Complete the sentence): /, "");
  if (GAP.test(q)) { const [x, ...y] = q.split(GAP); return [x.trim(), pick, y.join(" ").replace(/[:：]\s*$/, "").trim()]; }
  return [`${q.replace(/[:：]\s*$/, "")}:`, pick, ""];
}
const glue = (p: string[]) => p.filter(Boolean).join(" ").replace(/\s+([.,،؛!?؟])/g, "$1");

/** "صح أم خطأ" built from a multiple-choice question: the claim uses the right option or one of the wrong ones. */
function trueFalseEx(c: Concept, truth: boolean, swipe = false): Exercise | null {
  const pick = truth ? c.o[0] : shuffle(c.o.slice(1))[0];
  const p = pick ? claimParts(c, pick) : null; if (!p) return null;
  return { id: uid(), kind: "concept", tf: true, swipe, q: glue(p), options: ["صح", "خطأ"], answer: truth ? 0 : 1, explain: c.kind ? `الصحيح: ${c.o[0]}` : c.e ?? `الإجابة: ${c.o[0]}`, src: c.q };
}

// questions whose answer only makes sense next to the options ("which of these", "one of the…") cannot be asked without them
const NEEDS_OPTIONS = /(الآتي|التالي|مما يأتي|ما يلي|following|which of|عدا|ما عدا|ليس|except|\bnot\b)|^(من|أحد|إحدى|one of)\s/i;
const open = (c: Concept) => !NEEDS_OPTIONS.test(c.q) && !c.o[0].includes("،");

/** Can `said` pass for `answer`? Ignores tashkeel, alef/ya/ta forms and one typo in longer words. */
export function sameAnswer(said: string, answer: string) {
  const digits = (t: string) => t.replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)));
  const n = (t: string) => digits(t).toLowerCase().replace(/[\u064B-\u0652\u0640]/g, "").replace(/[أإآٱ]/g, "ا").replace(/ة/g, "ه").replace(/ى/g, "ي").replace(/(^|\s)(ال|the |a |an )/g, "$1").replace(/[^\p{L}\p{N}.%/+-]+/gu, " ").trim();
  const a = n(said), b = n(answer);
  if (!a) return false;
  if (a === b) return true;
  if (/\d/.test(b) || b.length < 5 || Math.abs(a.length - b.length) > 1) return false;
  let i = 0; while (i < a.length && a[i] === b[i]) i++;
  let j = 0; while (j < Math.min(a.length, b.length) - i && a[a.length - 1 - j] === b[b.length - 1 - j]) j++;
  return Math.max(a.length, b.length) - i - j <= 1;
}
function typeEx(c: Concept): Exercise | null {
  const a = c.o[0];
  if (!open(c) || a.length > 18 || a.split(/\s+/).length > 2 || !/^[\p{L}\p{N}\p{M}\s%.\-]+$/u.test(a) || (GAP.test(c.q) && /[A-Za-z]/.test(a))) return null; // English gaps accept several tenses
  return { id: uid(), kind: "type", q: c.q, answer: a, explain: c.e, src: c.q };
}
function spotEx(c: Concept, wrong: boolean): Exercise | null {
  const bad = shuffle(c.o.slice(1))[0]; const p = claimParts(c, wrong ? bad : c.o[0]); if (!p || !bad) return null;
  const cut = (t: string) => { const w = t.split(" ").filter(Boolean); if (w.length <= 4) return w.length ? [t] : []; const h = Math.ceil(w.length / 2); return [w.slice(0, h).join(" "), w.slice(h).join(" ")]; };
  const before = cut(p[0]), after = cut(p[2]); const parts = [...before, p[1], ...after];
  return parts.length < 2 ? null : { id: uid(), kind: "spot", parts, wrong: wrong ? before.length : parts.length, fix: c.o[0], claim: glue(p), explain: c.e, src: c.q };
}
function recallEx(c: Concept): Exercise | null {
  return open(c) && c.o[0].length <= 90 ? { id: uid(), kind: "recall", q: c.q, answer: c.o[0], explain: c.e, src: c.q } : null;
}
/** Definition (or an English sentence) cut into pieces to put back in order. */
function buildEx(q: string, sentence: string, src: string): Exercise | null {
  const w = sentence.replace(/[.。]\s*$/, "").split(/\s+/).filter(Boolean); if (w.length < 5 || w.length > 16) return null;
  const n = Math.min(5, Math.max(3, Math.round(w.length / 2.6))), answer: string[] = [];
  for (let i = 0, left = w.length; i < n; i++) { const take = Math.ceil(left / (n - i)); answer.push(w.slice(w.length - left, w.length - left + take).join(" ")); left -= take; }
  if (new Set(answer).size < answer.length) return null;
  let tiles = shuffle(answer); if (tiles.join() === answer.join()) tiles = [...answer.slice(1), answer[0]];
  return { id: uid(), kind: "build", q, tiles, answer, src };
}
function sortIrab(items: Item[]): Exercise | null {
  const bins = ["مرفوع", "منصوب", "مجرور"];
  const seen = new Set<string>();
  const fit = shuffle(items).flatMap((it) => { const b = it.i[0] === "اسم مجرور" ? 2 : bins.findIndex((x) => it.i[1] === x || it.i[1] === x + "ة"); const w = it.s.split(" ")[it.t]; return b >= 0 && !seen.has(w) && !!seen.add(w) ? [{ t: `${w} ⟵ ${it.s}`, bin: b, src: `${it.s}|${it.t}` }] : []; });
  const used = bins.map((_, b) => fit.filter((f) => f.bin === b).slice(0, 2)); const take = shuffle(used.flat()).slice(0, 5);
  const on = bins.map((_, b) => b).filter((b) => take.some((x) => x.bin === b)); if (take.length < 4 || on.length < 2) return null;
  return { id: uid(), kind: "sort", q: "وزّع الكلمات حسب إعرابها", bins: on.map((b) => bins[b]), items: take.map((x) => ({ ...x, bin: on.indexOf(x.bin) })) };
}
function sortClaims(qs: Concept[]): Exercise | null {
  const list = shuffle(qs).flatMap((c, i) => { const p = c.o[1] ? claimParts(c, i % 2 ? c.o[1] : c.o[0]) : null; const t = p && glue(p); return t && t.length <= 90 ? [{ t, bin: i % 2, src: c.q }] : []; }).slice(0, 4);
  return list.length < 4 || new Set(list.map((x) => x.bin)).size < 2 ? null : { id: uid(), kind: "sort", q: "وين مكان كل عبارة؟", bins: ["صحيحة", "خاطئة"], items: list };
}

/** Short ideas to read before being asked: the unit's own cards, else its rule and what its questions state. */
export function learnCards(u: UnitDef): { text: string; src?: string }[] {
  if (u.cards?.length) return u.cards.map((text) => ({ text }));
  const rule = /يُضاف من المدرّس/.test(u.rule) ? [] : u.rule.split(/(?<=[.؛!؟])\s+/).map((t) => t.trim()).filter((t) => t.length > 14 && t.length < 260).map((text) => ({ text }));
  const facts = u.qs.flatMap((c) => { const p = c.o[0] ? claimParts(c, c.o[0]) : null; return p ? [{ text: glue(p), src: c.q }] : [{ text: `${c.q.replace(/\s*$/, "")} ${c.o[0]}`, src: c.q }]; });
  const terms = (u.terms ?? []).map((t) => ({ text: `${t.t}: ${t.d}` }));
  return [...rule, ...terms, ...facts];
}
const learnEx = (text: string, title: string): Exercise => ({ id: uid(), kind: "learn", text, title });

/** Matching board from 3–4 short questions with different answers. */
function matchEx(qs: Concept[], terms: { t: string; d: string }[] = []): Exercise | null {
  const seen = new Set<string>();
  const short = (c: Concept): [string, string] | null => c.m ?? (!c.kind && c.q.length <= 46 && c.o[0].length <= 26 && !/_{2,}|＿/.test(c.q) ? [c.q.replace(/[:：]\s*$/, ""), c.o[0]] : null);
  const extra = terms.filter((t) => t.d.length <= 60 && t.t.length <= 30).map((t): Concept => ({ q: `${t.t}: ${t.d}`, o: [t.t], m: [t.d, t.t] }));
  const fit = shuffle([...qs, ...extra]).flatMap((c) => { const m = short(c); return m && !seen.has(m[1]) && !!seen.add(m[1]) ? [{ q: m[0], a: m[1], src: c.q }] : []; }).slice(0, 4);
  if (fit.length < 3) return null;
  const pairs = fit;
  return { id: uid(), kind: "match", pairs, order: shuffle(pairs.map((_, i) => i)) };
}

/** Reorder so the same question never appears twice in a row when it can be avoided. */
function spread(list: Exercise[]): Exercise[] {
  const rest = list.slice(); const out: Exercise[] = [];
  while (rest.length) {
    const last = out[out.length - 1]?.src;
    const i = rest.findIndex((e) => !last || e.src !== last);
    out.push(rest.splice(i < 0 ? 0 : i, 1)[0]);
  }
  return out;
}

export type Mix = { size: number; weight: (f: Format) => number };
const PLAIN: Mix = { size: 10, weight: () => 0 };

/** Every way one question can be asked. */
function formats(c: Concept, i: number): Exercise[] {
  const t = Math.random() < 0.5;
  return [conceptEx(c), trueFalseEx(c, t), trueFalseEx(c, !t, true), typeEx(c), spotEx(c, i % 4 !== 3), recallEx(c),
    /[A-Za-z]/.test(c.o[0]) && GAP.test(c.q) ? buildEx("رتّب الجملة", glue(claimParts(c, c.o[0]) ?? []), c.q) : null].filter((e): e is Exercise => !!e);
}

/**
 * A lesson = questions of this unit asked in different ways, topped up with revision from earlier units.
 * `weakness(src)` (0 = solid … 1 = weak) comes from the student's own answers, so weak questions come first;
 * `mix` holds what suits this student: how long, and which formats to see more or less often.
 */
export function buildLesson(path: Path, node: PathNode, isFirstSession: boolean, weakness: (src: string) => number = () => 0.5, mix: Mix = PLAIN): Exercise[] {
  const unitIdx = path.units.findIndex((u) => u.key === node.unitKey);
  const unit = path.units[unitIdx];
  const rolePool = [...new Set(path.units.flatMap((u) => u.def.items.map((i) => i.i[0])))];
  const picks: ("a" | "b" | "c")[] = ["a", "b", "c"];
  const from = (items: Item[], qs: Concept[]): Exercise[] => [
    ...items.flatMap((it, k) => exercisesFromItem(it, rolePool, picks[(k + node.posInUnit) % 3])),
    ...qs.flatMap(formats),
  ];
  const size = node.type === "review" ? Math.max(8, mix.size + 2) : mix.size;
  const before = path.units.slice(0, unitIdx);
  const own = from(unit.def.items, unit.def.qs);
  const terms = unit.def.terms ?? [];
  if (!own.length) return []; // unit has no bank yet: the caller asks the AI
  const old = from(before.flatMap((u) => u.def.items), before.flatMap((u) => u.def.qs));
  // take the best candidate again and again; what was just used becomes less attractive, so formats and questions vary
  const usedF: Record<string, number> = {}, usedQ: Record<string, number> = {};
  const take = (pool: Exercise[], n: number) => {
    const rest = pool.map((e) => ({ e, r: weakness(e.src ?? "") + mix.weight(formatOf(e)) + Math.random() * 0.6 })), out: Exercise[] = [];
    while (out.length < n && rest.length) {
      let best = -1, top = -Infinity;
      rest.forEach((x, i) => { const v = x.r - (usedF[formatOf(x.e)] ?? 0) * 0.32 - (usedQ[x.e.src ?? ""] ?? 0) * 1.1; if (v > top) { top = v; best = i; } });
      const { e } = rest.splice(best, 1)[0];
      if ((usedQ[e.src ?? ""] ?? 0) >= 3) continue;
      out.push(e); usedF[formatOf(e)] = (usedF[formatOf(e)] ?? 0) + 1; usedQ[e.src ?? ""] = (usedQ[e.src ?? ""] ?? 0) + 1;
    }
    return out;
  };
  const boards = shuffle([
    matchEx([...unit.def.qs, ...shuffle(before.flatMap((u) => u.def.qs)).slice(0, 4)], terms),
    sortIrab([...unit.def.items, ...before.slice(-3).flatMap((u) => u.def.items)]) ?? sortClaims([...unit.def.qs, ...shuffle(before.flatMap((u) => u.def.qs)).slice(0, 4)]),
    ...shuffle(terms).slice(0, 1).map((t) => buildEx(`ركّب تعريف «${t.t}»`, t.d, `${t.t}: ${t.d}`)),
  ].filter((e): e is Exercise => !!e)).sort((a, b) => mix.weight(formatOf(b)) - mix.weight(formatOf(a))).slice(0, 2);
  const room = Math.max(3, size - boards.length);
  const share = node.type === "review" ? Math.ceil(room / 2) : Math.max(3, room - 2); // always leave room for a little revision
  let pool = take(own, share);
  pool = pool.concat(take(old, room - pool.length));
  if (pool.length < room) pool = pool.concat(take(own.filter((e) => !pool.includes(e)), room - pool.length));
  const lesson = spread(shuffle(pool));
  boards.forEach((b, i) => lesson.splice(Math.min(lesson.length, 3 + i * 3), 0, b));
  // explaining in your own words comes last, once the idea has been practised
  const idea = shuffle(terms).find((t) => t.d.split(" ").length >= 5);
  const model = idea ? idea.d : unit.def.rule.length > 40 && !/يُضاف من المدرّس/.test(unit.def.rule) ? unit.def.rule : "";
  if (model && !isFirstSession && (node.type === "review" || node.posInUnit % 2 === 1) && mix.weight("say") > -0.5)
    lesson.push({ id: uid(), kind: "say", q: idea ? `اشرح «${idea.t}» بأسلوبك` : `اشرح فكرة «${unit.title}» بأسلوبك، كأنك تشرحها لصديقك`, model, src: `say|${unit.key}` });
  if (!isFirstSession) return lesson;
  // new material: read one small idea, then use it
  const mine = new Set([...unit.def.qs.map((c) => c.q), ...unit.def.items.map((i) => `${i.s}|${i.t}`)]);
  const cards = learnCards(unit.def); const intro = cards.filter((c) => !c.src).slice(0, 2);
  const out: Exercise[] = intro.map((c) => learnEx(c.text, unit.title)); let shown = 0;
  for (const e of lesson) {
    if (e.src && mine.has(e.src) && shown < 3) { const c = cards.find((x) => x.src === e.src); if (c) { out.push(learnEx(c.text, unit.title)); e.isNew = true; shown++; } }
    out.push(e);
  }
  return out;
}

/** A calm session: small ideas to read, each followed by one easy question about it. Three to five minutes, no long typing. */
export function buildCalm(path: Path, node: PathNode, weakness: (src: string) => number = () => 0.5, ideas = 4): Exercise[] {
  const unit = path.units.find((u) => u.key === node.unitKey)!; const { def } = unit;
  const qs = def.qs.map((c) => ({ c, r: weakness(c.q) + Math.random() * 0.4 })).sort((a, b) => b.r - a.r).map((x) => x.c);
  const cards = learnCards(def); const plain = shuffleKeep(cards.filter((c) => !c.src), ideas); const out: Exercise[] = [];
  const easy = (c: Concept, i: number) => (i % 2 ? trueFalseEx(c, Math.random() < 0.5, true) : null) ?? conceptEx(c);
  qs.slice(0, ideas).forEach((c, i) => {
    const own = cards.find((x) => x.src === c.q);
    const text = own?.text ?? plain[i]?.text; if (text) out.push(learnEx(text, unit.title));
    out.push(easy(c, i));
  });
  for (let i = 0; i < def.items.length && out.filter((e) => e.kind !== "learn").length < ideas; i++) {
    const it = def.items[i]; const roles = [...new Set(path.units.flatMap((u) => u.def.items.map((x) => x.i[0])))];
    out.push(learnEx(`${it.s}\n«${it.s.split(" ")[it.t]}»: ${join(it.i)}`, unit.title), exercisesFromItem(it, roles, "b")[0]);
  }
  if (out.length && plain.length && out[0].kind !== "learn") out.unshift(learnEx(plain[0].text, unit.title));
  return out.some((e) => e.kind !== "learn") ? out : [];
}
/** Up to n cards, kept in reading order. */
const shuffleKeep = <T,>(l: T[], n: number) => { const keep = new Set(shuffle(l.map((_, i) => i)).slice(0, n)); return l.filter((_, i) => keep.has(i)); };

// keep these exported for the guidebook / rules pages
export { COURSES };

// ---------- university subjects as courses ----------
import type { Subject } from "./store";
/** Questions of a subject the student has not removed. */
const kept = (sub: Subject, qs: Concept[]) => (sub.hidden?.length ? qs.filter((q) => !sub.hidden!.includes(q.q)) : qs);
export const secOfNode = (id: string) => Number(/-s(\d+)-u\d+/.exec(id)?.[1] ?? 0);
/** Lectures that have questions, in upload order. Units without a file came from the first, faulty generator and are never shown. */
export function studyFiles(sub: Subject): { id: string; sec: number; name: string; units: Subject["units"] }[] {
  const files = sub.uploads.flatMap((u) => { const units = sub.units.filter((x) => x.file === u.id); return u.sec !== undefined && units.length ? [{ id: u.id, sec: u.sec, name: u.name.replace(/\.[^.]+$/, ""), units }] : []; });
  return files;
}
export function activeFile(sub: Subject) { const f = studyFiles(sub); return f.find((x) => x.id === sub.fileId) ?? f[f.length - 1] ?? null; }
/** One lecture as a course (each lecture is its own path, so a new file never locks behind an old one). */
export function subjectCourse(sub: Subject, sec = activeFile(sub)?.sec ?? 0): CourseDef {
  const f = studyFiles(sub).find((x) => x.sec === sec);
  return {
    id: sub.id, title: sub.title, short: sub.title,
    sections: f ? [{ key: f.sec, title: f.name, canDo: "أفهم المحاضرة وأختبر نفسي بيها.", units: f.units.map((u) => ({ title: u.title, rule: u.summary, examples: [], items: [], qs: kept(sub, u.mcq), terms: u.terms, cards: u.cards })) }] : [],
  };
}
export const subjectPath = (sub: Subject, nodeOrUnit?: string) => buildPathFromCourse(subjectCourse(sub, nodeOrUnit ? secOfNode(nodeOrUnit) : undefined), null);
export const subjectPaths = (sub: Subject) => studyFiles(sub).map((f) => buildPathFromCourse(subjectCourse(sub, f.sec), null));
/** Every question of the chosen lectures (all when none is given), the student's own included. */
export function subjectQuestions(sub: Subject, files?: string[]): (Concept & { file?: string; unit?: string; unitKey?: string })[] {
  const on = (id?: string) => !files?.length || (id !== undefined && files.includes(id));
  return [
    ...(sub.own ?? []).filter((q) => on(q.file) || !q.file),
    ...studyFiles(sub).filter((f) => on(f.id)).flatMap((f) => f.units.flatMap((u, i) => kept(sub, u.mcq).map((q) => ({ ...q, file: f.id, unit: u.title, unitKey: `${sub.id}-s${f.sec}-u${i}` })))),
  ];
}

// ---------- school subjects ----------
import { courseFor, parseCourseId, type Branch, type SubjectId } from "./subjects";
export function buildSubjectPath(stage: StageId, branch: Branch | null, subject: SubjectId): Path {
  return buildPathFromCourse(courseFor(stage, subject, branch), branch === "applied" ? "scientific" : branch);
}
/** course id of a node id: "prep6_physics-s0-u1-n2" → "prep6_physics" */
export function courseIdOfNode(nodeId: string) {
  return nodeId.split("-s")[0];
}
export function pathForCourseId(courseId: string, branch: Branch | null): Path | null {
  const p = parseCourseId(courseId);
  return p ? buildSubjectPath(p.stage, branch, p.subject) : null;
}
