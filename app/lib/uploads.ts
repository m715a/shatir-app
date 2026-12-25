"use client";
// Reads lecture files one after another and turns each into its own set of units. The work belongs to the app, not to a page,
// so the student can move around while a file is being read.
import { readingPlanFor, studyFile } from "./ai";
import { fetchMaterial, storeMaterial } from "./cloud";
import { secOfNode } from "./engine";
import { track } from "./behavior";
import { extractText, FileProblem } from "./extract";
import { useApp, type Subject, type Upload } from "./store";
import { getFile, getText, putFile, putText } from "./textstore";
import { wordsOf } from "./study/text.ts";

const MAX_BYTES = 120 * 1024 * 1024; // read on the device; the private copy on the server is kept up to 25 MB
const uid = () => Math.random().toString(36).slice(2, 10);
const busy = new Set<string>();
/** false after a reload in the middle of reading, until resumeFiles picks it up again */
export const isReading = (u: Upload) => u.status === "processing" && busy.has(u.id);

const sub = (id: string) => useApp.getState().subjects.find((x) => x.id === id);
const patch = (subId: string, fileId: string, p: Partial<Upload>) => { const s = sub(subId); if (s) useApp.getState().updateSubject(subId, { uploads: s.uploads.map((u) => (u.id === fileId ? { ...u, ...p } : u)) }); };
// never reuse the number of a deleted lecture: its finished lessons are still in progress
const nextSec = (s: Subject) => Math.max(0, ...s.uploads.map((u) => u.sec ?? 0), ...Object.keys(s.progress).map(secOfNode)) + 1;
const baseName = (n: string) => n.replace(/\.[^.]+$/, "");

/** (Re)writes the questions of one lecture from its saved text. */
export async function analyzeFile(subId: string, fileId: string, byHand = false) {
  const s = sub(subId); const u = s?.uploads.find((x) => x.id === fileId); if (!s || !u || (byHand && busy.has(fileId))) return;
  const text = u.text ?? (await getText(fileId));
  if (byHand) {
    if (!text) { await retryFile(subId, fileId); return; } // another device: fetch the private copy
    busy.add(fileId); patch(subId, fileId, { status: "processing", progress: "نكتب الأسئلة…" });
    try { await analyzeFile(subId, fileId); } catch { patch(subId, fileId, { status: "ready", progress: undefined }); } finally { busy.delete(fileId); patch(subId, fileId, {}); }
    return;
  }
  const r = await studyFile({ subject: s.title, major: useApp.getState().profile.major, title: baseName(u.name), text, onPart: (n, all) => patch(subId, fileId, { progress: `نكتب الأسئلة · ${n} من ${all}` }) });
  const now = sub(subId); if (!now?.uploads.some((x) => x.id === fileId)) return; // removed meanwhile
  if (r.plain) track("upload_plain", { why: r.plain });
  const units = [...now.units.filter((x) => x.file && x.file !== fileId), ...r.units.map((x) => ({ ...x, file: fileId }))];
  useApp.getState().updateSubject(subId, {
    units, readingPlan: readingPlanFor(units.filter((x) => x.file === fileId)), ...(r.units.length ? { fileId } : {}),
    uploads: now.uploads.map((x) => (x.id === fileId ? { ...x, text: undefined, sec: x.sec ?? nextSec(now), status: "ready" as const, plain: r.plain, error: undefined, words: r.words, problem: r.problem, needsKey: r.needsKey.length ? r.needsKey : undefined, progress: undefined } : x)),
  });
}

const typeOf = (n: string) => (/\.([a-z0-9]{1,5})$/i.exec(n)?.[1] ?? "none").toLowerCase();
async function read(subId: string, row: Upload, file: File) {
  busy.add(row.id);
  try {
    const got = await extractText(file, (msg, pct) => patch(subId, row.id, { progress: pct !== undefined ? `${msg} · ${pct}%` : msg }));
    if (!wordsOf(got.text.replace(/^@@\d+$/gm, "")).length) throw new FileProblem("no_text", "فتحنا الملف وما لگينا بيه كتابة. إذا هو صور، تأكد إنها واضحة ومو مقلوبة، أو الصق النص بنفسك.");
    await putText(row.id, got.text);
    patch(subId, row.id, { pages: got.pages, note: got.note, text: undefined, progress: "نكتب الأسئلة…" });
    await analyzeFile(subId, row.id);
    // the file stays: the student writes notes on its pages (lib/lecture-pages.ts)
    track("upload_ok", { type: typeOf(file.name) });
  } catch (e) {
    console.warn("file not read", e);
    const known = e instanceof FileProblem;
    track("upload_fail", { type: typeOf(file.name), why: known ? e.why : "unknown" });
    patch(subId, row.id, { status: "failed", error: known ? e.message : "صار خلل ونحن نقرأ الملف. ملفك محفوظ، اضغط «حاول مرة ثانية».", progress: undefined });
  } finally { busy.delete(row.id); }
}

export async function uploadFiles(subId: string, files: File[]) {
  const s = sub(subId); if (!s) return;
  const jobs = files.map((file) => {
    const again = s.uploads.find((u) => u.name === file.name && !busy.has(u.id)); // same lecture again: refresh it, keep its progress
    const big = file.size > MAX_BYTES;
    return { file, row: { ...(again ?? {}), id: again?.id ?? uid(), name: file.name, size: file.size, text: undefined, problem: undefined, note: undefined, status: big ? "failed" : "processing", error: big ? "أكبر من 120 ميغا. قسّمه لجزئين، أو احفظه PDF بحجم أصغر." : undefined, progress: "بالانتظار" } as Upload };
  });
  jobs.forEach((j) => { if (j.row.status === "processing") busy.add(j.row.id); else track("upload_fail", { type: typeOf(j.file.name), why: "too_big" }); });
  useApp.getState().updateSubject(subId, { uploads: [...s.uploads.filter((u) => !jobs.some((j) => j.row.id === u.id)), ...jobs.map((j) => j.row)] });
  for (const j of jobs) if (j.row.status === "processing") await putFile(j.row.id, j.file).catch(() => {});
  for (const j of jobs) if (j.row.status === "processing") { void storeMaterial(subId, j.file, j.row.id).catch(() => {}); await read(subId, j.row, j.file); }
}

/** Tries a failed or interrupted lecture again from what is already here: its text, the file on this device, or the private copy. */
export async function retryFile(subId: string, fileId: string): Promise<boolean> {
  const u = sub(subId)?.uploads.find((x) => x.id === fileId); if (!u || busy.has(fileId)) return true;
  busy.add(fileId); patch(subId, fileId, { status: "processing", error: undefined, progress: "نكمّل من وين ما وقفنا" });
  const file = (await getFile(fileId)) ?? (await fetchMaterial(subId, u.name, u.id).catch(() => null));
  if (file) { await read(subId, u, file); return true; }
  try {
    if (await getText(fileId)) { await analyzeFile(subId, fileId); return true; }
    patch(subId, fileId, { status: "failed", error: "ما بقت نسخة من الملف على هذا الجهاز. ارفعه مرة ثانية وتقدمك يبقى.", progress: undefined });
    return false;
  } finally { busy.delete(fileId); }
}
/** After the app was closed in the middle of reading: carry on by itself. */
export async function resumeFiles() {
  for (const s of useApp.getState().subjects) for (const u of s.uploads) if (u.status === "processing" && !busy.has(u.id) && ((await getFile(u.id)) || (await getText(u.id)))) await retryFile(s.id, u.id);
}

export async function addPastedText(subId: string, name: string, text: string) {
  const s = sub(subId); if (!s) return;
  const id = uid(); await putText(id, text);
  useApp.getState().updateSubject(subId, { uploads: [...sub(subId)!.uploads, { id, name, size: text.length, status: "processing", pages: 1, progress: "نكتب الأسئلة…" }] });
  busy.add(id);
  try { await analyzeFile(subId, id); } catch { patch(subId, id, { status: "failed", error: "صار خلل ونحن نكتب الأسئلة. نصك محفوظ، اضغط «حاول مرة ثانية».", progress: undefined }); } finally { busy.delete(id); patch(subId, id, {}); }
}

/** Lectures uploaded before 23-12-2026 were read badly (broken Arabic words, meaningless questions): read them again from the private copy. */
export async function refreshOldFiles(s: Subject) {
  for (const u of s.uploads) {
    if (u.sec !== undefined || busy.has(u.id) || u.status !== "ready") continue;
    busy.add(u.id); patch(s.id, u.id, { status: "processing", progress: "نعيد قراءة الملف بالطريقة الجديدة" });
    const file = /\.(txt|md)$|^نص/.test(u.name) ? null : await fetchMaterial(s.id, u.name, u.id).catch(() => null);
    const text = u.text ?? (await getText(u.id));
    if (file) await read(s.id, u, file);
    else if (text && !/\.pdf$/i.test(u.name)) { await putText(u.id, text); await analyzeFile(s.id, u.id); }
    else patch(s.id, u.id, { status: "failed", error: "انقرأ بالطريقة القديمة. ارفعه مرة ثانية حتى تطلع أسئلة صحيحة.", progress: undefined, text: undefined });
    busy.delete(u.id);
  }
}
