// What the student chose in the quiz maker, handed to the lesson page. Kept for this tab only.
/** picked: the exact questions, by text, in the order chosen */
export type QuizPlan = { files?: string[]; picked?: string[]; count: number; minutes: number; weakFirst: boolean };
const key = (subId: string) => "quizPlan:" + subId;
export function saveQuizPlan(subId: string, p: QuizPlan) { sessionStorage.setItem(key(subId), JSON.stringify(p)); }
export function readQuizPlan(subId: string): QuizPlan {
  const base = { count: 15, minutes: 15, weakFirst: true };
  try { return { ...base, ...JSON.parse(sessionStorage.getItem(key(subId)) ?? "{}") }; } catch { return base; }
}
