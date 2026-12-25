"use client";
import { Flame, Gem, Heart, Lightbulb, Trophy, Target, Sparkles, HeartCrack, BookOpen } from "lucide-react";
import { motion, useReducedMotion } from "framer-motion";
import { APP_NAME, APP_MARK } from "@/lib/brand";
import type { ReactNode } from "react";
import { Medallion } from "./glaze";


export function Bubble({ children, tail = "start", className = "" }: { children: ReactNode; tail?: "start" | "end" | "bottom"; className?: string }) {
  const tailPos = tail === "bottom" ? "left-1/2 -bottom-[9px] -translate-x-1/2 rotate-[225deg]" : tail === "start" ? "top-1/2 -right-[9px] -translate-y-1/2 rotate-[135deg]" : "top-1/2 -left-[9px] -translate-y-1/2 -rotate-45";
  return (
    <div className={`relative rounded-2xl border-2 border-line bg-bg px-4 py-3 text-[17px] text-ink ${className}`}>
      {children}
      <span aria-hidden className={`absolute h-4 w-4 border-2 border-line bg-bg [clip-path:polygon(0_0,100%_0,0_100%)] ${tailPos}`} />
    </div>
  );
}

export function ProgressBar({ value, combo = 0, className = "", glow = false }: { value: number; combo?: number; className?: string; glow?: boolean }) {
  const color = combo >= 10 ? "var(--streak)" : combo >= 5 ? "var(--gold-btn)" : "var(--success-btn)";
  return (
    <div className={`h-4 w-full rounded-full bg-locked ${className}`} role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(value * 100)}>
      <div className="relative h-full overflow-hidden rounded-full transition-[width,background,box-shadow] duration-500 ease-[cubic-bezier(.2,.8,.2,1)]" style={{ width: `${Math.max(value * 100, value > 0 ? 4 : 0)}%`, background: color, boxShadow: glow && combo >= 5 ? `0 0 12px ${color}` : "none" }}>
        <span className="absolute inset-x-2 top-1 h-1 rounded-full bg-white/35" />
        {value > 0 && glow && <span className="pbar-shine absolute inset-y-0 w-10 bg-white/35 blur-[2px]" />}
      </div>
    </div>
  );
}

export const StreakIcon = ({ size = 22, off = false }: { size?: number; off?: boolean }) => <Flame size={size} fill={off ? "var(--locked)" : "var(--streak)"} color={off ? "var(--locked-lip)" : "var(--streak)"} />;
export const GemIcon = ({ size = 22 }: { size?: number }) => <Gem size={size} fill="var(--gem)" color="var(--info-lip)" />;
export const HeartIcon = ({ size = 22, off = false }: { size?: number; off?: boolean }) => <Heart size={size} fill={off ? "var(--locked)" : "var(--heart)"} color={off ? "var(--locked-lip)" : "var(--heart)"} />;

/** App mark: a glazed tile with the brand letter and a gold rosette. Pure shapes; swap here when a designer's logo arrives. */
export function LogoMark({ size = 40, className = "" }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" className={className} aria-hidden overflow="visible">
      <rect x="4" y="14" width="86" height="82" rx="24" fill="var(--accent-lip)" />
      <rect x="4" y="6" width="86" height="82" rx="24" fill="var(--accent)" />
      <path d="M4 30 a24 24 0 0 1 24 -24 h38 a24 24 0 0 1 24 24 v4 q-43 14 -86 0 z" fill="#fff" opacity=".14" />
      <text x="47" y="66" textAnchor="middle" fontSize="60" fontWeight="800" fill="#fff" style={{ fontFamily: "var(--font-rubik), Tahoma, sans-serif" }}>{APP_MARK}</text>
      <g transform="translate(84 18)">
        <circle r="17" fill="var(--bg)" />
        {Array.from({ length: 8 }, (_, i) => <ellipse key={i} cx="0" cy="-9" rx="4.3" ry="6.4" fill="var(--gold-btn)" transform={`rotate(${i * 45})`} />)}
        <circle r="4" fill="var(--gold-lip)" />
      </g>
    </svg>
  );
}

export function Logo({ compact = false }: { compact?: boolean }) {
  return (
    <span className="inline-flex items-center gap-2 text-accent">
      <LogoMark size={42} />
      {!compact ? <span className="display text-[34px] !leading-none">{APP_NAME}</span> : <span className="sr-only">{APP_NAME}</span>}
    </span>
  );
}

/** Renders a sentence with the target word highlighted. */
export function Sentence({ words, target, mark = "underline", className = "" }: { words: string[]; target: number; mark?: "underline" | "pill" | "none"; className?: string }) {
  return (
    <p className={`naskh text-[26px] leading-[2.1] text-strong ${className}`}>
      {words.map((w, i) => (
        <span key={i}>
          {i === target && mark !== "none" ? (
            <span className={mark === "pill" ? "rounded-lg bg-accent-soft px-1.5 text-accent" : "text-accent underline decoration-dotted decoration-2 underline-offset-[10px]"}>{w}</span>
          ) : w}
          {i < words.length - 1 ? " " : ""}
        </span>
      ))}
    </p>
  );
}

/**
 * Emblem: the big animated icon used where a mascot would stand (results, combo, onboarding…).
 * Characters were removed on the owner's request; when real artwork (designer/Rive) arrives, swap this component.
 */
const EMBLEM = {
  think: { Icon: Lightbulb, bg: "var(--gold-btn)", lip: "var(--gold-lip)" },
  cheer: { Icon: Trophy, bg: "var(--gold-btn)", lip: "var(--gold-lip)" },
  point: { Icon: Target, bg: "var(--accent)", lip: "var(--accent-lip)" },
  wave: { Icon: Sparkles, bg: "var(--accent)", lip: "var(--accent-lip)" },
  sad: { Icon: HeartCrack, bg: "var(--danger-btn)", lip: "var(--danger-lip)" },
  book: { Icon: BookOpen, bg: "var(--info-btn)", lip: "var(--info-lip)" },
} as const;
export type EmblemPose = keyof typeof EMBLEM;
export function Emblem({ pose = "wave", size = 120, className = "" }: { pose?: string; size?: number; className?: string }) {
  const e = EMBLEM[(pose in EMBLEM ? pose : "wave") as EmblemPose];
  const reduce = useReducedMotion();
  const still = reduce || useApp.getState().settings?.reducedMotion;
  return (
    <motion.div aria-hidden className={`relative grid shrink-0 place-items-center text-white ${className}`} style={{ width: size, height: size * 1.08 }}
      initial={still ? false : { scale: 0.4, rotate: -40, opacity: 0 }} animate={still ? {} : { scale: 1, rotate: 0, opacity: 1 }}
      transition={still ? {} : { type: "spring", stiffness: 260, damping: 15, opacity: { duration: 0.2 } }}>
      <Medallion shape="star" size={size} color={e.bg} lip={e.lip}><e.Icon size={size * 0.42} strokeWidth={2.4} /></Medallion>
    </motion.div>
  );
}

/** The student's avatar: an uploaded photo (data URL) or initials on a colour ("color:#hex"). */
import { useApp } from "@/lib/store";
export const AVATAR_COLORS = ["#1f3fb5", "#0f7f8c", "#b9472f", "#2f7a3d", "#a05c08", "#a82350", "#6a3fa8", "#33354a"];
export function Avatar({ size = 40, src, name: nameOverride }: { size?: number; src?: string; name?: string }) {
  const stored = useApp((s) => s.profile.avatar);
  const storedName = useApp((s) => s.profile.name);
  const name = nameOverride?.trim() || storedName;
  const a = src ?? stored ?? "";
  if (a.startsWith("data:") || a.startsWith("https://")) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={a} alt="صورتي" width={size} height={size} className="shrink-0 rounded-full border-2 border-line object-cover" style={{ width: size, height: size }} />;
  }
  const color = a.startsWith("color:") ? a.slice(6) : AVATAR_COLORS[0];
  return (
    <span aria-label="صورتي" className="inline-grid shrink-0 place-items-center rounded-full font-extrabold text-white" style={{ width: size, height: size, background: color, fontSize: size * 0.44, boxShadow: `inset 0 -${Math.max(2, size / 14)}px 0 rgba(0,0,0,.18)` }}>
      {(name || "؟").trim().charAt(0)}
    </span>
  );
}
