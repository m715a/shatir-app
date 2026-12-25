"use client";
// Knows what the student is holding. <html data-device="phone|tablet|desktop" data-input="touch|mouse" data-app> is set before the
// first paint (lib/device-script.ts) and kept current when the window is resized, turned, or a mouse is connected.
import { useSyncExternalStore } from "react";

export type Device = { kind: "phone" | "tablet" | "desktop"; touch: boolean; app: boolean };
const SERVER: Device = { kind: "phone", touch: true, app: false };
let last = SERVER;
function read(): Device {
  const d = document.documentElement.dataset; const next: Device = { kind: (d.device as Device["kind"]) ?? "desktop", touch: d.input === "touch", app: d.app === "1" };
  return (last = last.kind === next.kind && last.touch === next.touch && last.app === next.app ? last : next);
}
function subscribe(cb: () => void) {
  const on = () => { try { (window as unknown as { __device?: () => void }).__device?.(); } catch { /* very old browser: keep what we have */ } cb(); };
  const q = window.matchMedia("(pointer: coarse)");
  window.addEventListener("resize", on); q.addEventListener?.("change", on);
  return () => { window.removeEventListener("resize", on); q.removeEventListener?.("change", on); };
}
export const useDevice = () => useSyncExternalStore(subscribe, read, () => SERVER);
export const deviceNow = (): Device => (typeof document === "undefined" ? SERVER : read());
