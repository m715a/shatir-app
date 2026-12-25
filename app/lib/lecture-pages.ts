"use client";
// A lecture as pages the student can write on: the real pages of a PDF or a photo, or clean sheets made from the text of Word and PowerPoint files.
import { extractText, openPdf } from "./extract";
import { isRtl, wrapText } from "./ink.ts";
import { sniff } from "./study/sniff.ts";
import { parseDoc, type Block } from "./study/text.ts";
import { getFile, getText, putFile, putText } from "./textstore";

export const PAGE_W = 800;
export type Pages = { sizes: [number, number][]; draw: (i: number, scale: number) => Promise<HTMLCanvasElement>; close: () => void };
const blank = (w: number, h: number, scale: number) => {
  const c = document.createElement("canvas"); c.width = Math.max(1, Math.round(w * scale)); c.height = Math.max(1, Math.round(h * scale));
  const g = c.getContext("2d")!; g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); return { c, g };
};
const kindOf = async (f: Blob, name: string) => sniff(new Uint8Array(await f.arrayBuffer()), name);

async function pdfPages(file: Blob, known?: [number, number][]): Promise<Pages> {
  const { doc, task } = await openPdf(file); const sizes: [number, number][] = [];
  if (known?.length === doc.numPages) sizes.push(...known);
  else for (let i = 1; i <= doc.numPages; i++) { const v = (await doc.getPage(i)).getViewport({ scale: 1 }); sizes.push([PAGE_W, Math.round((PAGE_W * v.height) / v.width)]); }
  return {
    sizes, close: () => void task.destroy(),
    draw: async (i, scale) => {
      const page = await doc.getPage(i + 1), one = page.getViewport({ scale: 1 }), { c, g } = blank(...sizes[i], scale);
      await page.render({ canvasContext: g, viewport: page.getViewport({ scale: c.width / one.width }), canvas: c } as never).promise; page.cleanup();
      return c;
    },
  };
}
async function photoPage(file: Blob): Promise<Pages> {
  const url = URL.createObjectURL(file); const img = new Image();
  await new Promise<void>((ok, bad) => { img.onload = () => ok(); img.onerror = () => bad(new Error("picture")); img.src = url; });
  const size: [number, number] = [PAGE_W, Math.round((PAGE_W * img.naturalHeight) / img.naturalWidth)];
  return { sizes: [size], close: () => URL.revokeObjectURL(url), draw: async (_i, scale) => { const { c, g } = blank(...size, scale); g.drawImage(img, 0, 0, c.width, c.height); return c; } };
}

const M = 64, STYLE = { h: { size: 27, weight: 800, color: "#1f3fb5", gap: 20 }, li: { size: 20, weight: 500, color: "#333a58", gap: 8 }, p: { size: 20, weight: 500, color: "#333a58", gap: 14 } } as const;
type Line = { t: string; y: number; k: Block["kind"]; dot: boolean; rtl: boolean };
/** Lays the text of one page out. The canvas is the only judge of the line breaks, so screen, print and ink always agree. */
function layout(blocks: Block[], font: string): { lines: Line[]; h: number } {
  const g = document.createElement("canvas").getContext("2d")!; let y = M; const lines: Line[] = [];
  for (const b of blocks) {
    const st = STYLE[b.kind]; g.font = `${st.weight} ${st.size}px ${font}`; const rtl = isRtl(b.text);
    wrapText(b.text, PAGE_W - M * 2 - (b.kind === "li" ? 26 : 0), (s) => g.measureText(s).width).forEach((t, i) => { lines.push({ t, y: y + st.size * 0.85, k: b.kind, dot: b.kind === "li" && !i, rtl }); y += st.size * 1.7; });
    y += st.gap;
  }
  return { lines, h: Math.max(1131, Math.round(y + M)) };
}
async function textPages(text: string): Promise<Pages> {
  const by = new Map<number, Block[]>(); for (const b of parseDoc(text)) by.set(b.page, [...(by.get(b.page) ?? []), b]);
  const font = getComputedStyle(document.body).fontFamily; await document.fonts.load(`800 20px ${font}`, "ش").catch(() => {}); await document.fonts.load(`500 20px ${font}`, "ش").catch(() => {});
  const sheets = [...by.values()].map((b) => layout(b, font));
  return {
    sizes: sheets.map((s) => [PAGE_W, s.h]), close: () => {},
    draw: async (i, scale) => {
      const { c, g } = blank(PAGE_W, sheets[i].h, scale); g.scale(scale, scale); g.textBaseline = "middle";
      for (const l of sheets[i].lines) {
        const st = STYLE[l.k], inset = l.k === "li" ? 26 : 0; g.font = `${st.weight} ${st.size}px ${font}`; g.fillStyle = st.color; g.direction = l.rtl ? "rtl" : "ltr"; g.textAlign = l.rtl ? "right" : "left";
        g.fillText(l.t, l.rtl ? PAGE_W - M - inset : M + inset, l.y);
        if (l.dot) { g.fillStyle = "#f5b324"; g.beginPath(); g.arc(l.rtl ? PAGE_W - M - 8 : M + 8, l.y, 4.5, 0, 7); g.fill(); }
      }
      return c;
    },
  };
}

/** null: this device has neither the file nor its text. */
export async function openPages(id: string, name: string, known: [number, number][] | undefined, fetchCopy: () => Promise<File | null>): Promise<Pages | null> {
  let file = await getFile(id);
  if (!file && (/\.(pdf|png|jpe?g|webp|heic)$/i.test(name) || !(await getText(id)))) { file = await fetchCopy().catch(() => null); if (file) await putFile(id, file); }
  if (file) { const kind = await kindOf(file, name); if (kind === "pdf") return pdfPages(file, known); if (kind === "image") return photoPage(file); }
  let text = await getText(id);
  if (!text && file) { text = (await extractText(file)).text; await putText(id, text); }
  const pages = text ? await textPages(text) : null;
  return pages?.sizes.length ? pages : null;
}
