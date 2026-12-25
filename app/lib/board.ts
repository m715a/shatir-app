"use client";
// The live sheet: pointer input, drawing, undo and saving. It works outside React (a pen sends hundreds of points a second);
// components/note-editor.tsx only reads its snapshot.
import { BASE, changes, colorOf, drawBox, drawStroke, hits, moved, nearStroke, strokeRect, thin, union, zoomAt, type Box, type Item, type Rect, type Stroke, type View } from "./ink.ts";
import { PAGE_W, type Pages } from "./lecture-pages";
import { saveNote, type Note, type Paper } from "./notes";
import type { News } from "./notes-sync";

export type Tool = "pen" | "hl" | "erase" | "text" | "sticky" | "select" | "hand";
export type Snap = {
  note: Note; items: Item[]; tool: Tool; pen: string; penW: number; mark: string; markW: number; textC: string; stickyC: string;
  sel: string[]; edit: string | null; undo: boolean; redo: boolean; save: "ok" | "wait" | "bad"; page: number; zoom: number;
};
type Els = { wrap: HTMLDivElement; pages: HTMLDivElement; base: HTMLCanvasElement; live: HTMLCanvasElement; boxes: HTMLDivElement };
type P = { x: number; y: number };
const GAP = 28, uid = () => Math.random().toString(36).slice(2, 10);

export class Board {
  snap: Snap; private subs = new Set<() => void>();
  view: View; dark = false; pages: Pages | null = null; tops: number[] = [];
  private els: Els | null = null; private w = 0; private h = 0; private dpr = 1; private raf = 0;
  private saved: Map<string, Item>; private timer: ReturnType<typeof setTimeout> | null = null; private writing: Promise<void> = Promise.resolve();
  private past: Item[][] = []; private future: Item[][] = [];
  private pts = new Map<number, P>(); private act: null | { kind: "draw"; s: Stroke } | { kind: "erase"; before: Item[]; hit: boolean; last: P } | { kind: "pan"; last: P } | { kind: "pinch"; d: number; c: P } | { kind: "move"; from: P; before: Item[]; ids: Set<string>; went: boolean } | { kind: "box"; from: P; to: P } | { kind: "tap"; at: P } = null;
  private done: { items: Item[]; ox: number; oy: number; k: number; w: number; h: number; night: boolean; stale: boolean } | null = null;
  private penSeen = false; private space = false; private sheets = new Map<number, { el: HTMLDivElement; c: HTMLCanvasElement | null; res: number }>(); private drawing = false; private settle: ReturnType<typeof setTimeout> | null = null;

  constructor(note: Note, items: Item[]) {
    this.saved = new Map(items.map((i) => [i.id, i])); items = items.filter((i) => i.t === "s" || i.text.trim()); // a box closed before its first word
    this.view = note.view ?? { x: 0, y: 0, z: 0 };
    this.snap = { note, items, tool: note.kind === "lecture" ? "hand" : "pen", pen: "ink", penW: 3, mark: "yellow", markW: 22, textC: "ink", stickyC: "yellow", sel: [], edit: null, undo: false, redo: false, save: "ok", page: 0, zoom: 1 };
  }
  subscribe = (f: () => void) => { this.subs.add(f); return () => { this.subs.delete(f); }; };
  read = () => this.snap;
  set(p: Partial<Snap>) { this.snap = { ...this.snap, ...p }; this.subs.forEach((f) => f()); }
  setDark(d: boolean) { this.dark = d; this.look(); }
  get lecture() { return this.snap.note.kind === "lecture"; }
  /** A lecture stays white like the page it is; an empty sheet follows the app's night mode. */
  get night() { return this.dark && !this.lecture; }

  // ───── screen ─────
  mount(els: Els) {
    this.els = els; const { wrap } = els;
    const size = () => {
      const r = wrap.getBoundingClientRect(), first = !this.w; if (!r.width) return;
      const mid = { x: this.view.x + this.w / 2 / this.view.z, y: this.view.y + this.h / 2 / this.view.z };
      this.w = r.width; this.h = r.height; this.dpr = Math.min(window.devicePixelRatio || 1, 3);
      for (const c of [els.base, els.live]) { c.width = Math.round(this.w * this.dpr); c.height = Math.round(this.h * this.dpr); }
      this.done = null;
      if (first) { if (!this.view.z) { this.home(); if (!this.lecture && this.snap.items.length) this.fit(); } } else this.view = { ...this.view, x: mid.x - this.w / 2 / this.view.z, y: mid.y - this.h / 2 / this.view.z };
      this.look();
    };
    const ro = new ResizeObserver(size); ro.observe(wrap); size();
    const stop = new AbortController(), on = { signal: stop.signal };
    wrap.addEventListener("pointerdown", this.down, on); wrap.addEventListener("pointermove", this.move, on);
    wrap.addEventListener("pointerup", this.up, on); wrap.addEventListener("pointercancel", this.cancel, on);
    wrap.addEventListener("wheel", this.wheel, { ...on, passive: false }); wrap.addEventListener("contextmenu", (e) => e.preventDefault(), on);
    wrap.addEventListener("dblclick", (e) => { const b = this.hit(this.world(this.at(e))); if (b && b.t !== "s" && this.snap.tool !== "hand") this.set({ edit: b.id, sel: [] }); }, on);
    window.addEventListener("keydown", this.key, on); window.addEventListener("keyup", (e) => { if (e.code === "Space") this.space = false; }, on);
    window.addEventListener("pagehide", () => { this.finish(); void this.flush(); }, on); document.addEventListener("visibilitychange", () => { if (document.hidden) { this.finish(); void this.flush(); } }, on);
    return () => { stop.abort(); ro.disconnect(); cancelAnimationFrame(this.raf); this.raf = 0; if (this.settle) clearTimeout(this.settle); this.sheets.forEach((s) => s.el.remove()); this.sheets.clear(); this.els = null; this.w = 0; };
  }
  setPages(p: Pages) {
    this.pages = p; let y = 0; this.tops = p.sizes.map(([, h]) => { const t = y; y += h + GAP; return t; });
    if (this.snap.note.sizes?.length !== p.sizes.length) this.set({ note: { ...this.snap.note, sizes: p.sizes } });
    if (!this.snap.note.view) this.home(); this.look();
  }
  /** Where a note opens the first time: a lecture fits the width, an empty sheet starts in the middle. */
  home() {
    if (!this.w) return;
    if (this.lecture) { const z = Math.min(1.15, this.w / (PAGE_W + 24)); this.view = { z, x: PAGE_W / 2 - this.w / 2 / z, y: -76 / z }; }
    else this.view = { z: 1, x: -this.w / 2, y: -this.h / 2 };
  }
  private at = (e: { clientX: number; clientY: number }): P => { const r = this.els!.wrap.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
  private world = (p: P): P => ({ x: this.view.x + p.x / this.view.z, y: this.view.y + p.y / this.view.z });
  window(): Rect { return { x0: this.view.x, y0: this.view.y, x1: this.view.x + this.w / this.view.z, y1: this.view.y + this.h / this.view.z }; }
  look() { // everything on screen follows the view; at most once a frame
    if (this.raf || !this.els) return;
    this.raf = requestAnimationFrame(() => { this.raf = 0; this.paint(); });
  }
  private paint() {
    const e = this.els; if (!e) return; const { x, y, z } = this.view;
    const t = `translate(${-x * z}px, ${-y * z}px) scale(${z})`; e.pages.style.transform = t; e.boxes.style.transform = t;
    this.paper(e.wrap);
    this.paintBase(e.base); const win = this.window();
    this.paintLive(); this.showPages(win);
    const mid = (win.y0 + win.y1) / 2; let page = 0; while (page < this.tops.length - 1 && this.tops[page + 1] <= mid) page++;
    if (page !== this.snap.page || Math.abs(z - this.snap.zoom) > 0.004) this.set({ page, zoom: z });
    if (this.settle) clearTimeout(this.settle); this.settle = setTimeout(() => { if (this.done?.stale) { this.done = null; this.look(); } void this.sharpen(); }, 140);
    e.wrap.dataset.view = `${x.toFixed(1)},${y.toFixed(1)},${z.toFixed(3)}`;
  }
  /** Draws only what is new: the strip a move uncovers, or the stroke just added. A sheet full of writing stays as quick as an empty one. */
  private paintBase(c: HTMLCanvasElement) {
    const g = c.getContext("2d")!, { x, y, z } = this.view, d = this.dpr, k = z * d, W = c.width, H = c.height, ox = Math.round(x * k), oy = Math.round(y * k), { items } = this.snap, p = this.done;
    const same = !!p && p.night === this.night && p.w === W && p.h === H;
    if (same && p.items === items && p.k !== k && items.length > 300) { // zooming a heavy sheet: stretch the picture, sharpen when the fingers stop
      p.stale = true; c.style.transformOrigin = "0 0"; c.style.transform = `translate(${(p.ox * (k / p.k) - ox) / d}px, ${(p.oy * (k / p.k) - oy) / d}px) scale(${k / p.k})`; return;
    }
    c.style.transform = "";
    const part = (px: number, py: number, w: number, h: number) => { // one rectangle of the canvas, in its own pixels
      g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.beginPath(); g.rect(px, py, w, h); g.clip(); g.clearRect(px, py, w, h); g.setTransform(k, 0, 0, k, -ox, -oy);
      this.strokes(g, { x0: (ox + px) / k, y0: (oy + py) / k, x1: (ox + px + w) / k, y1: (oy + py + h) / k }, this.night); g.restore();
    };
    if (same && !p.stale && p.k === k && p.items === items && Math.abs(ox - p.ox) < W && Math.abs(oy - p.oy) < H) {
      const dx = p.ox - ox, dy = p.oy - oy; if (!dx && !dy) return;
      g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = "copy"; g.drawImage(c, dx, dy); g.restore();
      if (dx) part(dx > 0 ? 0 : W + dx, 0, Math.abs(dx), H);
      if (dy) part(0, dy > 0 ? 0 : H + dy, W, Math.abs(dy));
    } else {
      const last = items[items.length - 1];
      if (same && !p.stale && p.k === k && p.ox === ox && p.oy === oy && items.length === p.items.length + 1 && last.t === "s" && last.k === "pen" && items[items.length - 2] === p.items[p.items.length - 1]) { g.setTransform(k, 0, 0, k, -ox, -oy); drawStroke(g, last, this.night); }
      else part(0, 0, W, H);
    }
    this.done = { items, ox, oy, k, w: W, h: H, night: this.night, stale: false };
  }
  /** Highlighter first: ink always stays readable on top of it. */
  private strokes(g: CanvasRenderingContext2D, win: Rect, night: boolean) { for (const k of ["hl", "pen"]) for (const it of this.snap.items) if (it.t === "s" && it.k === k && hits(strokeRect(it), win)) drawStroke(g, it, night); }
  private paintLive() {
    const e = this.els; if (!e) return; const g = e.live.getContext("2d")!, { x, y, z } = this.view, d = this.dpr;
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, e.live.width, e.live.height); g.setTransform(d * z, 0, 0, d * z, -x * z * d, -y * z * d);
    if (this.act?.kind === "draw") drawStroke(g, this.act.s, this.night, false);
    g.strokeStyle = this.night ? "#8ea6ff" : "#1f3fb5"; g.lineWidth = 1.5 / z; g.setLineDash([6 / z, 5 / z]);
    if (this.act?.kind === "box") { const { from: a, to: b } = this.act; g.strokeRect(Math.min(a.x, b.x), Math.min(a.y, b.y), Math.abs(a.x - b.x), Math.abs(a.y - b.y)); }
    const r = this.selRect(); if (r) g.strokeRect(r.x0 - 6 / z, r.y0 - 6 / z, r.x1 - r.x0 + 12 / z, r.y1 - r.y0 + 12 / z);
    g.setLineDash([]);
  }
  private paper(el: HTMLElement) {
    const kind = this.snap.note.paper, { x, y, z } = this.view; let step = 36; while (step * z < 18) step *= 2; const s = step * z;
    const line = this.lecture ? "transparent" : this.night ? "#2b2f36" : "#dfe5f5", dot = this.night ? "#3b4049" : "#c3cce6";
    el.style.backgroundColor = this.lecture ? (this.dark ? "#c5cad6" : "#e9edf8") : this.night ? "#1a1c1f" : "#ffffff";
    el.style.backgroundImage = this.lecture || kind === "plain" ? "none" : kind === "dots" ? `radial-gradient(${dot} 1.4px, transparent 1.6px)`
      : `linear-gradient(${line} 1px, transparent 1px)${kind === "grid" ? `, linear-gradient(90deg, ${line} 1px, transparent 1px)` : ""}`;
    el.style.backgroundSize = `${s}px ${s}px`; el.style.backgroundPosition = `${-x * z}px ${-y * z}px`;
  }

  // ───── lecture pages: only the ones near the window exist ─────
  private showPages(win: Rect) {
    if (!this.pages || !this.els) return; const far = (win.y1 - win.y0) * 0.8, want = new Set<number>();
    this.tops.forEach((t, i) => { if (t < win.y1 + far && t + this.pages!.sizes[i][1] > win.y0 - far) want.add(i); });
    for (const [i, s] of this.sheets) if (!want.has(i)) { if (s.c) { s.c.width = 0; s.c.height = 0; } s.el.remove(); this.sheets.delete(i); }
    for (const i of want) if (!this.sheets.has(i)) {
      const el = document.createElement("div"), [w, h] = this.pages.sizes[i]; el.dataset.page = String(i + 1);
      el.style.cssText = `position:absolute;left:0;top:${this.tops[i]}px;width:${w}px;height:${h}px;background:#fff;border-radius:6px;overflow:hidden;box-shadow:0 2px 14px rgba(12,18,48,.16)`;
      this.els.pages.append(el); this.sheets.set(i, { el, c: null, res: 0 });
    }
  }
  private async sharpen() {
    if (this.drawing || !this.pages) return; this.drawing = true;
    try {
      for (let guard = 0; guard < 60; guard++) {
        const win = this.window(), mid = (win.y0 + win.y1) / 2;
        const next = [...this.sheets].map(([i, s]) => { const [w, h] = this.pages!.sizes[i]; const cap = Math.sqrt(9e6 / (w * h)); return { i, s, res: Math.min(cap, Math.max(0.5, Math.ceil(this.view.z * this.dpr * 2) / 2)) }; })
          .filter((q) => q.s.res < q.res || q.s.res > q.res * 2.5).sort((a, b) => Math.abs(this.tops[a.i] - mid) - Math.abs(this.tops[b.i] - mid))[0];
        if (!next) break;
        next.s.res = next.res; // also when it fails: never the same page forever
        const c = await this.pages.draw(next.i, next.res).catch((e) => { console.warn("page not drawn", next.i + 1, e); return null; });
        if (!c || this.sheets.get(next.i) !== next.s) continue;
        c.style.cssText = "width:100%;height:100%;display:block"; next.s.el.replaceChildren(c); if (next.s.c) next.s.c.width = 0; next.s.c = c;
      }
    } finally { this.drawing = false; }
  }
  goPage(i: number) { if (this.tops[i] === undefined) return; this.view = { ...this.view, y: this.tops[i] - 76 / this.view.z }; this.look(); }

  // ───── items ─────
  rectOf(it: Item): Rect {
    if (it.t === "s") return strokeRect(it);
    const el = this.els?.boxes.querySelector<HTMLElement>(`[data-id="${it.id}"]`); return { x0: it.x, y0: it.y, x1: it.x + it.w, y1: it.y + (el?.offsetHeight ?? 60) * (it.s / BASE) };
  }
  private selRect() { let r: Rect | null = null; if (this.snap.sel.length) { const ids = new Set(this.snap.sel); for (const it of this.snap.items) if (ids.has(it.id)) r = union(r, this.rectOf(it)); } return r; }
  private hit(p: P): Item | null {
    const r = 9 / this.view.z; for (let i = this.snap.items.length - 1; i >= 0; i--) { const it = this.snap.items[i]; if (it.t === "s" ? nearStroke(it, p.x, p.y, r) : hits(this.rectOf(it), { x0: p.x, y0: p.y, x1: p.x, y1: p.y })) return it; } return null;
  }
  private top() { return this.snap.items.reduce((a, i) => Math.max(a, i.n), 0) + 1; }
  /** One step the student can take back. */
  commit(items: Item[], before = this.snap.items, more: Partial<Snap> = {}) {
    this.past.push(before); if (this.past.length > 150) this.past.shift(); this.future = [];
    this.set({ items, undo: true, redo: false, ...more }); this.touch();
  }
  private step(from: Item[][], to: Item[][]) { const l = from.pop(); if (!l) return; to.push(this.snap.items); this.set({ items: l, sel: [], edit: null, undo: !!this.past.length, redo: !!this.future.length }); this.touch(); }
  undo = () => { this.finish(); this.step(this.past, this.future); };
  redo = () => { this.finish(); this.step(this.future, this.past); };
  setTool(tool: Tool) { this.finish(); this.set({ tool, sel: [], edit: null }); this.look(); }
  removeSel = () => { const ids = new Set(this.snap.sel); if (ids.size) this.commit(this.snap.items.filter((i) => !ids.has(i.id)), undefined, { sel: [] }); };
  copySel = () => { const ids = new Set(this.snap.sel), d = 24 / this.view.z; let n = this.top(); const add = this.snap.items.filter((i) => ids.has(i.id)).map((i) => ({ ...moved(i, d, d), id: uid(), n: n++ })); this.commit([...this.snap.items, ...add], undefined, { sel: add.map((i) => i.id) }); };
  patchSel(f: (i: Item) => Item) { const ids = new Set(this.snap.sel); this.commit(this.snap.items.map((i) => (ids.has(i.id) ? f(i) : i))); }
  /** What is being typed right now, kept here so that no way of leaving the box can lose it. */
  private draft: { id: string; text: string } | null = null;
  typing(id: string, text: string) { this.draft = { id, text }; }
  finish = () => { const id = this.snap.edit; if (!id) return; const old = this.snap.items.find((i) => i.id === id) as Box | undefined; this.write(id, this.draft?.id === id ? this.draft.text : old?.text ?? ""); };
  /** End of typing. An empty box disappears. */
  write(id: string, text: string) {
    const old = this.snap.items.find((i) => i.id === id) as Box | undefined; if (!old) return;
    this.draft = null; if (this.snap.edit === id) this.set({ edit: null });
    if (!text.trim()) { const rest = this.snap.items.filter((i) => i.id !== id); if (old.text) this.commit(rest); else { this.past.pop(); this.set({ items: rest, undo: !!this.past.length }); this.touch(); } return; }
    if (text === old.text) return;
    const next = this.snap.items.map((i) => (i.id === id ? { ...old, text } : i));
    if (old.text) this.commit(next); else { this.set({ items: next }); this.touch(); } // a new box and its first words are one step
  }
  widen(id: string, w: number, done: boolean) { const items = this.snap.items.map((i) => (i.id === id && i.t !== "s" ? { ...i, w: Math.max(i.s * 3, w) } : i)); if (done) this.touch(); else this.set({ items }); this.look(); }
  /** Before a drag that calls widen many times. */
  mark() { this.past.push(this.snap.items); this.future = []; this.set({ undo: true, redo: false }); }

  // ───── input ─────
  private down = (e: PointerEvent) => {
    if ((e.target as HTMLElement).closest("textarea,[data-ui]")) return;
    const typing = this.snap.edit; this.finish();
    e.preventDefault(); const p = this.at(e); this.pts.set(e.pointerId, p);
    try { this.els!.wrap.setPointerCapture(e.pointerId); } catch { /* the pointer is already gone */ }
    if (e.pointerType === "pen") this.penSeen = true;
    if (this.pts.size === 2) { this.drop(); const [a, b] = [...this.pts.values()]; this.act = { kind: "pinch", d: Math.hypot(a.x - b.x, a.y - b.y), c: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } }; return; }
    if (this.pts.size > 2) return;
    const tool = this.snap.tool, w = this.world(p);
    // with a real pen in the hand, fingers and the palm only move the paper
    if (tool === "hand" || this.space || e.button === 1 || (e.pointerType === "touch" && this.penSeen && tool !== "select")) { this.act = { kind: "pan", last: p }; return; }
    if (e.button !== 0) return;
    if (tool === "erase" || e.buttons === 32) { this.act = { kind: "erase", before: this.snap.items, hit: false, last: w }; this.wipe(w); return; }
    if (tool === "text" || tool === "sticky") { this.act = typing ? null : { kind: "tap", at: p }; return; }
    if (tool === "select") {
      const r = this.selRect(), inside = r && hits(r, { x0: w.x, y0: w.y, x1: w.x, y1: w.y }), it = inside ? null : this.hit(w);
      if (it) this.set({ sel: [it.id] });
      if (inside || it) this.act = { kind: "move", from: w, before: this.snap.items, ids: new Set(this.snap.sel), went: false }; else { this.set({ sel: [] }); this.act = { kind: "box", from: w, to: w }; }
      this.look(); return;
    }
    const hl = tool === "hl", z = this.view.z;
    this.act = { kind: "draw", s: { id: uid(), n: this.top(), t: "s", k: hl ? "hl" : "pen", c: hl ? this.snap.mark : this.snap.pen, w: (hl ? this.snap.markW : this.snap.penW) / (this.lecture ? 1 : z), p: [w.x, w.y], ...(e.pointerType === "pen" && !hl ? { pr: [e.pressure || 0.5] } : {}) } };
    this.paintLive();
  };
  private move = (e: PointerEvent) => {
    if (!this.pts.has(e.pointerId)) return; const p = this.at(e); this.pts.set(e.pointerId, p); const a = this.act; if (!a) return;
    if (a.kind === "pinch") {
      const [q, r] = [...this.pts.values()]; if (!r) return; const d = Math.hypot(q.x - r.x, q.y - r.y), c = { x: (q.x + r.x) / 2, y: (q.y + r.y) / 2 };
      const v = { ...this.view, x: this.view.x - (c.x - a.c.x) / this.view.z, y: this.view.y - (c.y - a.c.y) / this.view.z }; this.view = zoomAt(v, c.x, c.y, v.z * (d / Math.max(1, a.d))); a.d = d; a.c = c; this.look(); return;
    }
    if (a.kind === "pan") { this.view = { ...this.view, x: this.view.x - (p.x - a.last.x) / this.view.z, y: this.view.y - (p.y - a.last.y) / this.view.z }; a.last = p; this.look(); return; }
    const w = this.world(p);
    if (a.kind === "draw") { const seen = e.getCoalescedEvents?.() ?? []; for (const q of seen.length ? seen : [e]) { const c = this.world(this.at(q)); a.s.p.push(c.x, c.y); a.s.pr?.push(q.pressure || 0.5); } this.look(); }
    else if (a.kind === "erase") { const seen = e.getCoalescedEvents?.() ?? []; for (const q of seen.length ? seen : [e]) this.wipe(this.world(this.at(q))); }
    else if (a.kind === "box") { a.to = w; this.look(); }
    else if (a.kind === "move") { const dx = w.x - a.from.x, dy = w.y - a.from.y; if (!a.went && Math.hypot(dx, dy) * this.view.z < 4) return; a.went = true; this.set({ items: a.before.map((i) => (a.ids.has(i.id) ? moved(i, dx, dy) : i)) }); this.look(); }
    else if (a.kind === "tap" && Math.hypot(p.x - a.at.x, p.y - a.at.y) > 10) this.act = { kind: "pan", last: p };
  };
  private up = (e: PointerEvent) => {
    if (!this.pts.delete(e.pointerId)) return; const a = this.act;
    if (a?.kind === "pinch") { const [rest] = [...this.pts.values()]; this.act = rest ? { kind: "pan", last: rest } : null; return; }
    if (this.pts.size) return; this.act = null; if (this.late.length) queueMicrotask(() => this.late.splice(0).forEach((n) => this.merge(n))); if (!a) return;
    if (a.kind === "draw") this.commit([...this.snap.items, { ...a.s, ...thin(a.s.p, a.s.pr, 0.8 / this.view.z) }]);
    else if (a.kind === "erase") { if (a.hit) this.commit(this.snap.items, a.before); }
    else if (a.kind === "move") { if (a.went) this.commit(this.snap.items, a.before); }
    else if (a.kind === "box") { const r = { x0: Math.min(a.from.x, a.to.x), y0: Math.min(a.from.y, a.to.y), x1: Math.max(a.from.x, a.to.x), y1: Math.max(a.from.y, a.to.y) }; this.set({ sel: this.snap.items.filter((i) => { const b = this.rectOf(i); return b.x0 >= r.x0 && b.x1 <= r.x1 && b.y0 >= r.y0 && b.y1 <= r.y1; }).map((i) => i.id) }); }
    else if (a.kind === "tap") {
      const p = this.world(a.at), old = this.hit(p); if (old && old.t !== "s") { this.set({ edit: old.id }); return; }
      const sticky = this.snap.tool === "sticky", s = Math.round((this.lecture ? Math.min(44, Math.max(18, 16 / this.view.z)) : 20 / this.view.z) * 10) / 10, w = Math.min((this.w - 40) / this.view.z, s * (sticky ? 11 : 16));
      const b: Box = { id: uid(), n: this.top(), t: sticky ? "k" : "t", x: p.x - (sticky ? w / 2 : w - s), y: p.y - s, w, s, c: sticky ? this.snap.stickyC : this.snap.textC, text: "" }; // Arabic starts at the right edge
      this.commit([...this.snap.items, b], undefined, { edit: b.id });
    }
    this.look();
  };
  private cancel = (e: PointerEvent) => { if (this.pts.delete(e.pointerId)) { this.drop(); this.look(); } };
  /** A second finger came down: what the first one started was not meant. */
  private drop() { const a = this.act; this.act = null; if (this.late.length) queueMicrotask(() => this.late.splice(0).forEach((n) => this.merge(n))); if (a?.kind === "erase" || a?.kind === "move") this.set({ items: a.before }); this.look(); }
  private wipe(p: P) {
    const a = this.act; if (a?.kind !== "erase") return; const r = 11 / this.view.z, from = a.last, n = Math.max(1, Math.ceil(Math.hypot(p.x - from.x, p.y - from.y) / r)); a.last = p;
    // the whole way since the last point, so a quick swipe misses nothing
    const way = Array.from({ length: n }, (_, k) => ({ x: from.x + ((p.x - from.x) * (k + 1)) / n, y: from.y + ((p.y - from.y) * (k + 1)) / n }));
    const left = this.snap.items.filter((i) => i.t !== "s" || !way.some((q) => nearStroke(i, q.x, q.y, r)));
    if (left.length !== this.snap.items.length) { a.hit = true; this.set({ items: left }); this.look(); }
  }
  private wheel = (e: WheelEvent) => {
    if ((e.target as HTMLElement).closest("[data-ui]")) return; e.preventDefault(); const p = this.at(e), k = e.deltaMode === 1 ? 20 : 1;
    if (e.ctrlKey || e.metaKey) this.view = zoomAt(this.view, p.x, p.y, this.view.z * Math.exp(-Math.max(-60, Math.min(60, e.deltaY * k)) * 0.006));
    else this.view = { ...this.view, x: this.view.x + ((e.shiftKey && !e.deltaX ? e.deltaY : e.deltaX) * k) / this.view.z, y: this.view.y + ((e.shiftKey ? 0 : e.deltaY) * k) / this.view.z };
    this.look();
  };
  private key = (e: KeyboardEvent) => {
    if (/^(INPUT|TEXTAREA)$/.test((e.target as HTMLElement).tagName)) return;
    const mod = e.ctrlKey || e.metaKey;
    if (mod && e.code === "KeyZ") { e.preventDefault(); if (e.shiftKey) this.redo(); else this.undo(); } else if (mod && e.code === "KeyY") { e.preventDefault(); this.redo(); }
    else if (e.key === "Delete" || e.key === "Backspace") this.removeSel(); else if (e.key === "Escape") { this.set({ sel: [] }); this.look(); }
    else if (e.code === "Space" && (e.target as HTMLElement).tagName !== "BUTTON") { this.space = true; e.preventDefault(); }
  };
  zoom(f: number) { this.view = zoomAt(this.view, this.w / 2, this.h / 2, this.view.z * f); this.look(); }
  /** Back to the writing, wherever it is on the endless sheet. */
  fit() {
    if (this.lecture) { const i = this.snap.page; this.home(); this.goPage(i); return; }
    let r: Rect | null = null; for (const it of this.snap.items) r = union(r, this.rectOf(it));
    if (!r) { this.home(); this.look(); return; }
    if (Math.min((this.w - 48) / (r.x1 - r.x0), (this.h - 200) / (r.y1 - r.y0)) < 0.15) r = this.rectOf(this.snap.items.reduce((a, i) => (i.n > a.n ? i : a))); // too far apart to read: the newest writing
    const z = Math.max(0.08, Math.min(1.2, (this.w - 48) / (r.x1 - r.x0), (this.h - 200) / (r.y1 - r.y0)));
    this.view = { z, x: (r.x0 + r.x1) / 2 - this.w / 2 / z, y: (r.y0 + r.y1) / 2 - this.h / 2 / z }; this.look();
  }

  // ───── saving ─────
  setNote(p: Partial<Note>) { this.set({ note: { ...this.snap.note, ...p } }); this.look(); this.touch(); }
  setPaper(paper: Paper) { this.setNote({ paper }); }
  private wrote = false;
  private touch() { this.wrote = true; this.set({ save: "wait", note: { ...this.snap.note, at: Date.now() } }); this.look(); if (this.timer) clearTimeout(this.timer); this.timer = setTimeout(() => void this.flush(), 500); }
  /** Writes only what changed. One write at a time, in order; a failed one is tried again with the next change. */
  flush(last = false): Promise<void> {
    if (last) this.finish();
    if (this.timer) { clearTimeout(this.timer); this.timer = null; }
    return (this.writing = this.writing.then(async () => {
      if (this.dead) return;
      const items = this.snap.items, { put, del } = changes(this.saved, items); const known = this.saved.size > 0 || this.snap.save !== "ok";
      if (!put.length && !del.length && !known && !this.snap.note.count && this.lecture) return; // only looked at
      const pic = last && (this.wrote || !this.snap.note.thumb) ? this.thumb() : null; if (pic) this.set({ note: { ...this.snap.note, thumb: pic } });
      const note: Note = { ...this.snap.note, view: this.view, count: items.length };
      try { await saveNote(note, put, del); this.saved = new Map(items.map((i) => [i.id, i])); if (this.snap.items === items) this.set({ save: "ok" }); }
      catch (e) { console.warn("note not saved", e); this.set({ save: "bad" }); }
    }));
  }
  /** Ink from another device. What is being changed here right now stays; the rest joins the sheet, and undo never takes it away. */
  private late: News[] = []; private dead = false;
  merge(n: News) {
    if (this.act) { this.late.push(n); return; }
    const mine = new Map(this.snap.items.map((i) => [i.id, i])), free = (id: string) => mine.get(id) === this.saved.get(id) && this.snap.edit !== id;
    const put = new Map(n.put.filter((i) => free(i.id)).map((i) => [i.id, i])), del = new Set(n.del.filter(free));
    const join = (l: Item[]) => { const has = new Set(l.map((i) => i.id)); return [...l.filter((i) => !del.has(i.id)).map((i) => put.get(i.id) ?? i), ...[...put.values()].filter((i) => !has.has(i.id))].sort((a, b) => a.n - b.n); };
    if (put.size || del.size) { put.forEach((i, id) => this.saved.set(id, i)); del.forEach((id) => this.saved.delete(id)); this.past = this.past.map(join); this.future = this.future.map(join); this.set({ items: join(this.snap.items), sel: this.snap.sel.filter((id) => !del.has(id)) }); }
    if (n.meta && this.snap.save === "ok") this.set({ note: { ...this.snap.note, ...n.meta, sizes: this.snap.note.sizes ?? n.meta.sizes } });
    this.look();
  }
  /** The note was deleted on another device: nothing here may bring it back. */
  close() { this.dead = true; if (this.timer) clearTimeout(this.timer); }
  private font = () => getComputedStyle(document.body).fontFamily;
  private thumb(): string | null {
    if (!this.w || !this.snap.items.length) return null;
    const W = 320, H = 200, c = document.createElement("canvas"); c.width = W; c.height = H; const g = c.getContext("2d")!, k = Math.max(W / this.w, H / this.h), z = this.view.z * k;
    g.fillStyle = this.lecture ? "#e9edf8" : "#fff"; g.fillRect(0, 0, W, H); g.setTransform(z, 0, 0, z, -this.view.x * z, -this.view.y * z);
    for (const [i, s] of this.sheets) if (s.c?.width) g.drawImage(s.c, 0, this.tops[i], ...this.pages!.sizes[i]);
    this.ink(g, this.window());
    return c.toDataURL("image/webp", 0.7);
  }

  // ───── pictures and printing ─────
  private picture(r: Rect, scale: number) {
    const c = document.createElement("canvas"); c.width = Math.max(1, Math.round((r.x1 - r.x0) * scale)); c.height = Math.max(1, Math.round((r.y1 - r.y0) * scale)); const g = c.getContext("2d")!;
    g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); g.setTransform(scale, 0, 0, scale, -r.x0 * scale, -r.y0 * scale); return { c, g };
  }
  private ink(g: CanvasRenderingContext2D, r: Rect) { const f = this.font(); g.save(); g.globalCompositeOperation = "multiply"; this.strokes(g, r, false); g.restore(); for (const it of this.snap.items) if (it.t !== "s" && hits(this.rectOf(it), r)) drawBox(g, it, false, f); }
  /** The whole sheet as one picture, however far the writing went. */
  async png(): Promise<Blob | null> {
    let r: Rect | null = null; for (const it of this.snap.items) r = union(r, this.rectOf(it)); if (!r) return null;
    r = { x0: r.x0 - 40, y0: r.y0 - 40, x1: r.x1 + 40, y1: r.y1 + 40 }; const w = r.x1 - r.x0, h = r.y1 - r.y0;
    const { c, g } = this.picture(r, Math.min(2, Math.sqrt(16e6 / (w * h)), 8000 / Math.max(w, h))); this.ink(g, r);
    return new Promise((ok) => c.toBlob(ok, "image/png"));
  }
  /** Every page with what was written on it, and beside it, one picture after another. */
  async sheetsForPrint(on: (n: number, all: number) => void): Promise<Blob[]> {
    const out: Blob[] = []; if (!this.pages) return out;
    for (let i = 0; i < this.tops.length; i++) {
      on(i + 1, this.tops.length); const [w, h] = this.pages.sizes[i], band = { x0: -Infinity, x1: Infinity, y0: this.tops[i], y1: this.tops[i] + h }; let r: Rect = { x0: 0, x1: w, y0: band.y0, y1: band.y1 };
      for (const it of this.snap.items) { const b = this.rectOf(it); if ((b.y0 + b.y1) / 2 >= band.y0 && (b.y0 + b.y1) / 2 < band.y1 + GAP) r = union(r, b); }
      const { c, g } = this.picture(r, Math.min(1.8, Math.sqrt(8e6 / ((r.x1 - r.x0) * (r.y1 - r.y0))))); const pic = await this.pages.draw(i, 1.8); g.drawImage(pic, 0, this.tops[i], w, h); pic.width = 0; this.ink(g, r);
      const b = await new Promise<Blob | null>((ok) => c.toBlob(ok, "image/jpeg", 0.88)); c.width = 0; if (b) out.push(b);
    }
    return out;
  }
}
export const inkColor = (c: string, night: boolean) => colorOf(c, night);
