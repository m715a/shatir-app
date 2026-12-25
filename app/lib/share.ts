// Gives the student a finished file. A browser downloads it; a phone app has no downloads, so it opens the phone's own share sheet (save, print, send).
import { NATIVE } from "./native";
const base64 = (b: Blob) => new Promise<string>((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(",")[1]); r.onerror = no; r.readAsDataURL(b); });
export async function giveFile(b: Blob, name: string) {
  if (!NATIVE) { const a = document.createElement("a"); a.href = URL.createObjectURL(b); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 20000); return; }
  const [{ Filesystem, Directory }, { Share }] = await Promise.all([import("@capacitor/filesystem"), import("@capacitor/share")]);
  const { uri } = await Filesystem.writeFile({ path: name.replace(/[\\/:*?"<>|\n]+/g, " ").trim().slice(0, 80) || "shatir", data: await base64(b), directory: Directory.Cache });
  try { await Share.share({ title: name, files: [uri] }); } catch (e) { if (!/cancel/i.test(String((e as Error)?.message))) throw e; }
}
