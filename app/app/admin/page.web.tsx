"use client";
/* eslint-disable react-hooks/set-state-in-effect -- the dashboard loads server data when a tab or filter opens */
// Admin dashboard. Access is decided by the DATABASE (profiles.is_admin, checked in every admin RPC and
// every RLS policy) — hiding this page is only cosmetic; a non-admin calling these functions gets "admins only".
import { useCallback, useEffect, useMemo, useState } from "react";
import { Flag, Activity, LayoutDashboard, Users, BookOpen, GraduationCap, ScrollText, Search, Plus, Trash2, Eye, EyeOff, Save, ArrowRight, KeyRound, LogOut, Crown, Ban, ShieldCheck, Gem, RefreshCw, GitMerge, ChevronUp, ChevronDown } from "lucide-react";
import { supabase } from "@/lib/supabase/client";
import { courseFor, metaOf, SUBJECT_META, type BuiltinSubject } from "@/lib/subjects";
import { loadContent } from "@/lib/cloud";
import { remoteUnitsFor } from "@/lib/remote";
import { unitsAr } from "@/lib/ar";
import { ChangeForm } from "@/components/password";
import { Sheet } from "@/components/uni";
import { Logo, Avatar } from "@/components/ui";
import { AdminGate, signOutAdmin } from "./gate";
import { ReportsTab } from "./reports";
import { TwoStep } from "./two-step";
import { InsightsTab, UserBehavior } from "./insights";
import type { StageId } from "@/lib/curriculum";

const STAGES: { id: StageId; title: string }[] = [
  { id: "mid3", title: "الثالث المتوسط" }, { id: "prep4", title: "الرابع الإعدادي" },
  { id: "prep5", title: "الخامس الإعدادي" }, { id: "prep6", title: "السادس الإعدادي" },
];
const BRANCHES = [{ id: "", label: "كل الفروع" }, { id: "scientific", label: "العلمي (الإحيائي)" }, { id: "applied", label: "العلمي (التطبيقي)" }, { id: "literary", label: "الأدبي" }];
const TIER_LABEL: Record<string, string> = { free: "مجاني", super: "Super", max: "Max" };
const stageTitle = (id: string | null) => STAGES.find((s) => s.id === id)?.title ?? "—";
const fmtDate = (t: string | null) => (t ? new Date(t).toLocaleDateString("ar-IQ") : "—");
const sb = () => supabase();
const input = "w-full rounded-xl border-2 border-line bg-surface px-3 py-2.5 outline-none focus:border-info";

type Tab = "overview" | "reports" | "behavior" | "users" | "content" | "majors" | "log";

export default function AdminPage() { return <AdminGate><Dashboard /></AdminGate>; }

function Dashboard() {
  const [tab, setTab] = useState<Tab>("overview"); const [pw, setPw] = useState<string | null>(null); const [two, setTwo] = useState(false);
  const NAV: { id: Tab; label: string; Icon: typeof Users }[] = [
    { id: "overview", label: "نظرة عامة", Icon: LayoutDashboard }, { id: "behavior", label: "سلوك الطلاب", Icon: Activity }, { id: "users", label: "الطلاب", Icon: Users },
    { id: "content", label: "المواد والدروس", Icon: BookOpen }, { id: "majors", label: "التخصصات", Icon: GraduationCap },
    { id: "reports", label: "البلاغات", Icon: Flag },
    { id: "log", label: "سجل الإدارة", Icon: ScrollText },
  ];
  return (
    <div className="min-h-dvh bg-surface/40 lg:flex">
      <aside className="border-b-2 border-line bg-bg lg:sticky lg:top-0 lg:h-screen lg:w-64 lg:shrink-0 lg:border-b-0 lg:border-l-2">
        <div className="flex items-center justify-between p-3 ps-5 lg:py-5"><Logo /><span className="flex items-center gap-1"><span className="rounded-lg bg-accent-soft px-2 py-1 text-[12px] font-extrabold text-accent">الإدارة</span><button aria-label="التحقق بخطوتين" title="التحقق بخطوتين" onClick={() => setTwo(true)} className="grid h-11 w-11 place-items-center rounded-xl text-muted hover:bg-surface"><ShieldCheck size={20} /></button><button aria-label="تغيير كلمة المرور" title="تغيير كلمة المرور" onClick={() => void sb().auth.getSession().then(({ data }: { data: { session: { user: { email?: string } } | null } }) => setPw(data.session?.user.email ?? null))} className="grid h-11 w-11 place-items-center rounded-xl text-muted hover:bg-surface"><KeyRound size={20} /></button><button aria-label="خروج" title="خروج" onClick={() => void signOutAdmin()} className="grid h-11 w-11 place-items-center rounded-xl text-muted hover:bg-surface"><LogOut size={20} /></button></span></div>
        <nav className="no-bar flex gap-1 overflow-x-auto px-3 pb-3 lg:flex-col lg:overflow-visible">
          {NAV.map(({ id, label, Icon }) => (
            <button key={id} onClick={() => setTab(id)} className={`flex shrink-0 items-center gap-3 rounded-xl border-2 px-3 py-2.5 font-bold ${tab === id ? "border-[var(--info-line)] bg-info-soft text-info" : "border-transparent text-muted hover:bg-surface"}`}>
              <Icon size={20} />{label}
            </button>
          ))}
        </nav>
      </aside>
      <main className="mx-auto w-full max-w-[1100px] p-4 sm:p-8">
        {tab === "overview" && <Overview />}
        {tab === "behavior" && <InsightsTab />}
        {tab === "users" && <UsersTab />}
        {tab === "content" && <ContentTab />}
        {tab === "majors" && <MajorsTab />}
        {tab === "reports" && <ReportsTab />}
        {tab === "log" && <LogTab />}
      </main>
      {two && <Sheet title="التحقق بخطوتين" onClose={() => setTwo(false)}><TwoStep /></Sheet>}
      {pw && <Sheet title="تغيير كلمة المرور" onClose={() => setPw(null)}><ChangeForm email={pw} onDone={() => void signOutAdmin()} /></Sheet>}
    </div>
  );
}

function Title({ children, action }: { children: React.ReactNode; action?: React.ReactNode }) {
  return <div className="mb-6 flex flex-wrap items-center justify-between gap-3"><h1 className="text-[26px] font-extrabold text-strong">{children}</h1>{action}</div>;
}
function Toast({ msg }: { msg: { text: string; ok: boolean } | null }) {
  if (!msg) return null;
  return <div role="status" className={`fixed bottom-6 left-1/2 z-50 -translate-x-1/2 rounded-2xl px-5 py-3 font-bold shadow-lg ${msg.ok ? "bg-success-btn text-white" : "bg-danger-btn text-white"}`}>{msg.text}</div>;
}
function useToast() {
  const [msg, setMsg] = useState<{ text: string; ok: boolean } | null>(null);
  const show = useCallback((text: string, ok = true) => { setMsg({ text, ok }); setTimeout(() => setMsg(null), 2600); }, []);
  return { msg, show };
}

// ───────────────────────── overview ─────────────────────────
type Stats = { users: number; accounts: number; active_today: number; active_week: number; lessons_today: number; subscribers: Record<string, number> | null; by_stage: Record<string, number>; majors: number; content_units: number; content_questions: number; signups_by_day: { day: string; n: number }[] };
function Overview() {
  const [st, setSt] = useState<Stats | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const load = useCallback(() => { void sb().rpc("admin_stats").then(({ data, error }: { data: unknown; error: { message: string } | null }) => { if (error) setErr(error.message); else setSt(data as Stats); }); }, []);
  useEffect(load, [load]);
  if (err) return <p className="text-danger">{err}</p>;
  if (!st) return <p className="text-muted">جارٍ التحميل…</p>;
  const cards = [
    ["كل المستخدمين", st.users], ["حسابات مسجّلة", st.accounts], ["نشطين اليوم", st.active_today], ["نشطين هذا الأسبوع", st.active_week],
    ["دروس اليوم", st.lessons_today], ["مشتركين Super", st.subscribers?.super ?? 0], ["مشتركين Max", st.subscribers?.max ?? 0], ["تخصصات جامعية", st.majors],
  ] as const;
  const max = Math.max(1, ...st.signups_by_day.map((d) => d.n));
  return (
    <>
      <Title action={<button onClick={load} className="btn3d secondary !min-h-10 !px-4"><RefreshCw size={16} />تحديث</button>}>نظرة عامة</Title>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {cards.map(([l, v]) => <div key={l} className="card p-4"><p className="text-[28px] font-extrabold text-strong">{v}</p><p className="text-[14px] text-muted">{l}</p></div>)}
      </div>
      <div className="mt-6 grid gap-4 md:grid-cols-2">
        <section className="card p-5">
          <h2 className="font-extrabold text-strong">التسجيلات آخر 14 يوم</h2>
          <div className="mt-4 flex h-40 items-end gap-1.5" dir="ltr">
            {st.signups_by_day.length === 0 ? <p className="text-muted">ما في تسجيلات بعد.</p> : st.signups_by_day.map((d) => (
              <div key={d.day} className="flex flex-1 flex-col items-center gap-1" title={`${d.day}: ${d.n}`}>
                <span className="text-[11px] font-bold text-muted">{d.n}</span>
                <div className="w-full rounded-t-md bg-info-btn" style={{ height: `${(d.n / max) * 120}px` }} />
                <span className="text-[10px] text-muted">{d.day.slice(8)}</span>
              </div>
            ))}
          </div>
        </section>
        <section className="card p-5">
          <h2 className="font-extrabold text-strong">الطلاب حسب المرحلة</h2>
          <ul className="mt-3 space-y-2">
            {Object.entries(st.by_stage).sort((a, b) => b[1] - a[1]).map(([k, n]) => (
              <li key={k} className="flex items-center justify-between rounded-xl bg-surface px-3 py-2"><span className="font-bold text-strong">{k === "university" ? "الجامعة" : k === "school" ? "مدرسة (بدون صف)" : STAGES.find((s) => s.id === k)?.title ?? k}</span><span className="font-extrabold text-info">{n}</span></li>
            ))}
          </ul>
          <p className="mt-4 text-[14px] text-muted">محتوى مضاف من اللوحة: {st.content_units} وحدة · {st.content_questions} سؤال</p>
        </section>
      </div>
    </>
  );
}

// ───────────────────────── students ─────────────────────────
type UserRow = { id: string; email: string | null; is_anonymous: boolean; display_name: string; avatar: string; role: string | null; stage: string | null; branch: string | null; major: string | null; xp: number; gems: number; streak: number; lessons_done: number; last_active_day: string | null; tier: string; sub_until: string | null; is_admin: boolean; banned: boolean; created_at: string };
function UsersTab() {
  const [q, setQ] = useState("");
  const [guests, setGuests] = useState(false);
  const [rows, setRows] = useState<UserRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState<string | null>(null);
  const { msg, show } = useToast();
  const load = useCallback(async (query: string) => {
    setLoading(true);
    const { data, error } = await sb().rpc("admin_users", { q: query, p_limit: 100, p_offset: 0 });
    setLoading(false);
    if (error) show(error.message, false); else setRows(data as UserRow[]);
  }, [show]);
  useEffect(() => { const t = setTimeout(() => void load(q), 300); return () => clearTimeout(t); }, [q, load]);
  const list = rows.filter((r) => guests || !r.is_anonymous);
  async function act(fn: string, args: Record<string, unknown>, ok: string) {
    const { error } = await sb().rpc(fn, args);
    if (error) show(error.message.includes("yourself") ? "ما تكدر تسوي هذا على حسابك." : error.message, false); else { show(ok); void load(q); }
  }
  return (
    <>
      <Title>الطلاب</Title>
      <div className="card mb-4 flex flex-wrap items-center gap-3 p-3">
        <div className="relative min-w-[220px] flex-1"><Search size={18} className="absolute right-3 top-1/2 -translate-y-1/2 text-muted" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="ابحث بالاسم أو الإيميل…" className={`${input} pr-10`} /></div>
        <label className="flex items-center gap-2 font-bold text-muted"><input type="checkbox" checked={guests} onChange={(e) => setGuests(e.target.checked)} />إظهار الضيوف</label>
      </div>
      {loading ? <p className="text-muted">جارٍ التحميل…</p> : list.length === 0 ? <p className="card p-6 text-center text-muted">ما في طلاب بهذا البحث.</p> : (
        <div className="space-y-2">
          {list.map((u) => (
            <div key={u.id} className="card overflow-hidden">
              <button onClick={() => setOpen(open === u.id ? null : u.id)} className="flex w-full items-center gap-3 p-3 text-start hover:bg-surface">
                <Avatar size={40} src={u.avatar} name={u.display_name || "ط"} />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-extrabold text-strong">{u.display_name || "بدون اسم"} {u.is_admin && <span className="mr-1 rounded bg-accent-soft px-1.5 text-[12px] text-accent">مدير</span>} {u.banned && <span className="mr-1 rounded bg-danger-soft px-1.5 text-[12px] text-danger">موقوف</span>}</p>
                  <p className="truncate text-[13px] text-muted" dir="auto">{u.is_anonymous ? "ضيف" : u.email} · {u.role === "university" ? `جامعة: ${u.major ?? "—"}` : stageTitle(u.stage)}</p>
                </div>
                <div className="hidden text-[13px] text-muted sm:block" dir="ltr">{u.xp} XP · 💎{u.gems} · 🔥{u.streak}</div>
                <span className={`rounded-lg px-2 py-1 text-[12px] font-extrabold ${u.tier === "free" ? "bg-surface text-muted" : "bg-gold-soft text-gold"}`}>{TIER_LABEL[u.tier]}</span>
              </button>
              {open === u.id && <UserActions u={u} act={act} />}
            </div>
          ))}
        </div>
      )}
      <Toast msg={msg} />
    </>
  );
}
function UserActions({ u, act }: { u: UserRow; act: (fn: string, args: Record<string, unknown>, ok: string) => Promise<void> }) {
  const [gems, setGems] = useState(100);
  const [tier, setTier] = useState<"free" | "super" | "max">("super");
  const [days, setDays] = useState(30);
  return (
    <div className="grid gap-3 border-t-2 border-line bg-surface/50 p-4 md:grid-cols-3">
      <div className="text-[14px] text-muted md:col-span-3">
        انضم {fmtDate(u.created_at)} · آخر نشاط {u.last_active_day ?? "—"} · {u.lessons_done} درس{u.sub_until ? ` · الاشتراك لحد ${fmtDate(u.sub_until)}` : ""}
      </div>
      <div className="card p-3">
        <p className="mb-2 flex items-center gap-2 font-extrabold text-strong"><Gem size={18} className="text-gem" />الجواهر</p>
        <div className="flex gap-2"><input type="number" value={gems} onChange={(e) => setGems(Number(e.target.value))} className={input} dir="ltr" />
          <button className="btn3d !min-h-10 !px-3" onClick={() => void act("admin_adjust_gems", { p_user: u.id, p_delta: gems }, `تمت إضافة ${gems} جوهرة`)}>إضافة</button></div>
        <p className="mt-1 text-[12px] text-muted">رقم سالب = خصم.</p>
      </div>
      <div className="card p-3">
        <p className="mb-2 flex items-center gap-2 font-extrabold text-strong"><Crown size={18} className="text-gold-btn" />الاشتراك</p>
        <div className="flex gap-2">
          <select value={tier} onChange={(e) => setTier(e.target.value as typeof tier)} className={input}><option value="free">مجاني</option><option value="super">Super</option><option value="max">Max</option></select>
          <input type="number" min={1} max={730} value={days} onChange={(e) => setDays(Number(e.target.value))} className={`${input} w-20`} dir="ltr" aria-label="عدد الأيام" />
        </div>
        <button className="btn3d gold mt-2 w-full !min-h-10" onClick={() => void act("admin_set_subscription", { p_user: u.id, p_tier: tier, p_days: days }, "تم تحديث الاشتراك")}>تطبيق</button>
      </div>
      <div className="card flex flex-col gap-2 p-3">
        <button className={`btn3d ${u.banned ? "success" : "danger"} !min-h-10`} onClick={() => { if (u.banned || confirm(`إيقاف حساب ${u.display_name || "هذا الطالب"}؟ ما يكدر يكسب نقاط أو يدخل المنافسة.`)) void act("admin_set_banned", { p_user: u.id, p_banned: !u.banned }, u.banned ? "تم رفع الإيقاف" : "تم إيقاف الحساب"); }}>
          <Ban size={16} />{u.banned ? "رفع الإيقاف" : "إيقاف الحساب"}</button>
        {!u.is_anonymous && <button className="btn3d secondary !min-h-10" onClick={() => { if (confirm(u.is_admin ? "سحب صلاحية الإدارة؟" : "منح صلاحية الإدارة الكاملة لهذا الحساب؟")) void act("admin_set_admin", { p_user: u.id, p_admin: !u.is_admin }, u.is_admin ? "تم سحب الصلاحية" : "صار مدير"); }}>
          <ShieldCheck size={16} />{u.is_admin ? "سحب صلاحية المدير" : "جعله مدير"}</button>}
      </div>
      <div className="card p-4 md:col-span-3"><UserBehavior id={u.id} /></div>
    </div>
  );
}

// ───────────────────────── content ─────────────────────────
type CSubject = { key: string; title: string; icon: string; color: string; stages: string[]; branches: string[]; published: boolean };
type CUnit = { id: string; stage: StageId; branch: string | null; subject_key: string; title: string; rule: string; position: number; published: boolean };
type CQuestion = { id?: string; unit_id?: string; prompt: string; options: string[]; answer: number; explain: string; position: number };

function ContentTab() {
  const [stage, setStage] = useState<StageId>("prep6");
  const [subject, setSubject] = useState<string>("physics");
  const [customs, setCustoms] = useState<CSubject[]>([]);
  const [units, setUnits] = useState<CUnit[]>([]);
  const [editing, setEditing] = useState<CUnit | "new" | null>(null);
  const [newSubject, setNewSubject] = useState(false);
  const { msg, show } = useToast();

  const loadSubjects = useCallback(async () => {
    const { data } = await sb().from("content_subjects").select("*").order("created_at");
    setCustoms((data as CSubject[]) ?? []);
  }, []);
  const loadUnits = useCallback(async () => {
    const { data, error } = await sb().from("content_units").select("*").eq("stage", stage).eq("subject_key", subject).order("position");
    if (error) show(error.message, false); else setUnits(data as CUnit[]);
  }, [stage, subject, show]);
  useEffect(() => { void loadSubjects(); }, [loadSubjects]);
  useEffect(() => { void loadUnits(); }, [loadUnits]);
  const refreshApp = () => void loadContent();       // students see published changes on their next app open

  const subjectOptions = useMemo(() => [
    ...(Object.keys(SUBJECT_META) as BuiltinSubject[]).map((k) => ({ key: k, title: SUBJECT_META[k].title, custom: false })),
    ...customs.map((c) => ({ key: c.key, title: `${c.title} (مضافة)`, custom: true })),
  ], [customs]);
  const builtinCount = useMemo(() => {
    try { return courseFor(stage, subject).sections.reduce((a, s) => a + s.units.length, 0) - remoteUnitsFor(stage, subject, null).length; } catch { return 0; }
  }, [stage, subject]);
  const custom = customs.find((c) => c.key === subject);

  async function move(u: CUnit, dir: -1 | 1) {
    const i = units.findIndex((x) => x.id === u.id), j = i + dir;
    if (j < 0 || j >= units.length) return;
    const a = units[i], b = units[j];
    await sb().from("content_units").update({ position: b.position }).eq("id", a.id);
    await sb().from("content_units").update({ position: a.position === b.position ? b.position + dir : a.position }).eq("id", b.id);
    void loadUnits(); refreshApp();
  }

  if (editing) return <UnitEditor unit={editing === "new" ? null : editing} stage={stage} subject={subject} nextPos={(units.at(-1)?.position ?? 0) + 1}
    onClose={(changed) => { setEditing(null); if (changed) { void loadUnits(); refreshApp(); } }} />;

  return (
    <>
      <Title action={<button className="btn3d secondary !min-h-10 !px-4" onClick={() => setNewSubject(true)}><Plus size={16} />مادة جديدة</button>}>المواد والدروس</Title>
      <div className="card mb-4 grid gap-3 p-4 sm:grid-cols-2">
        <label className="font-bold text-strong">المرحلة<select value={stage} onChange={(e) => setStage(e.target.value as StageId)} className={`${input} mt-1`}>{STAGES.map((s) => <option key={s.id} value={s.id}>{s.title}</option>)}</select></label>
        <label className="font-bold text-strong">المادة<select value={subject} onChange={(e) => setSubject(e.target.value)} className={`${input} mt-1`}>{subjectOptions.map((s) => <option key={s.key} value={s.key}>{s.title}</option>)}</select></label>
      </div>
      {custom && <CustomSubjectBar s={custom} onChange={() => { void loadSubjects(); refreshApp(); }} show={show} />}
      <div className="mb-3 flex items-center justify-between">
        <p className="text-muted">{custom ? "مادة مضافة من اللوحة." : `هذه المادة بيها ${unitsAr(Math.max(0, builtinCount))} أصلية داخل التطبيق.`} الوحدات اللي تضيفها هنا تنضاف بعدها بالمسار.</p>
        <button className="btn3d !min-h-10 !px-4" onClick={() => setEditing("new")}><Plus size={16} />وحدة جديدة</button>
      </div>
      {units.length === 0 ? <p className="card p-6 text-center text-muted">ما أضفت وحدات لـ {metaOf(subject).title} — {stageTitle(stage)} بعد.</p> : (
        <ul className="space-y-2">
          {units.map((u, i) => (
            <li key={u.id} className="card flex items-center gap-3 p-3">
              <div className="flex flex-col"><button aria-label="لفوك" disabled={i === 0} onClick={() => void move(u, -1)} className="text-muted disabled:opacity-30"><ChevronUp size={18} /></button><button aria-label="لجوه" disabled={i === units.length - 1} onClick={() => void move(u, 1)} className="text-muted disabled:opacity-30"><ChevronDown size={18} /></button></div>
              <div className="min-w-0 flex-1">
                <p className="truncate font-extrabold text-strong">{u.title}</p>
                <p className="text-[13px] text-muted">{BRANCHES.find((b) => b.id === (u.branch ?? ""))?.label}</p>
              </div>
              <span className={`rounded-lg px-2 py-1 text-[12px] font-extrabold ${u.published ? "bg-success-soft text-success" : "bg-surface text-muted"}`}>{u.published ? "منشورة" : "مسودة"}</span>
              <button className="btn3d secondary !min-h-9 !px-3 text-[14px]" onClick={() => setEditing(u)}>تعديل</button>
            </li>
          ))}
        </ul>
      )}
      {newSubject && <NewSubjectModal onClose={(created) => { setNewSubject(false); if (created) { void loadSubjects().then(() => setSubject(created)); refreshApp(); } }} />}
      <Toast msg={msg} />
    </>
  );
}

function CustomSubjectBar({ s, onChange, show }: { s: CSubject; onChange: () => void; show: (t: string, ok?: boolean) => void }) {
  async function toggle() {
    const { error } = await sb().from("content_subjects").update({ published: !s.published }).eq("key", s.key);
    if (error) show(error.message, false); else { show(s.published ? "تم إخفاء المادة" : "المادة صارت ظاهرة للطلاب"); onChange(); }
  }
  return (
    <div className="card mb-4 flex flex-wrap items-center gap-3 p-4">
      <span className="grid h-11 w-11 place-items-center rounded-xl text-[20px] text-white" style={{ background: s.color }}>{s.icon}</span>
      <div className="flex-1"><p className="font-extrabold text-strong">{s.title}</p><p className="text-[13px] text-muted">للمراحل: {s.stages.map(stageTitle).join("، ")}{s.branches.length ? ` · الفروع: ${s.branches.map((b) => BRANCHES.find((x) => x.id === b)?.label).join("، ")}` : ""}</p></div>
      <button onClick={() => void toggle()} className={`btn3d ${s.published ? "secondary" : "success"} !min-h-10 !px-4`}>{s.published ? <><EyeOff size={16} />إخفاء</> : <><Eye size={16} />نشر المادة</>}</button>
    </div>
  );
}

function NewSubjectModal({ onClose }: { onClose: (createdKey?: string) => void }) {
  const [title, setTitle] = useState(""); const [icon, setIcon] = useState("📘"); const [color, setColor] = useState("#0f8a75");
  const [stages, setStages] = useState<string[]>(["prep6"]); const [branches, setBranches] = useState<string[]>([]);
  const [err, setErr] = useState<string | null>(null);
  async function create() {
    const key = "c_" + crypto.randomUUID().replace(/-/g, "").slice(0, 10);
    const { error } = await sb().from("content_subjects").insert({ key, title: title.trim(), icon: [...icon.trim()].slice(0, 2).join("") || "📘", color, stages, branches, published: false });
    if (error) setErr(error.message); else onClose(key);
  }
  const toggle = (arr: string[], v: string, set: (x: string[]) => void) => set(arr.includes(v) ? arr.filter((x) => x !== v) : [...arr, v]);
  return (
    <div role="dialog" aria-modal className="fixed inset-0 z-50 grid place-items-center bg-black/50 p-4" onClick={() => onClose()}>
      <div className="w-full max-w-md rounded-3xl bg-bg p-6" onClick={(e) => e.stopPropagation()}>
        <h2 className="text-[22px] font-extrabold text-strong">مادة جديدة</h2>
        <div className="mt-4 space-y-3">
          <label className="block font-bold text-strong">الاسم<input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={40} className={`${input} mt-1`} placeholder="مثلًا: اللغة الكردية" /></label>
          <div className="flex gap-3">
            <label className="block flex-1 font-bold text-strong">الأيقونة<input value={icon} onChange={(e) => setIcon(e.target.value)} className={`${input} mt-1 text-center text-[20px]`} /></label>
            <label className="block font-bold text-strong">اللون<input type="color" value={color} onChange={(e) => setColor(e.target.value)} className="mt-1 h-[46px] w-20 rounded-xl border-2 border-line" /></label>
          </div>
          <fieldset><legend className="font-bold text-strong">المراحل</legend><div className="mt-1 flex flex-wrap gap-2">{STAGES.map((s) => <label key={s.id} className="choice flex items-center gap-2 px-3 py-2 text-[14px]"><input type="checkbox" checked={stages.includes(s.id)} onChange={() => toggle(stages, s.id, setStages)} />{s.title}</label>)}</div></fieldset>
          <fieldset><legend className="font-bold text-strong">الفروع <span className="text-[13px] text-muted">(بدون اختيار = كل الفروع)</span></legend><div className="mt-1 flex flex-wrap gap-2">{BRANCHES.slice(1).map((b) => <label key={b.id} className="choice flex items-center gap-2 px-3 py-2 text-[14px]"><input type="checkbox" checked={branches.includes(b.id)} onChange={() => toggle(branches, b.id, setBranches)} />{b.label}</label>)}</div></fieldset>
        </div>
        {err && <p className="mt-3 text-danger">{err}</p>}
        <div className="mt-6 flex gap-3"><button className="btn3d flex-1" disabled={title.trim().length < 2 || !stages.length} onClick={() => void create()}>إنشاء</button><button className="btn3d secondary" onClick={() => onClose()}>إلغاء</button></div>
        <p className="mt-3 text-[13px] text-muted">المادة تنشأ مخفية. ضيف وحدات، وبعدها اضغط «نشر المادة».</p>
      </div>
    </div>
  );
}

function UnitEditor({ unit, stage, subject, nextPos, onClose }: { unit: CUnit | null; stage: StageId; subject: string; nextPos: number; onClose: (changed: boolean) => void }) {
  const [title, setTitle] = useState(unit?.title ?? "");
  const [rule, setRule] = useState(unit?.rule ?? "");
  const [branch, setBranch] = useState(unit?.branch ?? "");
  const [published, setPublished] = useState(unit?.published ?? false);
  const [qs, setQs] = useState<CQuestion[]>([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    if (!unit) { setQs([{ prompt: "", options: ["", "", "", ""], answer: 0, explain: "", position: 0 }]); return; }
    void sb().from("content_questions").select("*").eq("unit_id", unit.id).order("position").then(({ data }: { data: unknown; error: { message: string } | null }) => setQs((data as CQuestion[]) ?? []));
  }, [unit]);
  const setQ = (i: number, p: Partial<CQuestion>) => setQs((l) => l.map((q, k) => (k === i ? { ...q, ...p } : q)));

  async function save() {
    setErr(null);
    const clean = qs.map((q, i) => ({ ...q, prompt: q.prompt.trim(), explain: q.explain.trim(), options: q.options.map((o) => o.trim()), position: i }))
      .filter((q) => q.prompt.length >= 3);
    for (const q of clean) {
      const filled = q.options.filter(Boolean);
      if (filled.length < 2) return setErr(`السؤال «${q.prompt.slice(0, 30)}» يحتاج خيارين على الأقل.`);
      if (!q.options[q.answer]) return setErr(`حدّد الجواب الصحيح للسؤال «${q.prompt.slice(0, 30)}».`);
    }
    if (published && clean.length === 0) return setErr("ما تكدر تنشر وحدة بدون أسئلة.");
    setBusy(true);
    const row = { stage, subject_key: subject, title: title.trim(), rule: rule.trim(), branch: branch || null, published, position: unit?.position ?? nextPos };
    const res = unit ? await sb().from("content_units").update(row).eq("id", unit.id).select().single() : await sb().from("content_units").insert(row).select().single();
    if (res.error) { setBusy(false); return setErr(res.error.message); }
    const id = (res.data as CUnit).id;
    // replace the question list (simple and safe: the whole list is saved together)
    await sb().from("content_questions").delete().eq("unit_id", id);
    if (clean.length) {
      const rows = clean.map((q) => {
        const opts = q.options.filter(Boolean);
        return { unit_id: id, prompt: q.prompt, options: opts, answer: opts.indexOf(q.options[q.answer]), explain: q.explain, position: q.position };
      });
      const ins = await sb().from("content_questions").insert(rows);
      if (ins.error) { setBusy(false); return setErr(ins.error.message); }
    }
    setBusy(false); onClose(true);
  }
  async function remove() {
    if (!unit || !confirm("حذف هذه الوحدة وكل أسئلتها؟ ما يرجع.")) return;
    await sb().from("content_units").delete().eq("id", unit.id);
    onClose(true);
  }
  return (
    <>
      <button onClick={() => onClose(false)} className="mb-4 flex items-center gap-2 font-bold text-muted"><ArrowRight size={18} />رجوع للقائمة</button>
      <Title>{unit ? "تعديل وحدة" : "وحدة جديدة"} · {metaOf(subject).title} — {stageTitle(stage)}</Title>
      <div className="card space-y-3 p-5">
        <label className="block font-bold text-strong">عنوان الوحدة<input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={80} className={`${input} mt-1`} placeholder="مثلًا: الفصل الثالث — الحث الكهرومغناطيسي" /></label>
        <label className="block font-bold text-strong">الشرح (يظهر بدليل الوحدة)<textarea value={rule} onChange={(e) => setRule(e.target.value)} maxLength={4000} rows={4} className={`${input} mt-1`} placeholder="ملخص القاعدة أو الفكرة الأساسية…" /></label>
        <div className="flex flex-wrap items-end gap-4">
          <label className="font-bold text-strong">الفرع<select value={branch} onChange={(e) => setBranch(e.target.value)} className={`${input} mt-1`}>{BRANCHES.map((b) => <option key={b.id} value={b.id}>{b.label}</option>)}</select></label>
          <label className="flex items-center gap-2 pb-3 font-bold text-strong"><input type="checkbox" checked={published} onChange={(e) => setPublished(e.target.checked)} />منشورة للطلاب</label>
        </div>
      </div>
      <h2 className="mb-3 mt-8 text-[20px] font-extrabold text-strong">الأسئلة ({qs.length})</h2>
      <div className="space-y-3">
        {qs.map((q, i) => (
          <div key={i} className="card p-4">
            <div className="flex items-start gap-2">
              <span className="mt-2 grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-info-soft text-[13px] font-extrabold text-info">{i + 1}</span>
              <textarea value={q.prompt} onChange={(e) => setQ(i, { prompt: e.target.value })} rows={2} maxLength={500} className={input} placeholder="نص السؤال" />
              <button aria-label="حذف السؤال" onClick={() => setQs((l) => l.filter((_, k) => k !== i))} className="mt-2 text-danger"><Trash2 size={18} /></button>
            </div>
            <div className="mt-3 grid gap-2 sm:grid-cols-2">
              {q.options.map((o, k) => (
                <label key={k} className={`flex items-center gap-2 rounded-xl border-2 px-2 py-1 ${q.answer === k ? "border-success-btn bg-success-soft" : "border-line"}`}>
                  <input type="radio" name={`ans-${i}`} checked={q.answer === k} onChange={() => setQ(i, { answer: k })} aria-label="الجواب الصحيح" />
                  <input value={o} onChange={(e) => setQ(i, { options: q.options.map((x, m) => (m === k ? e.target.value : x)) })} maxLength={200} className="w-full bg-transparent py-1.5 outline-none" placeholder={`الخيار ${k + 1}`} />
                </label>
              ))}
            </div>
            <div className="mt-2 flex gap-2">
              {q.options.length < 6 && <button className="text-[14px] font-bold text-info" onClick={() => setQ(i, { options: [...q.options, ""] })}>+ خيار</button>}
              {q.options.length > 2 && <button className="text-[14px] font-bold text-muted" onClick={() => setQ(i, { options: q.options.slice(0, -1), answer: Math.min(q.answer, q.options.length - 2) })}>− خيار</button>}
            </div>
            <input value={q.explain} onChange={(e) => setQ(i, { explain: e.target.value })} maxLength={1000} className={`${input} mt-2`} placeholder="شرح الجواب (اختياري، يظهر للطالب بعد الإجابة)" />
          </div>
        ))}
      </div>
      <button className="btn3d secondary mt-3 w-full" onClick={() => setQs((l) => [...l, { prompt: "", options: ["", "", "", ""], answer: 0, explain: "", position: l.length }])}><Plus size={16} />إضافة سؤال</button>
      {err && <p role="alert" className="mt-4 rounded-2xl bg-danger-soft p-3 font-bold text-danger">{err}</p>}
      <div className="sticky bottom-0 mt-6 flex gap-3 border-t-2 border-line bg-bg py-4">
        <button className="btn3d flex-1" disabled={busy || title.trim().length < 2} onClick={() => void save()}><Save size={18} />{busy ? "جارٍ الحفظ…" : "حفظ"}</button>
        {unit && <button className="btn3d danger" onClick={() => void remove()}><Trash2 size={18} />حذف</button>}
      </div>
    </>
  );
}

// ───────────────────────── majors ─────────────────────────
type Major = { id: string; name: string; approved: boolean; students: number; created_at: string };
function MajorsTab() {
  const [list, setList] = useState<Major[]>([]);
  const [q, setQ] = useState("");
  const [edit, setEdit] = useState<Record<string, string>>({});
  const [merge, setMerge] = useState<{ from: Major; into: string } | null>(null);
  const { msg, show } = useToast();
  const load = useCallback(async () => { const { data, error } = await sb().rpc("admin_majors"); if (error) show(error.message, false); else setList(data as Major[]); }, [show]);
  useEffect(() => { void load(); }, [load]);
  const shown = list.filter((m) => !q.trim() || m.name.includes(q.trim()));
  async function save(m: Major, approved = m.approved) {
    const { error } = await sb().rpc("admin_update_major", { p_id: m.id, p_name: edit[m.id] ?? m.name, p_approved: approved });
    if (error) show(error.message.includes("duplicate") ? "هذا الاسم موجود. استخدم «دمج» بدله." : error.message, false); else { show("تم الحفظ"); void load(); }
  }
  async function doMerge() {
    if (!merge?.into) return;
    const { error } = await sb().rpc("admin_merge_majors", { p_from: merge.from.id, p_into: merge.into });
    if (error) show(error.message, false); else { show("تم الدمج ونقل الطلاب"); setMerge(null); void load(); }
  }
  return (
    <>
      <Title>التخصصات الجامعية</Title>
      <p className="mb-4 text-muted">الطلاب يكتبون تخصصهم، والتطبيق يقترح الموجود ويوحّد الكتابات المتشابهة. إذا طلع تخصص مكرر بكتابة مختلفة، ادمجه بالصحيح وطلابه ينتقلون وياه بالمنافسة.</p>
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="بحث…" className={`${input} mb-4 max-w-sm`} />
      {shown.length === 0 ? <p className="card p-6 text-center text-muted">ما في تخصصات بعد.</p> : (
        <ul className="space-y-2">
          {shown.map((m) => (
            <li key={m.id} className="card flex flex-wrap items-center gap-3 p-3">
              <input value={edit[m.id] ?? m.name} onChange={(e) => setEdit({ ...edit, [m.id]: e.target.value })} className={`${input} min-w-[180px] flex-1`} />
              <span className="text-[14px] font-bold text-muted">{m.students} طالب</span>
              {(edit[m.id] ?? m.name) !== m.name && <button className="btn3d !min-h-9 !px-3 text-[14px]" onClick={() => void save(m)}><Save size={14} />حفظ</button>}
              <button className={`btn3d ${m.approved ? "secondary" : "success"} !min-h-9 !px-3 text-[14px]`} onClick={() => void save(m, !m.approved)}>{m.approved ? <><EyeOff size={14} />إخفاء من الاقتراحات</> : <><Eye size={14} />إظهار</>}</button>
              <button className="btn3d secondary !min-h-9 !px-3 text-[14px]" onClick={() => setMerge({ from: m, into: "" })}><GitMerge size={14} />دمج</button>
            </li>
          ))}
        </ul>
      )}
      {merge && (
        <div role="dialog" aria-modal className="fixed inset-0 z-50 grid place-items-center bg-black/50 p-4" onClick={() => setMerge(null)}>
          <div className="w-full max-w-md rounded-3xl bg-bg p-6" onClick={(e) => e.stopPropagation()}>
            <h2 className="text-[20px] font-extrabold text-strong">دمج «{merge.from.name}»</h2>
            <p className="mt-2 text-muted">طلابه ({merge.from.students}) ينتقلون للتخصص اللي تختاره، وهذا يُحذف.</p>
            <select value={merge.into} onChange={(e) => setMerge({ ...merge, into: e.target.value })} className={`${input} mt-4`}>
              <option value="">اختر التخصص الصحيح…</option>
              {list.filter((x) => x.id !== merge.from.id).map((x) => <option key={x.id} value={x.id}>{x.name} ({x.students})</option>)}
            </select>
            <div className="mt-6 flex gap-3"><button className="btn3d flex-1" disabled={!merge.into} onClick={() => void doMerge()}>دمج</button><button className="btn3d secondary" onClick={() => setMerge(null)}>إلغاء</button></div>
          </div>
        </div>
      )}
      <Toast msg={msg} />
    </>
  );
}

// ───────────────────────── log ─────────────────────────
const ACTION_LABEL: Record<string, string> = { report_done: "بلاغ: تمت المراجعة", report_clean: "بلاغ: مسح اسم وصورة", report_ban: "بلاغ: إيقاف حساب", adjust_gems: "تعديل جواهر", set_subscription: "تعديل اشتراك", ban: "إيقاف حساب", unban: "رفع إيقاف", grant_admin: "منح إدارة", revoke_admin: "سحب إدارة", update_major: "تعديل تخصص", merge_majors: "دمج تخصصات" };
function LogTab() {
  const [rows, setRows] = useState<{ id: number; action: string; target: string | null; details: Record<string, unknown>; created_at: string }[]>([]);
  useEffect(() => { void sb().rpc("admin_recent_actions", { p_limit: 100 }).then(({ data }: { data: unknown; error: { message: string } | null }) => setRows((data as typeof rows) ?? [])); }, []);
  return (
    <>
      <Title>سجل الإدارة</Title>
      <p className="mb-4 text-muted">كل تغيير يسويه أي مدير على الطلاب أو التخصصات ينحفظ هنا تلقائيًا ولا ينمسح.</p>
      {rows.length === 0 ? <p className="card p-6 text-center text-muted">ما في عمليات بعد.</p> : (
        <ul className="card divide-y-2 divide-line">
          {rows.map((r) => (
            <li key={r.id} className="flex flex-wrap items-center gap-3 p-3 text-[14px]">
              <span className="font-extrabold text-strong">{ACTION_LABEL[r.action] ?? r.action}</span>
              <span className="text-muted" dir="ltr">{Object.entries(r.details ?? {}).map(([k, v]) => `${k}: ${String(v)}`).join(" · ")}</span>
              <span className="mr-auto text-muted">{new Date(r.created_at).toLocaleString("ar-IQ")}</span>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
