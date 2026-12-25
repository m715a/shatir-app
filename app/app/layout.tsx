import type { Metadata, Viewport } from "next";
import { Baloo_Bhaijaan_2, Noto_Naskh_Arabic } from "next/font/google";
import "@fontsource/lalezar/index.css"; // display face, served from our own site
import "./globals.css";
import { NATIVE } from "@/lib/native";
import { DEVICE_SCRIPT } from "@/lib/device-script";
import { Providers } from "@/components/providers";
import { APP_NAME, APP_TAGLINE, APP_DESCRIPTION } from "@/lib/brand";

const rounded = Baloo_Bhaijaan_2({ variable: "--font-rubik", subsets: ["arabic", "latin"], weight: ["400", "500", "600", "700", "800"] });
const naskh = Noto_Naskh_Arabic({ variable: "--font-naskh", subsets: ["arabic"], weight: ["500", "700"] });

export const metadata: Metadata = {
  title: `${APP_NAME} — ${APP_TAGLINE}`,
  description: APP_DESCRIPTION,
  appleWebApp: { capable: true, title: APP_NAME, statusBarStyle: "default" },
};

export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover", themeColor: "#ffffff" };

/** A password link that was sent to the wrong page (address not on the allowed list) still reaches the right one. */
const RECOVERY = `if(/[#&]type=recovery/.test(location.hash)&&location.pathname!=="/reset")location.replace("/reset"+location.hash);`;
/** Sets the saved theme before the first paint, so dark mode never flashes white. */
const THEME = `try{if(JSON.parse(localStorage.getItem("haraka-v2")).state.settings.dark)document.documentElement.classList.add("dark")}catch(e){}`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ar" dir="rtl" data-native={NATIVE || undefined} suppressHydrationWarning className={`${rounded.variable} ${naskh.variable} h-full antialiased`}>
      <body className="min-h-full bg-bg text-ink"><script dangerouslySetInnerHTML={{ __html: RECOVERY + THEME + DEVICE_SCRIPT }} /><Providers>{children}</Providers></body>
    </html>
  );
}
