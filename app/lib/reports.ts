import { supabase, supabaseConfigured } from "./supabase/client";
const rpc = async (fn: string, args: Record<string, unknown>) => { if (!supabaseConfigured) return false; try { const { error } = await supabase().rpc(fn, args); return !error; } catch { return false; } };
export const reportAi = (text: string) => rpc("report_content", { p_kind: "ai", p_detail: text.slice(0, 2000) });
export const reportStudent = (id: string, why: string) => rpc("report_content", { p_kind: "student", p_target: id, p_detail: why });
export const blockStudent = (id: string, on: boolean) => rpc("block_student", { p_target: id, p_on: on });
