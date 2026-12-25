// Tiny bridge between the local store and the cloud layer (avoids an import cycle store ↔ cloud).
// The store calls bridge.send(...) after an optimistic local change; lib/cloud.ts registers the handler,
// asks the server to do the real thing, and then overwrites the local numbers with the server's answer.
export type CloudOp =
  | { type: "buy"; item: "refill" | "freeze" | "unlimited" | "xp_boost" | "repair" | "room" | "study" }
  | { type: "profile" }
  | { type: "uni"; id: string }
  | { type: "uniDelete"; id: string }
  | { type: "cancelSub" }
  | { type: "dismissLeague" };

export const bridge: { send: ((op: CloudOp) => void) | null } = { send: null };
