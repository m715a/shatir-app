"use client";
/* eslint-disable react-hooks/set-state-in-effect -- loads server data when the tab or the range opens */
// What students do, where they stop and what they come back for. Numbers come from admin_insights (admins only, no names, no typed text).
import { useCallback, useEffect, useState } from "react";
import { Copy, RefreshCw, Sparkles } from "lucide-react";
import { ask } from "@/lib/ai";
import { supabase } from "@/lib/supabase/client";
import type { Signals } from "@/lib/behavior";
import type { Placement } from "@/lib/placement";

type Insights = {
  days: number; people: number; onboarding: { step: string; n: number }[];
  funnel: { opened: number; registered: number; placed: number; started: number; finished: number };
  retention: { d1_base: number; d1: number; d7_base: number; d7: number };
  quits: { q: number; n: number }[]; kinds: { kind: string; n: number; right: number; ms: number }[]; hours: { h: number; n: number }[];
  screens: { path: string; views: number; people: number; secs: number; exits: number }[]; reads: { n: number; people: number }; ai: Record<string, number>;
};
const STEP: Record<string, string> = { stage: "اختيار الصف", major: "التخصص", branch: "الفرع", reason: "الهدف", focus: "مدة التركيز", level: "المستوى", target: "المعدل", start: "طريقة البداية" };
const KIND: Record<string, string> = { concept: "اختيارات", tf: "صح وخطأ", swipe: "سحب البطاقة", match: "توصيل", type: "كتابة الجواب", build: "ترتيب", sort: "تصنيف", spot: "وين الغلط", recall: "تذكّر واكشف", say: "اشرح بأسلوبك", irab: "إعراب", haraka: "حركات" };
const SCREEN: Record<string, string> = { "/notes": "الملاحظات", "/learn": "المسار", "/lesson": "الدرس", "/welcome": "التسجيل", "/placement": "اختبار المستوى", "/uni": "موادي", "/uni/mcq": "أسئلة MCQ", "/uni/cards": "البطاقات", "/plan": "الخطة", "/quests": "المهام", "/leaderboard": "الدوري", "/shop": "المتجر", "/super": "الاشتراك", "/profile": "الملف الشخصي", "/sprint": "السباق", "/live": "تحدي الأصدقاء", "/signup": "الحساب", "/": "الواجهة", "/guidebook": "الدليل", "/sections": "الأقسام", "/rules": "جدول الإعراب" };
const TASK: Record<string, string> = { study: "قراءة محاضرات", questions: "كتابة أسئلة", explain: "شرح غلط", grade: "تقييم شرح", placement: "اختبار مستوى", coach: "تخصيص", mcq: "أسئلة MCQ جديدة", translate: "ترجمة", admin: "تحليل الإدارة" };
const EVENT: Record<string, string> = { screen: "صفحة", lesson_start: "بدأ درس", lesson_done: "خلّص درس", lesson_quit: "طلع من درس", onb_step: "خطوة تسجيل", onb_done: "خلّص التسجيل", place_start: "بدأ اختبار المستوى", place_done: "خلّص اختبار المستوى", calm_shown: "شاف ترحيب اليوم", calm_choice: "اختار بالترحيب", pay_click: "ضغط على الاشتراك", open: "فتح التطبيق", mcq_start: "بدأ اختبار MCQ", mcq_more: "طلب أسئلة جديدة", translate_on: "شغّل الترجمة", cards_open: "فتح البطاقات", sprint_start: "بدأ سباق", live_create: "فتح غرفة", live_join: "دخل غرفة", live_done: "كمّل جولة ويا أصدقائه", pace_change: "غيّرنا له نوع السؤال", suggest_shown: "شاف اقتراح", suggest_open: "فتح الاقتراح", upload_ok: "رفع ملف", upload_fail: "ملف ما انقرأ", upload_plain: "ملف بأسئلة بسيطة" };
const DEVICE: Record<string, string> = { phone: "هاتف", tablet: "تابلت", desktop: "كمبيوتر أو لابتوب" };
type Usage = { devices: { device: string; app: boolean; people: number; opens: number }[]; features: { name: string; n: number; people: number }[]; uploads: { type: string; why: string; n: number }[] };
const pct = (a: number, b: number) => (b ? Math.round((a / b) * 100) : 0);

/** One measure, one colour: a list of thin bars, each with its label and value written next to it. */
function Bars({ rows, unit = "" }: { rows: { label: string; value: number; note?: string }[]; unit?: string }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  if (!rows.length) return <p className="mt-3 text-muted">ماكو بيانات بهاي المدة بعد.</p>;
  return (
    <ul className="mt-3 space-y-2.5">
      {rows.map((r) => (
        <li key={r.label} title={`${r.label}: ${r.value}${unit}${r.note ? ` · ${r.note}` : ""}`} className="rounded-lg px-1 hover:bg-surface">
          <span className="flex items-baseline justify-between gap-3 text-[14px]"><b className="truncate text-strong">{r.label}</b><span className="shrink-0 text-muted">{r.note && <>{r.note} · </>}<b className="text-strong">{r.value}{unit}</b></span></span>
          <span className="mt-1 block h-2 rounded-e-[4px] bg-info-btn" style={{ width: `${Math.max(1, (r.value / max) * 100)}%` }} />
        </li>
      ))}
    </ul>
  );
}
const Box = ({ title, hint, children }: { title: string; hint: string; children: React.ReactNode }) => (
  <section className="card p-5"><h2 className="text-[20px] font-extrabold text-strong">{title}</h2><p className="text-[14px] text-muted">{hint}</p>{children}</section>
);

export function InsightsTab() {
  const [days, setDays] = useState(14);
  const [d, setD] = useState<Insights | null>(null); const [u, setU] = useState<Usage | null>(null); const [copied, setCopied] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [ai, setAi] = useState<{ summary: string; findings: { what: string; evidence: string; action: string }[] } | string | null>(null);
  const load = useCallback(() => {
    setErr(null);
    void supabase().rpc("admin_insights", { p_days: days }).then(({ data, error }: { data: unknown; error: { message: string } | null }) => { if (error) setErr(error.message); else setD(data as Insights); });
    void supabase().rpc("admin_usage", { p_days: days }).then(({ data }: { data: unknown }) => setU((data as Usage) ?? null));
  }, [days]);
  useEffect(load, [load]);
  if (err) return <p className="text-danger">{err}</p>;
  if (!d) return <p className="text-muted">جارٍ التحميل…</p>;
  const analyse = async () => {
    setBusy(true);
    const { data, state } = await ask("admin", { text: JSON.stringify({ ...d, usage: u }).slice(0, 11_500) });
    setBusy(false); setAi(data ?? (state === "off" ? "الذكاء الاصطناعي ما مربوط بعد: المفاتيح ناقصة على السيرفر." : state === "limit" ? "وصلت لحد التحليلات اليوم." : "ما قدرنا نحلل هسه، جرّب بعد شوية."));
  };
  const f = d.funnel, r = d.retention, hours = Array.from({ length: 24 }, (_, h) => d.hours.find((x) => x.h === h)?.n ?? 0), top = Math.max(1, ...hours);
  const tiles: [string, string, string][] = [
    ["طلاب دخلوا", String(d.people), `آخر ${d.days} يوم`],
    ["رجعوا ثاني يوم", r.d1_base ? `${pct(r.d1, r.d1_base)}%` : "—", `${r.d1} من ${r.d1_base}`],
    ["رجعوا خلال أسبوع", r.d7_base ? `${pct(r.d7, r.d7_base)}%` : "—", `${r.d7} من ${r.d7_base}`],
    ["جلسات هادية", String(d.reads.n), `${d.reads.people} طالب`],
  ];
  return (
    <>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-[26px] font-extrabold text-strong">سلوك الطلاب</h1>
        <div className="flex flex-wrap gap-2">
          <button className="btn3d secondary !min-h-10 !px-4" onClick={() => void navigator.clipboard.writeText(JSON.stringify({ ...d, usage: u }, null, 1)).then(() => { setCopied(true); setTimeout(() => setCopied(false), 2000); })}><Copy size={16} />{copied ? "انتسخ" : "انسخ التقرير"}</button>
          <select value={days} onChange={(e) => setDays(Number(e.target.value))} aria-label="المدة" className="rounded-xl border-2 border-line bg-surface px-3 py-2 font-bold"><option value={7}>آخر 7 أيام</option><option value={14}>آخر 14 يوم</option><option value={30}>آخر 30 يوم</option><option value={90}>آخر 90 يوم</option></select>
          <button onClick={load} aria-label="تحديث" className="btn3d secondary !min-h-10 !px-4"><RefreshCw size={16} /></button>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {tiles.map(([l, v, n]) => <div key={l} className="card p-4"><p className="text-[28px] font-extrabold text-strong">{v}</p><p className="font-bold text-ink">{l}</p><p className="text-[13px] text-muted">{n}</p></div>)}
      </div>

      <section className="card mt-4 p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div><h2 className="text-[20px] font-extrabold text-strong">تحليل الذكاء الاصطناعي</h2><p className="text-[14px] text-muted">يقرأ الأرقام الموجودة بهاي الصفحة، ويقول وين المشكلة وشنو تغيّر.</p></div>
          <button className="btn3d info" disabled={busy || d.people === 0} onClick={() => void analyse()}><Sparkles size={18} />{busy ? "يحلل…" : "حلّل الأرقام"}</button>
        </div>
        {typeof ai === "string" && <p role="alert" className="mt-4 rounded-xl bg-gold-soft p-3 font-bold text-gold">{ai}</p>}
        {ai && typeof ai === "object" && (
          <div className="mt-4"><p className="leading-relaxed text-ink">{ai.summary}</p>
            <ol className="mt-3 space-y-3">{ai.findings.map((x, i) => <li key={i} className="rounded-xl bg-surface p-4"><b className="text-strong">{x.what}</b><p className="text-[14px] text-muted">{x.evidence}</p><p className="mt-1 font-bold text-info">{x.action}</p></li>)}</ol></div>
        )}
      </section>

      <div className="mt-4 grid gap-4 md:grid-cols-2">
        <Box title="من أي جهاز يفتحون" hint="عدد الطلاب لكل جهاز.">
          <Bars rows={(u?.devices ?? []).map((x) => ({ label: `${DEVICE[x.device] ?? x.device}${x.app ? "، تطبيق مثبّت" : ""}`, value: x.people, note: `${x.opens} مرة` }))} />
        </Box>
        <Box title="شنو يستخدمون" hint="كم مرة، وكم طالب.">
          <Bars rows={(u?.features ?? []).map((x) => ({ label: EVENT[x.name] ?? x.name, value: x.n, note: `${x.people} طالب` }))} />
        </Box>
        {!!u?.uploads.length && <Box title="ملفات ما انقرأت" hint="نوع الملف وسبب المشكلة.">
          <Bars rows={u.uploads.map((x) => ({ label: `${x.type ?? "؟"}: ${x.why ?? "سبب غير معروف"}`, value: x.n }))} />
        </Box>}
        <Box title="من أول فتح لأول درس" hint="كم طالب وصل لكل مرحلة.">
          <Bars rows={([["فتح التسجيل", f.opened], ["خلّص التسجيل", f.registered], ["خلّص اختبار المستوى", f.placed], ["بدأ درس", f.started], ["خلّص درس", f.finished]] as const).map(([label, value]) => ({ label, value }))} />
        </Box>
        <Box title="وين يوقفون بالتسجيل" hint="إذا نزل الرقم فجأة، هاي الخطوة تملّل.">
          <Bars rows={d.onboarding.map((x) => ({ label: STEP[x.step] ?? x.step, value: x.n }))} />
        </Box>
        <Box title="بعد أي سؤال يطلعون من الدرس" hint="عدد الدروس المتروكة حسب عدد الأسئلة المجاوبة.">
          <Bars rows={d.quits.map((x) => ({ label: x.q === 0 ? "قبل أول جواب" : x.q >= 20 ? "بعد 20 سؤال وأكثر" : `بعد السؤال ${x.q}`, value: x.n }))} />
        </Box>
        <Box title="طرق الدراسة" hint="نسبة الجواب الصحيح لكل طريقة.">
          <Bars unit="%" rows={d.kinds.filter((x) => x.n > 0).map((x) => ({ label: KIND[x.kind] ?? x.kind, value: pct(x.right, x.n), note: `${x.n} جواب، ${Math.round(x.ms / 1000)} ثانية` }))} />
        </Box>
        <Box title="أكثر الصفحات زيارة" hint="ومعدل الوقت، وكم مرة كانت آخر صفحة قبل الخروج.">
          <Bars rows={d.screens.map((x) => ({ label: SCREEN[x.path] ?? x.path, value: x.views, note: `${x.secs} ثانية، خروج ${x.exits}` }))} />
        </Box>
        <Box title="أي ساعة يدرسون" hint="عدد الدروس المنتهية بتوقيت بغداد.">
          <div className="mt-5 flex h-36 items-end gap-[2px]" dir="ltr">
            {hours.map((n, h) => <span key={h} title={`الساعة ${h}:00 — ${n} درس`} className="flex h-full flex-1 items-end hover:bg-surface"><span className="w-full rounded-t-[4px] bg-info-btn" style={{ height: n ? `${Math.max(3, (n / top) * 100)}%` : 0 }} /></span>)}
          </div>
          <div className="mt-1 flex justify-between border-t-2 border-line pt-1 text-[12px] text-muted" dir="ltr"><span>0</span><span>6</span><span>12</span><span>18</span><span>23</span></div>
        </Box>
        <Box title="استخدام الذكاء الاصطناعي" hint="عدد الطلبات بآخر 14 يوم. كل طلب إله كلفة.">
          <Bars rows={Object.entries(d.ai).sort((a, b) => b[1] - a[1]).map(([k, value]) => ({ label: TASK[k] ?? k, value }))} />
        </Box>
      </div>
    </>
  );
}

/** One student: what the app learned about them and their last steps. */
export function UserBehavior({ id }: { id: string }) {
  const [d, setD] = useState<{ signals: { signals?: Signals; placement?: Placement | null } | null; events: { n: string; p: Record<string, unknown>; at: string }[] } | null>(null);
  const [err, setErr] = useState(false);
  useEffect(() => { void supabase().rpc("admin_user_behavior", { p_user: id }).then(({ data, error }: { data: unknown; error: { message: string } | null }) => { if (error) setErr(true); else setD(data as typeof d); }); }, [id]);
  if (err) return <p className="text-danger">ما قدرنا نجيب سلوك هذا الطالب.</p>;
  if (!d) return <p className="text-muted">جارٍ التحميل…</p>;
  const s = d.signals?.signals, pl = d.signals?.placement;
  if (!s && !d.events.length) return <p className="text-muted">ماكو بيانات سلوك: طالب جديد، أو طافي التخصيص.</p>;
  const detail = (p: Record<string, unknown>) => [SCREEN[String(p.path)] ?? p.path, KIND[String(p.kind)] ?? undefined, STEP[String(p.step)] ?? undefined, p.s !== undefined ? `${p.s} ثانية` : undefined, p.at !== undefined ? `${p.right ?? 0} صح من ${p.at}` : undefined].filter(Boolean).join(" · ");
  return (
    <div className="grid gap-4 md:grid-cols-2">
      <div>
        <h3 className="font-extrabold text-strong">شلون يدرس</h3>
        {s?.note && <p className="mt-2 rounded-xl bg-info-soft p-3 font-bold text-info">{s.note.text}</p>}
        {s && <p className="mt-2 text-[14px] text-muted">{s.sessions} جلسة مكتملة، {Math.round(s.secs / 60)} دقيقة دراسة، ترك {s.quits.length} دروس مؤخرًا.</p>}
        {pl && <p className="mt-1 text-[14px] text-muted">المستوى: {pl.results.map((r) => `${r.title} ${Math.round(r.level * 100)}%`).join("، ")}</p>}
        {s && <Bars unit="%" rows={Object.entries(s.kinds).filter(([, v]) => v[0] > 0).map(([k, [n, r]]) => ({ label: KIND[k] ?? k, value: pct(r, n), note: `${n} جواب` }))} />}
      </div>
      <div>
        <h3 className="font-extrabold text-strong">آخر خطواته</h3>
        <ol className="no-bar mt-2 max-h-72 space-y-1 overflow-y-auto text-[14px]">
          {d.events.map((e, i) => <li key={i} className="flex justify-between gap-3 rounded-lg bg-surface px-3 py-1.5"><span className="min-w-0 truncate"><b className="text-strong">{EVENT[e.n] ?? e.n}</b> <span className="text-muted">{detail(e.p)}</span></span><span className="shrink-0 text-muted" dir="ltr">{new Date(e.at).toLocaleString("ar-IQ", { day: "numeric", month: "numeric", hour: "numeric", minute: "2-digit" })}</span></li>)}
        </ol>
      </div>
    </div>
  );
}
