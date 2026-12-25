"use client";
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { useEffect, useState } from "react";
import type { StageId, Concept } from "./curriculum";
import type { Branch, SubjectId } from "./subjects";
import { bridge } from "./bridge";
import { FREE_FOR_ALL } from "./brand";
import { startOf } from "./engine";
import { releaseFile } from "./notes";
import type { Signals } from "./behavior";
import type { Placement } from "./placement";
import { nextMemory, rememberAnswers, type UnitMemory } from "./memory";

export const MAX_HEARTS = 5;
export const HEART_REGEN_MS = 5 * 60 * 60 * 1000;
export const REFILL_COST = 350;
export const FREEZE_COST = 200;
export const UNLIMITED_COST = 450;   // 1 hour of unlimited hearts
export const XP_BOOST_COST = 100;    // 15 minutes of double XP
export const QUEST_GEMS = 10;
export const PERFECT_GEMS = 5;
// Rewards. The server decides (migration 12); these copies are for showing them at once.
export const PLAY_GEMS: [lessons: number, gems: number][] = [[3, 10], [6, 20], [10, 30]]; // lessons finished in one day → gems
export const GEM_TIMES: Record<Tier, number> = { free: 1, super: 2, max: 3 };             // gems from quests and lessons
export const SUB_GEMS: Record<Tier, number> = { free: 0, super: 1000, max: 2500 };         // a gift every month of the plan
export const ROOM_COST = 400, ROOM_ADD = 50, ROOM_MAX = 4;                                 // files kept in the account, for good
export const STUDY_COST = 150, STUDY_ADD = 10, STUDY_MAX = 2;                              // lecture parts the AI reads today
export const LEAGUES = ["البرونزي", "الفضي", "الذهبي", "الفيروزي", "الياقوتي", "الزمردي", "الجمشتي", "اللؤلؤي", "السبجي", "الماسي"];
export const LEAGUE_COLORS = ["#cd7f32", "#a9b4c2", "#ffb020", "#22a7e8", "#e5484d", "#15a36b", "#9b59d0", "#e6d5c3", "#3a3a4a", "#5fd4f4"];
export const REPAIR_COST = 350;      // bring back a lost streak within 2 days
export const LEGEND_COST = 100;      // attempt a legendary unit
export const MONTHLY_TARGET = 30;    // daily quests to finish this month's challenge
export const MONTHLY_GEMS = 100;
// ───── Subscriptions (DESIGN: free part → Super / Max) ─────
export type Tier = "free" | "super" | "max";
export type PlanId = "super_1m" | "max_1m" | "max_2m";
export const PLANS: Record<PlanId, { tier: Tier; months: number; price: number; was?: number; label: string }> = {
  super_1m: { tier: "super", months: 1, price: 5, label: "Super — شهر" },
  max_1m: { tier: "max", months: 1, price: 10, label: "Max — شهر" },
  max_2m: { tier: "max", months: 2, price: 15, was: 20, label: "Max — شهرين" },
};
/** Units a free student does not have. Free: the first two of every subject, and two from where the level test placed them. */
export function unitPaid(u: { key: string; globalIndex: number }, s: Pick<State, "sub" | "placement">) {
  if (FREE_FOR_ALL || hasSuper(s.sub) || u.globalIndex < FREE_UNITS_PER_SUBJECT) return false;
  const at = startOf(u.key.replace(/-s[^-]*-u\d+$/, ""), s.placement)?.startAt;
  return at === undefined || u.globalIndex < at || u.globalIndex >= at + FREE_UNITS_PER_SUBJECT;
}
export const FREE_UNITS_PER_SUBJECT = 2;   // free users get the first 2 units of every subject
export const TRIAL_DAYS = 7;
type Sub = { tier: Tier; until: number; plan: PlanId | null; trialUsed: boolean; demo: boolean };
/** Effective tier right now (an expired plan falls back to free). */
export function tierOf(sub: Sub | undefined, now = Date.now()): Tier { return sub && sub.tier !== "free" && sub.until > now ? sub.tier : "free"; }
export const hasSuper = (sub: Sub | undefined) => tierOf(sub) !== "free";
export const hasMax = (sub: Sub | undefined) => tierOf(sub) === "max";
/** May the student use this feature? (mistakes practice: super, timed exam: max). Hearts and gem prices still follow hasSuper. */
export const canUse = (need: "super" | "max", sub: Sub | undefined) => FREE_FOR_ALL || (need === "max" ? hasMax(sub) : hasSuper(sub));

/** Happy hour: double XP every day 20:00–21:00 Baghdad time. */
export function isHappyHour(ms: number = Date.now()) { return new Date(ms + 3 * 3600 * 1000).getUTCHours() === 20; }

/** Calendar day in Baghdad (UTC+3, no DST). */
export function baghdadDay(ms: number = Date.now()) {
  return new Date(ms + 3 * 3600 * 1000).toISOString().slice(0, 10);
}
export function dayDiff(a: string, b: string) {
  return Math.round((Date.parse(b) - Date.parse(a)) / 86400000);
}
export function weekStartOf(day: string) {
  const d = new Date(day + "T00:00:00Z");
  const back = (d.getUTCDay() + 1) % 7; // Iraqi week starts Saturday
  return new Date(d.getTime() - back * 86400000).toISOString().slice(0, 10);
}

/** One lecture. Its full text is in lib/textstore.ts; `sec` is its permanent place in node ids ("<subject>-s<sec>-u0-n1"), so deleting a file never moves the progress of another. */
export type Upload = {
  id: string; name: string; size: number; status: "ready" | "processing" | "needs_ai" | "failed"; error?: string; progress?: string;
  sec?: number; pages?: number; words?: number; note?: string; problem?: string;
  plain?: "limit" | "failed";                               // the AI was not available, so its questions are the simple ones
  needsKey?: { q: string; o: string[]; page?: number }[];   // questions found in the file without a right answer
  text?: string;                                            // only in data saved before 23-12-2026
};
export type UniUnit = { title: string; summary: string; mcq: Concept[]; file?: string; terms?: { t: string; d: string; page: number }[]; pages?: [number, number]; cards?: string[] };
export type OwnQ = Concept & { id: string; file?: string };
export type Subject = {
  id: string; title: string; uploads: Upload[];
  units: UniUnit[]; readingPlan: { title: string; tasks: string[] }[];
  progress: Record<string, number>;
  fileId?: string;       // the lecture being studied now
  own?: OwnQ[];          // questions the student wrote or completed
  hidden?: string[];     // questions the student removed (by text)
  rev?: number;          // time of the last change on this device; the newer copy wins when syncing
  synced?: boolean;      // the server has this subject
};

type Profile = {
  role: "school" | "university" | null;
  stage: StageId | null;
  branch: Branch | null;
  subject: SubjectId;
  major: string;
  heardFrom: string; reason: string; level: string;
  focus: string;       // minutes the student says they can read before drifting off: "3" | "5" | "10" | "15"
  dailyGoal: number; streakGoal: number | null;
  name: string; email: string; avatar: string; // avatar: data URL or "color:#hex"
};

export type Plan = {
  mode: "auto" | "manual";
  target: number;            // target average %
  examDate: string;          // YYYY-MM-DD
  minutes: number;           // study minutes per day
  weekly: Record<string, SubjectId[]>; // manual mode: weekday (0=Sat) → subjects
  done: Record<string, string[]>;      // day → finished task ids
};

export type LessonResult = { xp: number; accuracy: number; seconds: number; bestCombo: number; answered: number; correct: number; practice?: boolean };
export type RewardSummary = {
  xp: number; boosted: boolean; streakBefore: number; streakAfter: number; firstOfDay: boolean;
  questsCompletedNow: string[]; gemsEarned: number; perfectGems: number; playGems: number; heartEarned: boolean;
  streakMilestoneGems: number; leaderboardUnlocked: boolean; happyHour: boolean; monthlyDone: boolean;
};

type State = {
  profile: Profile;
  onboarded: boolean; hasAccount: boolean; signupPromptSeen: boolean;
  xp: number; gems: number;
  hearts: number; heartsAt: number; unlimitedUntil: number; xpBoostUntil: number;
  streak: number; lastActiveDay: string | null; activeDays: string[]; freezes: number; longestStreak: number;
  progress: Record<string, number>;
  stats: Record<string, { answered: number; correct: number; lessons: number }>; // per course id
  lessonsDone: number; perfectLessons: number;
  today: { day: string; xp: number; lessons: number; bestCombo: number; claimed: string[] };
  weekXp: number; weekStart: string; tier: number; leagueNote: string | null;
  plan: Plan;
  settings: { sound: boolean; reducedMotion: boolean; dark: boolean; haptics: boolean; personal?: boolean; translate?: boolean };   // personal: false = no behaviour data is collected
  signals: Signals;                                      // what the app learned about how this student studies (lib/behavior.ts)
  placement: Placement | null;                           // result of the level test (lib/placement.ts)
  calmDay: string;                                       // day the calm welcome was last shown
  lostStreak: { value: number; day: string } | null;   // for streak repair
  monthly: { month: string; quests: number; done: boolean; badges: string[] };
  legendary: Record<string, boolean>;                    // unitKey → legendary
  mistakeBank: unknown[];                                // exercises answered wrong (for "practise my mistakes")
  /** what the student remembers (this device): per unit a half-life, per question right/wrong counts. See lib/memory.ts */
  memory: Record<string, UnitMemory>;
  qmem: Record<string, { r: number; w: number; at: number }>;
  sprintBest: number;
  roomPacks: number; studyPacks: { day: string; n: number };   // upload room bought with gems
  cards: Record<string, { box: number; due: number }>;   // flashcards: box 0–5 and when to see the card again
  sub: Sub;
  lastUpsellDay: string;
  subjects: Subject[]; activeSubjectId: string | null;
  /** cloud session info (filled by lib/cloud.ts) */
  cloud: { ready: boolean; online: boolean; anonymous: boolean; email: string; majorId: string | null; error: string | null; noPassword?: boolean };
  contentVersion: number;
  setProfile: (p: Partial<Profile>) => void;
  setPlan: (p: Partial<Plan>) => void;
  setSettings: (p: Partial<State["settings"]>) => void;
  togglePlanTask: (day: string, id: string) => void;
  finishOnboarding: () => void;
  regenHearts: () => void;
  loseHeart: () => void;
  refillHearts: () => boolean;
  buyFreeze: () => boolean;
  buyUnlimited: () => boolean;
  buyXpBoost: () => boolean;
  buyRoom: () => boolean;
  buyStudy: () => boolean;
  completeLesson: (courseKey: string, subjectId: string | null, nodeId: string, r: LessonResult) => RewardSummary;
  openChest: (nodeId: string, subjectId?: string | null) => number;
  createAccount: (p: { name: string; email: string; avatar: string }) => void;
  markSignupPromptSeen: () => void;
  dismissLeagueNote: () => void;
  addSubject: (title: string) => string;
  updateSubject: (id: string, patch: Partial<Subject>) => void;
  removeSubject: (id: string) => void;
  setActiveSubject: (id: string | null) => void;
  setActiveFile: (id: string, fileId: string) => void;
  gradeCard: (key: string, grade: 0 | 1 | 2) => void;
  resetAll: () => void;
  repairStreak: () => boolean;
  payLegend: () => boolean;
  setLegendary: (unitKey: string) => void;
  completeUpTo: (nodeIds: string[]) => void;
  addMistakes: (ex: unknown[]) => void;
  clearMistakes: (ids: string[]) => void;
  remember: (unitKey: string | null, answers: { src?: string; ok: boolean }[]) => void;
  setSprintBest: (n: number) => void;
  subscribeDemo: (plan: PlanId) => void;   // until a payment gateway is connected: marks the plan as active in demo mode
  cancelSub: () => void;
  markUpsell: () => void;
};

/** days until a flashcard comes back, by box */
export const CARD_DAYS = [0, 1, 3, 7, 16, 35];

// a full disk or a private window must never break the app: the write is skipped and the server copy stays
const safeStorage = createJSONStorage(() => ({
  getItem: (k: string) => { try { return localStorage.getItem(k); } catch { return null; } },
  setItem: (k: string, v: string) => { try { localStorage.setItem(k, v); } catch (e) { console.warn("local save failed", e); } },
  removeItem: (k: string) => { try { localStorage.removeItem(k); } catch { /* nothing to remove */ } },
}));

const SEED_WEEK = [142, 118, 97, 76, 61, 44, 30, 18, 9]; // demo rivals' weekly XP (replaced by real members with the backend)

const initial = () => ({
  profile: { role: null, stage: null, branch: null, subject: "arabic", major: "", heardFrom: "", reason: "", level: "", focus: "", dailyGoal: 10, streakGoal: null, name: "", email: "", avatar: "color:#1f3fb5" } as Profile,
  onboarded: false, hasAccount: false, signupPromptSeen: false,
  xp: 0, gems: 500, hearts: MAX_HEARTS, heartsAt: 0, unlimitedUntil: 0, xpBoostUntil: 0,
  streak: 0, lastActiveDay: null as string | null, activeDays: [] as string[], freezes: 0, longestStreak: 0,
  progress: {} as Record<string, number>, stats: {} as State["stats"],
  lessonsDone: 0, perfectLessons: 0,
  today: { day: "", xp: 0, lessons: 0, bestCombo: 0, claimed: [] as string[] },
  weekXp: 0, weekStart: "", tier: 0, leagueNote: null as string | null,
  plan: { mode: "auto", target: 90, examDate: "", minutes: 60, weekly: {}, done: {} } as Plan,
  settings: { sound: true, reducedMotion: false, dark: false, haptics: true, personal: true } as State["settings"],
  signals: { kinds: {}, hours: {}, pos: [], quits: [], sessions: 0, secs: 0, calm: 0 } as Signals, placement: null as Placement | null, calmDay: "",
  lostStreak: null as State["lostStreak"],
  monthly: { month: "", quests: 0, done: false, badges: [] as string[] },
  legendary: {} as Record<string, boolean>,
  mistakeBank: [] as unknown[],
  memory: {} as State["memory"], qmem: {} as State["qmem"], sprintBest: 0, roomPacks: 0, studyPacks: { day: "", n: 0 }, cards: {} as State["cards"],
  sub: { tier: "free", until: 0, plan: null, trialUsed: false, demo: false } as Sub,
  lastUpsellDay: "",
  subjects: [] as Subject[], activeSubjectId: null as string | null,
  cloud: { ready: false, online: false, anonymous: true, email: "", majorId: null as string | null, error: null as string | null },
  contentVersion: 0,
});

export function questList(dailyGoal: number) {
  const xpTarget = dailyGoal * 2;
  return [
    { key: "xp", title: `اجمع ${xpTarget} XP`, target: xpTarget },
    { key: "lessons", title: "أكمل درسين", target: 2 },
    { key: "combo", title: "أجب 5 إجابات صحيحة متتالية", target: 5 },
  ];
}
const questDone = (key: string, target: number, t: { xp: number; lessons: number; bestCombo: number }) =>
  key === "xp" ? t.xp >= target : key === "lessons" ? t.lessons >= target : t.bestCombo >= target;

export const useApp = create<State>()(
  persist(
    (set, get) => ({
      ...initial(),
      setProfile: (p) => { set((s) => ({ profile: { ...s.profile, ...p } })); bridge.send?.({ type: "profile" }); },
      setPlan: (p) => { set((s) => ({ plan: { ...s.plan, ...p } })); bridge.send?.({ type: "profile" }); },
      setSettings: (p) => { set((s) => ({ settings: { ...(s.settings ?? initial().settings), ...p } })); bridge.send?.({ type: "profile" }); },
      togglePlanTask: (day, id) => set((s) => {
        const list = s.plan.done[day] ?? [];
        const next = list.includes(id) ? list.filter((x) => x !== id) : [...list, id];
        return { plan: { ...s.plan, done: { ...s.plan.done, [day]: next } } };
      }),
      finishOnboarding: () => { set({ onboarded: true }); bridge.send?.({ type: "profile" }); },
      regenHearts: () => {
        const s = get();
        if (s.hearts >= MAX_HEARTS) return;
        const now = Date.now();
        const gained = Math.floor((now - s.heartsAt) / HEART_REGEN_MS);
        if (gained > 0) {
          const hearts = Math.min(MAX_HEARTS, s.hearts + gained);
          set({ hearts, heartsAt: hearts >= MAX_HEARTS ? 0 : s.heartsAt + gained * HEART_REGEN_MS });
        }
      },
      loseHeart: () => set((s) => {
        if (s.unlimitedUntil > Date.now() || hasSuper(s.sub)) return {};
        return { hearts: Math.max(0, s.hearts - 1), heartsAt: s.hearts === MAX_HEARTS ? Date.now() : s.heartsAt };
      }),
      refillHearts: () => {
        const s = get();
        if (s.gems < REFILL_COST || s.hearts >= MAX_HEARTS) return false;
        set({ gems: s.gems - REFILL_COST, hearts: MAX_HEARTS, heartsAt: 0 });
        bridge.send?.({ type: "buy", item: "refill" });
        return true;
      },
      buyFreeze: () => {
        const s = get();
        if (s.gems < FREEZE_COST || s.freezes >= 2) return false;
        set({ gems: s.gems - FREEZE_COST, freezes: s.freezes + 1 });
        bridge.send?.({ type: "buy", item: "freeze" });
        return true;
      },
      buyUnlimited: () => {
        const s = get();
        if (s.gems < UNLIMITED_COST) return false;
        const base = Math.max(Date.now(), s.unlimitedUntil);
        set({ gems: s.gems - UNLIMITED_COST, unlimitedUntil: base + 3600_000, hearts: MAX_HEARTS, heartsAt: 0 });
        bridge.send?.({ type: "buy", item: "unlimited" });
        return true;
      },
      buyXpBoost: () => {
        const s = get();
        if (s.gems < XP_BOOST_COST) return false;
        const base = Math.max(Date.now(), s.xpBoostUntil);
        set({ gems: s.gems - XP_BOOST_COST, xpBoostUntil: base + 15 * 60_000 });
        bridge.send?.({ type: "buy", item: "xp_boost" });
        return true;
      },
      buyRoom: () => {
        const s = get();
        if (!s.cloud.online || s.gems < ROOM_COST || s.roomPacks >= ROOM_MAX) return false; // the room is on the server
        set({ gems: s.gems - ROOM_COST, roomPacks: s.roomPacks + 1 });
        bridge.send?.({ type: "buy", item: "room" });
        return true;
      },
      buyStudy: () => {
        const s = get(), day = baghdadDay(), n = s.studyPacks.day === day ? s.studyPacks.n : 0;
        if (!s.cloud.online || s.gems < STUDY_COST || n >= STUDY_MAX) return false;
        set({ gems: s.gems - STUDY_COST, studyPacks: { day, n: n + 1 } });
        bridge.send?.({ type: "buy", item: "study" });
        return true;
      },
      completeLesson: (courseKey, subjectId, nodeId, r) => {
        const s = get();
        const now = Date.now();
        const day = baghdadDay(now);
        const happyHour = isHappyHour(now);
        const boosted = s.xpBoostUntil > now || happyHour;
        const xp = boosted ? r.xp * 2 : r.xp;
        const today = s.today.day === day ? { ...s.today, claimed: [...s.today.claimed] } : { day, xp: 0, lessons: 0, bestCombo: 0, claimed: [] as string[] };
        const quests = questList(s.profile.dailyGoal);
        const before = quests.filter((q) => questDone(q.key, q.target, today)).map((q) => q.key);
        today.xp += xp; today.lessons += 1; today.bestCombo = Math.max(today.bestCombo, r.bestCombo);
        const newly = quests.filter((q) => questDone(q.key, q.target, today)).map((q) => q.key).filter((k) => !before.includes(k));
        today.claimed = [...new Set([...today.claimed, ...newly])];

        // streak (freeze auto-used for a single missed day)
        let streak = s.streak; let freezes = s.freezes;
        const firstOfDay = s.lastActiveDay !== day;
        if (firstOfDay) {
          const gap = s.lastActiveDay ? dayDiff(s.lastActiveDay, day) : 1;
          if (gap === 1) streak += 1;
          else if (gap === 2 && freezes > 0) { freezes -= 1; streak += 1; }
          else { if (streak >= 2) set({ lostStreak: { value: streak, day } }); streak = 1; }
        }
        const milestone = firstOfDay && [7, 14, 30, 50, 100].includes(streak) ? streak * 2 : 0;

        // league week rollover: top 3 promote, bottom 3 demote
        const ws = weekStartOf(day);
        let tier = s.tier; let leagueNote = s.leagueNote; let weekXp = s.weekXp;
        if (s.weekStart && s.weekStart !== ws) {
          const rank = SEED_WEEK.filter((x) => x > s.weekXp).length + 1;
          if (rank <= 3 && tier < LEAGUES.length - 1) { tier += 1; leagueNote = `ترقّيت إلى الدوري ${LEAGUES[tier]}!`; }
          else if (rank >= 8 && tier > 0) { tier -= 1; leagueNote = `نزلت إلى الدوري ${LEAGUES[tier]}. تقدر ترجع هذا الأسبوع!`; }
          else leagueNote = `بقيت في الدوري ${LEAGUES[tier]} (المركز ${rank}).`;
          weekXp = 0;
        }
        weekXp += xp;

        const perfect = r.accuracy === 100 && !r.practice;
        const times = GEM_TIMES[tierOf(s.sub)];
        const perfectGems = perfect ? PERFECT_GEMS * times : 0;
        const playGems = (PLAY_GEMS.find(([n]) => n === today.lessons)?.[1] ?? 0) * times;
        const month = day.slice(0, 7);
        const mPrev = s.monthly?.month === month ? s.monthly : { month, quests: 0, done: false, badges: s.monthly?.badges ?? [] };
        const mQuests = mPrev.quests + newly.length;
        const monthlyDone = !mPrev.done && mQuests >= MONTHLY_TARGET;
        set({ monthly: { month, quests: mQuests, done: mPrev.done || monthlyDone, badges: monthlyDone ? [...mPrev.badges, month] : mPrev.badges } });
        const gemsEarned = (newly.length * QUEST_GEMS + (monthlyDone ? MONTHLY_GEMS : 0)) * times;
        const heartEarned = !!r.practice && s.hearts < MAX_HEARTS;
        const lessonsDone = s.lessonsDone + 1;
        const st = s.stats[courseKey] ?? { answered: 0, correct: 0, lessons: 0 };

        if (subjectId) set({ subjects: s.subjects.map((x) => x.id === subjectId ? { ...x, progress: { ...x.progress, [nodeId]: (x.progress[nodeId] ?? 0) + 1 } } : x) });
        else set({ progress: { ...s.progress, [nodeId]: (s.progress[nodeId] ?? 0) + 1 } });

        set({
          xp: s.xp + xp, gems: s.gems + gemsEarned + perfectGems + playGems + milestone, today, streak, freezes, lastActiveDay: day,
          longestStreak: Math.max(s.longestStreak, streak),
          activeDays: [...new Set([...s.activeDays, day])].slice(-90), weekXp, weekStart: ws, tier, leagueNote, lessonsDone,
          perfectLessons: s.perfectLessons + (perfect ? 1 : 0),
          hearts: heartEarned ? s.hearts + 1 : s.hearts,
          stats: { ...s.stats, [courseKey]: { answered: st.answered + r.answered, correct: st.correct + r.correct, lessons: st.lessons + 1 } },
        });
        return { xp, boosted, streakBefore: s.streak, streakAfter: streak, firstOfDay, questsCompletedNow: newly, gemsEarned, perfectGems, playGems, heartEarned, streakMilestoneGems: milestone, leaderboardUnlocked: s.lessonsDone < 3 && lessonsDone >= 3, happyHour, monthlyDone };
      },
      openChest: (nodeId, subjectId) => {
        const s = get();
        const prog = subjectId ? s.subjects.find((x) => x.id === subjectId)?.progress ?? {} : s.progress;
        if ((prog[nodeId] ?? 0) >= 1) return 0;
        const gems = 15 + Math.floor(Math.random() * 11); // 15–25
        if (subjectId) set({ gems: s.gems + gems, subjects: s.subjects.map((x) => x.id === subjectId ? { ...x, progress: { ...x.progress, [nodeId]: 1 } } : x) });
        else set({ gems: s.gems + gems, progress: { ...s.progress, [nodeId]: 1 } });
        return gems;
      },
      createAccount: ({ name, email, avatar }) => { set((s) => ({ hasAccount: true, profile: { ...s.profile, name, email, avatar } })); bridge.send?.({ type: "profile" }); },
      markSignupPromptSeen: () => set({ signupPromptSeen: true }),
      dismissLeagueNote: () => { set({ leagueNote: null }); bridge.send?.({ type: "dismissLeague" }); },
      addSubject: (title) => {
        const id = crypto.randomUUID(); // also the row id in the cloud (uni_subjects)
        set((s) => ({ subjects: [...s.subjects, { id, title, uploads: [], units: [], readingPlan: [], progress: {}, rev: Date.now() }], activeSubjectId: id }));
        bridge.send?.({ type: "uni", id });
        return id;
      },
      updateSubject: (id, patch) => { set((s) => ({ subjects: s.subjects.map((x) => (x.id === id ? { ...x, ...patch, rev: Date.now() } : x)) })); bridge.send?.({ type: "uni", id }); },
      removeSubject: (id) => {
        get().subjects.find((x) => x.id === id)?.uploads.forEach((u) => { void releaseFile(u.id); });
        set((s) => { const subjects = s.subjects.filter((x) => x.id !== id); return { subjects, activeSubjectId: s.activeSubjectId === id ? subjects[0]?.id ?? null : s.activeSubjectId }; });
        try { const k = "shatir-removed-subjects"; localStorage.setItem(k, JSON.stringify([...JSON.parse(localStorage.getItem(k) ?? "[]"), id])); } catch { /* storage full */ }
        bridge.send?.({ type: "uniDelete", id });
      },
      setActiveFile: (id, fileId) => { set((s) => ({ activeSubjectId: id, subjects: s.subjects.map((x) => (x.id === id ? { ...x, fileId, rev: Date.now() } : x)) })); bridge.send?.({ type: "uni", id }); },
      gradeCard: (key, grade) => set((s) => {
        const box = grade === 0 ? 0 : Math.min(5, (s.cards?.[key]?.box ?? 0) + (grade === 2 ? 1 : 0));
        return { cards: { ...(s.cards ?? {}), [key]: { box, due: Date.now() + CARD_DAYS[grade === 0 ? 0 : box] * 86400000 } } };
      }),
      setActiveSubject: (id) => set({ activeSubjectId: id }),
      resetAll: () => set(initial()),
      repairStreak: () => {
        const s = get();
        const free = hasSuper(s.sub);
        if (!s.lostStreak || (!free && s.gems < REPAIR_COST) || dayDiff(s.lostStreak.day, baghdadDay()) > 2) return false;
        set({ gems: free ? s.gems : s.gems - REPAIR_COST, streak: s.lostStreak.value + s.streak, lostStreak: null, longestStreak: Math.max(s.longestStreak, s.lostStreak.value + s.streak) });
        bridge.send?.({ type: "buy", item: "repair" });
        return true;
      },
      payLegend: () => { const s = get(); if (hasSuper(s.sub)) return true; if (s.gems < LEGEND_COST) return false; set({ gems: s.gems - LEGEND_COST }); return true; },
      remember: (unitKey, answers) => set((s) => {
        const now = Date.now();
        const acc = answers.length ? answers.filter((a) => a.ok).length / answers.length : 0;
        return {
          qmem: rememberAnswers(s.qmem ?? {}, answers, now),
          ...(unitKey && answers.length ? { memory: { ...(s.memory ?? {}), [unitKey]: nextMemory(s.memory?.[unitKey], acc, now) } } : {}),
        };
      }),
      setSprintBest: (n) => set((s) => ({ sprintBest: Math.max(s.sprintBest ?? 0, n) })),
      subscribeDemo: (plan) => {
        const p = PLANS[plan]; const s = get();
        const base = Math.max(Date.now(), tierOf(s.sub) === p.tier ? s.sub.until : 0);
        set({ sub: { tier: p.tier, until: base + p.months * 30 * 86400000, plan, trialUsed: s.sub?.trialUsed ?? false, demo: true }, hearts: MAX_HEARTS, gems: s.gems + SUB_GEMS[p.tier] });
      },
      cancelSub: () => { set((s) => ({ sub: { ...s.sub, plan: null } })) /* works until its last day */; bridge.send?.({ type: "cancelSub" }); },
      markUpsell: () => set({ lastUpsellDay: baghdadDay() }),
      setLegendary: (unitKey) => set((s) => ({ legendary: { ...s.legendary, [unitKey]: true }, gems: s.gems + 20 })),
      completeUpTo: (nodeIds) => set((s) => { const p = { ...s.progress }; nodeIds.forEach((id) => { p[id] = Math.max(p[id] ?? 0, id.endsWith("n2") || id.endsWith("n4") ? 1 : 2); }); return { progress: p }; }),
      addMistakes: (ex) => set((s) => ({ mistakeBank: [...ex, ...(s.mistakeBank ?? [])].slice(0, 40) })),
      clearMistakes: (ids) => set((s) => ({ mistakeBank: (s.mistakeBank ?? []).filter((e) => !ids.includes((e as { id: string }).id)) })),
    }),
    { name: "haraka-v2", storage: safeStorage, partialize: (st) => { const { cloud: _c, contentVersion: _v, ...rest } = st; void _c; void _v; return rest as State; } },
  ),
);

export const SEED_RIVALS = ["زينب", "مصطفى", "حوراء", "سجاد", "نور", "كرار", "رقية", "أمير", "دعاء"].map((name, i) => ({ name, xp: SEED_WEEK[i] }));

/** true after the persisted state has loaded in the browser */
export function useHydrated() {
  const [h, setH] = useState(false);
  useEffect(() => {
    const done = () => setH(true);
    if (useApp.persist.hasHydrated()) done();
    return useApp.persist.onFinishHydration(done);
  }, []);
  return h;
}
