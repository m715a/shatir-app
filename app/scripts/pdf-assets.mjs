// Copies what pdf.js needs at run time into public/pdf: the worker, the character maps (Arabic and Asian fonts are unreadable
// without them), the standard fonts and the image decoders. The "legacy" build is used because it also runs on older phones.
import { copyFileSync, cpSync, existsSync, mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
const at = (p) => fileURLToPath(new URL(p, import.meta.url));
const from = at("../node_modules/pdfjs-dist/"), to = at("../public/pdf/");
if (existsSync(from)) {
  mkdirSync(to, { recursive: true });
  copyFileSync(from + "legacy/build/pdf.worker.min.mjs", to + "worker.mjs");
  for (const d of ["cmaps", "standard_fonts", "wasm"]) cpSync(from + d, to + d, { recursive: true });
}
