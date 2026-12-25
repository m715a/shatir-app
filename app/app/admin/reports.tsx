"use client";
/* eslint-disable react-hooks/set-state-in-effect -- the dashboard loads server data when a tab opens */
import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/lib/supabase/client";
import { Avatar } from "@/components/ui";

type Report = { id: number; kind: "ai" | "student"; detail: string; created_at: string; target: string | null; name: string | null; avatar: string | null };
/** What students reported. The stores expect an answer within a day. */
export function ReportsTab() {
  const [rows, setRows] = useState<Report[] | null>(null); const [err, setErr] = useState("");
  const load = useCallback(async () => { const { data, error } = await supabase().rpc("admin_reports"); if (error) setErr(error.message); else { setErr(""); setRows(data as Report[]); } }, []);
  useEffect(() => { void load(); }, [load]);
  const act = async (id: number, what: string) => { const { error } = await supabase().rpc("admin_handle_report", { p_id: id, p_do: what }); if (error) setErr(error.message); else void load(); };
  return (
    <>
      <h1 className="mb-2 text-[26px] font-extrabold text-strong">البلاغات</h1>
      <p className="mb-4 text-muted">راجعها خلال 24 ساعة: هذا شرط متاجر التطبيقات.</p>
      {err && <p role="alert" className="mb-4 rounded-2xl bg-danger-soft p-3 font-bold text-danger">{err}</p>}
      {rows?.length === 0 && <p className="card p-6 text-center text-muted">ماكو بلاغات مفتوحة.</p>}
      <ul className="space-y-3">{rows?.map((r) => (
        <li key={r.id} className="card p-4">
          <div className="flex items-center gap-3">{r.kind === "student" && <Avatar size={44} src={r.avatar || "color:#1f3fb5"} name={r.name || "طالب"} />}<b className="flex-1 text-strong">{r.kind === "student" ? r.name || "طالب" : "محتوى من الذكاء الاصطناعي"}</b><span className="text-[13px] text-muted">{new Date(r.created_at).toLocaleString("ar-IQ")}</span></div>
          <p dir="auto" className="mt-2 whitespace-pre-wrap break-words text-[15px]">{r.detail}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button className="btn3d secondary !min-h-10 !px-4" onClick={() => void act(r.id, "done")}>تمت المراجعة</button>
            {r.kind === "student" && <><button className="btn3d !min-h-10 !px-4" onClick={() => void act(r.id, "clean")}>امسح الاسم والصورة</button><button className="btn3d danger !min-h-10 !px-4" onClick={() => { if (confirm("توقف حساب هذا الطالب؟")) void act(r.id, "ban"); }}>أوقف الحساب</button></>}
          </div>
        </li>))}</ul>
    </>
  );
}
