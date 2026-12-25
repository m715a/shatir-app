"use client";
// The cloud layer: one Supabase session per browser (a guest at first, a real account after sign-up),
// every reward computed by the server, and the local store used only as a fast cache.
// If .env.local has no Supabase keys the app keeps working fully offline (local store only).
import { siteUrl } from "./native";
import { supabase, supabaseConfigured } from "./supabase/client";
import { bridge, type CloudOp } from "./bridge";
import { useApp, LEAGUES, type Subject, type RewardSummary } from "./store";
import { setRemoteContent, type RemoteSubject, type RemoteUnit } from "./remote";
import type { Concept } from "./curriculum";
import { getText, putText } from "./textstore";
import { wipeNotes } from "./notes";
import { startNoteSync } from "./notes-live";
import { captcha, isCaptchaError, CAPTCHA_MSG } from "./captcha";
import { setSender, type Signals } from "./behavior";
import type { Placement } from "./placement";

export const cloudEnabled = supabaseConfigured;
const ms = (t: string | null | undefined) => (t ? Date.parse(t) : 0);
const setCloud = (p: Partial<ReturnType<typeof useApp.getState>["cloud"]>) => useApp.setState((s) => ({ cloud: { ...s.cloud, ...p } }));

// ───────────── server state → local store ─────────────
type ServerState = {
  profile: Record<string, unknown> & { display_name: string; avatar: string; role: string | null; stage: string | null; branch: string | null; subject: string; daily_goal: number; streak_goal: number | null; onboarding: Record<string, string>; settings: Record<string, boolean>; plan: Record<string, unknown>; onboarded: boolean; is_admin: boolean; banned: boolean; major_id: string | null; major_name: string | null; is_anonymous: boolean; email: string | null };
  wallet: { room_packs?: number; study_day?: string | null; study_packs?: number; xp: number; gems: number; hearts: number; hearts_at: string | null; unlimited_until: string | null; xp_boost_until: string | null; streak: number; longest_streak: number; last_active_day: string | null; freezes: number; lost_streak: { value: number; day: string } | null; lessons_done: number; perfect_lessons: number; today: { day?: string; xp?: number; lessons?: number; best_combo?: number; claimed?: string[] }; monthly: { month?: string; quests?: number; done?: boolean; badges?: string[] }; legendary: string[]; league_tier: number; league_note: string | null };
  sub: { tier: string; until: string | null; plan: string | null; trial_used: boolean; renews?: boolean; effective: "free" | "super" | "max" };
  progress: Record<string, number>;
  week_xp: number;
  today: string;
};

function leagueNoteText(note: string | null): string | null {
  if (!note) return null;
  const [kind, a, b] = note.split(":");
  const name = LEAGUES[Number(a)] ?? "";
  if (kind === "up") return `ترقّيت إلى الدوري ${name}!`;
  if (kind === "down") return `نزلت إلى الدوري ${name}. تقدر ترجع هذا الأسبوع!`;
  return `بقيت في الدوري ${name}${b ? ` (المركز ${b})` : ""}.`;
}

export function applyServerState(st: ServerState) {
  const s = useApp.getState();
  const p = st.profile, w = st.wallet;
  // node progress: university nodes start with their subject id, everything else is the school path
  const school: Record<string, number> = {};
  const uni: Record<string, Record<string, number>> = {};
  for (const [k, v] of Object.entries(st.progress)) {
    const sub = s.subjects.find((x) => k.startsWith(x.id + "-"));
    if (sub) (uni[sub.id] ??= {})[k] = v; else school[k] = v;
  }
  useApp.setState({
    xp: w.xp, gems: w.gems, hearts: w.hearts, heartsAt: ms(w.hearts_at), unlimitedUntil: ms(w.unlimited_until), xpBoostUntil: ms(w.xp_boost_until),
    streak: w.streak, longestStreak: w.longest_streak, lastActiveDay: w.last_active_day, freezes: w.freezes, lostStreak: w.lost_streak,
    lessonsDone: w.lessons_done, perfectLessons: w.perfect_lessons, roomPacks: w.room_packs ?? 0, studyPacks: { day: w.study_day ?? "", n: w.study_packs ?? 0 },
    today: { day: w.today.day ?? "", xp: w.today.xp ?? 0, lessons: w.today.lessons ?? 0, bestCombo: w.today.best_combo ?? 0, claimed: w.today.claimed ?? [] },
    monthly: { month: w.monthly.month ?? "", quests: w.monthly.quests ?? 0, done: !!w.monthly.done, badges: w.monthly.badges ?? [] },
    legendary: Object.fromEntries((w.legendary ?? []).map((k) => [k.replace(/^legend-/, ""), true])),
    tier: w.league_tier, leagueNote: leagueNoteText(w.league_note), weekXp: st.week_xp,
    progress: school,
    subjects: s.subjects.map((x) => ({ ...x, progress: uni[x.id] ?? x.progress })),
    sub: { tier: st.sub.effective, until: ms(st.sub.until), plan: (st.sub.plan as never) ?? null, trialUsed: st.sub.trial_used, demo: false, renews: st.sub.renews ?? false },
    hasAccount: !p.is_anonymous,
    onboarded: p.onboarded || s.onboarded,
    profile: {
      ...s.profile,
      name: p.display_name || s.profile.name, avatar: s.profile.avatar.startsWith("data:") ? s.profile.avatar : p.avatar || s.profile.avatar, // a photo waiting to be sent is newer
      role: (p.role as never) ?? s.profile.role, stage: (p.stage as never) ?? s.profile.stage, branch: (p.branch as never) ?? s.profile.branch,
      subject: p.subject || s.profile.subject, dailyGoal: p.daily_goal, streakGoal: p.streak_goal,
      major: p.major_name ?? s.profile.major, email: p.email ?? "",
      heardFrom: p.onboarding?.heardFrom ?? s.profile.heardFrom, reason: p.onboarding?.reason ?? s.profile.reason, level: p.onboarding?.level ?? s.profile.level, focus: p.onboarding?.focus ?? s.profile.focus,
    },
    ...(p.settings && Object.keys(p.settings).length ? { settings: { ...s.settings, ...(p.settings as typeof s.settings) } } : {}),
    ...(p.plan && Object.keys(p.plan).length ? { plan: { ...s.plan, ...(p.plan as typeof s.plan) } } : {}),
  });
  setCloud({ anonymous: p.is_anonymous, email: p.email ?? "", majorId: p.major_id, error: p.banned ? "تم إيقاف هذا الحساب. تواصل مع الإدارة." : null });
}

function profilePayload() {
  const s = useApp.getState();
  const p = s.profile;
  return {
    display_name: (p.name || "").slice(0, 40),
    avatar: p.avatar.startsWith("data:") ? "color:#1f3fb5" : p.avatar.slice(0, 300), // photos go to Storage (see uploadAvatar)
    role: p.role, stage: p.stage, branch: p.branch, subject: p.subject, daily_goal: p.dailyGoal, streak_goal: p.streakGoal,
    onboarding: { heardFrom: p.heardFrom, reason: p.reason, level: p.level, focus: p.focus },
    settings: s.settings, plan: s.plan, onboarded: s.onboarded,
  };
}

export async function refresh() {
  const { data, error } = await supabase().rpc("get_my_state");
  if (error) throw error;
  applyServerState(data as ServerState);
  return data as ServerState;
}

// ───────────── debounced writes coming from the store ─────────────
let profileTimer: ReturnType<typeof setTimeout> | null = null;
const uniTimers = new Map<string, ReturnType<typeof setTimeout>>();

async function saveProfileNow(): Promise<string | null> {
  const uid = (await supabase().auth.getUser()).data.user?.id;
  if (!uid) return "ما قدرنا نتأكد من حسابك. جرّب مرة ثانية.";
  const { error } = await supabase().from("profiles").update(profilePayload()).eq("id", uid);
  if (error) console.warn("profile save failed", error.message);
  return error ? "ما انحفظ على السيرفر. جرّب مرة ثانية." : null;
}

// removeSubject (store.ts) writes this list. Deleted subjects are remembered on the device until the server confirms, so a lost request or a sync already in flight cannot bring them back.
const GONE = "shatir-removed-subjects";
const removed = (): string[] => { try { return JSON.parse(localStorage.getItem(GONE) ?? "[]"); } catch { return []; } };
const setRemoved = (l: string[]) => { try { localStorage.setItem(GONE, JSON.stringify(l.slice(-200))); } catch { /* storage full */ } };
async function flushRemoved() {
  const ids = removed().filter((id) => /^[0-9a-f-]{36}$/.test(id)); if (!ids.length) return;
  const { error } = await supabase().from("uni_subjects").delete().in("id", ids);
  if (error) console.warn("subject delete failed", error.message);
  // the ids stay listed until a later load no longer finds them
}

const TEXT_BUDGET = 700_000; // characters of lecture text per subject (the row may not pass 3 MB)
async function saveUniNow(id: string) {
  const sub = useApp.getState().subjects.find((x) => x.id === id);
  if (!sub) return;
  let room = TEXT_BUDGET; const uploads = [];
  for (const u of sub.uploads) {
    if (u.status === "processing") continue; // half-read files stay on this device until they are done
    const text = u.status === "ready" ? (u.text ?? (await getText(u.id))).slice(0, Math.max(0, room)) : ""; room -= text.length;
    uploads.push({ ...u, text: text || undefined });
  }
  if (removed().includes(id)) return; // deleted while its text was being read
  const rev = sub.rev ?? Date.now();
  const data = { uploads, units: sub.units, readingPlan: sub.readingPlan, own: sub.own, hidden: sub.hidden, fileId: sub.fileId, rev };
  const { error } = await supabase().from("uni_subjects").upsert({ id: sub.id, title: sub.title.slice(0, 60), data });
  if (removed().includes(id)) { await flushRemoved(); return; } // deleted while saving
  if (error) console.warn("subject save failed", error.message);
  else useApp.setState((st) => ({ subjects: st.subjects.map((x) => (x.id === id ? { ...x, synced: true, rev: x.rev ?? rev } : x)) }));
}

async function handle(op: CloudOp) {
  const sb = supabase();
  try {
    switch (op.type) {
      case "buy": { const { data, error } = await sb.rpc("buy_item", { p_item: op.item }); if (error) await refresh(); else applyServerState(data as ServerState); break; }
      case "cancelSub": { const { data } = await sb.rpc("cancel_subscription"); if (data) applyServerState(data as ServerState); break; }
      case "dismissLeague": await sb.rpc("dismiss_league_note"); break;
      case "profile":
        if (profileTimer) clearTimeout(profileTimer);
        profileTimer = setTimeout(() => void saveProfileNow(), 700);
        break;
      case "uni": {
        const t = uniTimers.get(op.id); if (t) clearTimeout(t);
        uniTimers.set(op.id, setTimeout(() => void saveUniNow(op.id), 1200));
        break;
      }
      case "uniDelete": await flushRemoved(); break;
    }
  } catch (e) { console.warn("cloud op failed", op.type, e); }
}

// ───────────── boot ─────────────
// One boot per browser window (shared on globalThis, because dev/HMR can load this module twice),
// and the guest sign-in runs under a Web Lock so two tabs or two module copies never create two guests.
const g = globalThis as unknown as { __shatirBoot?: Promise<void> | null };
async function ensureSession() {
  const sb = supabase();
  const run = async () => {
    const { data: { session } } = await sb.auth.getSession();
    if (session) return;
    const r = await sb.auth.signInAnonymously({ options: { captchaToken: await captcha() } });
    if (r.error) throw r.error;
  };
  if (typeof navigator !== "undefined" && navigator.locks) await navigator.locks.request("shatir-guest-signin", run);
  else await run();
}
export function bootCloud(): Promise<void> | null {
  if (!cloudEnabled) return null;
  if (g.__shatirBoot) return g.__shatirBoot;
  g.__shatirBoot = (async () => {
    const sb = supabase();
    try {
      await ensureSession();
      const local = useApp.getState();
      let st = (await sb.rpc("get_my_state")).data as ServerState | null;
      // first time on this device for an existing local guest: copy the profile choices up (never the rewards)
      if (st && !st.profile.onboarded && local.onboarded) {
        await saveProfileNow();
        st = (await sb.rpc("get_my_state")).data as ServerState;
      }
      await loadUniSubjects();
      if (st) applyServerState(st);
      noteSignIn((await sb.auth.getSession()).data.session?.user.app_metadata);
      bridge.send = (op) => void handle(op);
      setCloud({ ready: true, online: true });
      void loadSignals();
      startNoteSync();
      const { avatar, name } = useApp.getState().profile;
      if (avatar.startsWith("data:")) void saveIdentity(name, avatar);
      void loadContent();
      sb.auth.onAuthStateChange((event: string) => {
        if (event === "SIGNED_IN" || event === "USER_UPDATED") void loadUniSubjects().then(refresh).catch(() => {});
      });
    } catch (e) {
      console.warn("cloud boot failed, staying offline", e);
      setCloud({ ready: true, online: false, error: "تعذّر الاتصال بالخادم. تقدمك ينحفظ على جهازك لحد ما يرجع الاتصال." });
    }
  })();
  return g.__shatirBoot;
}

async function loadUniSubjects() {
  const sb = supabase();
  await flushRemoved();
  const { data: all, error } = await sb.from("uni_subjects").select("id,title,data").order("created_at");
  if (error) return;
  const gone = removed(); setRemoved(gone.filter((id) => all.some((r: { id: string }) => r.id === id)));
  const data = all.filter((r: { id: string }) => !gone.includes(r.id));
  const local = useApp.getState().subjects;
  if (!data.length && local.some((x) => !x.synced)) {    // first sync: push what this device already has
    // a synced subject the server no longer has was deleted in another tab or on another device: do not bring it back
    const dead = new Set(local.filter((x) => x.synced).map((x) => x.id));
    if (dead.size) useApp.setState((st) => ({ subjects: st.subjects.filter((x) => !dead.has(x.id)) }));
    for (const s of local.filter((x) => !x.synced)) {
      const id = /^[0-9a-f-]{36}$/.test(s.id) ? s.id : crypto.randomUUID();
      if (id !== s.id) useApp.setState((st) => ({ subjects: st.subjects.map((x) => (x.id === s.id ? { ...x, id } : x)), activeSubjectId: st.activeSubjectId === s.id ? id : st.activeSubjectId }));
      await saveUniNow(id);
    }
    return;
  }
  // Merge, never replace: this also runs when the student comes back to the tab (e.g. after the file picker),
  // and the newer copy of each subject must win or a fresh upload would vanish from the screen.
  const rows = data as { id: string; title: string; data: unknown }[];
  const now = useApp.getState().subjects; const push: string[] = [];
  const subjects: Subject[] = [];
  for (const r of rows) {
    const d = (r.data ?? {}) as Partial<Subject>; const mine = now.find((x) => x.id === r.id);
    if (mine && ((mine.rev ?? 0) > (d.rev ?? 0) || mine.uploads.some((u) => u.status === "processing"))) { subjects.push({ ...mine, synced: true }); push.push(mine.id); continue; }
    const uploads = [];
    for (const { text, ...u } of d.uploads ?? []) { if (text) await putText(u.id, text); uploads.push(u); }
    subjects.push({ id: r.id, title: r.title, uploads, units: d.units ?? [], readingPlan: d.readingPlan ?? [], own: d.own, hidden: d.hidden, fileId: d.fileId, rev: d.rev, synced: true, progress: mine?.progress ?? {} });
  }
  for (const m of now) if (!m.synced && !rows.some((r) => r.id === m.id)) { subjects.push(m); push.push(m.id); } // made offline
  useApp.setState((st) => ({ subjects: subjects.filter((x) => !removed().includes(x.id)).map((x) => { const cur = st.subjects.find((y) => y.id === x.id); return cur && (cur.rev ?? 0) > (x.rev ?? 0) ? cur : x; }).concat(st.subjects.filter((y) => !y.synced && !subjects.some((x) => x.id === y.id))), activeSubjectId: subjects.some((x) => x.id === st.activeSubjectId) ? st.activeSubjectId : subjects[0]?.id ?? null }));
  for (const id of push) void saveUniNow(id);
}

// ───────────── how the student studies (see lib/behavior.ts) ─────────────
async function loadSignals() {
  setSender({
    events: async (list) => { const { error } = await supabase().rpc("log_events", { p_events: list }); return !error; },
    signals: async (data) => { await supabase().rpc("save_signals", { p: data }); },
    forget: async () => { await supabase().rpc("forget_behavior"); },
  });
  const { data } = await supabase().from("learner_signals").select("data").maybeSingle();
  const far = data?.data as { signals?: Signals; placement?: Placement | null } | undefined; const s = useApp.getState();
  if (!far) return;
  useApp.setState({ ...(far.signals && (far.signals.sessions ?? 0) > s.signals.sessions ? { signals: { ...s.signals, ...far.signals } } : {}), ...(far.placement && (far.placement.at ?? 0) > (s.placement?.at ?? 0) ? { placement: far.placement } : {}) });
}

// ───────────── content added from the dashboard ─────────────
export async function loadContent() {
  const sb = supabase();
  const [subs, units] = await Promise.all([
    sb.from("content_subjects").select("key,title,icon,color,stages,branches").eq("published", true),
    sb.from("content_units").select("id,stage,branch,subject_key,title,rule,position,content_questions(prompt,options,answer,explain,position)").eq("published", true),
  ]);
  if (subs.error || units.error) return;
  type Q = { prompt: string; options: string[]; answer: number; explain: string; position: number };
  const remoteUnits: RemoteUnit[] = (units.data as (Omit<RemoteUnit, "qs"> & { content_questions: Q[] })[]).map((u) => ({
    id: u.id, stage: u.stage, branch: u.branch, subject_key: u.subject_key, title: u.title, rule: u.rule, position: u.position,
    // Concept format: o[0] is the correct option (shuffled at runtime)
    qs: [...u.content_questions].sort((a, b) => a.position - b.position).map((q): Concept => ({
      q: q.prompt, o: [q.options[q.answer], ...q.options.filter((_, i) => i !== q.answer)], e: q.explain || undefined })),
  }));
  setRemoteContent({ subjects: subs.data as RemoteSubject[], units: remoteUnits });
  useApp.setState((s) => ({ contentVersion: s.contentVersion + 1 }));
}

// ───────────── lessons ─────────────
export type LessonKind = "lesson" | "review" | "practice" | "legend" | "jump" | "exam" | "daily" | "mistakes" | "uni";

/** Opens a server lesson session. Returns null when offline (the app then runs fully local). */
export async function startLessonSession(nodeId: string, kind: LessonKind): Promise<{ id: string | null; error?: string }> {
  await bootCloud();                                  // a lesson opened by a full page load waits for the connection
  if (!useApp.getState().cloud.online) return { id: null };
  const { data, error } = await supabase().rpc("start_lesson", { p_node: nodeId, p_kind: kind });
  if (error) return { id: null, error: error.message };
  return { id: data as string };
}

/** Sends the finished lesson. The server recomputes XP/gems/streak and returns the true state. */
export async function finishLessonSession(sessionId: string, r: { total: number; correct: number; mistakes: number; bestCombo: number }): Promise<Partial<RewardSummary> | null> {
  const { data, error } = await supabase().rpc("complete_lesson", { p_session: sessionId, p_total: r.total, p_correct: r.correct, p_mistakes: r.mistakes, p_best_combo: r.bestCombo });
  if (error) { console.warn("lesson not counted:", error.message); await refresh().catch(() => {}); return null; }
  const d = data as { xp: number; state: ServerState };
  applyServerState(d.state);
  return { xp: d.xp };
}

export async function completeUpToCloud(sessionId: string, nodes: string[]) {
  await supabase().rpc("complete_up_to", { p_session: sessionId, p_nodes: nodes });
  await refresh().catch(() => {});
}

export async function openChestCloud(nodeId: string): Promise<number> {
  const { data, error } = await supabase().rpc("open_chest", { p_node: nodeId });
  await refresh().catch(() => {});
  return error ? 0 : (data as number);
}

// ───────────── majors & leaderboards ─────────────
export async function searchMajors(q: string): Promise<{ id: string; name: string; students: number }[]> {
  const { data } = await supabase().rpc("search_majors", { q });
  return (data as { id: string; name: string; students: number }[]) ?? [];
}
export async function setMajorCloud(name: string) {
  const { data, error } = await supabase().rpc("set_major", { p_name: name });
  if (error) throw error;
  await refresh().catch(() => {});
  return data as { id: string; name: string };
}
export type LeagueRow = { me: boolean; name: string; avatar: string; xp: number; rank?: number; id?: string; blocked?: boolean };
export async function getLeague(): Promise<{ tier: number; unlocked: boolean; week_ends: string; rows: LeagueRow[]; cohort: string | null } | null> {
  const { data, error } = await supabase().rpc("get_league");
  return error ? null : data;
}
export async function getCohortBoard(): Promise<{ cohort: string | null; label: string | null; total: number; my_rank: number | null; rows: LeagueRow[] } | null> {
  const { data, error } = await supabase().rpc("get_cohort_board");
  return error ? null : data;
}

// ───────────── accounts ─────────────
const AUTH_ERRORS: [RegExp, string][] = [
  [/invalid login/i, "الإيميل أو كلمة المرور غلط."],
  [/already (registered|been registered)|exists/i, "هذا الإيميل مسجّل قبل. جرّب تسجيل الدخول."],
  [/password should be|weak/i, "كلمة المرور ضعيفة. استخدم 8 أحرف أو أكثر بيها أرقام وحروف."],
  [/email not confirmed/i, "أكّد إيميلك أول من الرسالة اللي وصلتك."],
  [/rate limit|too many/i, "محاولات كثيرة. انتظر شوية وجرّب مرة ثانية."],
  [/invalid.*email|email.*invalid/i, "الإيميل مو صحيح."],
];
const authMsg = (m: string) => AUTH_ERRORS.find(([r]) => r.test(m))?.[1] ?? "صار خطأ. جرّب مرة ثانية.";

/** Turns the current guest into a real account (keeps all progress). Returns an Arabic error or null. */
export async function signUpCloud(email: string, password: string): Promise<{ error: string | null; needsConfirm: boolean }> {
  const sb = supabase();
  const { error } = await sb.auth.updateUser({ email, password }, { emailRedirectTo: `${siteUrl()}/learn` });
  if (error) return { error: authMsg(error.message), needsConfirm: false };
  await saveProfileNow();
  const st = await refresh().catch(() => null);
  return { error: null, needsConfirm: !!st?.profile.is_anonymous };
}

export async function signInCloud(email: string, password: string): Promise<string | null> {
  const { error } = await supabase().auth.signInWithPassword({ email, password, options: { captchaToken: await captcha() } });
  if (error) return isCaptchaError(error) ? CAPTCHA_MSG : authMsg(error.message);
  useApp.setState((s) => ({ subjects: s.subjects.filter((x) => !x.synced), activeSubjectId: null })); // lectures added before signing in come along
  await loadUniSubjects();
  await refresh();
  useApp.setState({ onboarded: true });
  return null;
}

/** After Google or Apple (lib/social.ts): the guest became an account, or this device is now in another account. */
export async function adoptSession() {
  const { data: { user } } = await supabase().auth.getUser(); if (!user) throw new Error("no session");
  useApp.setState((s) => ({ subjects: s.subjects.filter((x) => !x.synced), activeSubjectId: null })); // as in signInCloud: the account's own subjects are loaded next
  await loadUniSubjects();
  const wasOnboarded = useApp.getState().onboarded; let st = await refresh();
  if (!st.profile.onboarded && wasOnboarded) { await saveProfileNow(); st = await refresh(); } // a new account takes the choices made on this device
  noteSignIn(user.app_metadata);
  const name = String(user.user_metadata?.full_name ?? user.user_metadata?.name ?? "").trim().slice(0, 40), s = useApp.getState();
  if (!st.profile.display_name && name) s.createAccount({ name, email: user.email ?? "", avatar: s.profile.avatar }); // their Google photo is not taken: a student chooses what others see
  s.markSignupPromptSeen();
}
/** Somebody who only uses Google or Apple has no password here to change. */
const noteSignIn = (m?: { providers?: unknown }) => { const l = Array.isArray(m?.providers) ? m.providers : []; setCloud({ noPassword: l.length > 0 && !l.includes("email") && l.some((x) => x === "google" || x === "apple") }); };

export async function signOutCloud() {
  await supabase().auth.signOut({ scope: "local" }); // this app only: the dashboard session stays
  useApp.getState().resetAll();
  g.__shatirBoot = null;
  bridge.send = null;
  location.href = location.origin + "/";
}

export async function deleteAccountCloud() {
  const sb = supabase();
  const uid = (await sb.auth.getUser()).data.user?.id;
  if (uid) for (const bucket of ["avatars", "materials"]) {
    const { data } = await sb.storage.from(bucket).list(uid, { limit: 1000 });
    if (data?.length) await sb.storage.from(bucket).remove(data.map((f: { name: string }) => `${uid}/${f.name}`));
  }
  const { error } = await sb.rpc("delete_my_account");
  if (error) return authMsg(error.message);
  await sb.auth.signOut();
  await wipeNotes(useApp.getState().profile.email).catch(() => {});
  useApp.getState().resetAll();
  location.href = location.origin + "/";
  return null;
}

/** Uploads a profile photo (data URL from the avatar picker) and returns its public address, or why it failed. */
export async function uploadAvatar(dataUrl: string): Promise<{ url?: string; error?: string }> {
  try {
    const sb = supabase();
    const uid = (await sb.auth.getUser()).data.user?.id;
    if (!uid) return { error: "ما قدرنا نتأكد من حسابك. تأكد من النت وجرّب مرة ثانية." };
    const blob = await (await fetch(dataUrl)).blob();
    const file = `avatar-${Date.now()}.jpg`;
    // no "upsert": the name is always new, and replacing asks for a permission students do not have on this folder
    const { error } = await sb.storage.from("avatars").upload(`${uid}/${file}`, blob, { contentType: "image/jpeg" });
    if (error) return { error: "الصورة ما وصلت للسيرفر. تأكد من النت وجرّب مرة ثانية." };
    void sb.storage.from("avatars").list(uid).then(({ data }: { data: { name: string }[] | null }) => { // older photos are of no use any more
      const old = (data ?? []).filter((f) => f.name !== file && f.name < file).map((f) => `${uid}/${f.name}`);
      if (old.length) void sb.storage.from("avatars").remove(old);
    }).catch(() => {});
    return { url: sb.storage.from("avatars").getPublicUrl(`${uid}/${file}`).data.publicUrl };
  } catch { return { error: "انقطع النت قبل ما توصل الصورة. جرّب مرة ثانية." }; }
}
/** Saves name and photo together and waits for the server. Without a connection the photo stays on this device and is sent at the next start. */
export async function saveIdentity(name: string, avatar: string): Promise<string | null> {
  const s = useApp.getState(); let photo = avatar;
  if (avatar.startsWith("data:") && s.cloud.online) { const r = await uploadAvatar(avatar); if (!r.url) return r.error ?? "ما انحفظت الصورة."; photo = r.url; }
  s.setProfile({ name, avatar: photo });
  return s.cloud.online ? saveProfileNow() : null;
}

/** Keeps a copy of an uploaded lecture file in private Storage (only its owner can read it). */
export async function storeMaterial(subjectId: string, file: File, id: string) {
  if (file.size > 25 * 1024 * 1024) return;
  if (!useApp.getState().cloud.online) return;
  const sb = supabase();
  const uid = (await sb.auth.getUser()).data.user?.id;
  if (!uid) return;
  const type = MIME[file.name.split(".").pop()?.toLowerCase() ?? ""] ?? file.type; // phones often send Word and PowerPoint files without a type
  await sb.storage.from("materials").upload(`${uid}/${subjectId}-${Date.now()}-${id}-${safeName(file.name)}`, new File([file], "f", { type }), { contentType: type });
}
const MIME: Record<string, string> = {
  pdf: "application/pdf", doc: "application/msword", ppt: "application/vnd.ms-powerpoint", txt: "text/plain", md: "text/plain", png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
};

const safeName = (n: string) => n.replace(/[^\w.\-]+/g, "_").slice(-80);
/** The private copy of a lecture uploaded earlier (newest one with this name). */
export async function fetchMaterial(subjectId: string, name: string, id: string): Promise<File | null> {
  if (!useApp.getState().cloud.online) return null;
  const sb = supabase();
  const uid = (await sb.auth.getUser()).data.user?.id;
  if (!uid) return null;
  const { data } = await sb.storage.from("materials").list(uid, { limit: 1000, search: subjectId });
  const mine = (data ?? []).filter((f: { name: string }) => f.name.includes(`-${id}-`)); // Arabic names all look alike once cleaned, so the id decides
  const hit = (mine.length ? mine : (data ?? []).filter((f: { name: string }) => f.name.endsWith("-" + safeName(name)) && /[A-Za-z0-9]{3}.*\./.test(safeName(name)))).sort((a: { name: string }, b: { name: string }) => b.name.localeCompare(a.name))[0];
  if (!hit) return null;
  const got = await sb.storage.from("materials").download(`${uid}/${hit.name}`);
  return got.data ? new File([got.data], name, { type: got.data.type }) : null;
}
