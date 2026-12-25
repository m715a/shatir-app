import type { MetadataRoute } from "next";
import { APP_DESCRIPTION, APP_NAME, APP_TAGLINE } from "@/lib/brand";

export const dynamic = "force-static"; // the phone apps are plain files
/** Lets students install the app on the phone's home screen. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: `${APP_NAME} — ${APP_TAGLINE}`, short_name: APP_NAME, description: APP_DESCRIPTION, lang: "ar", dir: "rtl",
    start_url: "/learn", display: "standalone", background_color: "#1f3fb5", theme_color: "#1f3fb5",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
