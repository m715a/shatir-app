// Phone apps: one ready page for every address of this kind (lib/nav.tsx).
import { ById } from "@/lib/nav";
import View from "./view";
export const dynamicParams = false;
export const generateStaticParams = () => [{ unit: "x" }];
export default function Page() { return <ById><View /></ById>; }
