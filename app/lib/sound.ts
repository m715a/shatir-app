"use client";
// Our own UI sounds, synthesised with the Web Audio API (no audio files, nothing borrowed).
// Respects the "sound" and "haptics" settings. Call play("correct") etc. from event handlers only.
import { NATIVE } from "./native";
import { useApp } from "./store";

export type Sfx = "tap" | "correct" | "wrong" | "combo" | "complete" | "chest" | "gem" | "streak" | "heartLost" | "levelUp" | "tick";

let ctx: AudioContext | null = null;
function ac() {
  if (typeof window === "undefined") return null;
  if (!ctx) {
    const C = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!C) return null;
    ctx = new C();
  }
  if (ctx.state === "suspended") void ctx.resume();
  return ctx;
}

function tone(freq: number, at: number, dur: number, type: OscillatorType = "sine", gain = 0.18, slideTo?: number) {
  const c = ac(); if (!c) return;
  const t = c.currentTime + at;
  const o = c.createOscillator(); const g = c.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, t);
  if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(gain, t + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(c.destination);
  o.start(t); o.stop(t + dur + 0.02);
}

// Maqam-flavoured note set (Bayati-ish) for celebrations — our musical signature.
const N = { D5: 587.3, E5h: 640, F5: 698.5, G5: 784, A5: 880, C6: 1046.5, D6: 1174.7 };

const SFX: Record<Sfx, () => void> = {
  tap: () => tone(520, 0, 0.06, "triangle", 0.08),
  tick: () => tone(1400, 0, 0.03, "square", 0.03),
  correct: () => { tone(N.G5, 0, 0.12, "triangle", 0.16); tone(N.D6, 0.09, 0.22, "triangle", 0.16); },
  wrong: () => { tone(220, 0, 0.16, "sawtooth", 0.05, 180); tone(165, 0.12, 0.22, "triangle", 0.12, 130); },
  heartLost: () => tone(330, 0, 0.25, "sine", 0.12, 160),
  combo: () => [N.D5, N.F5, N.A5, N.D6].forEach((f, i) => tone(f, i * 0.07, 0.16, "triangle", 0.13)),
  complete: () => [N.D5, N.E5h, N.F5, N.G5, N.A5, N.D6].forEach((f, i) => tone(f, i * 0.09, i === 5 ? 0.5 : 0.18, "triangle", 0.14)),
  chest: () => { tone(200, 0, 0.12, "square", 0.05); tone(N.A5, 0.15, 0.15, "triangle", 0.14); tone(N.D6, 0.25, 0.3, "triangle", 0.14); },
  gem: () => tone(1800, 0, 0.08, "sine", 0.08, 2400),
  streak: () => { tone(180, 0, 0.35, "sawtooth", 0.04, 520); tone(N.A5, 0.3, 0.3, "triangle", 0.14); },
  levelUp: () => [N.D5, N.G5, N.A5, N.C6, N.D6].forEach((f, i) => tone(f, i * 0.1, 0.25, "triangle", 0.14)),
};

const HAPTIC: Partial<Record<Sfx, number | number[]>> = { correct: 20, wrong: [40, 40, 40], combo: [20, 30, 20], complete: [30, 40, 60], heartLost: 60, chest: 40 };

/**
 * Synthesised sounds are OFF: the owner found them artificial, and the original app's sounds are copyrighted.
 * To add sounds later, use a licensed/commissioned sound pack: set SOUNDS_ENABLED = true and play audio files here.
 */
const SOUNDS_ENABLED = false;

export function play(name: Sfx) {
  const st = useApp.getState().settings;
  if (SOUNDS_ENABLED && st?.sound !== false) { try { SFX[name](); } catch { /* audio unavailable */ } }
  // browsers only allow vibration after the user has touched the page
  if (NATIVE) { if (st?.haptics !== false && HAPTIC[name]) void import("@capacitor/haptics").then(({ Haptics, NotificationType: T, ImpactStyle: I }) => (name === "wrong" || name === "heartLost" ? Haptics.notification({ type: T.Error }) : name === "complete" ? Haptics.notification({ type: T.Success }) : Haptics.impact({ style: I.Light }))).catch(() => {}); return; }
  if (st?.haptics !== false && typeof navigator !== "undefined" && "vibrate" in navigator && navigator.userActivation?.hasBeenActive !== false && HAPTIC[name]) navigator.vibrate(HAPTIC[name]!);
}
