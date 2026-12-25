"use client";
// Reads the text of a student's file in the browser (no server needed) and returns it as "doc text" (see lib/study/text.ts):
//   .txt/.md → as is · .pdf → pdf.js, OCR when the page is a picture or its font is broken · .docx → mammoth
//   .pptx → slide XML · images → Tesseract OCR (Arabic + English)
// All libraries are loaded on demand so they don't slow down the rest of the app.
import { linesToDoc, textQuality, wordsOf, type RawLine } from "./study/text.ts";
import { pageLines } from "./study/pdf.ts";
import { decodeText, oldDocText, oldPptText, sniff } from "./study/sniff.ts";

export type ExtractProgress = (msg: string, pct?: number) => void;
export type Extracted = { text: string; pages: number; note?: string };
/** A reason the student can act on. `why` is the short code counted in the owner's dashboard. */
export class FileProblem extends Error { why: string; constructor(why: string, msg: string) { super(msg); this.why = why; } }
const MAX_OCR_PAGES = 40;

/** Phones stop a page that asks for too much memory, so pictures are kept small there. */
const maxPixels = () => (/Android|iPhone|iPad|Mobile/i.test(navigator.userAgent) || navigator.maxTouchPoints > 1 ? 3_200_000 : 7_000_000);
const again = async <T,>(f: () => Promise<T>, times = 3): Promise<T> => { for (let i = 1; ; i++) try { return await f(); } catch (e) { if (i >= times) throw e; await new Promise((r) => setTimeout(r, 900 * i)); } };

/** Reads pictures of text. One bad page is skipped; it never stops the others. */
async function ocr(pages: number[], picture: (page: number) => Promise<HTMLCanvasElement | Blob>, onProgress?: ExtractProgress): Promise<Map<number, string>> {
  const out = new Map<number, string>(); let at = 0;
  const say = (part: number) => onProgress?.(pages.length > 1 ? `نقرأ الصورة ${Math.min(at + 1, pages.length)} من ${pages.length}` : "نقرأ النص من الصورة", Math.round(((at + part) / pages.length) * 100));
  const worker = await again(async () => (await import("tesseract.js")).createWorker(["ara", "eng"], 1, { logger: (m: { status: string; progress: number }) => { if (m.status === "recognizing text") say(m.progress); } }))
    .catch(() => { throw new FileProblem("ocr_offline", "الملف صور، ونحتاج نت ثابت حتى نقرأه. تأكد من النت واضغط «حاول مرة ثانية»."); });
  try {
    for (; at < pages.length; at++) {
      try {
        const pic = await picture(pages[at]);
        out.set(pages[at], (await worker.recognize(pic as never)).data.text);
        if (pic instanceof HTMLCanvasElement) { pic.width = 0; pic.height = 0; } // gives the memory back at once (Safari keeps it otherwise)
      } catch (e) { console.warn("page skipped", pages[at], e); }
    }
  } finally { await worker.terminate().catch(() => {}); }
  return out;
}

/** Any photo the phone can show, turned the right way and made small enough to read. */
async function pictureOf(file: Blob): Promise<HTMLCanvasElement> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((ok, bad) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => bad(new Error("picture")); i.src = url; });
    const k = Math.min(1, Math.sqrt(maxPixels() / Math.max(1, img.naturalWidth * img.naturalHeight)));
    const c = document.createElement("canvas"); c.width = Math.max(1, Math.round(img.naturalWidth * k)); c.height = Math.max(1, Math.round(img.naturalHeight * k));
    const g = c.getContext("2d")!; g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
    return c;
  } finally { URL.revokeObjectURL(url); }
}

/** Opens a PDF, asking for its password when it has one. Also used to show the pages under the student's notes. */
export async function openPdf(file: Blob) {
  const pdfjs = await again(() => import("pdfjs-dist/legacy/build/pdf.mjs"));
  pdfjs.GlobalWorkerOptions.workerSrc = "/pdf/worker.mjs";
  const task = pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()), cMapUrl: "/pdf/cmaps/", cMapPacked: true, standardFontDataUrl: "/pdf/standard_fonts/", wasmUrl: "/pdf/wasm/", stopAtErrors: false });
  const locked = new FileProblem("password", "الملف محمي بكلمة سر. ارفعه مرة ثانية واكتب كلمة سر الملف لمن نسألك، أو احفظه بدونها.");
  let refused: (e: Error) => void = () => {}; const noPassword = new Promise<never>((_, bad) => { refused = bad; }); noPassword.catch(() => {});
  task.onPassword = (give: (p: string) => void, reason: number) => { const p = window.prompt(reason === 2 ? "كلمة السر غلط. اكتبها مرة ثانية:" : "الملف محمي. اكتب كلمة سر الملف (تبقى على جهازك):"); if (p) give(p); else refused(locked); };
  const doc = await Promise.race([task.promise, noPassword]).catch((e: Error) => { throw e instanceof FileProblem ? e : e.name === "PasswordException" ? locked : new FileProblem("broken_pdf", "ملف الـ PDF ناقص أو تالف. نزّله مرة ثانية من المصدر وارفعه."); });
  return { doc, task };
}

async function readPdf(file: Blob, onProgress?: ExtractProgress): Promise<Extracted> {
  const { doc, task } = await openPdf(file);
  try {
    const lines: RawLine[] = [], size = new Map<number, number>();
    for (let i = 1; i <= doc.numPages; i++) {
      onProgress?.(`نقرأ الصفحة ${i} من ${doc.numPages}`, Math.round((i / doc.numPages) * 100));
      try {
        const page = await doc.getPage(i); const got = pageLines((await page.getTextContent()).items as never[], i);
        size.set(i, got.reduce((a, l) => a + l.text.replace(/\s/g, "").length, 0)); lines.push(...got); page.cleanup();
      } catch (e) { size.set(i, 0); console.warn("page skipped", i, e); }
    }
    const text = linesToDoc(lines), good = textQuality(text).ok;
    const empty = [...size].filter(([, n]) => n < 30).map(([i]) => i);
    // letters that make no sense: read every page as a picture. Only some pages are pictures: read those and keep the rest.
    const asPictures = !good ? [...size.keys()] : empty.length >= Math.max(3, doc.numPages * 0.25) ? empty : [];
    if (!asPictures.length) return { text, pages: doc.numPages };
    const todo = asPictures.slice(0, MAX_OCR_PAGES);
    const seen = await ocr(todo, async (i) => {
      const page = await doc.getPage(i), one = page.getViewport({ scale: 1 });
      const vp = page.getViewport({ scale: Math.min(2.4, Math.sqrt(maxPixels() / (one.width * one.height))) });
      const canvas = document.createElement("canvas"); canvas.width = Math.floor(vp.width); canvas.height = Math.floor(vp.height);
      await page.render({ canvasContext: canvas.getContext("2d")!, viewport: vp, canvas } as never).promise; page.cleanup();
      return canvas;
    }, onProgress).catch((e) => { if (good) return new Map<number, string>(); throw e; }); // the written pages are enough on their own
    const read = [...seen.values()].join(" ");
    if (!good && wordsOf(read).length < wordsOf(text).length * 0.5) return { text, pages: doc.numPages };
    const note = asPictures.length > todo.length ? `قرينا أول ${todo.length} صفحة مصوّرة من ${asPictures.length}` : "بيه صفحات مصوّرة: ممكن بعض الكلمات تطلع غلط";
    if (!good) return { text: [...seen].map(([i, t]) => `@@${i}\n${t}`).join("\n"), pages: doc.numPages, note };
    const by = new Map<number, string[]>(); let at = 1;
    for (const l of text.split("\n")) { const m = /^@@(\d+)$/.exec(l); if (m) { at = Number(m[1]); continue; } by.set(at, [...(by.get(at) ?? []), l]); }
    seen.forEach((t, i) => by.set(i, [...(by.get(i) ?? []), t]));
    return { text: [...by].sort((a, b) => a[0] - b[0]).map(([i, l]) => `@@${i}\n${l.join("\n")}`).join("\n"), pages: doc.numPages, note: seen.size ? note : undefined };
  } finally { void task.destroy(); }
}

const unzip = async (file: Blob) => (await again(() => import("jszip"))).default.loadAsync(await file.arrayBuffer()).catch(() => { throw new FileProblem("broken_office", "الملف ناقص أو تالف. افتحه بجهازك، احفظه من جديد، وارفعه."); });
/** A document made of pictures only: read the pictures. */
async function officePictures(file: Blob, folder: string, onProgress?: ExtractProgress): Promise<Extracted | null> {
  const zip = await unzip(file);
  const pics = Object.keys(zip.files).filter((n) => n.startsWith(folder) && /\.(png|jpe?g|webp|bmp)$/i.test(n)).sort((a, b) => (parseInt(a.replace(/\D+/g, ""), 10) || 0) - (parseInt(b.replace(/\D+/g, ""), 10) || 0)).slice(0, MAX_OCR_PAGES);
  if (!pics.length) return null;
  const seen = await ocr(pics.map((_, i) => i + 1), async (i) => pictureOf(await zip.files[pics[i - 1]].async("blob")), onProgress);
  return { text: [...seen].map(([i, t]) => `@@${i}\n${t}`).join("\n"), pages: pics.length, note: "ملف مصوّر: ممكن بعض الكلمات تطلع غلط" };
}
/** The words of a Word file without its layout, for files the layout reader gives up on. */
async function plainDocx(file: Blob): Promise<string> {
  const xml = await (await unzip(file)).file("word/document.xml")?.async("string"); if (!xml) return "";
  return [...new DOMParser().parseFromString(xml, "application/xml").getElementsByTagName("w:p")].map((p) => [...p.getElementsByTagName("w:t")].map((t) => t.textContent ?? "").join("")).join("\n");
}

/** Word → doc text. Numbered lists get their numbers and letters back, so question banks can be recognised. */
async function readDocx(file: Blob): Promise<Extracted> {
  const mammoth = await again(() => import("mammoth"));
  const { value } = await mammoth.convertToHtml({ arrayBuffer: await file.arrayBuffer() }, { convertImage: mammoth.images.imgElement(async () => ({ src: "" })) });
  const body = new DOMParser().parseFromString(value, "text/html").body;
  const out: string[] = []; const flat = (n: Node) => (n.textContent ?? "").replace(/\s+/g, " ").trim();
  const allBold = (el: Element) => { const t = flat(el); return !!t && [...el.querySelectorAll("strong")].map(flat).join("").replace(/\s/g, "") === t.replace(/\s/g, ""); };
  const list = (el: Element, depth: number) => {
    const items = [...el.children].filter((c) => c.tagName === "LI"); const bold = items.filter(allBold);
    items.forEach((li, i) => {
      const own = [...li.childNodes].filter((c) => !/^(OL|UL)$/.test((c as Element).tagName ?? "")).map(flat).join(" ").trim();
      const mark = el.tagName === "UL" ? "- " : depth ? `${"ABCDEFGH"[i] ?? "-"}. ` : `${i + 1}. `;
      if (own) out.push(mark + own + (depth && bold.length === 1 && bold[0] === li ? " *" : ""));
      [...li.children].filter((c) => /^(OL|UL)$/.test(c.tagName)).forEach((c) => list(c, depth + 1));
    });
  };
  for (const el of [...body.children]) {
    const t = flat(el); if (!t && el.tagName !== "TABLE") continue;
    if (/^H[1-6]$/.test(el.tagName)) out.push("# " + t);
    else if (/^(OL|UL)$/.test(el.tagName)) list(el, 0);
    else if (el.tagName === "TABLE") for (const tr of el.querySelectorAll("tr")) { const c = [...tr.children].map(flat).filter(Boolean); if (c.length) out.push(c.length === 2 ? `- ${c[0].replace(/[:：]$/, "")}: ${c[1]}` : c.join(" | ")); }
    else if (allBold(el) && wordsOf(t).length <= 10 && !/[.؟?]$/.test(t)) out.push("# " + t);
    else if (el.querySelector("br")) el.innerHTML.split(/<br\s*\/?>/i).forEach((h) => { const d = document.createElement("i"); d.innerHTML = h; if (flat(d)) out.push(flat(d)); });
    else out.push(t);
  }
  return { text: out.join("\n"), pages: 1 };
}

/** PowerPoint → doc text: slide titles become headings, body lines become bullets. */
async function readPptx(file: Blob, onProgress?: ExtractProgress): Promise<Extracted> {
  const zip = await unzip(file);
  const slides = Object.keys(zip.files).filter((n) => /^ppt\/slides\/slide\d+\.xml$/.test(n)).sort((a, b) => Number(/\d+/.exec(a.slice(10))![0]) - Number(/\d+/.exec(b.slice(10))![0]));
  const out: string[] = []; let lastTitle = "";
  for (let i = 0; i < slides.length; i++) {
    onProgress?.(`نقرأ الشريحة ${i + 1} من ${slides.length}`, Math.round(((i + 1) / slides.length) * 100));
    const xml = new DOMParser().parseFromString(await zip.files[slides[i]].async("string").catch(() => "<x/>"), "application/xml");
    out.push(`@@${i + 1}`);
    const shapes = [...xml.getElementsByTagName("p:sp")].map((sp) => {
      const type = sp.getElementsByTagName("p:ph")[0]?.getAttribute("type") ?? "";
      const lines = [...sp.getElementsByTagName("a:p")].map((p) => [...p.getElementsByTagName("a:t")].map((t) => t.textContent ?? "").join("").replace(/\s+/g, " ").trim()).filter(Boolean);
      return { title: /title/i.test(type), skip: /^(sldNum|ftr|dt)$/.test(type), lines };
    }).filter((s) => !s.skip && s.lines.length);
    const title = shapes.find((s) => s.title)?.lines.join(" ") ?? "";
    if (title && title !== lastTitle) { out.push("# " + title); lastTitle = title; }
    for (const s of shapes) if (!s.title) out.push(...s.lines.map((l) => (/^\s*[(]?([\d٠-٩]{1,3}|[A-Ea-eأبجد])[.)\-]/.test(l) ? l : s.lines.length > 1 ? "- " + l : l)));
    for (const tr of xml.getElementsByTagName("a:tr")) { const c = [...tr.getElementsByTagName("a:tc")].map((x) => [...x.getElementsByTagName("a:t")].map((t) => t.textContent ?? "").join("").trim()).filter(Boolean); if (c.length) out.push(c.length === 2 ? `- ${c[0]}: ${c[1]}` : c.join(" | ")); }
  }
  return { text: out.join("\n"), pages: slides.length };
}

export const ACCEPT = ".pdf,.doc,.docx,.ppt,.pptx,.txt,.md,.rtf,image/*,application/pdf,text/plain,application/msword,application/vnd.ms-powerpoint,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.openxmlformats-officedocument.presentationml.presentation";
const OLD = "صيغة قديمة: قرينا النص فقط. إذا شفت كلمات غلط، احفظه PDF وارفعه";

/** Reads any lecture file. What the file really is comes from its first bytes: phones often lose or change the name. */
export async function extractText(file: File, onProgress?: ExtractProgress): Promise<Extracted> {
  if (!file.size) throw new FileProblem("empty", "الملف فارغ (0 بايت). إذا هو بـ Drive أو iCloud، نزّله على جهازك أول.");
  const bytes = await again(async () => new Uint8Array(await file.arrayBuffer()), 2).catch(() => { throw new FileProblem("unreadable", "الجهاز ما خلانا نفتح الملف. إذا هو بـ Drive أو iCloud، نزّله على جهازك أول وارفعه."); });
  const kind = sniff(bytes, file.name); const safe = new Blob([bytes], { type: file.type });
  const enough = (r: Extracted) => wordsOf(r.text.replace(/^@@\d+$/gm, "").replace(/^# /gm, "")).length >= 40;
  if (kind === "pdf") return readPdf(safe, onProgress);
  if (kind === "docx") {
    const r = await readDocx(safe).catch(async () => ({ text: await plainDocx(safe), pages: 1 }));
    return enough(r) ? r : (await officePictures(safe, "word/media/", onProgress).catch(() => null)) ?? r;
  }
  if (kind === "pptx") { const r = await readPptx(safe, onProgress); return enough(r) ? r : (await officePictures(safe, "ppt/media/", onProgress).catch(() => null)) ?? r; }
  if (kind === "ppt" || kind === "doc") {
    const text = kind === "ppt" ? oldPptText(bytes) : oldDocText(bytes);
    if (textQuality(text).ok) return { text, pages: 1, note: OLD };
    throw new FileProblem("old_office", "هذا الملف بصيغة Office قديمة وما كدرنا نقرأه. افتحه واختر «حفظ باسم» PDF، وارفعه.");
  }
  if (kind === "image") {
    const pic = await pictureOf(safe).catch(() => { throw new FileProblem("picture", "صيغة هاي الصورة ما تنفتح بالمتصفح (غالبًا HEIC من الآيفون). خذ لها لقطة شاشة وارفع اللقطة."); });
    return { text: (await ocr([1], async () => pic, onProgress)).get(1) ?? "", pages: 1, note: "صورة: ممكن بعض الكلمات تطلع غلط" };
  }
  if (kind === "text") return { text: decodeText(bytes), pages: 1 };
  throw new FileProblem("type", "هذا النوع من الملفات ما بيه نص نقرأه. ارفع PDF أو Word أو PowerPoint أو صورة واضحة.");
}
