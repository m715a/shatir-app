// Lessons, formats, level test and AI answer checks. Run from app/: node tests/learn.mjs
import { registerHooks } from "node:module";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
registerHooks({ resolve(spec, ctx, next) {
  if (/^\.\.?\//.test(spec) && !/\.\w+$/.test(spec)) { const u = new URL(spec + ".ts", ctx.parentURL); if (existsSync(fileURLToPath(u))) return next(u.href, ctx); }
  return next(spec, ctx);
} });
const E = await import("../lib/engine.ts"), S = await import("../lib/subjects.ts"), P = await import("../lib/placement.ts"), T = await import("../lib/server/tasks.ts");
let bad = 0; const ok = (n, c, x = "") => { if (!c) bad++; console.log(c ? "PASS" : "FAIL", n, x); };

// ── every lesson of every subject, many times: well-formed and answerable ──
const combos = [["mid3", null], ...["prep4", "prep5", "prep6"].flatMap((g) => ["scientific", "applied", "literary"].map((b) => [g, b]))];
const seen = {}, wrong = []; let lessons = 0, calmN = 0;
const mix = { size: 8, weight: () => 0 };
const valid = (e) => {
  switch (e.kind) {
    case "learn": return e.text.length > 3;
    case "concept": case "pick_irab": case "haraka": return e.options.length >= 2 && e.answer >= 0 && e.answer < e.options.length && new Set(e.options).size === e.options.length;
    case "type": return e.answer.length > 0 && E.sameAnswer(e.answer, e.answer);
    case "build": return e.answer.length > 1 && [...e.tiles].sort().join() === [...e.answer].sort().join();
    case "sort": return e.bins.length >= 2 && e.items.length >= 3 && e.items.every((i) => i.bin >= 0 && i.bin < e.bins.length);
    case "spot": return e.wrong >= 0 && e.wrong <= e.parts.length && e.parts.length > 1;
    case "match": return e.pairs.length >= 2;
    case "recall": return !!e.answer; case "say": return e.model.length > 10;
    default: return true;
  }
};
for (const [g, b] of combos) for (const sub of S.subjectsFor(g, b)) {
  const path = E.buildSubjectPath(g, b, sub);
  for (const u of path.units) for (const n of u.nodes.filter((x) => x.type !== "chest")) for (let k = 0; k < 3; k++) {
    if (u.def.qs.length + u.def.items.length < 1) continue;
    const l = E.buildLesson(path, n, k === 0, undefined, mix), c = E.buildCalm(path, n, undefined, 3); lessons++; if (c.length) calmN++;
    for (const e of [...l, ...c]) { const f = E.formatOf(e); seen[f] = (seen[f] ?? 0) + 1; if (!valid(e)) wrong.push([u.key, e]); }
    if (!l.some((e) => e.kind !== "learn")) wrong.push([u.key, "no questions"]);
    if (l.length > 16) wrong.push([u.key, "too long " + l.length]);
  }
}
ok(`${lessons} lessons, ${calmN} calm`, !wrong.length && calmN > 0, JSON.stringify(wrong.slice(0, 3)));
console.log("     formats", JSON.stringify(seen));

// ── path states ──
const path = E.buildSubjectPath("prep6", "scientific", "arabic"), u3 = path.units[3];
let st = E.nodeStates(path, {});
ok("new student: only the first lesson", Object.values(st).filter((x) => x === "active").length === 1 && st[path.nodes[0].id] === "active" && !Object.values(st).includes("open"));
const placed = { at: 1, results: [{ start: u3.key, startAt: 3 }] }; st = E.nodeStates(path, {}, placed);
ok("placed student starts at their unit, earlier units stay open", st[u3.nodes[0].id] === "active" && st[path.nodes[0].id] === "open" && st[path.nodes[2].id] === "locked");
st = E.nodeStates(path, { [path.nodes[0].id]: 2, [path.nodes[1].id]: 2 });
ok("a chest does not block the next lesson", st[path.nodes[2].id] === "open" && st[path.nodes[3].id] === "active");

// ── level test on simulated students ──
const ladder = P.schoolLadder("prep6", "scientific", "arabic");
for (const said of [0, 3]) for (const truth of [0.15, 0.5, 0.85]) {
  let sum = 0, asked = 0; const N = 300;
  for (let i = 0; i < N; i++) {
    let t = P.startTrack("arabic", "x", ladder, said);
    while (!P.settled(t)) { const r = P.pick(t); if (!r) break; const p = 0.3 + 0.65 / (1 + Math.exp(-9 * (truth - r.b))); t = P.answer(t, r, Math.random() < p, 9000); }
    sum += P.mean(t); asked += t.asked.length;
  }
  const m = sum / N; ok(`says ${said}, truly ${truth}`, Math.abs(m - truth) < 0.2, `→ ${m.toFixed(2)} after ${(asked / N).toFixed(1)} questions`);
}
for (const [g, b] of combos) { const m = P.measurable(g, b); console.log("    ", g, b, m.map((x) => `${x.title}:${x.n}`).join(" ")); if (m.length < 2) ok("at least two subjects", false, g + b); }
ok("literary and scientific students get different subjects", JSON.stringify(P.measurable("prep6", "literary").map((x) => x.id)) !== JSON.stringify(P.measurable("prep6", "scientific").map((x) => x.id)));

// ── AI answers are checked before use ──
ok("junk is refused", ["study", "questions", "grade", "explain", "coach", "placement", "admin"].every((k) => { try { return !T.TASKS[k].check({ a: 1 }, { text: "x" }); } catch { return false; } }));
const c = T.TASKS.coach.check({ note: "ملاحظة طويلة كافية هنا", tip: "t", minutes: 99, more: ["type", "hack"], less: [] }, { text: "" });
ok("coach values are kept in range", c.minutes === 15 && c.more.join() === "type");
console.log(bad ? `${bad} failed` : "all good"); process.exit(bad ? 1 : 0);
