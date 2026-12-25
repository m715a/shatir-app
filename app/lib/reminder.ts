// The daily study reminder of the phone apps. Off until the student turns it on; the phone itself shows it, no server is involved.
const KEY = "shatir-reminder", ID = 1;
export const reminderAt = () => { try { return localStorage.getItem(KEY) ?? ""; } catch { return ""; } };
/** time "19:00" turns it on, "" turns it off. Returns the time now in force, or null when the phone refused notifications. */
export async function setReminder(time: string): Promise<string | null> {
  const { LocalNotifications: N } = await import("@capacitor/local-notifications");
  await N.cancel({ notifications: [{ id: ID }] });
  if (time) {
    if ((await N.requestPermissions()).display !== "granted") { localStorage.removeItem(KEY); return null; }
    const [hour, minute] = time.split(":").map(Number);
    await N.schedule({ notifications: [{ id: ID, title: "وقت دراستك", body: "درس قصير يكفي حتى تحافظ على شعلتك.", schedule: { on: { hour, minute }, repeats: true }, isExactNotification: false }] });
    localStorage.setItem(KEY, time);
  } else localStorage.removeItem(KEY);
  return time;
}
