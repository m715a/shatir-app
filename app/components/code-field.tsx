"use client";
/** The six digits from the authenticator app. Arabic digits are fine too. */
export function CodeField({ value, set }: { value: string; set: (v: string) => void }) {
  return (
    <label className="block font-bold text-strong">الرمز من تطبيق الرموز (6 أرقام)
      <input name="code" inputMode="numeric" autoComplete="one-time-code" dir="ltr" required maxLength={7} value={value} onChange={(e) => set(e.target.value.replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 1632)).replace(/\D/g, "").slice(0, 6))}
        className="mt-2 w-full rounded-xl border-2 border-line bg-surface px-4 py-3 text-center text-[22px] font-extrabold tracking-[.3em] outline-none focus:border-info" />
    </label>
  );
}
export const stepError = (e: { message: string; status?: number; code?: string }) => e.status === 429 ? "محاولات هواية. انتظر شوية وجرّب." : e.status && e.status < 500 ? "الرمز غلط أو انتهى وقته. اكتب الرمز الظاهر هسه بالتطبيق." : "ما قدرنا نوصل للسيرفر. تأكد من النت وجرّب مرة ثانية.";
