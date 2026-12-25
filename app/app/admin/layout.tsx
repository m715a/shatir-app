import type { Metadata } from "next";
import { APP_NAME } from "@/lib/brand";

/** The owner's dashboard is its own site inside the project: own sign-in, own title, own home-screen icon, nothing shared with the students' app. */
export const metadata: Metadata = {
  title: `إدارة ${APP_NAME}`, description: "لوحة الإدارة", robots: { index: false, follow: false }, manifest: "/admin.webmanifest",
  appleWebApp: { capable: true, title: `إدارة ${APP_NAME}`, statusBarStyle: "default" },
};
export default function AdminLayout({ children }: { children: React.ReactNode }) { return children; }
