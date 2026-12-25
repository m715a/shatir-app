// Saves the AI keys as SECRET server variables: app/.env.local on this computer and the project on Vercel.
// Run from app/:  node scripts/set-ai-keys.mjs
// The owner copies the text that holds the keys, then presses Enter here. Only how many keys were found is shown, never a key.
import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { createInterface } from "node:readline/promises";
import { fileURLToPath } from "node:url";
const app = fileURLToPath(new URL("..", import.meta.url));
export const findKeys = (text) => ({
  OPENROUTER_API_KEYS: [...new Set(text.match(/sk-or-[\w-]{20,}/g) ?? [])],
  GEMINI_API_KEYS: [...new Set(text.match(/\bAIza[\w-]{30,}|\bAQ\.[\w-]{20,}/g) ?? [])],
});

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  let found;
  for (;;) {
    await rl.question("Copy the message that has your keys (Ctrl+C there), then press Enter here: ");
    found = findKeys(spawnSync("powershell", ["-NoProfile", "-Command", "Get-Clipboard -Raw"], { encoding: "utf8" }).stdout ?? "");
    console.log(`Found: ${found.OPENROUTER_API_KEYS.length} OpenRouter, ${found.GEMINI_API_KEYS.length} Gemini`);
    if (found.OPENROUTER_API_KEYS.length || found.GEMINI_API_KEYS.length) break;
    console.log("No key in what you copied. Copy it again.");
  }
  rl.close();
  const file = app + ".env.local"; let env = readFileSync(file, "utf8"), failed = false;
  for (const [name, list] of Object.entries(found)) {
    if (!list.length) continue;
    const value = list.join(",");
    env = env.split(/\r?\n/).filter((l) => !l.startsWith(name + "=")).join("\n").trimEnd() + `\n${name}=${value}\n`;
    console.log(`${name}: saving...`);
    const r = spawnSync(`npx --yes vercel@latest env add ${name} --environment production --force --yes`, { cwd: app, shell: true, input: value, encoding: "utf8", env: { ...process.env, NODE_OPTIONS: "--require ./scripts/host.cjs" } });
    if (r.status) { failed = true; let e = r.stderr || r.stdout || ""; for (const k of list) e = e.replaceAll(k, "***"); console.log(`${name}: Vercel refused it.`, e.split("\n").slice(-4).join("\n")); } else console.log(`${name}: saved`);
  }
  writeFileSync(file, env);
  console.log(failed ? "NOT finished: tell Claude." : "Done. Keys saved.");
}
