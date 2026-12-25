"use client";
import { useState } from "react";
import { Flag } from "lucide-react";
import { reportAi } from "@/lib/reports";

/** «بلّغ»: next to everything the AI may have written. */
export function ReportAi({ text }: { text: string }) {
  const [s, setS] = useState<{ of: string; at: "busy" | "ok" | "bad" } | null>(null); const at = s?.of === text ? s.at : null;
  if (at === "ok") return <span role="status" className="py-1.5 text-[14px] font-bold text-muted">وصلنا بلاغك، شكرًا</span>;
  return <button disabled={at === "busy"} onClick={async () => { setS({ of: text, at: "busy" }); const ok = await reportAi(text); setS({ of: text, at: ok ? "ok" : "bad" }); }} className="flex min-h-9 items-center gap-1 text-[14px] font-bold text-muted"><Flag size={14} />{at === "bad" ? "ما وصل، جرّب مرة ثانية" : "بلّغ عن محتوى غلط أو مسيء"}</button>;
}
