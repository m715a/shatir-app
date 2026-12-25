// Every question in the banks must be answerable: four different options, no question twice in a unit, every unit covered.
import fs from "node:fs";
import { BANK } from "../lib/bank.ts"; import { BANK_MORE } from "../lib/bank-more.ts";
const s = fs.readFileSync("lib/subjects.ts", "utf8"), j = s.indexOf("function toUnit"), i = s.search(/const C\b/);
const C = new Function("return " + s.slice(s.indexOf("= {", i) + 2, s.lastIndexOf("};", j) + 1))();
let bad = 0, n = 0; const no = (...m) => { bad++; console.log("FAIL", ...m); }; const ids = new Set();
for (const st in C) for (const su in C[st]) {
  const id = `${st}_${su}`; ids.add(id); if ((BANK_MORE[id] ?? []).length !== C[st][su].length) no(id, "units", (BANK_MORE[id] ?? []).length, "of", C[st][su].length);
  C[st][su].forEach(([title, , q = []], u) => {
    const all = [...q, ...(BANK[id]?.[u] ?? []), ...(BANK_MORE[id]?.[u] ?? [])]; const seen = new Set(); if (all.length < 4) no(id, title, "only", all.length);
    for (const line of all) { n++; const [ask, ...o] = line.split("|").map((x) => x.trim()); if (o.length !== 4 || new Set(o).size !== 4 || o.some((x) => !x)) no(id, title, line); if (seen.has(ask)) no("twice", id, ask); seen.add(ask); }
  });
}
for (const id of Object.keys(BANK_MORE)) if (!ids.has(id)) no("unknown course", id);
console.log(bad ? `${bad} failed` : `all good: ${n} questions`); process.exitCode = bad ? 1 : 0;
