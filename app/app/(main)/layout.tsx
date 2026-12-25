import { AppShell } from "@/components/shell";
// One shell for every tab: the bars stay on screen while pages change, so their pill can glide instead of jumping.
export default function MainLayout({ children }: { children: React.ReactNode }) { return <AppShell>{children}</AppShell>; }
