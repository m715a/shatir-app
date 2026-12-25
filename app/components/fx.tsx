"use client";
// Celebration effects: confetti burst, chest-opening overlay with gems flying to the counter.
import { motion, AnimatePresence } from "framer-motion";
import { useEffect, useMemo, useState } from "react";
import { Gift } from "lucide-react";
import { GemIcon } from "./ui";
import { play } from "@/lib/sound";
import { useApp } from "@/lib/store";

const COLORS = ["#1f3fb5", "#f5b324", "#cf4632", "#12909f", "#3b8f1c", "#fff4d8"];

/** Small seeded PRNG, so confetti looks random but rendering stays pure. */
function seeded(seed: number) {
  return () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

/** ~50 light confetti pieces. */
export function Confetti({ count = 50 }: { count?: number }) {
  const reduce = useApp((s) => s.settings?.reducedMotion);
  const pieces = useMemo(() => {
    if (reduce) return [];
    const rnd = seeded(count * 7919);
    return Array.from({ length: count }, () => ({
      x: (rnd() - 0.5) * 900, d: rnd() * 0.25, r: (rnd() - 0.5) * 720,
      c: COLORS[Math.floor(rnd() * COLORS.length)], w: 6 + rnd() * 8, s: 0.9 + rnd() * 0.8,
    }));
  }, [count, reduce]);
  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 z-40 overflow-hidden">
      {pieces.map((p, i) => (
        <motion.span key={i} className="absolute left-1/2 top-[38%] block rounded-[2px]" style={{ width: p.w, height: p.w * 0.45, background: p.c }}
          initial={{ x: 0, y: 0, rotate: 0, opacity: 1 }}
          animate={{ x: p.x, y: [0, -260 * p.s, 700], rotate: p.r, opacity: [1, 1, 0] }}
          transition={{ duration: 2.2 * p.s, delay: p.d, ease: [0.15, 0.6, 0.4, 1], times: [0, 0.3, 1] }} />
      ))}
    </div>
  );
}

/** Full-screen chest opening: shake → burst open → gems fly up to the gem counter. */
export function ChestOpening({ gems, onDone }: { gems: number; onDone: () => void }) {
  const [phase, setPhase] = useState<"shake" | "open">("shake");
  useEffect(() => {
    const t1 = setTimeout(() => { setPhase("open"); play("chest"); }, 900);
    const t2 = setTimeout(() => { for (let i = 0; i < Math.min(gems, 8); i++) setTimeout(() => play("gem"), i * 70); }, 1300);
    return () => { clearTimeout(t1); clearTimeout(t2); };
  }, [gems]);
  return (
    <motion.div role="dialog" aria-modal className="fixed inset-0 z-50 grid place-items-center bg-black/55" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={phase === "open" ? onDone : undefined}>
      <div className="flex flex-col items-center gap-6">
        <motion.div className="relative grid h-44 w-44 place-items-center rounded-[34%] bg-gold-soft"
          animate={phase === "shake" ? { rotate: [0, -8, 8, -10, 10, -6, 0], scale: [1, 1.05, 1] } : { scale: [1, 1.25, 1] }}
          transition={phase === "shake" ? { duration: 0.9 } : { duration: 0.4 }}>
          <motion.div animate={phase === "open" ? { y: -26, rotate: -18 } : {}} transition={{ type: "spring", stiffness: 300, damping: 10 }}>
            <Gift size={110} className="text-gold-btn" strokeWidth={1.8} />
          </motion.div>
          <AnimatePresence>
            {phase === "open" && Array.from({ length: 10 }).map((_, i) => (
              <motion.span key={i} className="absolute" initial={{ x: 0, y: 0, scale: 0.4, opacity: 1 }}
                animate={{ x: [0, (i - 5) * 26, (i - 5) * 60], y: [0, -90 - (i % 3) * 30, -window.innerHeight / 2], scale: [0.4, 1.2, 0.6], opacity: [1, 1, 0] }}
                transition={{ duration: 1.1, delay: 0.05 * i, ease: "easeIn", times: [0, 0.35, 1] }}>
                <GemIcon size={30} />
              </motion.span>
            ))}
          </AnimatePresence>
        </motion.div>
        <AnimatePresence>
          {phase === "open" && (
            <motion.div className="text-center text-white" initial={{ y: 20, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ delay: 0.25 }}>
              <p dir="ltr" className="flex items-center justify-center gap-2 text-[30px] font-extrabold"><GemIcon size={30} />+{gems}</p>
              <button autoFocus className="btn3d gold mt-6 min-w-[200px]" onClick={onDone}>رائع!</button>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </motion.div>
  );
}

/** Number that flips from `from` to `to` (streak counter). */
export function FlipNumber({ from, to, className = "" }: { from: number; to: number; className?: string }) {
  const [v, setV] = useState(from);
  useEffect(() => { const t = setTimeout(() => setV(to), 650); return () => clearTimeout(t); }, [to]);
  return (
    <span className={`relative inline-block overflow-hidden ${className}`}>
      <AnimatePresence mode="popLayout" initial={false}>
        <motion.span key={v} className="inline-block" initial={{ y: "100%", opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: "-100%", opacity: 0 }} transition={{ type: "spring", stiffness: 300, damping: 20 }}>{v}</motion.span>
      </AnimatePresence>
    </span>
  );
}

/** Text that types itself in, letter by letter (onboarding speech bubbles). Whole text stays available to screen readers. */
export function Typewriter({ text, speed = 28 }: { text: string; speed?: number }) {
  const [st, setSt] = useState({ text, n: 0 });
  if (st.text !== text) setSt({ text, n: 0 }); // restart when the text changes
  const reduce = useApp((s) => s.settings?.reducedMotion);
  useEffect(() => {
    if (reduce) return;
    const id = setInterval(() => setSt((p) => { if (p.n >= p.text.length) { clearInterval(id); return p; } return { ...p, n: p.n + 1 }; }), speed);
    return () => clearInterval(id);
  }, [text, speed, reduce]);
  const n = reduce ? text.length : st.n;
  return (
    <span aria-label={text}>
      <span aria-hidden>{text.slice(0, n)}</span>
      <span aria-hidden className="invisible">{text.slice(n)}</span>
    </span>
  );
}
