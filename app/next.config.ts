import type { NextConfig } from "next";

const dev = process.env.NODE_ENV === "development";
const db = process.env.NEXT_PUBLIC_SUPABASE_URL ? new URL(process.env.NEXT_PUBLIC_SUPABASE_URL).origin : "";
/** What a page may load, and from where. A new outside service must be added here, or the browser blocks it. */
const CSP = [
  "default-src 'self'",
  // 'unsafe-inline': Next writes small scripts into pages that are built ahead of time. jsdelivr: the text reader for scanned lectures (tesseract). cloudflare: lib/captcha.ts
  `script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval' blob: https://cdn.jsdelivr.net https://challenges.cloudflare.com${dev ? " 'unsafe-eval'" : ""}`,
  "worker-src 'self' blob:",
  "style-src 'self' 'unsafe-inline'",
  `img-src 'self' data: blob: ${db}`,
  "font-src 'self' data: blob:",
  "media-src 'self' data: blob:",
  `connect-src 'self' data: blob: https://cdn.jsdelivr.net ${db} ${db.replace(/^http/, "ws")}${dev ? " ws:" : ""}`,
  "frame-src 'self' https://challenges.cloudflare.com",
  "object-src 'none'", "base-uri 'self'", "form-action 'self'", "frame-ancestors 'none'",
].map((x) => x.trim().replace(/ +/g, " ")).join("; ");
const NATIVE = process.env.NEXT_PUBLIC_NATIVE === "1";
const HEADERS = [
  { key: "Content-Security-Policy", value: CSP },
  { key: "X-Frame-Options", value: "DENY" }, // nobody can put the app inside another site and trick a student into clicking
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=()" }, // the app uses none of these; choosing a photo still works
  { key: "Strict-Transport-Security", value: "max-age=63072000" },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // One code base, two builds. *.web.* files exist only on the website (dashboard, AI door); *.app.* files only in the phone apps.
  pageExtensions: NATIVE ? ["app.tsx", "tsx", "ts"] : ["web.tsx", "web.ts", "tsx", "ts"],
  ...(NATIVE ? { output: "export" as const, distDir: ".next-app", images: { unoptimized: true }, typescript: { tsconfigPath: "tsconfig.native.json" } } : { headers: async () => [{ source: "/:path*", headers: HEADERS }] }),
  // the floating dev badge covered the bottom nav on phones
  devIndicators: false,
  allowedDevOrigins: ["127.0.0.1"], // development only: a second address with its own storage, for testing
  turbopack: {
    rules: {
      "*.css": { loaders: ["@tailwindcss/turbopack"], as: "*.css" },
    },
  },
};

export default nextConfig;
