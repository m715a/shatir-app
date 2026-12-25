// Geometry and drawing of handwritten notes. No imports, so the tests run this file directly with Node.
// The paper has no edges: every item keeps plain world coordinates, and the screen is a window (x, y, zoom) that can go anywhere.
export type Stroke = { id: string; n: number; t: "s"; k: "pen" | "hl"; c: string; w: number; p: number[]; pr?: number[] }; // p: x,y,x,y… · pr: pen pressure per point
export type Box = { id: string; n: number; t: "t" | "k"; x: number; y: number; w: number; s: number; c: string; text: string }; // t: plain text · k: sticky note · s: letter size
export type Item = Stroke | Box;
export type Rect = { x0: number; y0: number; x1: number; y1: number };
export type View = { x: number; y: number; z: number };

/** Ink colours by role: [on white paper, on dark paper]. */
export const INK: Record<string, [string, string]> = {
  ink: ["#141b3c", "#eceef2"], blue: ["#1f3fb5", "#8ea6ff"], teal: ["#0f7f8c", "#5fc6d1"], red: ["#cf4632", "#ff8b78"], green: ["#3b8f1c", "#8fd672"], gold: ["#c78309", "#f0c061"],
};
/** Highlighters and sticky notes. */
export const MARK: Record<string, string> = { yellow: "#ffe27a", mint: "#b5ecc0", sky: "#b4e1ff", rose: "#ffc9d6" };
export const colorOf = (c: string, dark: boolean) => MARK[c] ?? INK[c]?.[dark ? 1 : 0] ?? INK.ink[dark ? 1 : 0];

export const hits = (a: Rect, b: Rect) => a.x0 <= b.x1 && b.x0 <= a.x1 && a.y0 <= b.y1 && b.y0 <= a.y1;
export const union = (a: Rect | null, b: Rect): Rect => (a ? { x0: Math.min(a.x0, b.x0), y0: Math.min(a.y0, b.y0), x1: Math.max(a.x1, b.x1), y1: Math.max(a.y1, b.y1) } : b);

const boxes = new WeakMap<Stroke, Rect>();
export function strokeRect(s: Stroke): Rect {
  let r = boxes.get(s);
  if (!r) {
    r = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
    for (let i = 0; i < s.p.length; i += 2) { r.x0 = Math.min(r.x0, s.p[i]); r.x1 = Math.max(r.x1, s.p[i]); r.y0 = Math.min(r.y0, s.p[i + 1]); r.y1 = Math.max(r.y1, s.p[i + 1]); }
    const m = s.w; r = { x0: r.x0 - m, y0: r.y0 - m, x1: r.x1 + m, y1: r.y1 + m };
    boxes.set(s, r);
  }
  return r;
}

/** Is the point within `r` of the line? */
export function nearStroke(s: Stroke, x: number, y: number, r: number): boolean {
  const b = strokeRect(s); if (x < b.x0 - r || x > b.x1 + r || y < b.y0 - r || y > b.y1 + r) return false;
  const reach = (r + s.w / 2) ** 2, p = s.p;
  if (p.length === 2) return (p[0] - x) ** 2 + (p[1] - y) ** 2 <= reach;
  for (let i = 0; i + 3 < p.length; i += 2) {
    const dx = p[i + 2] - p[i], dy = p[i + 3] - p[i + 1], len = dx * dx + dy * dy;
    const t = len ? Math.max(0, Math.min(1, ((x - p[i]) * dx + (y - p[i + 1]) * dy) / len)) : 0;
    if ((p[i] + t * dx - x) ** 2 + (p[i + 1] + t * dy - y) ** 2 <= reach) return true;
  }
  return false;
}

/** Drops points closer than `min` to the one before: smaller to keep, same line to look at. The last point always stays. */
export function thin(p: number[], pr: number[] | undefined, min: number): { p: number[]; pr?: number[] } {
  const q: number[] = [], qr: number[] = []; const r2 = (v: number) => Math.round(v * 100) / 100;
  for (let i = 0; i < p.length; i += 2) {
    const l = q.length;
    if (l && i < p.length - 2 && (p[i] - q[l - 2]) ** 2 + (p[i + 1] - q[l - 1]) ** 2 < min * min) continue;
    q.push(r2(p[i]), r2(p[i + 1])); if (pr) qr.push(r2(pr[i / 2]));
  }
  return pr ? { p: q, pr: qr } : { p: q };
}

export function moved(it: Item, dx: number, dy: number): Item {
  return it.t === "s" ? { ...it, p: it.p.map((v, i) => v + (i % 2 ? dy : dx)) } : { ...it, x: it.x + dx, y: it.y + dy };
}

export const zoomAt = (v: View, sx: number, sy: number, z: number): View => { const k = Math.max(0.08, Math.min(8, z)); return { x: v.x + sx / v.z - sx / k, y: v.y + sy / v.z - sy / k, z: k }; };

/** What changed since the last save, so a big note is never written again from the start. */
export function changes(saved: Map<string, Item>, now: Item[]): { put: Item[]; del: string[] } {
  const live = new Set(now.map((i) => i.id));
  return { put: now.filter((i) => saved.get(i.id) !== i), del: [...saved.keys()].filter((id) => !live.has(id)) };
}

type Piece = { w: number; path: Path2D };
const paths = new WeakMap<Stroke, Piece[]>();
/** Smooth curve through the middle of each pair of points. With a pressure pen the line is cut into a few widths. */
export function pathsOf(s: Stroke, keep = true): Piece[] {
  const had = paths.get(s); if (had) return had;
  const p = s.p, n = p.length / 2, by = new Map<number, Path2D>(); let last = -1, path = new Path2D();
  const at = (i: number) => (s.pr ? Math.max(0.35, Math.round((0.35 + s.pr[i] * 1.3) * 5) / 5) : 1);
  let x = p[0], y = p[1];
  for (let i = 1; i <= Math.max(1, n - 1); i++) {
    const w = at(Math.min(i, n - 1));
    if (w !== last) { path = by.get(w) ?? new Path2D(); by.set(w, path); path.moveTo(x, y); last = w; }
    if (n === 1) { path.lineTo(x + 0.01, y); break; }
    const j = i * 2, end = i === n - 1, mx = end ? p[j] : (p[j] + p[j + 2]) / 2, my = end ? p[j + 1] : (p[j + 1] + p[j + 3]) / 2;
    if (end) path.lineTo(mx, my); else path.quadraticCurveTo(p[j], p[j + 1], mx, my);
    x = mx; y = my;
  }
  const out = [...by].map(([k, q]) => ({ w: k * s.w, path: q }));
  if (keep) paths.set(s, out);
  return out;
}
export function drawStroke(g: CanvasRenderingContext2D, s: Stroke, dark: boolean, keep = true) {
  g.strokeStyle = colorOf(s.c, dark); g.lineCap = "round"; g.lineJoin = "round"; g.globalAlpha = s.k === "hl" ? (dark ? 0.35 : 0.75) : 1;
  for (const q of pathsOf(s, keep)) { g.lineWidth = q.w; g.stroke(q.path); }
  g.globalAlpha = 1;
}

/** Breaks text into lines that fit. `size` measures a piece of text. */
export function wrapText(text: string, width: number, size: (s: string) => number): string[] {
  const out: string[] = [];
  for (const row of text.split("\n")) {
    let line = "";
    for (let word of row.split(/(?<=\s)/)) {
      if (line && size((line + word).trimEnd()) > width) { out.push(line.trimEnd()); line = ""; }
      while (size(word.trimEnd()) > width && word.length > 1) { // one word wider than the box
        let k = word.length - 1; while (k > 1 && size(word.slice(0, k)) > width) k--;
        out.push(word.slice(0, k)); word = word.slice(k);
      }
      line += word;
    }
    out.push(line.trimEnd());
  }
  return out;
}
export const isRtl = (s: string) => { const m = /[A-Za-z\u0590-\u08FF]/.exec(s); return !m || m[0] >= "\u0590"; };
/** Text boxes are laid out at 20px and scaled, so very small and very big letters look the same everywhere. */
export const BASE = 20, LINE = 1.55, padOf = (b: Box) => (b.t === "k" ? 14 : 4);
export function drawBox(g: CanvasRenderingContext2D, b: Box, dark: boolean, font: string) {
  const k = b.s / BASE, pad = padOf(b), w = b.w / k;
  g.save(); g.translate(b.x, b.y); g.scale(k, k); g.font = `600 ${BASE}px ${font}`; g.textBaseline = "middle";
  const lines = wrapText(b.text, w - pad * 2, (s) => g.measureText(s).width);
  if (b.t === "k") { g.fillStyle = MARK[b.c] ?? MARK.yellow; g.beginPath(); g.roundRect(0, 0, w, lines.length * BASE * LINE + pad * 2, 12); g.fill(); }
  g.fillStyle = b.t === "k" ? "#2b2410" : colorOf(b.c, dark);
  lines.forEach((l, i) => { const r = isRtl(l); g.direction = r ? "rtl" : "ltr"; g.textAlign = r ? "right" : "left"; g.fillText(l, r ? w - pad : pad, pad + (i + 0.5) * BASE * LINE); });
  g.restore();
}
