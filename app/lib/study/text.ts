// Cleans the raw text of a lecture and turns it into blocks (headings, bullets, paragraphs) with page numbers.
// Pure functions, no imports: the tests run this file directly with Node.
//
// Stored text format ("doc text"): one block per line · "@@12" starts page 12 · "# …" is a heading.

export type Block = { kind: "h" | "li" | "p"; text: string; page: number };
/** wraps: the line reaches the edge of the text area · inset: it starts away from the margin, like a bullet */
export type RawLine = { text: string; size: number; page: number; wraps?: boolean; inset?: boolean };

export const isArabic = (s: string) => (s.match(/[\u0621-\u064A]/g)?.length ?? 0) > (s.match(/[A-Za-z]/g)?.length ?? 0);
export const wordsOf = (s: string) => s.split(/\s+/).filter(Boolean);

/** Arabic PDFs often store letters as "presentation forms"; bring them back to normal letters. Formulas (x², ½) stay as they are. */
export function normalizeText(s: string) {
  return s
    .replace(/[\uFB00-\uFB06\uFB50-\uFDFF\uFE70-\uFEFC]+/g, (m) => m.normalize("NFKC"))
    .replace(/[\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF\u00AD\u0640]/g, "")
    .replace(/\u06A9/g, "ك").replace(/[\u06CC\u06D2]/g, "ي").replace(/[\u06BE\u06C1\u06D5]/g, "ه").replace(/\s+(?=[\u064B-\u0652])/g, "").replace(/([.،,:])([\u064B-\u0652]+)/g, "$2$1")
    .replace(/[\u00A0\t]+/g, " ").replace(/ {2,}/g, " ").trim();
}

/** Some PDFs give Arabic words back to front ("ةيلخلا"). ة and ى never start a word, so they give it away. */
export function fixReversed(lines: string[]): string[] {
  const all = lines.join(" ");
  const starts = (all.match(/(^|\s)[ةى][\u0621-\u064A]{2,}/g) ?? []).length, ends = (all.match(/[\u0621-\u064A]{2,}[ةى](?=\s|$|[.,،:؛])/g) ?? []).length;
  if (starts < 3 || starts <= ends) return lines;
  return lines.map((l) => (isArabic(l) ? [...l].reverse().join("").replace(/[A-Za-z0-9][A-Za-z0-9.,%/\- ]*[A-Za-z0-9%]/g, (m) => [...m].reverse().join("")) : l));
}

const BULLET = /^\s*(?:[-–—•●○▪■□◦‣⁃➢➤❖✓✔*·§]|o(?=\s))\s*/;
const NUMBERED = /^\s*(?:\(?\d{1,2}[.)\-]|\(?[a-hA-H][.)]|\(?[أبجدهوزحط][.)\-]|[٠-٩]{1,2}[.)\-])\s+/;
const ENDS = /[.!?؟:؛;]["”»)]?$/;
const HEAD_WORD = /^(chapter|lecture|unit|section|part|topic|introduction|summary|definition|types?|causes?|functions?|symptoms|treatment|classification|advantages|disadvantages|الفصل|المحاضرة|الوحدة|المبحث|المطلب|الباب|القسم|مقدمة|تعريف|أنواع|أسباب|وظائف|أهمية|خصائص|مميزات|عيوب|أهداف|أولا|ثانيا|ثالثا|رابعا|خامسا)/i;

/** PDF lines → doc text: drops repeated headers/footers and page numbers, marks headings by font size, rejoins wrapped lines. */
export function linesToDoc(raw: RawLine[]): string {
  const fixed = fixReversed(raw.map((l) => normalizeText(l.text)));
  const lines = raw.map((l, i) => ({ ...l, text: fixed[i] })).filter((l) => l.text && !/^[\d\s٠-٩|/\-–.]+$/.test(l.text) && !/^(page|صفحة)\s*\d+/i.test(l.text));
  const pages = new Set(lines.map((l) => l.page)).size;
  const key = (t: string) => t.replace(/[\d٠-٩]+/g, "").trim();
  const seenOn = new Map<string, Set<number>>();
  lines.forEach((l) => { const k = key(l.text); if (!seenOn.has(k)) seenOn.set(k, new Set()); seenOn.get(k)!.add(l.page); });
  const kept = lines.filter((l) => !(pages >= 4 && seenOn.get(key(l.text))!.size >= Math.max(3, pages * 0.5)));
  // body size = the size most characters are written in
  const chars = new Map<number, number>();
  kept.forEach((l) => { const s = Math.round(l.size * 2) / 2; chars.set(s, (chars.get(s) ?? 0) + l.text.length); });
  const body = [...chars].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 0;
  const lens = kept.map((l) => l.text.length).sort((a, b) => a - b);
  const full = lens[Math.floor(lens.length * 0.85)] ?? 60;

  type L = (typeof kept)[number];
  /** the sentence of `a` goes on in `b` */
  const continues = (a: L, b: L) => !ENDS.test(a.text) && !BULLET.test(b.text) && !NUMBERED.test(b.text) && !/^[^:：]{2,40}[:：]\s/.test(b.text)
    && !(a.inset && b.inset && /^[A-Z][a-z]/.test(b.text)) && (a.wraps ?? a.text.length >= full * 0.62);

  const out: string[] = []; let page = -1; let prev: L | null = null; let prevHead = false;
  for (const l of kept) {
    const turned = l.page !== page;
    if (turned) { page = l.page; out.push(`@@${page}`); }
    const head = body > 0 && l.size >= body * 1.14 && wordsOf(l.text).length <= 14 && !BULLET.test(l.text);
    const at = out.length - (turned ? 2 : 1);
    if (head) {
      if (prev && prevHead && !turned && Math.abs(prev.size - l.size) < 0.6) out[at] += " " + l.text; else out.push("# " + l.text);
    } else if (prev && !prevHead && at >= 0 && continues(prev, l)) {
      out[at] = /[a-z]-$/.test(out[at]) && /^[a-z]/.test(l.text) ? out[at].slice(0, -1) + l.text : out[at] + " " + l.text;
    } else out.push(l.inset && !BULLET.test(l.text) && !NUMBERED.test(l.text) ? "- " + l.text : l.text);
    prev = l; prevHead = head;
  }
  return out.join("\n");
}

/** Reads doc text (or plain pasted text) into blocks. Plain text has no font sizes, so short lines followed by content count as headings. */
export function parseDoc(text: string): Block[] {
  const lines = text.split(/\r?\n/).map((l) => l.trim());
  const marked = lines.some((l) => l.startsWith("# "));
  const out: Block[] = []; let page = 1;
  const rows = lines.filter(Boolean);
  rows.forEach((l, i) => {
    const pg = /^@@(\d+)$/.exec(l); if (pg) { page = Number(pg[1]); return; }
    const t = normalizeText(l); if (!t) return;
    if (t.startsWith("# ")) { out.push({ kind: "h", text: t.slice(2).replace(/[:：]\s*$/, "").trim(), page }); return; }
    if (BULLET.test(t) || NUMBERED.test(t)) {
      const c = t.replace(BULLET, "").replace(NUMBERED, "").trim();
      if (c) out.push({ kind: "li", text: c, page });
      return;
    }
    const n = wordsOf(t).length; const next = rows[i + 1] ?? "";
    const looksHead = n <= 9 && t.length >= 3 && !/[.!?؟،,;؛]$/.test(t) && next && (HEAD_WORD.test(t) || (!marked && wordsOf(next).length >= 6 && !/[:：]\s*\S/.test(t)) || (!marked && /[:：]$/.test(t) && n <= 6));
    if (looksHead) out.push({ kind: "h", text: t.replace(/[:：]\s*$/, "").trim(), page });
    else out.push({ kind: "p", text: t, page });
  });
  return out;
}

export function splitSentences(t: string): string[] {
  return t.replace(/\b(e\.g|i\.e|etc|vs|Dr|Prof|Fig|No|approx|Eq)\./gi, "$1\u0001").split(/(?<=[.!?؟])\s+(?=[^\s\d]|\d+\s)/).map((s) => s.replace(/\u0001/g, ".").trim()).filter(Boolean);
}

/** Can we trust this text? Broken fonts and bad scans give letter soup, and questions built from it are nonsense. */
export function textQuality(text: string): { ok: boolean; words: number; reason?: string } {
  const plain = text.replace(/^@@\d+$/gm, " ").replace(/^# /gm, "");
  const words = wordsOf(plain);
  if (words.length < 40) return { ok: false, words: words.length, reason: "النص قليل (أقل من 40 كلمة)." };
  const letters = plain.match(/[\p{L}\p{N}]/gu)?.length ?? 0, solid = plain.replace(/\s/g, "").length;
  const odd = plain.match(/[\uFFFD\u0000-\u0008\uE000-\uF8FF¤¦§¬¶ÃÂØÙ]/g)?.length ?? 0;
  const lone = words.filter((w) => /^\p{L}$/u.test(w) && !/^[aAIوx]$/.test(w)).length;
  const bad = "النص اللي طلع من الملف مكسّر وما ينقري. جرّب نسخة أوضح أو ملف Word.";
  if (letters / solid < 0.6 || odd / solid > 0.03 || lone / words.length > 0.22) return { ok: false, words: words.length, reason: bad };
  return { ok: true, words: words.length };
}
