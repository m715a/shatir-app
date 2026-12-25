"use client";
import { useEffect, useRef, useState } from "react";
import { finishSocial, onReturn, socialProviders, startSocial, takeReturn, type Provider } from "@/lib/social";

const AppleMark = () => <svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor" aria-hidden><path d="M12.152 6.896c-.948 0-2.415-1.078-3.96-1.04-2.04.027-3.91 1.183-4.961 3.014-2.117 3.675-.546 9.103 1.519 12.09 1.013 1.454 2.208 3.09 3.792 3.039 1.52-.065 2.09-.987 3.935-.987 1.831 0 2.35.987 3.96.948 1.637-.026 2.676-1.48 3.676-2.948 1.156-1.688 1.636-3.325 1.662-3.415-.039-.013-3.182-1.221-3.22-4.857-.026-3.04 2.48-4.494 2.597-4.559-1.429-2.09-3.623-2.324-4.39-2.376-2-.156-3.675 1.09-4.61 1.09zM15.53 3.83c.843-1.012 1.4-2.427 1.245-3.83-1.207.052-2.662.805-3.532 1.818-.78.896-1.454 2.338-1.273 3.714 1.338.104 2.715-.688 3.559-1.701" /></svg>;
/* eslint-disable-next-line @next/next/no-img-element -- Google asks for its mark unchanged, in its own colours */
const LOOK: Record<Provider, { name: string; mark: React.ReactNode }> = { google: { name: "Google", mark: <img src="/google.svg" alt="" width={22} height={22} /> }, apple: { name: "Apple", mark: <AppleMark /> } };

/** «المتابعة بحساب Google / Apple». Shows nothing while neither is switched on in Supabase. */
export function SocialSignIn({ onDone, onError }: { onDone: () => void; onError: (text: string | null) => void }) {
  const [list, setList] = useState<Provider[]>([]), [busy, setBusy] = useState(false); const act = useRef({ onDone, onError });
  useEffect(() => { act.current = { onDone, onError }; });
  useEffect(() => {
    let live = true; void socialProviders().then((l) => { if (live) setList(l); });
    const finish = async (address: string) => { if (!address) return; setBusy(true); const r = await finishSocial(address); if (r === undefined) { setBusy(false); return; } setBusy(false); if (r === null) act.current.onDone(); else act.current.onError(r); };
    const here = /[?&]social=/.test(location.search) ? location.search + location.hash : ""; if (here) history.replaceState(history.state, "", "/signup?mode=login"); // the one-time code does not stay in the address
    void Promise.resolve().then(() => finish(here || takeReturn())); const off = onReturn(() => void finish(takeReturn()));
    const shown = (e: PageTransitionEvent) => { if (e.persisted) setBusy(false); }; addEventListener("pageshow", shown); // came back with the back button
    return () => { live = false; off(); removeEventListener("pageshow", shown); };
  }, []);
  if (!list.length) return busy ? <p role="status" className="text-center font-bold text-muted">لحظة، نكمل الدخول…</p> : null;
  return (
    <div className="flex flex-col gap-3">
      {list.map((p) => (
        <button key={p} type="button" disabled={busy} className="btn3d secondary w-full !text-strong" onClick={async () => { onError(null); setBusy(true); const e = await startSocial(p); if (e) { setBusy(false); onError(e); } else setTimeout(() => setBusy(false), 4000); }}>
          <span className="flex items-center justify-center gap-3">{LOOK[p].mark}<span>{busy ? "لحظة…" : <>المتابعة بحساب <bdi>{LOOK[p].name}</bdi></>}</span></span>
        </button>
      ))}
      <div className="my-1 flex items-center gap-3 text-[13px] font-bold text-muted"><span className="h-0.5 flex-1 bg-line" />أو بالإيميل<span className="h-0.5 flex-1 bg-line" /></div>
    </div>
  );
}
