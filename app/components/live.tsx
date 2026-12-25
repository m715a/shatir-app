"use client";
// Pieces of the friends' room: who is where, ready-made faces, the settings form, the race, reading together and the result.
import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { BookOpen, Check, Coffee, Crown, Flag, Flame, Laugh, MoreVertical, PartyPopper, Swords, ThumbsUp, Timer, Trophy, X, Zap } from "lucide-react";
import { Avatar, GemIcon } from "./ui";
import { Confetti } from "./fx";
import { Rosette } from "./glaze";
import { chip, Sheet } from "./uni";
import { StudentSheet } from "./student-sheet";
import { cardsAr, forecast, live, minutesAr, pagesAr, ranked, unitAr, useServerNow, RACE_MINUTES, READ_MINUTES, READ_PAGES, type Card, type Member, type Room, type Settings } from "@/lib/live";
import { buildDeck } from "@/lib/deck";
import { metaOf, subjectsFor } from "@/lib/subjects";
import { gemsAr } from "@/lib/ar";
import { useApp } from "@/lib/store";
import { play } from "@/lib/sound";

const FACES = [{ I: ThumbsUp, t: "عاشت إيدك", c: "text-info" }, { I: Flame, t: "نار", c: "text-streak" }, { I: Laugh, t: "ضحكة", c: "text-gold-btn" }, { I: PartyPopper, t: "مبروك", c: "text-accent" }, { I: Zap, t: "أسرع", c: "text-gem" }, { I: Coffee, t: "استراحة", c: "text-muted" }];

export function FaceBar({ room }: { room: Room }) {
  const [wait, setWait] = useState(false);
  const send = (n: number) => { setWait(true); setTimeout(() => setWait(false), 1200); void live("react", { p_code: room.code, p_n: n }); };
  return <div className="flex justify-center gap-1.5" role="group" aria-label="تفاعل">{FACES.map((f, n) => <button key={n} disabled={wait} onClick={() => send(n)} aria-label={f.t} className={`grid h-11 w-11 place-items-center rounded-xl border-2 border-line transition-transform hover:bg-surface active:scale-90 disabled:opacity-50 ${f.c}`}><f.I size={22} /></button>)}</div>;
}
function Face({ m }: { m: Member }) {
  const f = m.react === null ? null : FACES[m.react];
  return <AnimatePresence>{f && <motion.span key={m.react_at} initial={{ scale: 0, y: 6 }} animate={{ scale: 1, y: -4 }} exit={{ scale: 0, opacity: 0 }} transition={{ type: "spring", stiffness: 500, damping: 16 }} aria-label={f.t}
    className={`absolute -top-3 end-[-8px] z-10 grid h-7 w-7 place-items-center rounded-full border-2 border-line bg-bg ${f.c}`}><f.I size={16} /></motion.span>}</AnimatePresence>;
}
const Pic = ({ m, size }: { m: Member; size: number }) => <span className={`relative inline-block ${m.here ? "" : "opacity-45"}`}>{m.me ? <Avatar size={size} /> : <Avatar size={size} src={m.avatar || "color:#1f3fb5"} name={m.name} />}<Face m={m} /></span>;
const nameOf = (m: Member) => (m.me ? "أنت" : m.name);

/** Everyone in the waiting room. */
export function Members({ room, onChange }: { room: Room; onChange: (r?: Room) => void }) {
  const [pick, setPick] = useState<Member | null>(null);
  const kick = async (m: Member) => { setPick(null); const r = await live("kick", { p_code: room.code, p_user: m.id }); onChange(r.data); };
  const [more, setMore] = useState<Member | null>(null);
  return (<>
    <ul className="grid w-full grid-cols-2 gap-3">
      <AnimatePresence>{room.members.map((m) => (
        <motion.li key={m.id} layout initial={{ scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.6, opacity: 0 }} transition={{ type: "spring", stiffness: 380, damping: 24 }} className={`card relative flex flex-col items-center gap-1.5 p-4 ${m.me ? "!border-accent" : ""}`}>
          <Pic m={m} size={56} />
          <span className="flex max-w-full items-center gap-1 font-extrabold text-strong">{m.host && <Crown size={16} className="shrink-0 text-gold-btn" aria-label="صاحب الغرفة" />}<span className="truncate">{nameOf(m)}</span></span>
          <span className="flex items-center gap-1 text-[13px] font-bold text-muted">{!m.here ? "طلع شوية" : m.wins ? <><Trophy size={14} className="text-gold-btn" />{m.wins} فوز</> : "جاهز"}</span>
          {!m.me && <button onClick={() => (room.host ? setPick(m) : setMore(m))} aria-label={`خيارات ${m.name}`} className="absolute end-0 top-0 grid h-10 w-10 place-items-center text-muted"><MoreVertical size={18} /></button>}
        </motion.li>))}</AnimatePresence>
    </ul>
    <AnimatePresence>
      {pick && <Sheet key="host" title={pick.name} onClose={() => setPick(null)}><div className="space-y-3"><button className="btn3d secondary w-full" onClick={() => void kick(pick)}>طلّعه من الغرفة</button><button className="btn3d secondary w-full" onClick={() => { setMore(pick); setPick(null); }}>بلّغ أو احظر</button></div></Sheet>}
      {more && <StudentSheet key="more" r={more} onClose={() => setMore(null)} onChange={() => onChange()} />}
    </AnimatePresence>
  </>);
}

/** One lane per student: where they are now, and the flag where they will be when the time ends. */
export function Lanes({ room, now, most = 8 }: { room: Room; now: number; most?: number }) {
  const order = ranked(room), place = new Map(order.map((m, i) => [m.id, i + 1]));
  const seen = new Set([...order.filter((m) => m.me), ...order.filter((m) => !m.me).slice(0, most - 1)]);
  return (
    <ul className="w-full space-y-2">
      {room.members.filter((m) => seen.has(m)).map((m) => {
        const p = m.done / room.total, f = forecast(room, m, now);
        return (
          <li key={m.id} aria-label={`${nameOf(m)}: ${m.done} من ${room.total}`} className="flex items-center gap-2">
            <span className={`w-5 text-center font-extrabold ${place.get(m.id) === 1 && m.done ? "text-gold-btn" : "text-muted"}`}>{place.get(m.id)}</span>
            <span className={`w-14 truncate text-[13px] font-extrabold ${m.me ? "text-accent" : "text-strong"}`}>{nameOf(m)}</span>
            <span className="relative h-8 flex-1">
              <span className="absolute inset-x-0 top-1/2 h-3 -translate-y-1/2 overflow-hidden rounded-full bg-locked"><motion.span className="block h-full rounded-full" initial={false} animate={{ width: `${p * 100}%` }} transition={{ type: "spring", stiffness: 120, damping: 20 }} style={{ background: m.finished ? "var(--success-btn)" : m.me ? "var(--accent)" : "var(--info-btn)" }} /></span>
              {f !== null && !m.finished && <motion.span aria-hidden title="المتوقع بنهاية الوقت" className="absolute top-0 text-muted" animate={{ insetInlineStart: `calc(${f / room.total} * (100% - 14px))` }} transition={{ type: "spring", stiffness: 80, damping: 20 }}><Flag size={14} /></motion.span>}
              <motion.span className="absolute top-0" animate={{ insetInlineStart: `calc(${p} * (100% - 32px))` }} initial={false} transition={{ type: "spring", stiffness: 160, damping: 18 }}><Pic m={m} size={32} /></motion.span>
            </span>
            <span dir="ltr" className="w-11 text-center text-[14px] font-extrabold text-muted">{room.mode === "race" ? m.score : `${m.done}/${room.total}`}</span>
          </li>);
      })}
    </ul>
  );
}

/** «سارة قدامك بـ 40 نقطة» */
export function Standing({ room }: { room: Room }) {
  const o = ranked(room), i = o.findIndex((m) => m.me), me = o[i]; if (!me || o.length < 2 || o.every((m) => !m.done)) return null;
  if (!me.done && i && !o[i - 1].done) return null;
  const gap = i ? o[i - 1].score - me.score : me.score - o[1].score, other = i ? o[i - 1] : o[1];
  const text = !gap ? `أنت و${other.name} راس براس!` : i ? `${other.name} قدامك بـ ${unitAr(room, gap)}` : `أنت الأول، و${other.name} وراك بـ ${unitAr(room, gap)}`;
  return <motion.p key={`${i}`} role="status" initial={{ scale: 0.85, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} className={`mx-auto w-fit rounded-xl px-3 py-1.5 text-center text-[14px] font-extrabold ${i ? "bg-info-soft text-info" : "bg-gold-soft text-gold"}`}>{text}</motion.p>;
}

function Bar({ room, now, onQuit }: { room: Room; now: number; onQuit: () => void }) {
  const end = Date.parse(room.ends_at!), all = end - Date.parse(room.starts_at!), left = now ? Math.min(all, Math.max(0, end - now)) : all, low = left < 10_000, s = Math.ceil(left / 1000);
  return (
    <header className="flex items-center gap-4">
      <button onClick={onQuit} aria-label="اطلع من الغرفة" className="grid h-11 w-11 place-items-center text-muted"><X strokeWidth={3} /></button>
      <div className="h-4 flex-1 overflow-hidden rounded-[4px] bg-locked"><div className="brick h-full rounded-[4px]" style={{ width: `${(left / all) * 100}%`, background: low ? "var(--danger-btn)" : "var(--info-btn)", transition: "width .2s linear, background .3s" }} /></div>
      <span role="timer" className={`flex w-[74px] items-center gap-1 text-[18px] font-extrabold ${low ? "text-danger" : "text-info"}`}><Timer size={20} /><span dir="ltr">{Math.floor(s / 60)}:{String(s % 60).padStart(2, "0")}</span></span>
    </header>
  );
}

function Countdown({ ms }: { ms: number }) {
  const n = Math.ceil(ms / 1000); useEffect(() => { play("tick"); }, [n]);
  return <div className="grid min-h-dvh place-items-center text-center"><div><p className="text-[22px] font-extrabold text-muted">استعدوا</p>
    <motion.p key={n} initial={{ scale: 2.2, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ type: "spring", stiffness: 260, damping: 18 }} className="display mt-3 text-[140px] !leading-none text-accent">{n > 3 ? "…" : Math.max(1, n)}</motion.p></div></div>;
}

type Play = { room: Room; deck: Card[] | null; offset: number; take: (r: Room) => void; onQuit: () => void };
/** A running round: countdown, then the race or the reading. */
export function Round(p: Play) {
  const now = useServerNow(p.offset, 200), wait = now ? Date.parse(p.room.starts_at!) - now : 1;
  if (!now || (!p.deck && !p.room.book)) return <div className="grid min-h-dvh place-items-center font-extrabold text-muted" aria-busy>نجهّز الجولة…</div>;
  if (wait > 0) return <Countdown ms={wait} />;
  const me = p.room.members.find((m) => m.me);
  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-[600px] flex-col px-4 pb-8 pt-5">
      <Bar room={p.room} now={now} onQuit={p.onQuit} />
      <div className="mt-4 space-y-3"><Lanes room={p.room} now={now} most={me?.finished || p.room.mode === "read" ? 8 : 4} /><Standing room={p.room} /></div>
      {p.room.mode === "race" ? <Race {...p} deck={p.deck!} now={now} /> : <Read {...p} now={now} />}
    </div>
  );
}

function Waiting({ room, text }: { room: Room; text: string }) {
  return <div className="flex flex-1 flex-col items-center justify-center gap-5 text-center"><Rosette size={110} bloom petals={Array.from({ length: 10 }, (_, k) => (k % 2 ? "var(--info-btn)" : "var(--accent)"))} /><div><h1 className="text-[26px] text-strong">{text}</h1><p className="mt-1 text-muted">ننتظر الباقين أو نهاية الوقت. شجّعهم!</p></div><FaceBar room={room} /></div>;
}

function Race({ room, deck, take, now }: Play & { deck: Card[]; now: number }) {
  const me = room.members.find((m) => m.me)!;
  const [i, setI] = useState(me.done), [pick, setPick] = useState<number | null>(null), [said, setSaid] = useState<{ ok: boolean; answer: number; points: number } | null>(null), [slow, setSlow] = useState(false);
  const alive = useRef(true); useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  useEffect(() => {
    const key = (e: KeyboardEvent) => { const n = Number(e.key); if (n >= 1 && n <= 4) document.querySelectorAll<HTMLButtonElement>("[data-opt]")[n - 1]?.click(); };
    window.addEventListener("keydown", key); return () => window.removeEventListener("keydown", key);
  }, []);
  const q = deck[i];
  if (!q) return <Waiting room={room} text={`خلصت! ${me.correct} صح من ${room.total}`} />;
  const answer = async (k: number) => {
    if (pick !== null || now > Date.parse(room.ends_at!)) return;
    setPick(k); setSlow(false);
    const r = await live<{ ok: boolean; answer: number; points: number; room: Room }>("answer", { p_code: room.code, p_i: i, p_choice: k }); if (!alive.current) return;
    if (!r.data) {                                    // lost on the way: ask what the server has before going on
      const s = await live("state", { p_code: room.code, p_deck: false }); if (!alive.current) return;
      if (s.data) { take(s.data); setI(s.data.members.find((m) => m.me)?.done ?? i); } else setSlow(true);
      setPick(null); return;
    }
    setSaid(r.data); play(r.data.ok ? "correct" : "wrong"); take(r.data.room);
    setTimeout(() => { if (!alive.current) return; setSaid(null); setPick(null); setI((n) => n + 1); }, r.data.ok ? 380 : 1100);
  };
  return (
    <main key={i} className="flex flex-1 flex-col justify-center pt-4">
      <div className="mb-3 flex h-8 items-center justify-center gap-2 text-[14px] font-extrabold text-muted">
        <span>سؤال {i + 1} من {deck.length}</span>
        <AnimatePresence>{said && <motion.span initial={{ y: 12, opacity: 0, scale: 0.6 }} animate={{ y: 0, opacity: 1, scale: 1 }} exit={{ opacity: 0 }} dir="ltr" className={`rounded-lg px-2.5 py-1 ${said.ok ? "bg-success-soft text-success" : "bg-danger-soft text-danger"}`}>{said.points > 0 ? "+" : "−"}{Math.abs(said.points)}</motion.span>}</AnimatePresence>
        {!said && me.combo >= 2 && <span className="flex items-center gap-1 rounded-lg bg-gold-soft px-2.5 py-1 text-gold"><Flame size={16} />{me.combo} ورا بعض</span>}
      </div>
      {q.h && <p className="naskh mb-2 text-center text-[24px] text-strong">{q.h}</p>}
      <h1 className="q text-center text-[23px] font-extrabold leading-snug text-strong">{q.q}</h1>
      <div className="mt-6 flex flex-col gap-3">
        {q.o.map((o, k) => <button key={k} data-opt onClick={() => void answer(k)} data-state={said ? (k === said.answer ? (k === pick ? "correct" : "answer") : k === pick ? "wrong" : undefined) : k === pick ? "selected" : undefined}
          style={{ "--d": `${k * 30}ms` } as React.CSSProperties} className="choice settle min-h-[58px] px-4 py-3 !text-center text-[18px] font-bold">{o}</button>)}
      </div>
      {slow && <p role="alert" className="mt-4 text-center font-bold text-danger">النت ضعيف. اضغط جوابك مرة ثانية.</p>}
    </main>
  );
}

function Read({ room, deck, take, now }: Play & { now: number }) {
  const me = room.members.find((m) => m.me)!, [open, setOpen] = useState(false), [busy, setBusy] = useState(false), [note, setNote] = useState("");
  useEffect(() => { // the phone stays lit beside the book
    let lock: WakeLockSentinel | null = null, off = false;
    void navigator.wakeLock?.request("screen").then((l) => { if (off) void l.release(); else lock = l; }).catch(() => {});
    return () => { off = true; void lock?.release(); };
  }, []);
  if (me.finished) return <Waiting room={room} text={`وصلت الهدف! ${unitAr(room, room.total)}`} />;
  const f = forecast(room, me, now), c = deck?.[me.done];
  const step = async () => {
    setBusy(true); setNote(""); const r = await live("step", { p_code: room.code }); setBusy(false);
    if (!r.data) { setNote("ما وصل. تأكد من النت وجرّب مرة ثانية."); return; }
    if ((r.data.members.find((m) => m.me)?.done ?? 0) > me.done) { play("correct"); setOpen(false); } else setNote(room.book ? "بهاي السرعة؟ اقرأ الصفحة على راحتك وبعدها سجّلها." : "اقرأها أول، وبعدها كمّل.");
    take(r.data);
  };
  return (
    <main className="flex flex-1 flex-col justify-center gap-5 pt-5 text-center">
      {c ? (
        <motion.div key={me.done} initial={{ opacity: 0, x: -24 }} animate={{ opacity: 1, x: 0 }} className="card p-6">
          {c.h && <p className="naskh mb-2 text-[22px] text-strong">{c.h}</p>}<h1 className="q text-[21px] font-extrabold leading-snug text-strong">{c.q}</h1>
          {open ? <motion.p initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="mt-4 rounded-xl bg-success-soft p-3 text-[19px] font-extrabold text-success">{c.o[c.a ?? 0]}</motion.p> : <button className="btn3d secondary mt-5 w-full" onClick={() => setOpen(true)}>اكشف الجواب</button>}
        </motion.div>
      ) : <div><motion.p key={me.done} initial={{ scale: 1.3 }} animate={{ scale: 1 }} className="display text-[84px] !leading-none text-strong">{me.done}</motion.p><p className="mt-1 text-muted">من {pagesAr(room.total)}. اقرأ من كتابك، وسجّل كل صفحة تخلصها.</p></div>}
      {f !== null && <p className="flex items-center justify-center gap-1.5 font-extrabold text-info"><Flag size={18} />{f >= room.total ? "بهاي السرعة توصل الهدف قبل الوقت" : `بهاي السرعة توصل ${unitAr(room, f)} بنهاية الوقت`}</p>}
      {(!c || open) && <button disabled={busy} className="btn3d w-full" onClick={() => void step()}><Check size={20} className="inline" /> {c ? "فهمتها، التالي" : "خلصت صفحة"}</button>}
      {note && <p role="status" className="font-bold text-gold">{note}</p>}
      <FaceBar room={room} />
    </main>
  );
}

/** The result: stand, prizes, and everybody's numbers. */
export function Result({ room, children }: { room: Room; children: React.ReactNode }) {
  const o = ranked(room), me = room.members.find((m) => m.me), top = o.filter((m) => m.rank).slice(0, 3), won = me?.rank === 1;
  const stand = [top[1], top[0], top[2]].filter(Boolean) as Member[], tall: Record<number, string> = { 1: "h-28 bg-gold-btn", 2: "h-20 bg-info-btn", 3: "h-14 bg-accent" };
  return (
    <div className="mx-auto w-full max-w-[520px] px-4 pb-10 pt-8 text-center">
      {(won || !!me?.gems) && <Confetti />}
      <h1 className="text-[32px] text-strong">{room.mode === "read" ? (me && me.done >= room.total ? "وصلت الهدف!" : "خلص وقت القراءة") : won ? "أنت الأول!" : me?.rank ? `ترتيبك ${me.rank} من ${o.length}` : "خلص السباق"}</h1>
      {me && !!me.gems && <motion.p initial={{ scale: 0.4, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ type: "spring", stiffness: 300, damping: 14, delay: 0.5 }} className="mx-auto mt-3 flex w-fit items-center gap-2 rounded-2xl bg-info-soft px-4 py-2 text-[18px] font-extrabold text-gem"><GemIcon />ربحت {gemsAr(me.gems)}</motion.p>}
      {stand.length > 0 && (
        <div className="mt-8 flex items-end justify-center gap-3" aria-hidden>
          {stand.map((m) => (
            <div key={m.id} className="flex w-24 flex-col items-center gap-2">
              <motion.span initial={{ y: -30, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ delay: 0.25 * (4 - m.rank!), type: "spring", stiffness: 260, damping: 16 }} className="flex flex-col items-center gap-1">{m.rank === 1 && <Crown className="text-gold-btn" />}<Pic m={m} size={52} /><span className="w-24 truncate text-[14px] font-extrabold text-strong">{nameOf(m)}</span></motion.span>
              <motion.span initial={{ scaleY: 0 }} animate={{ scaleY: 1 }} transition={{ delay: 0.2 * (3 - m.rank!), duration: 0.4 }} style={{ transformOrigin: "bottom" }} className={`brick grid w-full place-items-center rounded-t-2xl text-[30px] font-extrabold text-white ${tall[m.rank!]}`}>{m.rank}</motion.span>
            </div>))}
        </div>)}
      <ol className="card divide-y-2 divide-line text-start">
        {o.map((m, i) => <li key={m.id} className="flex items-center gap-3 px-4 py-3"><span className="w-5 text-center font-extrabold text-muted">{i + 1}</span><Pic m={m} size={36} /><span className={`flex-1 truncate font-bold ${m.me ? "text-accent" : "text-strong"}`}>{nameOf(m)}</span>
          <span className="text-[14px] font-bold text-muted">{room.mode === "race" ? `${m.correct} صح، ${unitAr(room, m.score)}` : unitAr(room, m.done)}</span>{m.gems > 0 && <span className="flex items-center gap-1 font-extrabold text-gem"><GemIcon size={16} />{m.gems}</span>}</li>)}
      </ol>
      <p className="mt-3 text-[13px] text-muted">{room.mode === "race" ? "الجوائز: 15 للأول، 10 للثاني، 5 للثالث، 3 للباقين." : "الجائزة: 10 جواهر لكل واحد يوصل الهدف."} لازم اثنين على الأقل يكملون نص الجولة، وخمس جوائز باليوم أكثر شي.</p>
      <div className="mt-5"><FaceBar room={room} /></div>
      <div className="mt-5 space-y-3">{children}</div>
    </div>
  );
}

/** What to play, from which subject and for how long. */
export function SettingsForm({ busy, label, onGo }: { busy: boolean; label: string; onGo: (s: Settings) => void }) {
  const profile = useApp((s) => s.profile), own = useApp((s) => s.subjects), uni = profile.role === "university";
  const subjects = uni ? own.map((x) => ({ id: x.id, title: x.title })) : profile.stage ? subjectsFor(profile.stage, profile.branch).map((id) => ({ id: id as string, title: metaOf(id).title })) : [];
  const [mode, setMode] = useState<"race" | "read">("race"), [only, setOnly] = useState<string | null>(null), [race, setRace] = useState(3), [read, setRead] = useState(25), [book, setBook] = useState(true), [pages, setPages] = useState(10), [err, setErr] = useState("");
  const cards = mode === "race" || !book;
  const go = () => {
    setErr(""); const from = only ?? (uni ? subjects[0]?.id : undefined), title = subjects.find((x) => x.id === from)?.title ?? (cards ? "مواد متنوعة" : "");
    const deck = cards ? buildDeck(from, 30).slice(0, 30).map((q) => ({ q: q.q, ...(q.hint ? { h: q.hint } : {}), o: q.options, a: q.answer })) : null;
    if (deck && deck.length < 5) { setErr(uni && !own.length ? "ارفع محاضرة بموادك أول، حتى يصير عندنا أسئلة." : "الأسئلة قليلة بهذا الاختيار. كمّل درس بهاي المادة، أو اختار غيرها."); return; }
    onGo({ mode, title, minutes: mode === "race" ? race : read, pages: cards ? null : pages, deck });
  };
  const Row = ({ name, children }: { name: string; children: React.ReactNode }) => <fieldset><legend className="mb-2 font-extrabold text-strong">{name}</legend><div className="flex flex-wrap gap-2">{children}</div></fieldset>;
  return (
    <div className="space-y-5 text-start">
      <div className="grid grid-cols-2 gap-3">
        {([["race", "سباق أسئلة", "نفس الأسئلة، والأسرع والأدق يفوز", Swords], ["read", "نقرأ سوية", "وقت واحد، وكلكم توصلون الهدف", BookOpen]] as const).map(([k, t, d, Icon]) => (
          <button key={k} aria-pressed={mode === k} onClick={() => setMode(k)} className={`card flex flex-col items-center gap-2 p-4 text-center ${mode === k ? "!border-accent !bg-accent-soft" : ""}`}><Icon size={32} className={mode === k ? "text-accent" : "text-muted"} /><span className="font-extrabold text-strong">{t}</span><span className="text-[13px] text-muted">{d}</span></button>))}
      </div>
      {mode === "read" && Row({ name: "منين تقرون؟", children: <><button className={chip(book)} aria-pressed={book} onClick={() => setBook(true)}>من كتابنا</button><button className={chip(!book)} aria-pressed={!book} onClick={() => setBook(false)}>بطاقات من التطبيق</button></> })}
      {cards && subjects.length > 0 && Row({ name: "المادة", children: <>{!uni && <button className={chip(!only)} aria-pressed={!only} onClick={() => setOnly(null)}>من كل اللي درسته</button>}{subjects.map((x, i) => { const on = only === x.id || (uni && !only && i === 0); return <button key={x.id} className={`${chip(on)} max-w-full truncate`} aria-pressed={on} onClick={() => setOnly(x.id)}>{x.title}</button>; })}</> })}
      {!cards && Row({ name: "الهدف", children: READ_PAGES.map((n) => <button key={n} className={chip(pages === n)} aria-pressed={pages === n} onClick={() => setPages(n)}>{pagesAr(n)}</button>) })}
      {Row({ name: "الوقت", children: mode === "race" ? RACE_MINUTES.map((n) => <button key={n} className={chip(race === n)} aria-pressed={race === n} onClick={() => setRace(n)}>{minutesAr(n)}</button>) : READ_MINUTES.map((n) => <button key={n} className={chip(read === n)} aria-pressed={read === n} onClick={() => setRead(n)}>{minutesAr(n)}</button>) })}
      {err && <p role="alert" className="font-bold text-danger">{err}</p>}
      <button disabled={busy} className="btn3d w-full" onClick={go}>{busy ? "لحظة…" : label}</button>
    </div>
  );
}
export const roomLine = (r: Room) => `${r.mode === "race" ? "سباق أسئلة" : "قراءة سوية"}${r.title ? `، ${r.title}` : ""}، ${r.mode === "race" ? `${r.total} سؤال` : r.book ? pagesAr(r.total) : cardsAr(r.total)} بـ ${minutesAr(r.minutes)}`;
