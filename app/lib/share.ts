// Gives the student a finished file. A browser downloads it; a phone app has no downloads, so it opens the phone's own share sheet (save, print, send).
import { NATIVE } from "./native";
const base64 = (b: Blob) => new Promise<string>((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(",")[1]); r.onerror = no; r.readAsDataURL(b); });
export async function giveFile(b: Blob, name: string) {
  if (!NATIVE) { const a = document.createElement("a"); a.href = URL.createObjectURL(b); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 20000); return; }
  const [{ Filesystem, Directory }, { Share }] = await Promise.all([import("@capacitor/filesystem"), import("@capacitor/share")]);
  const { uri } = await Filesystem.writeFile({ path: name.replace(/[\\/:*?"<>|\n]+/g, " ").trim().slice(0, 80) || "shatir", data: await base64(b), directory: Directory.Cache });
  try { await Share.share({ title: name, files: [uri] }); } catch (e) { if (!/cancel/i.test(String((e as Error)?.message))) throw e; }
}
/** Sends an invitation through the phone's own share sheet; where there is none, copies it. */
export async function shareText(text: string, url: string): Promise<"shared" | "copied" | "failed"> {
  try {
    if (NATIVE) { await (await import("@capacitor/share")).Share.share({ text, url }); return "shared"; }
    if (navigator.share && matchMedia("(pointer: coarse)").matches) { await navigator.share({ text, url }); return "shared"; }
  } catch (e) { if (/cancel|abort/i.test(`${(e as Error)?.name} ${(e as Error)?.message}`)) return "shared"; }
  try { await navigator.clipboard.writeText(`${text}\n${url}`); return "copied"; } catch { return "failed"; }
}
