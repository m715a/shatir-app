"use client";
import { useState } from "react";
import { answerAi, useAiAnswer } from "@/lib/consent";
import { NATIVE } from "@/lib/native";
import { reminderAt, setReminder } from "@/lib/reminder";

function Switch({ on, set, title, sub }: { on: boolean; set: () => void; title: string; sub: string }) {
  return (
    <label className="flex cursor-pointer items-center justify-between gap-4 p-4">
      <span><span className="block font-bold text-strong">{title}</span><span className="text-[13px] text-muted">{sub}</span></span>
      <button type="button" role="switch" aria-checked={on} aria-label={title} onClick={set} className={`relative h-8 w-14 shrink-0 rounded-full transition-colors ${on ? "bg-accent" : "bg-locked"}`}>
        <span className={`absolute top-1 h-6 w-6 rounded-full bg-white shadow transition-all ${on ? "right-7" : "right-1"}`} />
      </button>
    </label>
  );
}
export function AiSwitch() { const on = useAiAnswer() === "yes"; return <Switch on={on} set={() => answerAi(!on)} title="الذكاء الاصطناعي" sub="يرسل نص المحاضرة وأسئلتك وجواباتك لشركة ثانية حتى يكتبلك أسئلة وشرح" />; }
/** Phone apps only: the profile page renders it in the browser, after the saved data is there. */
export function ReminderSwitch() {
  const [at, setAt] = useState(reminderAt); const [no, setNo] = useState(false);
  if (!NATIVE) return null;
  const set = (t: string) => void setReminder(t).then((r) => { setNo(r === null); setAt(r ?? ""); }).catch(() => setNo(true));
  return (
    <div>
      <Switch on={!!at} set={() => set(at ? "" : "19:00")} title="تذكير يومي" sub={no ? "الإشعارات مطفية. شغّلها لشاطر من إعدادات الجوال." : "إشعار واحد باليوم بوقت دراستك"} />
      {at && <label className="flex items-center justify-between px-4 pb-4"><span className="font-bold">الوقت</span><input type="time" value={at} onChange={(e) => { if (e.target.value) set(e.target.value); }} className="rounded-xl border-2 border-line bg-bg px-3 py-2 font-bold" /></label>}
    </div>
  );
}
