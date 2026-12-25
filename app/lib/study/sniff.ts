// What a file really is, from its first bytes. No imports: the tests run this file directly with Node.
export type FileKind = "pdf" | "docx" | "pptx" | "doc" | "ppt" | "image" | "text" | "other";
const ascii = (b: Uint8Array, from = 0, n = 16) => { let s = ""; for (let i = from; i < Math.min(b.length, from + n); i++) s += String.fromCharCode(b[i]); return s; };
/** looks for plain letters inside a file without turning all of it into a string */
function has(b: Uint8Array, word: string) {
  const w = [...word].map((c) => c.charCodeAt(0));
  outer: for (let i = b.indexOf(w[0]); i >= 0 && i <= b.length - w.length; i = b.indexOf(w[0], i + 1)) { for (let j = 1; j < w.length; j++) if (b[i + j] !== w[j]) continue outer; return true; }
  return false;
}

export function sniff(b: Uint8Array, name = ""): FileKind {
  const ext = /\.([a-z0-9]+)$/i.exec(name.trim())?.[1]?.toLowerCase() ?? "";
  if (ascii(b, 0, 1024).includes("%PDF-")) return "pdf"; // some programs write a few bytes before the mark
  if (b[0] === 0x50 && b[1] === 0x4b) return has(b, "word/document") ? "docx" : has(b, "ppt/slides") || has(b, "ppt/presentation") ? "pptx" : "other";
  if (b[0] === 0xd0 && b[1] === 0xcf && b[2] === 0x11 && b[3] === 0xe0) return ext.startsWith("pp") || has(b, "P\0o\0w\0e\0r\0P\0o\0i\0n\0t") ? "ppt" : "doc";
  if ((b[0] === 0xff && b[1] === 0xd8) || ascii(b, 1, 3) === "PNG" || ascii(b, 0, 3) === "GIF" || ascii(b, 0, 2) === "BM" || (ascii(b, 0, 4) === "RIFF" && ascii(b, 8, 4) === "WEBP") || ascii(b, 4, 4) === "ftyp" && /^(hei|hev|mif|msf|avi)/.test(ascii(b, 8, 4))) return "image";
  // text: hardly any control characters (two-byte text is full of zeros, but starts with a mark)
  if ((b[0] === 0xff && b[1] === 0xfe) || (b[0] === 0xfe && b[1] === 0xff)) return "text";
  let odd = 0; const n = Math.min(b.length, 4000); for (let i = 0; i < n; i++) if (b[i] < 9 || (b[i] > 13 && b[i] < 32 && b[i] !== 27)) odd++;
  return n && odd / n < 0.01 ? "text" : "other";
}

/** Text files from Iraqi PCs are often in the old Windows Arabic code, not UTF-8. */
export function decodeText(b: Uint8Array): string {
  const t = (code: string, fatal = false) => new TextDecoder(code, { fatal }).decode(b);
  let s: string;
  if (b[0] === 0xff && b[1] === 0xfe) s = t("utf-16le"); else if (b[0] === 0xfe && b[1] === 0xff) s = t("utf-16be");
  else try { s = t("utf-8", true); } catch { s = t("windows-1256"); }
  if (s.startsWith("{\\rtf")) s = rtf(s);
  return s.replace(/^\uFEFF/, "");
}
function rtf(s: string) {
  const cp = new TextDecoder("windows-1256");
  return s.replace(/\{\\(?:fonttbl|colortbl|stylesheet|info|\*)[^{}]*(?:\{[^{}]*(?:\{[^{}]*\}[^{}]*)*\}[^{}]*)*\}/g, "")
    .replace(/\\u(-?\d+)\s?(?:\\'[0-9a-f]{2}|\?)?/gi, (_, n) => String.fromCharCode((Number(n) + 65536) % 65536))
    .replace(/\\'([0-9a-f]{2})/gi, (_, h) => cp.decode(new Uint8Array([parseInt(h, 16)])))
    .replace(/\\(par|line)\b\s?/g, "\n").replace(/\\tab\b\s?/g, " ").replace(/\\[a-z]+-?\d*\s?/gi, "").replace(/[{}]/g, "");
}

const GOODCH = (c: number) => (c >= 0x20 && c < 0x7f) || (c >= 0x600 && c < 0x700) || c === 0xa0 || (c >= 0x2010 && c <= 0x2026) || (c >= 0xc0 && c < 0x180);
const tidy = (s: string) => s.replace(/[\r\v\u0007]/g, "\n").replace(/[\u0000-\u0008\u000e-\u001f]/g, "").replace(/\n{2,}/g, "\n").trim();
/** .ppt: slide text sits in records 0x0FA0 (two bytes a letter) and 0x0FA8 (one byte a letter) */
export function oldPptText(b: Uint8Array): string {
  const out: string[] = [], seen = new Set<string>(); const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  for (let i = 2; i + 6 < b.length; i++) {
    if (b[i + 1] !== 0x0f || (b[i] !== 0xa0 && b[i] !== 0xa8) || b[i - 2] !== 0 || b[i - 1] !== 0) continue;
    const len = v.getUint32(i + 2, true); if (len < 2 || len > 20000 || i + 6 + len > b.length) continue;
    const t = tidy(new TextDecoder(b[i] === 0xa0 ? "utf-16le" : "windows-1256").decode(b.subarray(i + 6, i + 6 + len)));
    if (t.length > 1 && !/^Click to edit|انقر لتحرير/.test(t) && !seen.has(t)) { seen.add(t); out.push(t); }
    i += 5 + len;
  }
  return out.join("\n");
}
/** .doc: long runs of readable letters, in either of the two ways old Word stores them */
export function oldDocText(b: Uint8Array): string {
  const wide: string[] = [], thin: string[] = [];
  for (const start of [0, 1]) { let run: number[] = []; for (let i = start; i + 1 < b.length; i += 2) { const c = b[i] | (b[i + 1] << 8); if (GOODCH(c) || c === 13 || c === 11 || c === 7 || c === 9) run.push(c); else { if (run.length > 40) wide.push(String.fromCharCode(...run.slice(0, 60000))); run = []; } } if (run.length > 40) wide.push(String.fromCharCode(...run.slice(0, 60000))); }
  let from = -1; for (let i = 0; i <= b.length; i++) { const c = b[i], good = i < b.length && ((c >= 0x20 && c !== 0x7f) || c === 13 || c === 11 || c === 7 || c === 9); if (good) { if (from < 0) from = i; } else { if (from >= 0 && i - from > 120) thin.push(new TextDecoder("windows-1256").decode(b.subarray(from, i))); from = -1; } }
  const clean = (l: string[]) => tidy(l.join("\n")); const a = clean(wide), t = clean(thin);
  return a.length >= t.length * 0.5 ? a : t;
}
