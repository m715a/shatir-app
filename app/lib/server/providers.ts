// Talks to the AI providers. Server only: the keys are read from env vars and never leave this file.
//   OPENROUTER_API_KEYS   one or more keys, comma separated (the next one is tried when a key is refused or empty)
//   OPENROUTER_MODELS     optional, comma separated, best first
//   GEMINI_API_KEYS       optional. Google's terms forbid the Gemini API in apps likely to be used by people under 18,
//                         so it only ever serves university students (see route.ts).
//   GEMINI_MODEL          optional
const list = (v: string | undefined) => [...new Set((v ?? "").split(/[\s,]+/).filter(Boolean))];
const MODELS = ["anthropic/claude-haiku-5.5", "openai/gpt-6-luna", "mistralai/mistral-5-flash"];
const OPENROUTER = process.env.OPENROUTER_BASE_URL ?? "https://openrouter.ai/api/v1";
const GEMINI = process.env.GEMINI_BASE_URL ?? "https://generativelanguage.googleapis.com/v1beta";

export const aiConfigured = () => list(process.env.OPENROUTER_API_KEYS).length + list(process.env.GEMINI_API_KEYS).length > 0;

export type Ask = { system: string; user: string; schema: object; maxTokens: number; adult: boolean };
class Refused extends Error { status: number; constructor(status: number, who: string) { super(`${who} ${status}`); this.status = status; } }

async function post(url: string, headers: Record<string, string>, body: object, ms: number, who: string) {
  const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(body), signal: AbortSignal.timeout(ms) });
  if (!res.ok) throw new Refused(res.status, who); // the body is not logged: it can repeat what the student sent
  return res.json();
}

async function openRouter(key: string, a: Ask, ms: number, free: boolean) {
  const models = list(process.env.OPENROUTER_MODELS);
  const data = await post(`${OPENROUTER}/chat/completions`, { authorization: `Bearer ${key}` }, {
    ...(free ? { model: "openrouter/free" } : { models: (models.length ? models : MODELS).slice(0, 3) }),
    ...(free && a.adult ? {} : { provider: { data_collection: "deny" } }), // school students: only hosts that do not keep or train on the text
    messages: [{ role: "system", content: a.system }, { role: "user", content: a.user }],
    max_tokens: a.maxTokens,
    ...(free ? {} : { reasoning: { enabled: false } }), // hidden thinking used up the answer: 4 times slower, and long answers were cut off
    response_format: { type: "json_schema", json_schema: { name: "answer", strict: true, schema: a.schema } },
  }, ms, "openrouter");
  return data?.choices?.[0]?.message?.content;
}

async function gemini(key: string, a: Ask, ms: number) {
  const model = process.env.GEMINI_MODEL || "gemini-3.5-flash-lite";
  const data = await post(`${GEMINI}/models/${encodeURIComponent(model)}:generateContent`, { "x-goog-api-key": key }, {
    systemInstruction: { parts: [{ text: a.system }] },
    contents: [{ role: "user", parts: [{ text: a.user }] }],
    generationConfig: { responseMimeType: "application/json", responseJsonSchema: a.schema, maxOutputTokens: a.maxTokens },
  }, ms, "gemini");
  return data?.candidates?.[0]?.content?.parts?.map((p: { text?: string }) => p.text ?? "").join("");
}

/** First usable JSON object from any configured provider, or null. `check` decides what usable means. */
export async function askAI<T>(a: Ask, check: (v: unknown) => T | null, budgetMs = 50_000): Promise<T | null> {
  const or = list(process.env.OPENROUTER_API_KEYS), gm = a.adult ? list(process.env.GEMINI_API_KEYS) : [];
  const tries: ((ms: number) => Promise<unknown>)[] = [
    ...or.map((k) => (ms: number) => openRouter(k, a, ms, false)),
    ...gm.map((k) => (ms: number) => gemini(k, a, ms)),
    ...(or.length && process.env.AI_ALLOW_FREE !== "0" ? [(ms: number) => openRouter(or[0], a, ms, true)] : []), // no credit left: free models, slower
  ];
  const end = Date.now() + budgetMs;
  for (const run of tries) {
    const left = end - Date.now(); if (left < 3000) break;
    try {
      const raw = await run(Math.min(left, 40_000));
      if (typeof raw !== "string") continue;
      const from = raw.indexOf("{"), to = raw.lastIndexOf("}");
      const ok = from >= 0 && to > from ? check(JSON.parse(raw.slice(from, to + 1))) : null;
      if (ok) return ok;
      console.warn("ai: answer did not pass the check");
    } catch (e) { console.warn("ai:", e instanceof Refused ? e.message : (e as Error).name); }
  }
  return null;
}
