// Turns a student's lecture into questions that can be checked against the file. No AI, no network.
// Rule: a question is only written when the file states the fact clearly (a definition, a list, a number, a key term).
// Everything else is skipped. Fewer questions is fine; a wrong or meaningless question is not.
import { isArabic, parseDoc, splitSentences, textQuality, wordsOf, type Block } from "./text.ts";

/** o[0] is the right answer. src: fact the question came from · page: page in the file · m: short pair for the matching board */
export type StudyQ = { q: string; o: string[]; e?: string; kind?: "def" | "term" | "list" | "except" | "number" | "gap" | "pair" | "bank" | "own" | "ai" | "mcq"; page?: number; m?: [string, string] };
export type Term = { t: string; d: string; page: number };
export type StudyUnit = { title: string; summary: string; mcq: StudyQ[]; terms: Term[]; pages: [number, number]; cards?: string[] };
export type StudyResult = { units: StudyUnit[]; needsKey: { q: string; o: string[]; page?: number }[]; words: number; problem?: string };

const BLANK = "＿＿＿＿";
/** Questions good enough for an exam: written for it, found in the file, or written by the student. */
export const EXAM_KINDS = ["mcq", "bank", "own", "ai"];
/** Simple but real multiple choice made by rules, used only when nothing better exists. Never the fill-in-the-blank ones. */
export const SPARE_KINDS = ["def", "term", "list", "except"];
export const MIN_UNIT = 5, MAX_UNIT = 16, MAX_UNITS = 24;

// ───────────── helpers ─────────────
const strip = (s: string) => s.replace(/[\u064B-\u0652]/g, "");
/** comparison form: case, hamza forms, tashkeel, article and punctuation removed */
export const norm = (s: string) => strip(s).toLowerCase().replace(/[أإآٱ]/g, "ا").replace(/ة/g, "ه").replace(/ى/g, "ي").replace(/[^\p{L}\p{N}%.\s]/gu, " ").replace(/\b(the|a|an)\s+/g, "").replace(/\s+/g, " ").trim();
const clean = (s: string) => s.replace(/^[\s\-–—:،,؛;.]+|[\s\-–—:،,؛;.]+$/g, "").trim();
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
function rng(seed: string) { let h = 2166136261; for (const c of seed) h = Math.imul(h ^ c.codePointAt(0)!, 16777619); return () => { h = Math.imul(h ^ (h >>> 15), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909); return ((h ^= h >>> 16) >>> 0) / 4294967296; }; }
function mix<T>(a: T[], r: () => number) { const b = a.slice(); for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } return b; }
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** finds a whole word/phrase (letters around it are not allowed, so "cell" never matches inside "cells") */
const whole = (t: string) => new RegExp(`(?<![\\p{L}\\p{N}])${esc(t)}(?![\\p{L}\\p{N}])`, "iu");

const SKIP_SECTION = /^(references?|bibliography|outlines?|objectives?|learning (objectives|outcomes)|contents?|table of contents|agenda|thank you|questions?|المصادر|المراجع|الأهداف|أهداف (المحاضرة|الدرس|الفصل)|المحتويات|الفهرس|شكرا)/i;
const GENERIC = /^(note|notes|example|examples|e\.?g|definition|introduction|overview|summary|conclusion|figure|fig|table|important|remember|advantages|disadvantages|types?|causes?|uses?|functions?|features?|characteristics|structure|location|treatment|diagnosis|symptoms|signs|answer|question|source|dr|prof|by|email|date|time|ملاحظة|ملاحظات|مثال|أمثلة|تعريف|تعريفها|تعريفه|مقدمة|خلاصة|الخلاصة|ملخص|شكل|جدول|مهم|المميزات|العيوب|الأنواع|الأسباب|الوظائف|الخصائص|الاستخدامات|الأهمية|العلاج|الأعراض|التشخيص|الجواب|السؤال|المصدر|إعداد|الدكتور|د|التاريخ|أولا|ثانيا|ثالثا|رابعا|خامسا)$/i;
const PLAIN_TITLE = /^(key|main|basic|important|some)?\s*(definitions?|terms?|terminology|concepts?|points?|notes?)$|^(أهم |بعض )?(المفاهيم|المصطلحات|التعاريف|التعريفات|مفاهيم|مصطلحات|تعاريف|تعريفات|النقاط)( الأساسية| المهمة| الرئيسية| عامة)?$/i;
const VAGUE_START = /^(this|these|those|that|it|its|they|their|he|she|there|here|such|which|also|however|therefore|thus|moreover|furthermore|but|and|or|so|as|for example|in addition|then|other|another|both|see|هذا|هذه|هذان|هؤلاء|ذلك|تلك|وهو|وهي|وهم|فهو|فهي|هو|هي|هم|كما|لذلك|لذا|ولكن|لكن|إلا|حيث|وبذلك|وبالتالي|بالتالي|ومنها|منها|وفيه|وقد|ثم|أيضا|أما|مثل|وتلك|وهذا|وهذه|انظر)(?=\s|$|[,،])/i;
const VAGUE_IN = /\b(above|below|following|previous|next (slide|page|figure)|figure|fig|table|slide|chapter)\b|الشكل|الجدول|أعلاه|أدناه|التالية|الآتية|المذكورة|السابقة/i;

/** "The heart valves are:" → "heart valves" · "تنقسم مستويات الإدارة إلى" → "مستويات الإدارة" */
const labelOf = (s: string) => clean(clean(s).replace(/^(?:the )/i, "").replace(/\s+(?:are|is|include|includes|are as follows|are the following|هي|إلى|تشمل|ما يلي|كما يلي|كالآتي)$/iu, "").replace(/^(?:تنقسم|ينقسم|تقسم|يقسم|تصنف|يصنف|تشمل|يشمل|تتكون|يتكون|تتضمن|من)\s+/u, ""));

type Def = Term & { sec: number };
type List = { label: string; items: string[]; page: number; sec: number };
type Section = { title: string; blocks: Block[]; i: number };

function goodTerm(t: string) {
  const w = wordsOf(t);
  return t.length >= 2 && t.length <= 60 && w.length <= 6 && !GENERIC.test(strip(t)) && !VAGUE_START.test(t) && /\p{L}{2}/u.test(t) && !/[.!?؟:"“”«»=]/.test(t) && !/^\d/.test(t);
}
/** first full clause of a definition, short enough to read as an option */
function tidyDef(d: string) {
  let s = clean(splitSentences(d)[0] ?? d);
  if (wordsOf(s).length > 26) { const cut = s.split(/\s*[،,؛;]\s*/); let a = cut.shift() ?? ""; while (cut.length && wordsOf(a).length < 9) a += (isArabic(s) ? "، " : ", ") + cut.shift(); s = a; }
  return clean(s);
}
const goodDef = (d: string) => { const n = wordsOf(d).length; return n >= 4 && n <= 30 && !VAGUE_IN.test(d) && !/[:：]$/.test(d); };

// ───────────── 1. read facts ─────────────
const EN_IS = /^(?:the |an? )?([\p{L}][\p{L}\p{N}'’\-/() ]{1,58}?)\s+(?:is|are)\s+(?:defined as |known as |referred to as )?((?:the|an?|any|one of|small|large|specialized|chronic|acute|inflammation|loss|process|group|type|types|disease|state|condition|branch|study)\b.*)$/iu;
const EN_REFERS = /^(?:the |an? )?([\p{L}][\p{L}\p{N}'’\-/() ]{1,58}?)\s+(?:refers to|means|can be defined as|may be defined as|is defined as|are defined as)\s+(.*)$/iu;
const AR_IS = /^([\u0621-\u0652][\u0621-\u0652 ()A-Za-z\-]{1,58}?)\s+(?:هو|هي|هما|هم)\s+(?!أن |ما |من |الذي |التي |الأكثر |الأقل )(.*)$/u;
const AR_KNOWN = /^(?:و)?(?:ي|ت)[ُ]?ع[َ]?ر[َّ]*ف(?:ها|ه)?\s+(.{2,58}?)\s+(?:بأنه|بأنها|بأنهم|على أنه|على أنها|بانه|بانها|أنه|أنها)\s+(.*)$/u;
const AR_MEANS = /^(?:و)?(?:(?:ي|ت)[ُ]?قصد|المقصود|نقصد)\s+(?:بمصطلح\s+|بمفهوم\s+)?ب(\S.{1,50}?)\s+((?:هو |هي |أنه |أنها |نقل|عملية|مجموعة|كل|قدرة|مدى|درجة|تلك|جميع|استخدام|تحويل|القيام|وضع|حصول|انتقال|وجود|عدم|إجراء|دراسة|علم).*)$/u;
const AR_IBARA = /^([\u0621-\u0652][\u0621-\u0652 ()A-Za-z\-]{1,58}?)\s+عبارة عن\s+(.*)$/u;
const COLON = /^([^:：]{2,60}?)\s*[:：]\s+(.{12,})$/u;
const DASH = /^([^:：–—]{2,50}?)\s+[–—-]\s+(.{12,})$/u;

function defIn(s: string, bullet: boolean): [string, string] | null {
  const m = AR_KNOWN.exec(s) ?? AR_IBARA.exec(s) ?? AR_IS.exec(s) ?? AR_MEANS.exec(s) ?? EN_REFERS.exec(s) ?? EN_IS.exec(s);
  if (m) return [AR_MEANS.exec(s) === null || m[0] !== AR_MEANS.exec(s)?.[0] || AR_IS.test(s) ? m[1] : m[1].replace(/^ال/, "ال").replace(/^ل(?=\S{4})/, "ال"), m[2]];
  const c = COLON.exec(s) ?? (bullet ? DASH.exec(s) : null);
  return c ? [c[1], c[2]] : null;
}

function readSections(blocks: Block[]): Section[] {
  const out: Section[] = []; let cur: Section = { title: "", blocks: [], i: 0 };
  for (const b of blocks) {
    if (b.kind === "h") { if (cur.blocks.length || cur.title) out.push(cur); cur = { title: b.text, blocks: [], i: out.length }; } else cur.blocks.push(b);
  }
  if (cur.blocks.length) out.push(cur);
  return out.map((s, i) => ({ ...s, i }));
}

function readFacts(secs: Section[]) {
  const defs: Def[] = [], lists: List[] = []; const pairs: { ar: string; en: string; page: number; sec: number }[] = [];
  const sentences: { s: string; page: number; sec: number }[] = [];
  const have = new Set<string>();
  const addDef = (t0: string, d0: string, page: number, sec: number) => {
    const t = clean(t0.replace(/^\s*(?:و(?=ال))/, "").replace(/\s*\([^)]*\)?\s*$/, "")), d = tidyDef(d0);
    if (/(^|\s)(هي|هو|إلى|تشمل|يشمل|are|is|include|includes|into)$/i.test(t)) return false; // that is a list, not a definition
    if (!goodTerm(t) || !goodDef(d) || have.has(norm(t)) || norm(d).startsWith(norm(t))) return false;
    // a definition that uses the term's own words would give the answer away: hide them
    const d2 = whole(t).test(d) ? d.replace(new RegExp(whole(t).source, "giu"), "…") : d;
    if (wordsOf(d2).length < 4) return false;
    have.add(norm(t)); defs.push({ t, d: d2, page, sec }); return true;
  };
  for (const sec of secs) {
    if (SKIP_SECTION.test(sec.title)) continue;
    let lead = sec.title, run: string[] = [], runPage = 0;
    const flush = () => {
      const items = run.map((x) => clean((COLON.exec(x)?.[1] ?? x))).filter((x) => wordsOf(x).length <= 9 && x.length >= 3 && x.length <= 70);
      const label = labelOf(lead);
      if (label && !SKIP_SECTION.test(label) && !GENERIC.test(strip(label)) && !PLAIN_TITLE.test(strip(label)) && items.length >= 3 && items.length >= run.length * 0.8) lists.push({ label, items: [...new Set(items)], page: runPage, sec: sec.i });
      run = [];
    };
    sec.blocks.forEach((b, bi) => {
      if (b.kind === "li") { if (!run.length) runPage = b.page; run.push(b.text); } else { flush(); }
      const ss = splitSentences(b.text);
      ss.forEach((s, si) => {
        // "It is …" / "هي …" right under a heading defines the heading
        const under = bi === 0 && si === 0 && sec.title ? /^(?:it is|they are|هو|هي|وهي|وهو)\s+(.*)$/iu.exec(s) : null;
        const d = under ? ([sec.title, under[1]] as [string, string]) : defIn(s, b.kind === "li");
        if (d) { if (/^(definition|تعريف)$/i.test(strip(clean(d[0])))) d[0] = sec.title; addDef(d[0], d[1], b.page, sec.i); }
        const inline = /^(.{4,70}?)\s+(?:include|includes|are|تشمل|هي|إلى|يشمل)\s*[:：]\s*(.+)$/iu.exec(s);
        if (inline) {
          const it = inline[2].split(/\s*[,،;؛]\s*(?:and\s+|و(?=ال))?|\s+and\s+/).map(clean).filter((x) => x && wordsOf(x).length <= 6);
          if (it.length >= 3) lists.push({ label: labelOf(inline[1]), items: it, page: b.page, sec: sec.i });
        }
        for (const m of s.matchAll(/(?:^|[\s«"])([\u0621-\u064A][\u0621-\u0652 ]{2,40}?)\s*\(\s*([A-Za-z][A-Za-z \-]{2,38})\s*\)/gu)) {
          const ar = clean(m[1]); if (wordsOf(ar).length <= 3 && goodTerm(ar)) pairs.push({ ar, en: clean(m[2]), page: b.page, sec: sec.i });
        }
        if (!under) sentences.push({ s, page: b.page, sec: sec.i });
      });
      if (b.kind === "p") {
        // "The heart valves are:" / "تنقسم مستويات الإدارة إلى:" introduces the bullets below it
        const last = ss[ss.length - 1] ?? "";
        lead = /[:：]$/.test(last) && wordsOf(last).length <= 12 ? last : sec.title;
      }
    });
    flush();
  }
  return { defs, lists, pairs, sentences };
}

// ───────────── 2. ready-made MCQs inside the file ─────────────
const Q_LINE = /^\s*(?:Q(?:uestion)?\s*)?[(]?([\d٠-٩]{1,3})\s*[.)\-:]\s*(\S.*)$/i;
const OPT = /^\s*[(]?([A-Ea-eأبجدهـ])\s*[.)\-]\s*(\S.*)$/u;
const KEY_LINE = /^\s*(?:the\s+)?(?:correct\s+)?(?:answers?|ans|key|الجواب|الاجابة|الإجابة|الحل)(?:\s+(?:is|الصحيحة|الصحيح|هو|هي))?\s*[:\-=]*\s*[(]?([A-Ea-eأبجده])(?![\p{L}])/iu;
const LET: Record<string, number> = { a: 0, b: 1, c: 2, d: 3, e: 4, "أ": 0, "ب": 1, "ج": 2, "د": 3, "ه": 4, "هـ": 4 };
const STAR = /\s*(?:\*+|✓|✔|\((?:correct|صح|صحيح)\))\s*$|^\s*(?:\*+|✓|✔)\s*/i;

/** Finds numbered questions with A–D options. The right answer comes from the file (a star, "Answer: B", or a key at the end); without one the student is asked. */
export function readBank(text: string): { found: StudyQ[]; needsKey: { q: string; o: string[]; page?: number }[]; rest: string } {
  const src = text.split(/\r?\n/).flatMap((l) => {
    // options written on one line: "A) x  B) y  C) z"
    const marks = [...l.matchAll(/(?:^|\s)[(]?([A-Ea-eأبجد])[.)]\s/gu)].filter((m, i, all) => LET[m[1].toLowerCase()] === i && all.length >= 3);
    if (marks.length < 3) return [l];
    const cut = marks.map((m) => m.index!); const head = l.slice(0, cut[0]).trim();
    return [...(head ? [head] : []), ...cut.map((c, i) => l.slice(c, cut[i + 1]).trim())];
  });
  type Raw = { n: number; q: string; o: string[]; a: number; page: number; lines: number[] };
  const raws: Raw[] = []; let cur: Raw | null = null; let page = 1; const keys = new Map<number, number>();
  const used = new Set<number>();
  src.forEach((l0, i) => {
    const pg = /^@@(\d+)$/.exec(l0.trim()); if (pg) { page = Number(pg[1]); return; }
    const l = l0.replace(/^# /, "").trim(); if (!l) return;
    const many = [...l.matchAll(/([\d٠-٩]{1,3})\s*[.)\-:]?\s*[(]?([A-Ea-e])(?![\p{L}])/gu)];
    if (many.length >= 3 && l.replace(/[\d\sA-Ea-e.,)(\-:،]/g, "").length < 4) { many.forEach((m) => keys.set(Number(m[1]), LET[m[2].toLowerCase()])); used.add(i); return; }
    const k = KEY_LINE.exec(l);
    if (k && cur && cur.o.length >= 2) { cur.a = LET[k[1].toLowerCase()] ?? -1; cur.lines.push(i); return; }
    const o = OPT.exec(l);
    if (cur && o && LET[o[1].toLowerCase()] === cur.o.length) { const star = STAR.test(o[2]); if (star) cur.a = cur.o.length; cur.o.push(clean(o[2].replace(STAR, ""))); cur.lines.push(i); return; }
    const q = Q_LINE.exec(l);
    if (q) { cur = { n: Number(q[1].replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)))), q: q[2].trim(), o: [], a: -1, page, lines: [i] }; raws.push(cur); return; }
    if (cur && !cur.o.length && wordsOf(cur.q).length < 60 && !/[؟?:]$/.test(cur.q)) { cur.q += " " + l; cur.lines.push(i); return; }
    cur = null;
  });
  const found: StudyQ[] = [], needsKey: { q: string; o: string[]; page?: number }[] = [];
  for (const r of raws) {
    if (r.o.length < 3 || wordsOf(r.q).length < 2 || new Set(r.o.map(norm)).size !== r.o.length) continue;
    r.lines.forEach((i) => used.add(i));
    const a = r.a >= 0 ? r.a : keys.get(r.n) ?? -1;
    if (a >= 0 && a < r.o.length) found.push({ q: r.q, o: [r.o[a], ...r.o.filter((_, i) => i !== a)], kind: "bank", page: r.page });
    else needsKey.push({ q: r.q, o: r.o, page: r.page });
  }
  return { found, needsKey, rest: src.filter((_, i) => !used.has(i)).join("\n") };
}

// ───────────── 3. write questions ─────────────
/** how alike two terms look (same language, length, article, ending): wrong options must look as likely as the right one */
function alike(a: string, b: string) {
  if (isArabic(a) !== isArabic(b)) return -9;
  let s = -Math.abs(wordsOf(a).length - wordsOf(b).length) - Math.abs(a.length - b.length) / 14;
  if (/^ال/.test(a) === /^ال/.test(b)) s += 1;
  if (a.slice(-2).toLowerCase() === b.slice(-2).toLowerCase()) s += 1.2;
  if (/^[A-Z]{2,}$/.test(a) === /^[A-Z]{2,}$/.test(b)) s += 0.5;
  if (wordsOf(a).at(-1)!.toLowerCase() === wordsOf(b).at(-1)!.toLowerCase()) s += 1;
  return s;
}
const overlaps = (a: string, b: string) => { const x = norm(a), y = norm(b); return x === y || x.includes(y) || y.includes(x); };
function wrongOnes(answer: string, pool: string[], avoid: string, r: () => number, n = 3): string[] {
  const av = ` ${norm(avoid)} `; const out: string[] = [];
  const ranked = pool.filter((p) => !overlaps(p, answer) && !av.includes(` ${norm(p)} `)).map((p) => ({ p, s: alike(answer, p) + r() * 0.8 })).filter((x) => x.s > -4).sort((a, b) => b.s - a.s);
  for (const { p } of ranked) { if (out.length === n) break; if (!out.some((o) => overlaps(o, p))) out.push(p); }
  return out;
}

const NUM = /(?<![\p{L}\p{N}.,/\-–])(\d{1,3}(?:,\d{3})+|\d+(?:\.\d+)?)(\s?%)?(?![\p{L}\p{N}/]|[.,]\d|\s?[–-]\s?\d)/gu;
function numberChoices(raw: string, pct: string, r: () => number): string[] | null {
  const v = Number(raw.replace(/,/g, "")); if (!isFinite(v) || v === 0) return null;
  const dec = raw.split(".")[1]?.length ?? 0;
  const year = !pct && dec === 0 && v >= 1500 && v <= 2100;
  const cand = year ? [v - 10, v + 10, v - 5, v + 7, v + 20, v - 20] : dec ? [v * 2, v / 2, v * 3, v * 1.5, v * 10] : v <= 12 ? [v + 1, v - 1, v + 2, v - 2, v + 3] : [v * 1.25, v * 0.75, v * 1.5, v * 0.5, v * 2].map((x) => (v >= 20 ? Math.round(x / 5) * 5 : Math.round(x)));
  const f = (x: number) => (raw.includes(",") ? Math.round(x).toLocaleString("en-US") : x.toFixed(dec)) + pct;
  const out = [...new Set(mix(cand, r).filter((x) => x > 0 && !(pct && x > 100)).map(f))].filter((x) => x !== f(v)).slice(0, 3);
  return out.length === 3 ? [f(v), ...out] : null;
}

const goodSentence = (s: string) => { const n = wordsOf(s).length; return n >= 7 && n <= 32 && !VAGUE_START.test(s) && !VAGUE_IN.test(s) && !/[:：]$/.test(s) && !/[?؟]/.test(s) && (/[.!]["”»)]?$/.test(s) || n >= 9); };

function questionsFrom(f: ReturnType<typeof readFacts>, title: string): (StudyQ & { sec: number })[] {
  const out: (StudyQ & { sec: number })[] = [];
  const terms = f.defs.map((d) => d.t);
  const listItems = f.lists.flatMap((l) => l.items);
  const shortItems = listItems.filter((x) => wordsOf(x).length <= 4);
  // names worth asking about; wrong options are always taken from the same file
  const keyTerms = [...new Map([...terms, ...shortItems, ...f.pairs.map((p) => p.ar)].filter(goodTerm).map((t) => [norm(t), t])).values()];
  const push = (q: StudyQ, sec: number) => { if (validQuestion(q)) out.push({ ...q, sec }); };

  for (const d of f.defs) {
    const ar = isArabic(d.d), r = rng(d.t + d.d); const e = `${d.t}: ${d.d}.`;
    let wrong = wrongOnes(d.t, terms, d.d, r);
    if (wrong.length < 3) wrong = wrong.concat(wrongOnes(d.t, keyTerms, d.d, r).filter((x) => !wrong.some((w) => overlaps(w, x)))).slice(0, 3);
    const m: [string, string] | undefined = d.t.length <= 28 && d.d.length <= 74 ? [d.d, cap(d.t)] : undefined;
    if (wrong.length >= 2) push({ kind: "def", q: ar ? `أي مما يلي ينطبق عليه هذا الوصف: «${d.d}»؟` : `Which of the following is best described as: “${d.d}”?`, o: [d.t, ...wrong].map(cap), e, page: d.page, m }, d.sec);
    const others = mix(f.defs.filter((x) => x !== d && isArabic(x.d) === ar && !overlaps(x.d, d.d) && !whole(d.t).test(x.d)), r).sort((a, b) => Math.abs(a.d.length - d.d.length) - Math.abs(b.d.length - d.d.length)).slice(0, 3);
    if (others.length === 3 && wordsOf(d.d).length <= 22) push({ kind: "term", q: ar ? `أي مما يلي هو الوصف الصحيح لـ«${d.t}»؟` : `Which of the following best describes “${d.t}”?`, o: [cap(d.d), ...others.map((x) => cap(x.d))], e, page: d.page }, d.sec);
  }
  for (const l of f.lists) {
    const ar = isArabic(l.label + l.items[0]), r = rng(l.label + l.items.join()); const mine = l.items.map(norm);
    // a wrong option must be absent from the whole section, otherwise it could be a right answer too
    const here = f.sentences.filter((x) => x.sec === l.sec).map((x) => norm(x.s)).join(" | ");
    const foreign = f.lists.filter((x) => x !== l && norm(x.label) !== norm(l.label)).flatMap((x) => x.items).concat(terms).filter((x) => !mine.some((m) => overlaps(m, x)) && isArabic(x) === isArabic(l.items[0]) && norm(x) !== norm(l.label) && !here.includes(norm(x)));
    const e = `${l.label}: ${l.items.join(ar ? "، " : ", ")}.`;
    const pick = mix(l.items, r).slice(0, l.items.length >= 5 ? 2 : 1);
    pick.forEach((it, k) => {
      const w = wrongOnes(it, foreign, l.label, r); if (w.length < 3) return;
      const q = ar ? (k ? `أي واحد من هذه يُعد من «${l.label}»؟` : `أي مما يلي يندرج ضمن «${l.label}»؟`) : k ? `Which one of these is listed under “${l.label}”?` : `Which of the following belongs to “${l.label}”?`;
      push({ kind: "list", q, o: [it, ...w].map(cap), e, page: l.page }, l.sec);
    });
    const odd = wrongOnes(l.items[0], foreign, l.label, r, 1)[0];
    if (odd && l.items.length >= 3) push({ kind: "except", q: ar ? `كل ما يلي من «${l.label}» ما عدا:` : `All of the following belong to “${l.label}” EXCEPT:`, o: [odd, ...mix(l.items, r).slice(0, 3)].map(cap), e, page: l.page }, l.sec);
  }
  for (const p of f.pairs) {
    const w = wrongOnes(p.en, f.pairs.map((x) => x.en), "", rng(p.en)); if (w.length >= 2) push({ kind: "pair", q: `ما المصطلح الإنجليزي لـ«${p.ar}»؟`, o: [p.en, ...w], page: p.page, m: [p.ar, p.en], e: `${p.ar} = ${p.en}` }, p.sec);
  }
  // terms repeated through the lecture can be blanked too, if they are clearly nouns
  const count = new Map<string, number>();
  for (const { s } of f.sentences) for (const w of new Set(s.match(/[\p{L}\u064B-\u0652]{5,}/gu) ?? [])) if (isArabic(w) ? /^ال/.test(w) : /(tion|sis|itis|emia|gen|ase|ism|ity|ment|cyte|ine|ium|logy|ance|ence|ure)$/i.test(w)) count.set(w.toLowerCase(), (count.get(w.toLowerCase()) ?? 0) + 1);
  const common = [...count].filter(([, n]) => n >= 3).map(([w]) => w);
  for (const { s, page, sec } of f.sentences) {
    if (!goodSentence(s)) continue;
    const r = rng(s), ar = isArabic(s), stem = ar ? "أكمل الفراغ: " : "Complete the sentence: ";
    const nums = [...s.matchAll(NUM)];
    if (nums.length === 1) {
      const m = nums[0]; const o = numberChoices(m[1], m[2] ? "%" : "", r);
      if (o) { push({ kind: "number", q: stem + s.slice(0, m.index) + BLANK + s.slice(m.index! + m[0].length), o, e: s, page }, sec); continue; }
    }
    const hit = [...keyTerms].filter((t) => whole(t).test(s)).sort((a, b) => b.length - a.length)[0];
    const useCommon = !hit; const t = hit ?? common.find((w) => whole(w).test(s)); if (!t) continue;
    const at = whole(t).exec(s)!; const said = at[0];
    if ((s.match(new RegExp(whole(t).source, "giu")) ?? []).length !== 1 || wordsOf(s).length - wordsOf(said).length < 6) continue;
    if (f.defs.some((d) => norm(d.t) === norm(t) && norm(s).includes(norm(d.d).slice(0, 30)))) continue; // already asked as a definition
    const w = wrongOnes(said, useCommon ? common : keyTerms, s, r); if (w.length < 3) continue;
    const same = /^[A-Z]/.test(said) ? cap : (x: string) => (/^[A-Z][a-z]/.test(x) ? x.charAt(0).toLowerCase() + x.slice(1) : x);
    push({ kind: "gap", q: stem + s.slice(0, at.index) + BLANK + s.slice(at.index + said.length), o: [same(said), ...w.map(same)], e: s, page }, sec);
  }
  void title;
  const seen = new Set<string>();
  return out.filter((q) => { const k = norm(q.q); return !seen.has(k) && !!seen.add(k); });
}

/** Last gate for every question, whoever wrote it (rules, a question bank, the student or an AI). */
export function validQuestion(q: { q?: unknown; o?: unknown }): boolean {
  if (typeof q?.q !== "string" || !Array.isArray(q.o)) return false;
  const o = q.o.map((x) => (typeof x === "string" ? x.trim() : ""));
  return wordsOf(q.q).length >= 2 && q.q.length <= 600 && o.length >= 2 && o.length <= 6 && o.every((x) => x.length > 0 && x.length <= 240) && new Set(o.map((x) => norm(x) || x)).size === o.length;
}

// ───────────── 4. group into units ─────────────
export function buildStudy(text: string, fileTitle: string): StudyResult {
  const bank = readBank(text);
  const quality = textQuality(text);
  if (!quality.ok && !bank.found.length && !bank.needsKey.length) return { units: [], needsKey: [], words: quality.words, problem: quality.reason };
  const secs = quality.ok ? readSections(parseDoc(bank.rest)) : [];
  const facts = readFacts(secs);
  const qs = questionsFrom(facts, fileTitle);
  type G = { titles: string[]; secs: number[]; qs: StudyQ[] };
  const groups: G[] = []; let cur: G | null = null;
  for (const s of secs) {
    if (SKIP_SECTION.test(s.title)) continue;
    const mine = qs.filter((q) => q.sec === s.i).map(({ sec: _sec, ...q }) => { void _sec; return q; });
    if (cur && (cur.qs.length < MIN_UNIT || !mine.length)) { cur.secs.push(s.i); cur.qs.push(...mine); if (mine.length && s.title) cur.titles.push(s.title); }
    else { cur = { titles: mine.length && s.title ? [s.title] : [], secs: [s.i], qs: mine }; groups.push(cur); }
  }
  const last = groups[groups.length - 1];
  if (groups.length > 1 && last.qs.length < MIN_UNIT) { groups.pop(); const p = groups[groups.length - 1]; p.qs.push(...last.qs); p.secs.push(...last.secs); p.titles.push(...last.titles); }
  // a long section becomes several units
  const parts = groups.filter((g) => g.qs.length).flatMap((g) => {
    if (g.qs.length <= MAX_UNIT + 2) return [g];
    const n = Math.ceil(g.qs.length / 12), size = Math.ceil(g.qs.length / n);
    return Array.from({ length: n }, (_, i) => ({ ...g, titles: g.titles.length ? [`${g.titles[0]} (${i + 1})`] : [], qs: g.qs.slice(i * size, (i + 1) * size) }));
  }).slice(0, MAX_UNITS);
  const units: StudyUnit[] = parts.map((g, i) => {
    const terms = facts.defs.filter((d) => g.secs.includes(d.sec)).map(({ t, d, page }) => ({ t, d, page }));
    const said = facts.sentences.filter((x) => g.secs.includes(x.sec) && goodSentence(x.s)).slice(0, 3).map((x) => x.s);
    const cards = facts.sentences.filter((x) => g.secs.includes(x.sec) && goodSentence(x.s) && x.s.length <= 230).slice(0, 12).map((x) => x.s);
    const pages = g.qs.map((q) => q.page ?? 1);
    const t = [...new Set(g.titles)].filter((x) => !GENERIC.test(strip(x)) && !PLAIN_TITLE.test(strip(x)) && !/^(lecture|chapter|المحاضرة|الفصل)\s*\S*$/i.test(x));
    const names = t.length ? t.slice(-2).join(isArabic(t[0]) ? " و" : " & ") : terms.slice(0, 2).map((x) => x.t).join(isArabic(terms[0]?.t ?? "") ? " و" : " & ");
    return { title: cap(names || `${fileTitle} — الجزء ${i + 1}`).slice(0, 80), summary: said.join(" ") || terms.slice(0, 2).map((x) => `${x.t}: ${x.d}.`).join(" "), mcq: g.qs, terms, cards, pages: [Math.min(...pages), Math.max(...pages)] };
  });
  for (let i = 0; i < bank.found.length; i += 12) {
    const q = bank.found.slice(i, i + 12);
    units.push({ title: bank.found.length > 12 ? `أسئلة الملف (${i / 12 + 1})` : "أسئلة الملف", summary: "أسئلة اختيارات موجودة بالملف نفسه، مع أجوبتها.", mcq: q, terms: [], pages: [q[0].page ?? 1, q[q.length - 1].page ?? 1] });
  }
  const total = units.reduce((a, u) => a + u.mcq.length, 0);
  if (total < 3) return { units: total && bank.found.length ? units : [], needsKey: bank.needsKey, words: quality.words, problem: bank.needsKey.length ? undefined : "قرينا الملف، بس ما بيه تعاريف أو قوائم أو معلومات واضحة نگدر نسوي منها أسئلة نضمنها." };
  return { units, needsKey: bank.needsKey, words: quality.words };
}
