"use client";
// Link, useRouter and page ids. On the website these are Next's own. A phone app has no server to make /lesson/<anything>, only ready
// files, so there the id travels as /lesson/x?id=<anything>. Always import Link and useRouter from here, never from next.
import NextLink from "next/link";
import { useParams, useRouter as useNextRouter, useSearchParams } from "next/navigation";
import { createContext, Suspense, useContext, useMemo } from "react";
import { NATIVE } from "./native";
import { nativePath } from "./native-path.ts";

type Router = ReturnType<typeof useNextRouter>;
function useNativeRouter(): Router {
  const r = useNextRouter();
  return useMemo(() => ({ ...r, push: (h, o) => r.push(nativePath(h), o), replace: (h, o) => r.replace(nativePath(h), o), prefetch: (h, o) => r.prefetch(nativePath(h), o) }) as Router, [r]);
}
export const useRouter: () => Router = NATIVE ? useNativeRouter : useNextRouter;

function NativeLink({ href, ...rest }: React.ComponentProps<typeof NextLink>) { return <NextLink href={typeof href === "string" ? nativePath(href) : href} {...rest} />; }
const Link: React.ComponentType<React.ComponentProps<typeof NextLink>> = NATIVE ? NativeLink : NextLink;
export default Link;

const Id = createContext("");
function useWebId(name: string) { return String(useParams<Record<string, string>>()[name] ?? ""); }
function useNativeId() { return useContext(Id); }
/** The changing part of the address: /lesson/<id>. */
export const useRouteId: (name: string) => string = NATIVE ? useNativeId : useWebId;

function Keyed({ children }: { children: React.ReactNode }) { const id = useSearchParams().get("id"); return id ? <Id.Provider key={id} value={id}>{children}</Id.Provider> : null; }
/** Phone apps only: gives a page its id from ?id=, and a fresh start for every new id. */
export const ById = ({ children }: { children: React.ReactNode }) => <Suspense><Keyed>{children}</Keyed></Suspense>;
