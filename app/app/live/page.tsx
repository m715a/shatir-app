"use client";
// «تحدّي الأصدقاء»: a private room with a code. Friends race on the same questions or read together against one clock, and see each other move.
import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Copy, Share2, X } from "lucide-react";
import { useRouter } from "@/lib/nav";
import { live, settingsArgs, useRoom, why, type Reply, type Room, type Settings } from "@/lib/live";
import { FaceBar, Members, Result, roomLine, Round, SettingsForm } from "@/components/live";
import { Rosette } from "@/components/glaze";
import { Splash } from "@/components/shell";
import { field, Sheet } from "@/components/uni";
import { useApp, useHydrated } from "@/lib/store";
import { refresh, saveIdentity } from "@/lib/cloud";
import { useSearch } from "@/lib/hooks";
import { siteUrl } from "@/lib/native";
import { shareText } from "@/lib/share";
import { APP_NAME } from "@/lib/brand";
import { track } from "@/lib/behavior";
import { play } from "@/lib/sound";

export default function LivePage() {
  const hydrated = useHydrated(), ready = useApp((s) => s.cloud.ready);
  return hydrated && ready ? <Live /> : <Splash line="نفتح لك الباب…" />;
}
const clean = (t: string) => t.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 6);
const address = (code?: string) => window.history.replaceState(null, "", code ? `/live?code=${code}` : "/live");

function Live() {
  const router = useRouter(), online = useApp((s) => s.cloud.online), onboarded = useApp((s) => s.onboarded), saved = useApp((s) => s.profile.name), avatar = useApp((s) => s.profile.avatar);
  const invited = clean(/[?&]code=([^&]+)/.exec(useSearch())?.[1] ?? "");
  const [typed, setTyped] = useState<string | null>(null), code = typed ?? invited, [name, setName] = useState("");
  const [busy, setBusy] = useState(false), [msg, setMsg] = useState(""), [ask, setAsk] = useState(false), [form, setForm] = useState(false);
  const { room, deck, offset, lost, take, drop } = useRoom((text) => { setMsg(text); address(); });
  const home = () => router.push(onboarded ? "/quests" : "/");

  const enter = async (job: () => Promise<Reply<Room>>, event: string) => {
    setBusy(true); setMsg("");
    if (!saved.trim() && name.trim()) await saveIdentity(name.trim().slice(0, 40), avatar);
    const r = await job(); setBusy(false);
    if (r.data) { take(r.data); address(r.data.code); track(event, { mode: r.data.mode }); } else setMsg(why(r.error));
  };
  const join = (c: string) => enter(() => live("join", { p_code: c }), "live_join");
  // an invitation opens its room by itself, once, when we already know the student's name
  const came = useRef(false), joinRef = useRef(join); useEffect(() => { joinRef.current = join; });
  useEffect(() => { if (came.current || !online || invited.length !== 6 || !saved.trim()) return; const t = setTimeout(() => { came.current = true; void joinRef.current(invited); }, 0); return () => clearTimeout(t); }, [online, invited, saved]);

  const me = room?.members.find((m) => m.me), done = room?.status === "done", key = room ? `${room.code}:${room.round}` : "", gems = me?.gems ?? 0;
  useEffect(() => { if (!done) return; play("complete"); track("live_done"); if (gems) void refresh().catch(() => {}); }, [done, key, gems]);

  const leave = async () => { const c = room?.code; setAsk(false); drop(); address(); if (c) await live("leave", { p_code: c }); };
  const quit = () => setAsk(true);
  const again = async (s: Settings) => { if (!room) return; setBusy(true); const r = await live("again", { p_code: room.code, ...settingsArgs(s) }); setBusy(false); setForm(false); if (r.data) take(r.data); else setMsg(why(r.error)); };
  const start = async () => { if (!room) return; setBusy(true); setMsg(""); const r = await live("start", { p_code: room.code }); setBusy(false); if (r.data) take(r.data); else setMsg(why(r.error)); };

  return (<>
    {!room ? (
      <Shell onClose={home} title="تحدّي الأصدقاء">
        <Rosette size={96} bloom className="mx-auto" petals={Array.from({ length: 12 }, (_, k) => (k % 3 ? "var(--accent)" : "var(--gold-btn)"))} />
        <p className="mt-3 text-center text-muted">افتح غرفة وارسل الكود لأصدقائك، وتشوفون بعض وين وصلتوا لحظة بلحظة.</p>
        {msg && <p role="alert" className="mt-4 rounded-2xl bg-danger-soft px-4 py-3 text-center font-bold text-danger">{msg}</p>}
        {!online ? <p className="card mt-6 p-5 text-center font-bold text-strong">هذا الطور يحتاج إنترنت. تأكد من الاتصال وافتح الصفحة من جديد.</p> : (<>
          {!saved.trim() && <label className="mt-6 block font-extrabold text-strong">اسمك اللي يطلع لأصدقائك<input value={name} maxLength={40} onChange={(e) => setName(e.target.value)} placeholder="اسمك الأول" className={`${field} mt-2`} /></label>}
          <form className="card mt-6 p-5" onSubmit={(e) => { e.preventDefault(); if (code.length === 6) void join(code); }}>
            <label className="font-extrabold text-strong" htmlFor="code">وصلك كود؟</label>
            <div className="mt-2 flex gap-2"><input id="code" dir="ltr" autoComplete="off" autoCapitalize="characters" value={code} onChange={(e) => setTyped(clean(e.target.value))} placeholder="ABC234" className={`${field} min-w-0 text-center text-[22px] font-extrabold tracking-[.2em]`} /><button disabled={busy || code.length !== 6} className="btn3d shrink-0 px-6">ادخل</button></div>
          </form>
          {onboarded && <section className="card mt-4 p-5"><h2 className="display mb-4 text-[22px] text-strong">افتح غرفة جديدة</h2><SettingsForm busy={busy} label="افتح الغرفة" onGo={(s) => void enter(() => live("create", settingsArgs(s)), "live_create")} /></section>}
        </>)}
      </Shell>
    ) : room.status === "run" ? <Round key={key} room={room} deck={deck} offset={offset} take={take} onQuit={quit} />
      : room.status === "done" ? (
        <Result key={key} room={room}>
          {msg && <p role="alert" className="font-bold text-danger">{msg}</p>}
          {room.host ? <button className="btn3d w-full" onClick={() => { setMsg(""); setForm(true); }}>جولة ثانية</button> : <p className="font-bold text-muted">ننتظر {room.members.find((m) => m.host)?.name ?? "صاحب الغرفة"} يفتح جولة ثانية…</p>}
          <button className="w-full py-3 font-extrabold text-muted" onClick={() => void leave().then(home)}>كافي</button>
        </Result>
      ) : <Lobby room={room} busy={busy} msg={msg} onQuit={quit} onStart={() => void start()} onChange={(r) => { if (r) take(r); }} />}
    {lost && room && <p role="status" className="fixed inset-x-0 top-0 z-50 bg-danger-soft py-2 text-center text-[14px] font-extrabold text-danger">النت انقطع، نحاول نرجّعك…</p>}
    <AnimatePresence>
      {ask && <Sheet key="ask" title="تطلع من الغرفة؟" onClose={() => setAsk(false)}><p className="mb-4 text-muted">تكدر ترجع بنفس الكود طول ما الغرفة مفتوحة.</p><div className="space-y-3"><button className="btn3d w-full" onClick={() => setAsk(false)}>أبقى</button><button className="btn3d secondary w-full" onClick={() => void leave()}>اطلع</button></div></Sheet>}
      {form && <Sheet key="form" title="جولة ثانية" onClose={() => setForm(false)}><SettingsForm busy={busy} label="جهّز الجولة" onGo={(s) => void again(s)} /></Sheet>}
    </AnimatePresence>
  </>);
}

function Shell({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  return <div className="mx-auto min-h-dvh w-full max-w-[520px] px-4 pb-10 pt-5"><header className="mb-5 flex items-center gap-3"><button onClick={onClose} aria-label="إغلاق" className="grid h-11 w-11 place-items-center text-muted"><X strokeWidth={3} /></button><h1 className="display text-[28px] text-strong">{title}</h1></header>{children}</div>;
}

function Lobby({ room, busy, msg, onQuit, onStart, onChange }: { room: Room; busy: boolean; msg: string; onQuit: () => void; onStart: () => void; onChange: (r?: Room) => void }) {
  const [note, setNote] = useState(""), url = `${siteUrl()}/live?code=${room.code}`, here = room.members.filter((m) => m.here).length;
  const share = async () => { const r = await shareText(`تعال نتحدى بعض على ${APP_NAME}! كود الغرفة: ${room.code}`, url); setNote(r === "copied" ? "انتسخ الرابط. ارسله لأصدقائك." : r === "failed" ? "ما انتسخ. ارسل الكود بإيدك." : ""); };
  const copy = () => navigator.clipboard.writeText(room.code).then(() => setNote("انتسخ الكود."), () => setNote("ما انتسخ. ارسل الكود بإيدك."));
  return (
    <Shell onClose={onQuit} title={room.round > 1 ? `الجولة ${room.round}` : "غرفتكم"}>
      <div className="brick rounded-2xl bg-accent p-5 text-center text-white">
        <p className="opacity-90">كود الغرفة</p>
        <p dir="ltr" className="mt-1 flex justify-center gap-1.5">{[...room.code].map((c, i) => <motion.span key={i} initial={{ rotateX: 90, opacity: 0 }} animate={{ rotateX: 0, opacity: 1 }} transition={{ delay: i * 0.06 }} className="grid h-12 w-10 place-items-center rounded-xl bg-white/15 text-[26px] font-extrabold">{c}</motion.span>)}</p>
        <p className="mt-3 text-[15px] font-bold opacity-90">{roomLine(room)}</p>
      </div>
      <div className="mt-4 grid grid-cols-2 gap-3"><button className="btn3d secondary flex items-center justify-center gap-2" onClick={() => void share()}><Share2 size={18} />ادعُ صديق</button><button className="btn3d secondary flex items-center justify-center gap-2" onClick={() => void copy()}><Copy size={18} />انسخ الكود</button></div>
      {note && <p role="status" className="mt-3 text-center font-bold text-info">{note}</p>}
      <h2 className="mb-3 mt-6 font-extrabold text-strong">الموجودين <span className="text-muted" dir="ltr">{room.members.length}/8</span></h2>
      <Members room={room} onChange={onChange} />
      <div className="mt-5"><FaceBar room={room} /></div>
      {msg && <p role="alert" className="mt-4 text-center font-bold text-danger">{msg}</p>}
      <div className="mt-6">{room.host ? <button disabled={busy || here < 2} className="btn3d w-full" onClick={onStart}>{here < 2 ? "ننتظر صديق يدخل…" : "ابدأ"}</button> : <p className="text-center font-extrabold text-muted">ننتظر {room.members.find((m) => m.host)?.name ?? "صاحب الغرفة"} يبدأ…</p>}</div>
    </Shell>
  );
}
