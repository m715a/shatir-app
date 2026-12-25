// Friends online. The server owns the questions' answers, the clock, the points and the prizes (migration 14); this file asks it and follows the room.
import { useCallback, useEffect, useRef, useState } from "react";
import { supabase, supabaseConfigured } from "./supabase/client";
import { countAr } from "./ar";

export type Card = { q: string; h?: string; o: string[]; a?: number };
export type Member = { id: string; me: boolean; host: boolean; name: string; avatar: string; blocked: boolean; wins: number; here: boolean; done: number; correct: number; score: number; combo: number; finished: boolean; rank: number | null; gems: number; react: number | null; react_at: string | null };
export type Room = { code: string; mode: "race" | "read"; title: string; minutes: number; total: number; status: "lobby" | "run" | "done"; round: number; book: boolean; starts_at: string | null; ends_at: string | null; now: string; host: boolean; deck: Card[] | null; members: Member[] };
export type Settings = { mode: "race" | "read"; title: string; minutes: number; pages: number | null; deck: Card[] | null };
export const RACE_MINUTES = [2, 3, 5], READ_MINUTES = [10, 15, 25, 45], READ_PAGES = [5, 10, 20, 30];

const WHY: [RegExp, string][] = [
  [/no room/, "ماكو غرفة بهذا الكود، أو انغلقت. تأكد من الكود."], [/full/, "الغرفة ممتلئة. ثمانية طلاب أكثر شي."], [/cannot join/, "ما تكدر تدخل هاي الغرفة."],
  [/too many/, "محاولات هواية. انتظر شوية وجرّب."], [/need two/, "لازم صديق واحد على الأقل موجود بالغرفة."], [/few questions/, "الأسئلة قليلة بهاي المادة. كمّل درس بيها، أو اختار مادة ثانية."], [/suspended/, "حسابك موقوف."],
];
export const why = (e: string) => WHY.find(([re]) => re.test(e))?.[1] ?? "ما وصل الطلب. تأكد من النت وجرّب مرة ثانية.";

export type Reply<T> = { data: T; error?: undefined } | { data?: undefined; error: string };
export async function live<T = Room>(fn: string, args: Record<string, unknown>): Promise<Reply<T>> {
  if (!supabaseConfigured) return { error: "offline" };
  try {
    const { data, error } = await supabase().rpc(`live_${fn}`, args);
    if (error) return { error: error.message || "offline" };
    const said = (data as { error?: string } | null)?.error; return said ? { error: said } : { data: data as T };
  } catch { return { error: "offline" }; }
}
export const settingsArgs = (s: Settings) => ({ p_mode: s.mode, p_title: s.title, p_minutes: s.minutes, p_pages: s.pages, p_deck: s.deck });

export const pointsAr = (n: number) => countAr(n, ["نقطة", "نقطتين", "نقاط", "نقطة"]);
export const pagesAr = (n: number) => countAr(n, ["صفحة", "صفحتين", "صفحات", "صفحة"]);
export const cardsAr = (n: number) => countAr(n, ["بطاقة", "بطاقتين", "بطاقات", "بطاقة"]);
export const minutesAr = (n: number) => countAr(n, ["دقيقة", "دقيقتين", "دقائق", "دقيقة"]);
export const unitAr = (r: Room, n: number) => (r.mode === "race" ? pointsAr : r.book ? pagesAr : cardsAr)(n);

/** Where a student will be when the time ends, at the speed so far. Null while it is too early to say. */
export function forecast(r: Room, m: Member, now: number): number | null {
  if (r.status !== "run" || !r.starts_at || !r.ends_at) return null;
  if (m.finished) return r.total;
  const gone = now - Date.parse(r.starts_at), all = Date.parse(r.ends_at) - Date.parse(r.starts_at);
  return m.done < 2 || gone < 8000 ? null : Math.min(r.total, Math.max(m.done, Math.round((m.done / gone) * all)));
}
export const ranked = (r: Room) => [...r.members].sort((a, b) => (a.rank ?? 99) - (b.rank ?? 99) || b.score - a.score || b.done - a.done);

/** Follows one room: asks the server again and again, faster while racing. `offset` turns this device's clock into the server's. */
export function useRoom(onGone: (text: string) => void) {
  const [room, setRoom] = useState<Room | null>(null), [cards, setCards] = useState<{ key: string; list: Card[] } | null>(null);
  const [offset, setOffset] = useState<number | null>(null), [lost, setLost] = useState(false);
  const gone = useRef(onGone); useEffect(() => { gone.current = onGone; });
  const take = useCallback((v: Room) => {
    const o = Date.parse(v.now) - Date.now(); setOffset((x) => (x === null ? o : Math.max(x, o)));       // the quickest reply is the most exact one
    setRoom((r) => (r && r.code === v.code && Date.parse(r.now) > Date.parse(v.now) ? r : v)); setLost(false);   // a late reply never takes us back
    if (v.deck) setCards({ key: `${v.code}:${v.round}`, list: v.deck });
  }, []);
  const drop = useCallback(() => { setRoom(null); setCards(null); }, []);
  const code = room?.code, key = room ? `${room.code}:${room.round}` : "", deck = cards && cards.key === key ? cards.list : null;
  const need = !!room && room.status !== "lobby" && !room.book && !deck;
  const gap = !room ? 0 : room.status === "done" ? 3500 : room.status === "lobby" ? 2000 : room.mode === "race" ? 1200 : 3000;
  useEffect(() => {
    if (!code) return;
    let alive = true, busy = false, t: ReturnType<typeof setTimeout>;
    const ask = async () => {
      clearTimeout(t); if (busy) return; busy = true;
      const r = await live("state", { p_code: code, p_deck: need }); busy = false; if (!alive) return;
      if (r.data) take(r.data); else if (/no room|suspended/.test(r.error)) { drop(); gone.current(why(r.error)); return; } else setLost(true);
      t = setTimeout(ask, gap);
    };
    t = setTimeout(ask, need ? 0 : gap);
    const back = () => { if (!document.hidden) void ask(); }; document.addEventListener("visibilitychange", back);
    return () => { alive = false; clearTimeout(t); document.removeEventListener("visibilitychange", back); };
  }, [code, need, gap, take, drop]);
  return { room, deck, offset: offset ?? 0, lost, take, drop };
}

/** This moment by the server's clock, moving every `ms`. 0 until the first tick. */
export function useServerNow(offset: number, ms: number) {
  const [now, setNow] = useState(0);
  useEffect(() => { const tick = () => setNow(Date.now() + offset); const f = setTimeout(tick, 0), t = setInterval(tick, ms); return () => { clearTimeout(f); clearInterval(t); }; }, [offset, ms]);
  return now;
}
