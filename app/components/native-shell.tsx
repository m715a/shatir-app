"use client";
// Phone apps only: the back button, the opening picture and the daily reminder.
import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { useRouter } from "@/lib/nav";
import { useApp } from "@/lib/store";

const HOME = /^\/(learn|uni|welcome)?$/;
export default function NativeShell() {
  const path = usePathname(), router = useRouter();
  const dark = useApp((s) => s.settings?.dark ?? false);
  useEffect(() => { void import("@capacitor/core").then(({ SystemBars, SystemBarsStyle: S }) => SystemBars.setStyle({ style: dark ? S.Dark : S.Light })); }, [dark]); // Light: dark signs on a light page
  useEffect(() => { void import("@capacitor/splash-screen").then(({ SplashScreen }) => SplashScreen.hide()); }, []);
  useEffect(() => { // back from Google or Apple in the phone's browser (lib/social.ts)
    let off = () => {}, gone = false;
    void Promise.all([import("@capacitor/app"), import("@/lib/social")]).then(async ([{ App }, { returnedToApp }]) => {
      const h = await App.addListener("appUrlOpen", ({ url }) => { if (!returnedToApp(url)) return; void import("@capacitor/browser").then(({ Browser }) => Browser.close()).catch(() => {}); router.push("/signup?mode=login"); });
      off = () => void h.remove(); if (gone) off();
    });
    return () => { gone = true; off(); };
  }, [router]);
  useEffect(() => {
    let off = () => {}, gone = false;
    void import("@capacitor/app").then(async ({ App }) => {
      const h = await App.addListener("backButton", ({ canGoBack }) => { if (HOME.test(path)) void App.minimizeApp(); else if (canGoBack) history.back(); else router.replace("/learn"); });
      off = () => void h.remove(); if (gone) off();
    });
    return () => { gone = true; off(); };
  }, [path, router]);
  return null;
}
