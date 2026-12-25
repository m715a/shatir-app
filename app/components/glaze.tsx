"use client";
// Visual identity «خزف بابل»: glazed bricks, the eight-petal rosette and the eight-point star.
// Pure geometry (no drawings, no characters). Everything here takes its colours from the tokens in globals.css.
import { motion } from "framer-motion";
import { useId, type ReactNode } from "react";

const pt = (r: number, deg: number, c = 50) => `${(c + r * Math.cos((deg * Math.PI) / 180)).toFixed(2)},${(c + r * Math.sin((deg * Math.PI) / 180)).toFixed(2)}`;
const poly = (n: number, r: number, from = 0) => Array.from({ length: n }, (_, i) => pt(r, from + (i * 360) / n)).join(" ");
const starPoints = (r: number) => Array.from({ length: 16 }, (_, i) => pt(i % 2 ? r * 0.8 : r, -90 + i * 22.5)).join(" ");

/** Rosette with one petal per colour given. `bloom` opens the petals one after another. */
export function Rosette({ size = 48, petals, center = "var(--gold-btn)", bloom = false, delay = 0, className = "" }: { size?: number; petals?: string[]; center?: string; bloom?: boolean; delay?: number; className?: string }) {
  const list = petals?.length ? petals : Array.from({ length: 8 }, () => "#fff");
  const n = list.length;
  const w = Math.min(15, 44 * Math.sin(Math.PI / Math.max(n, 3)) * 0.92);
  const d = `M50 41 C ${50 - w * 0.5} 34 ${50 - w * 1.25} 6 50 4 C ${50 + w * 1.25} 6 ${50 + w * 0.5} 34 50 41 Z`;
  return (
    <svg aria-hidden width={size} height={size} viewBox="0 0 100 100" className={className} overflow="visible">
      {list.map((c, i) => (
        <g key={i} transform={`rotate(${(i * 360) / n} 50 50)`}>
          {bloom
            ? <motion.path d={d} fill={c} style={{ transformBox: "view-box", transformOrigin: "50px 50px" }} initial={{ scale: 0, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ delay: delay + i * 0.07, type: "spring", stiffness: 320, damping: 15 }} />
            : <path d={d} fill={c} />}
        </g>
      ))}
      <circle cx="50" cy="50" r={n > 10 ? 12 : 11} fill={center} />
    </svg>
  );
}

export type MedallionShape = "tile" | "star" | "chest";
/** A 3D glazed piece: octagon for lessons, eight-point star for reviews, square for chests. */
export function Medallion({ shape = "tile", size = 78, color, lip, children, glow = false }: { shape?: MedallionShape; size?: number; color: string; lip: string; children?: ReactNode; glow?: boolean }) {
  const el = (r: number, props: object) =>
    shape === "chest" ? <rect x={50 - r * 0.84} y={50 - r * 0.84} width={r * 1.68} height={r * 1.68} rx="13" {...props} />
      : <polygon points={shape === "star" ? starPoints(r * 1.06) : poly(8, r, 22.5)} strokeLinejoin="round" {...props} />;
  const clip = useId();
  return (
    <span className="group/med relative inline-block align-top" style={{ width: size, height: size * 1.1 }}>
      <svg aria-hidden viewBox="0 0 100 110" className="absolute inset-0 h-full w-full" overflow="visible">
        {glow && <g className="breathe">{el(48, { fill: "none", stroke: color, strokeWidth: 5 })}</g>}
        <g transform="translate(0 9)">{el(42, { fill: lip, stroke: lip, strokeWidth: 9 })}</g>
        <g className="transition-transform duration-100 group-active/med:translate-y-[8px]">
          {el(42, { fill: color, stroke: color, strokeWidth: 9 })}
          <clipPath id={clip}>{el(43, {})}</clipPath>
          <ellipse cx="50" cy="14" rx="62" ry="30" fill="#fff" opacity=".17" clipPath={`url(#${clip})`} />
          {el(35, { fill: "none", stroke: "#fff", strokeOpacity: 0.3, strokeWidth: 2 })}
        </g>
      </svg>
      <span className="absolute inset-x-0 top-0 grid place-items-center transition-transform duration-100 group-active/med:translate-y-[6px]" style={{ height: size }}>{children}</span>
    </span>
  );
}

/** Quiet star-and-cross pattern for coloured surfaces. Parent needs `relative overflow-hidden`. */
export function StarPattern({ opacity = 0.13, scale = 46 }: { opacity?: number; scale?: number }) {
  const id = useId();
  return (
    <svg aria-hidden className="pointer-events-none absolute inset-0 h-full w-full" style={{ opacity }}>
      <defs><pattern id={id} width={scale} height={scale} patternUnits="userSpaceOnUse">
        <g transform={`scale(${scale / 100})`} fill="none" stroke="#fff" strokeWidth="4"><polygon points={starPoints(50)} /><polygon points={starPoints(27)} /></g>
      </pattern></defs>
      <rect width="100%" height="100%" fill={`url(#${id})`} />
    </svg>
  );
}

/** The loader: the three dots of «ش» taking turns to jump. */
export function DotsLoader({ size = 96 }: { size?: number }) {
  return (
    <svg role="img" aria-label="جارٍ التحميل" width={size} height={size} viewBox="0 0 100 100" overflow="visible">
      <rect x="6" y="14" width="88" height="84" rx="24" fill="var(--accent-lip)" />
      <rect x="6" y="6" width="88" height="84" rx="24" fill="var(--accent)" />
      <text x="50" y="68" textAnchor="middle" fontSize="54" fontWeight="800" fill="#fff" style={{ fontFamily: "var(--font-rubik), Tahoma, sans-serif" }}>س</text>
      {[[63, 0], [54, 160], [72, 320]].map(([x, d], i) => <circle key={i} className="sheen-dot" style={{ "--d": `${d}ms` } as React.CSSProperties} cx={x} cy={i === 0 ? 25 : 34} r="4.4" fill="var(--gold-btn)" />)}
    </svg>
  );
}

const WALL = ["#1f3fb5", "#1a36a0", "#2648c4", "#17308f"];
/** The lapis wall on the first screen: bricks drop into place, with rosettes and turquoise borders. */
export function GlazeWall({ cols = 9, rows = 9 }: { cols?: number; rows?: number }) {
  return (
    <div aria-hidden className="grid h-full w-full gap-[3px] bg-[#0e1f63] p-[3px]" style={{ gridTemplateColumns: `repeat(${cols}, 1fr)`, gridTemplateRows: `repeat(${rows}, 1fr)` }}>
      {Array.from({ length: cols * rows }, (_, i) => {
        const r = Math.floor(i / cols), c = i % cols;
        const edge = r === rows - 1; const trim = r === rows - 2;
        const flower = !edge && !trim && r % 3 === 1 && (c + (r % 2 ? 0 : 2)) % 4 === 0;
        const bg = edge ? (c % 2 ? "#f5b324" : "#fff4d8") : trim ? "#0f7f8c" : WALL[(c * 7 + r * 3) % WALL.length];
        return (
          <span key={i} className="brick brick-in grid place-items-center rounded-[5px]" style={{ background: bg, "--d": `${(rows - r) * 55 + ((c * 37 + r * 13) % 11) * 26}ms` } as React.CSSProperties}>
            {flower && <Rosette size={34} className="max-h-[78%] max-w-[78%]" />}
          </span>
        );
      })}
    </div>
  );
}

