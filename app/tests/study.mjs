// node tests/study.mjs — reads the sample lectures and checks every question that comes out of them.
import { readFileSync } from "node:fs";
import * as pdfjs from "pdfjs-dist/legacy/build/pdf.mjs";
import { pageLines } from "../lib/study/pdf.ts";
import { linesToDoc, textQuality } from "../lib/study/text.ts";
import { buildStudy, norm, validQuestion } from "../lib/study/quiz.ts";
import { decodeText, sniff } from "../lib/study/sniff.ts";
import { examStyle } from "../lib/server/tasks.ts";
const dir = new URL("./fixtures/", import.meta.url);
async function pdf(name) {
  const doc = await pdfjs.getDocument({ data: new Uint8Array(readFileSync(new URL(name, dir))), verbosity: 0 }).promise; const lines = [];
  for (let i = 1; i <= doc.numPages; i++) lines.push(...pageLines((await (await doc.getPage(i)).getTextContent()).items, i));
  return linesToDoc(lines);
}
const show = process.argv.includes("-v"); let bad = 0;
const ok = (c, m) => { if (!c) { bad++; console.log("✗", m); } };
for (const [name, min] of [["en.pdf", 20], ["ar.pdf", 16], ["bank.txt", 4], ["plain.txt", 8]]) {
  const text = name.endsWith("pdf") ? await pdf(name) : readFileSync(new URL(name, dir), "utf8");
  if (show) console.log("\n=====", name, "\n" + text.slice(0, 900));
  const r = buildStudy(text, name); const qs = r.units.flatMap((u) => u.mcq);
  console.log(name, "units", r.units.length, "questions", qs.length, "needsKey", r.needsKey.length, r.problem ?? "");
  if (show) for (const u of r.units) { console.log(`\n## ${u.title} [${u.pages}] terms:${u.terms.length}\n   ${u.summary}`); u.mcq.forEach((q) => console.log(` (${q.kind}) ${q.q}\n      ✔ ${q.o[0]}   ✗ ${q.o.slice(1).join(" | ")}`)); }
  ok(qs.length >= min, `${name}: expected at least ${min} questions`);
  const flat = norm(text.replace(/@@\d+|# /g, " ").replace(/\n/g, " "));
  for (const q of qs) {
    ok(validQuestion(q), `invalid: ${q.q}`);
    if (q.kind !== "number") for (const o of q.o) ok(flat.includes(norm(o).replace(/…/g, "").trim().slice(0, 25)), `${name}: option not in file: ${o}`);
    ok(new Set(q.o.map(norm)).size === q.o.length, `duplicate options: ${q.q}`);
    if (q.kind === "gap" || q.kind === "number") ok(flat.includes(norm(q.q.replace(/^[^:]+: /, "").replace("＿＿＿＿", q.o[0])).slice(0, 60)), `gap does not match the file: ${q.q}`);
  }
  ok(JSON.stringify(buildStudy(text, name)) === JSON.stringify(r), "same file must give the same questions");
}
const law = buildStudy("# القانون الدستوري\nالعرف الدستوري: قاعدة غير مكتوبة نشأت من تكرار سلوك معين.\n- السلطة التشريعية: تتولى سن القوانين ومراقبة عمل الحكومة\n- السلطة التنفيذية: تتولى تنفيذ القوانين وإدارة شؤون الدولة\n- السلطة القضائية: تتولى الفصل في المنازعات وتطبيق القانون", "x").units.flatMap((u) => u.mcq);
ok(!law.some((q) => q.kind === "except" && q.o[0].includes("العرف")), "an 'except' answer must not come from the same section");
ok(!textQuality("ا ل خ ل ي ة ه ي و ح د ة ".repeat(20)).ok, "broken letters must be refused");
ok(buildStudy("كلام عام بدون معلومات. ".repeat(20), "x").units.length === 0, "no facts → no questions");
// file recognition goes by content, not by name: phones often send files with a wrong or missing extension
const bytes = (n) => new Uint8Array(readFileSync(new URL(n, dir)));
for (const [f, k] of [["en.pdf", "pdf"], ["law.docx", "docx"], ["bone.pptx", "pptx"], ["plain.txt", "text"]]) ok(sniff(bytes(f), "download.bin") === k || sniff(bytes(f), f) === k, `${f} not recognised as ${k}`);
ok(sniff(bytes("en.pdf"), "x.docx") === "pdf", "a PDF named .docx is still a PDF");
ok(decodeText(new Uint8Array([0xff, 0xfe, 0x33, 0x06, 0x44, 0x06])) === "سل", "utf-16 text");
ok(decodeText(new Uint8Array([0xe3, 0xcd, 0xc7, 0xd6, 0xd1, 0xc9])).includes("محاضرة"), "windows-1256 text");
ok(examStyle({ q: "A 45-year-old man presents with chest pain radiating to the jaw. Which of the following is the most likely diagnosis?", o: ["Myocardial infarction", "Pericarditis", "Pneumonia", "Pulmonary embolism", "Costochondritis"] }), "a real exam question is accepted");
ok(!examStyle({ q: "The heart has ＿＿＿＿ chambers", o: ["four", "two", "three", "five", "six"] }), "fill in the blank is not an exam MCQ");
console.log(bad ? `${bad} problems` : "all good"); process.exit(bad ? 1 : 0);
