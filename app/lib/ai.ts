// Client side of the AI. Every call can come back empty (no key, no allowance left, offline): the rules in lib/study and lib/engine then do the job.
import { daysAr } from "./ar";
import type { Concept } from "./curriculum";
import { buildStudy, norm, validQuestion, type StudyQ, type StudyResult, type StudyUnit } from "./study/quiz.ts";
import { aiAllowed } from "./consent";
import { NATIVE, siteUrl } from "./native";
import { supabase } from "./supabase/client";
import { getText, putText } from "./textstore";
import type { TaskName, TaskOut } from "./server/tasks.ts";

export type AiState = "ok" | "off" | "limit" | "failed" | "declined";
/** Sent without the student asking for it, so never a reason to open the consent question. */
const QUIET = new Set<TaskName>(["coach"]);
/** "questions" sends only our own curriculum, and "admin" is the owner's dashboard: nothing of a student. */
const OURS = new Set<TaskName>(["questions", "admin"]);
export async function ask<N extends TaskName>(task: N, input: { text: string } & Record<string, unknown>): Promise<{ data: TaskOut<N> | null; state: AiState }> {
  if (!OURS.has(task) && !(await aiAllowed(QUIET.has(task)))) return { data: null, state: "declined" };
  try {
    const key = NATIVE ? (await supabase().auth.getSession()).data.session?.access_token : null; // a phone app has no cookie on the website
    const res = await fetch(`${NATIVE ? siteUrl() : ""}/api/ai`, { method: "POST", headers: { "content-type": "application/json", ...(key ? { authorization: `Bearer ${key}` } : {}) }, body: JSON.stringify({ task, ...input }), signal: AbortSignal.timeout(58_000) });
    const data = await res.json().catch(() => null);
    if (res.ok && data && data.configured !== false) return { data, state: "ok" };
    return { data: null, state: res.status === 429 ? "limit" : res.ok ? "off" : "failed" };
  } catch { return { data: null, state: "failed" }; }
}

const PART = 9000; // characters of lecture per request
/** Cuts doc text at line ends, each part starting with its page mark. */
export function partsOf(text: string): string[] {
  const out: string[] = []; let cur: string[] = [], size = 0, page = "@@1";
  for (const l of text.split("\n")) {
    if (/^@@\d+$/.test(l)) page = l;
    if (size + l.length > PART && size > PART / 3) { out.push(cur.join("\n")); cur = [page]; size = 0; }
    cur.push(l); size += l.length + 1;
  }
  if (size > 400 || !out.length) out.push(cur.join("\n")); else out[out.length - 1] += "\n" + cur.join("\n");
  return out;
}
const pageOf = (part: string, quote: string) => {
  const q = norm(quote).slice(0, 60); let page = 1, first = 0;
  for (const block of part.split(/^@@/m)) { const n = parseInt(block, 10); if (n > 0) { page = n; first ||= n; } if (q && norm(block).includes(q)) return page; }
  return first || page;
};

export async function studyFile(input: { subject: string; major: string; title: string; text: string; onPart?: (done: number, all: number) => void }): Promise<StudyResult & { plain?: "limit" | "failed" }> {
  const own = buildStudy(input.text, input.title);
  if (own.problem && !own.units.length && own.words < 40) return own;
  const bank = own.units.filter((u) => u.mcq[0]?.kind === "bank");
  const parts = partsOf(input.text).slice(0, 12); const made: (StudyUnit | null)[] = parts.map(() => null);
  let off = false, done = 0, next = 0, fails = 0; let plain: "limit" | "failed" | undefined;
  const worker = async () => {
    while (!off && next < parts.length) {
      const i = next++;
      const send = () => ask("study", { text: parts[i], subject: input.subject, major: input.major });
      let { data, state } = await send();
      if (state === "failed" && fails < 3) { fails++; await new Promise((r) => setTimeout(r, 1500)); ({ data, state } = await send()); } // a dropped connection is normal on phones
      if (state !== "ok") plain = state === "limit" ? "limit" : plain ?? "failed";
      if (state === "off" || state === "declined" || state === "limit" || (state === "failed" && fails >= 3)) off = true;
      if (data) {
        const mcq = data.questions.filter(validQuestion).map((q) => ({ ...q, page: pageOf(parts[i], q.quote ?? "") }));
        const pages = mcq.map((q) => q.page);
        made[i] = { title: data.title, summary: data.cards.slice(0, 3).join(" "), cards: data.cards, terms: data.terms.map((t) => ({ ...t, page: pageOf(parts[i], t.d) })), mcq: mcq.map(({ quote: _q, ...q }) => { void _q; return q; }), pages: [Math.min(...pages), Math.max(...pages)] };
      }
      input.onPart?.(++done, parts.length);
    }
  };
  await Promise.all([worker(), worker()]);
  if (!made.some(Boolean)) return { ...own, plain };
  // a part the AI could not do keeps its rule-based units
  const units = [...made.flatMap((u, i) => (u ? [u] : buildStudy(parts[i], input.title).units.filter((x) => x.mcq[0]?.kind !== "bank"))), ...bank];
  return { ...own, units, problem: undefined, plain };
}

/** New exam questions from a lecture, on the points that have the fewest so far. Empty when the AI is unavailable. */
export async function moreQuestions(input: { subject: string; major: string; text: string; have: { q: string; page?: number }[]; want: number; hard?: boolean; onProgress?: (got: number) => void }): Promise<{ questions: StudyQ[]; state: AiState }> {
  const pagesOf = (p: string) => { const n = [...p.matchAll(/^@@(\d+)$/gm)].map((m) => Number(m[1])); return [Math.min(...n, 1e9), Math.max(...n, 0)]; };
  const parts = partsOf(input.text).filter((p) => p.length > 300 || p === input.text).map((text) => { const [a, b] = pagesOf(text); return { text, n: input.have.filter((q) => (q.page ?? 0) >= a && (q.page ?? 0) <= b).length + Math.random() }; });
  if (!parts.length) return { questions: [], state: "ok" };
  const out: StudyQ[] = []; let state: AiState = "ok"; let empty = 0;
  while (out.length < input.want && empty < 2) {
    parts.sort((a, b) => a.n - b.n);
    const two = parts.slice(0, input.want - out.length > 8 ? 2 : 1); // two parts at a time when many are needed
    const res = await Promise.all(two.map(async (p) => {
      const asked = [...out, ...input.have].map((q) => q.q).slice(0, 40);
      const r = await ask("mcq", { text: p.text, subject: input.subject, major: input.major, asked, hard: input.hard ?? false });
      const qs = (r.data?.questions ?? []).filter(validQuestion).map(({ quote, ...q }): StudyQ => ({ ...q, page: pageOf(p.text, quote ?? "") }));
      p.n += Math.max(4, qs.length); return { state: r.state, qs };
    }));
    const seen = new Set([...out, ...input.have].map((q) => norm(q.q)));
    const fresh = res.flatMap((r) => r.qs).filter((q) => !seen.has(norm(q.q)) && !!seen.add(norm(q.q)));
    out.push(...fresh); input.onProgress?.(out.length);
    if (!fresh.length) empty++;
    const stop = res.find((r) => r.state === "limit" || r.state === "off" || r.state === "declined"); if (stop) { state = stop.state; break; }
    if (!fresh.length) state = "failed";
  }
  return { questions: out, state: out.length ? "ok" : state };
}

// ───────────── Arabic under English questions ─────────────
export type Translated = { q: string; o: string[]; e: string };
type Askable = { q: string; o: string[]; e?: string };
export const isEnglish = (t: string) => (t.match(/[A-Za-z]/g)?.length ?? 0) > (t.match(/[\u0621-\u064A]/g)?.length ?? 0) * 2;
const trKey = (q: Askable) => { let h = 5381; for (const c of q.q + "|" + [...q.o].sort().join("|")) h = (Math.imul(h, 33) ^ c.codePointAt(0)!) >>> 0; return `tr:${h.toString(36)}${q.q.length}`; };
const pending = new Map<string, Promise<void>>();
/** Translation kept on this device, options given back in the order they are shown. */
async function savedTranslation(q: Askable): Promise<Translated | null> {
  try { const t = JSON.parse(await getText(trKey(q))) as { q: string; e: string; o: Record<string, string> }; const o = q.o.map((x) => t.o[x]); return t.q && o.every(Boolean) ? { q: t.q, o, e: t.e } : null; } catch { return null; }
}
/** Translates the first question together with the ones after it, so the next questions are ready before the student gets there. */
export async function translate(list: Askable[]): Promise<{ data: Translated | null; state: AiState }> {
  const first = list[0]; if (!first) return { data: null, state: "ok" };
  const old = await savedTranslation(first); if (old) return { data: old, state: "ok" };
  let state: AiState = "ok"; const k = trKey(first);
  if (!pending.has(k)) {
    const todo: Askable[] = [];
    for (const q of list.slice(0, 6)) if (isEnglish(q.q) && !pending.has(trKey(q)) && !(await savedTranslation(q))) todo.push(q);
    if (!todo.includes(first)) todo.unshift(first);
    const job = (async () => {
      const r = await ask("translate", { text: JSON.stringify(todo.map((q, n) => ({ n, q: q.q, o: q.o, e: q.e ?? "" }))).slice(0, 9000) });
      state = r.state;
      for (const it of r.data?.items ?? []) { const q = todo[it.n]; if (q) await putText(trKey(q), JSON.stringify({ q: it.q, e: it.e, o: Object.fromEntries(q.o.map((x, i) => [x, it.o[i]])) })); }
    })();
    todo.forEach((q) => pending.set(trKey(q), job));
    await job; todo.forEach((q) => pending.delete(trKey(q)));
  } else await pending.get(k);
  return { data: await savedTranslation(first), state };
}

/** How to read one lecture, part by part. */
export function readingPlanFor(units: { title: string; pages?: [number, number] }[]) {
  return units.map((u, i) => ({
    title: `اليوم ${i + 1}: ${u.title}`,
    tasks: [
      u.pages && u.pages[1] > 1 ? `اقرأ ${u.pages[0] === u.pages[1] ? `الصفحة ${u.pages[0]}` : `الصفحات ${u.pages[0]}–${u.pages[1]}`} مرة سريعة: العناوين والكلمات المهمة` : "اقرأ الجزء مرة سريعة: العناوين والكلمات المهمة",
      "ارجع اقرأه على مهلك وأشّر المصطلحات (15 دقيقة)",
      "سد الملف واكتب الفكرة الرئيسية بسطر واحد من ذاكرتك",
      "حل دروس هذا الجزء بالتطبيق",
      `راجع بطاقاته بعد ${daysAr([1, 3, 7][i % 3])}`,
    ],
  }));
}

const kept = new Map<string, Concept[]>();
/** Questions for a school unit that has too few of its own. Remembered on the device, so a unit is written once. */
export async function generateUnitQuestions(input: { key: string; course: string; unit: string; summary: string; count: number }): Promise<Concept[]> {
  const slot = `shatir-ai-${input.key}`;
  if (kept.has(slot)) return kept.get(slot)!;
  try { const old = JSON.parse(localStorage.getItem(slot) ?? "null"); if (Array.isArray(old) && old.length) { const l = old.filter(validQuestion); kept.set(slot, l); return l; } } catch { /* unreadable: ask again */ }
  const { data } = await ask("questions", { text: input.summary || input.unit, course: input.course, unit: input.unit, count: input.count });
  const qs: Concept[] = (data?.questions ?? []).filter(validQuestion).map((q) => ({ q: q.q, o: q.o, e: q.e }));
  if (qs.length) { kept.set(slot, qs); try { localStorage.setItem(slot, JSON.stringify(qs)); } catch { /* storage full */ } }
  return qs;
}
