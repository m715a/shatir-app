// The plans and their prices. No "use client" here: the website's server reads the same numbers when it asks for the money.
export type Tier = "free" | "super" | "max";
export type PlanId = "super_1m" | "max_1m" | "max_2m";
/** price: dollars, as shown. iqd: what Qi Card really takes, in dinars. Change both together. */
export const PLANS: Record<PlanId, { tier: Tier; months: number; price: number; iqd: number; was?: number; label: string }> = {
  super_1m: { tier: "super", months: 1, price: 5, iqd: 6500, label: "Super — شهر" },
  max_1m: { tier: "max", months: 1, price: 10, iqd: 13000, label: "Max — شهر" },
  max_2m: { tier: "max", months: 2, price: 15, iqd: 19500, was: 20, label: "Max — شهرين" },
};
