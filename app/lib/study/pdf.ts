// PDF page → lines of text in reading order. Kept apart from extract.ts so the tests can run it in Node.
// Many PDFs store Arabic as loose glyphs in drawing order (left to right). Gluing them as they come gives
// "المحاضرا ةلثانية", so every line is rebuilt from where its pieces sit on the page.
import { isArabic, type RawLine } from "./text.ts";

type Item = { str?: string; dir?: string; transform?: number[]; width?: number; height?: number };
type Piece = { s: string; x0: number; x1: number; h: number };
type Side = "a" | "l" | "n";
const side = (s: string): Side => (/[\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFC]/.test(s) ? "a" : /[\p{L}\p{N}]/u.test(s) ? "l" : "n");

/** Pieces of one line → text: read from the main side, and turn the runs written the other way (English or numbers inside Arabic). */
function readLine(ps: Piece[]): string {
  const plain = ps.map((p) => p.s.normalize("NFKC")).join("");
  const rtl = isArabic(plain) || (!/[A-Za-z]/.test(plain) && ps.some((p) => side(p.s) === "a"));
  const row = ps.slice().sort((a, b) => (rtl ? b.x1 - a.x1 || b.x0 - a.x0 : a.x0 - b.x0 || a.x1 - b.x1));
  const main: Side = rtl ? "a" : "l", other: Side = rtl ? "l" : "a";
  const out: Piece[] = [];
  for (let i = 0; i < row.length;) {
    if (side(row[i].s) !== other) { out.push(row[i++]); continue; }
    let end = i; // last piece of the run; spaces and signs inside it belong to it
    for (let j = i + 1; j < row.length && side(row[j].s) !== main; j++) if (side(row[j].s) === other) end = j;
    out.push(...row.slice(i, end + 1).reverse()); i = end + 1;
  }
  let text = ""; let q: Piece | null = null, spaced = false;
  for (const p of out) {
    if (/^\p{M}+$/u.test(p.s)) { text = text.trimEnd() + p.s; continue; } // a vowel mark sits on the letter before it
    if (!p.s.trim()) { spaced = true; continue; } // some "spaces" sit inside a word: believe them only if there is a gap on the page
    if (q && !/\s$/.test(text) && !/^\s/.test(p.s)) {
      const gap = Math.max(p.x0 - q.x1, q.x0 - p.x1);
      if (gap > p.h * (spaced ? 0.09 : 0.19)) text += " ";
    }
    text += p.s; q = p; spaced = false;
  }
  return text;
}

export function pageLines(items: Item[], page: number): RawLine[] {
  type L = RawLine & { x0: number; x1: number; rtl: boolean };
  const out: L[] = []; let ps: Piece[] = [], y: number | null = null, h = 0;
  const flush = () => {
    const text = readLine(ps);
    if (text.trim()) { const solid = ps.filter((p) => p.s.trim()); out.push({ text, size: h, page, x0: Math.min(...solid.map((p) => p.x0)), x1: Math.max(...solid.map((p) => p.x1)), rtl: isArabic(text.normalize("NFKC")) }); }
    ps = []; y = null; h = 0;
  };
  for (const it of items) {
    if (!it.str || !it.transform) continue;
    const ih = it.height || Math.hypot(it.transform[2], it.transform[3]), x = it.transform[4], iy = it.transform[5], w = it.width ?? 0;
    const solid = !!it.str.trim();
    if (solid && y !== null) {
      const far = Math.min(...ps.map((p) => Math.max(x - p.x1, p.x0 - (x + w))));  // another column on the same height
      if (Math.abs(iy - y) > Math.max(3, Math.max(h, ih) * 0.55) || far > Math.max(h, ih) * 4) flush();
    }
    if (!solid && y === null) continue;
    ps.push({ s: it.str, x0: x, x1: x + w, h: ih });
    if (solid) { h = Math.max(h, ih); y ??= iy; }
  }
  flush();
  // does a line run to the end of the text area (so the next one continues it)? is it set in from the margin (a bullet)?
  const x0 = Math.min(...out.map((l) => l.x0)), x1 = Math.max(...out.map((l) => l.x1)), width = x1 - x0;
  return out.map((l) => ({ text: l.text, size: l.size, page: l.page,
    wraps: l.rtl ? l.x0 - x0 < width * 0.13 : x1 - l.x1 < width * 0.13,
    inset: (l.rtl ? x1 - l.x1 : l.x0 - x0) > 14 && (l.rtl ? x1 - l.x1 : l.x0 - x0) < width * 0.3 }));
}
