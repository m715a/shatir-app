// Puts tests/phone-steps.js into the pages of an app built for the iPhone simulator (never into the real one).
// Run: node tests/ios-driver.mjs <path to App.app>. The app then walks through itself and prints SHATIR lines.
import { readFileSync, readdirSync, writeFileSync } from "node:fs"; import { join } from "node:path";
const dir = join(process.argv[2], "public"), steps = readFileSync("tests/phone-steps.js", "utf8");
const run = `<script>${steps}
addEventListener("load",async()=>{if(/\\.html$/.test(location.pathname)&&document.documentElement.style.visibility==="hidden")return;const n=Number(sessionStorage.step??0);if(n>5)return;try{const next=await shatirStep(n);console.log("SHATIR ok "+n+" "+location.pathname);sessionStorage.step=n+1;await new Promise(r=>setTimeout(r,5000));if(next)location.href=next;else console.log("SHATIR done")}catch(e){console.log("SHATIR FAILED "+n+" "+e.message)}});
addEventListener("error",e=>console.log("SHATIR page error "+e.message));</script>`;
let k = 0; for (const f of readdirSync(dir, { recursive: true }).map(String)) if (f.endsWith(".html")) { const p = join(dir, f); writeFileSync(p, readFileSync(p, "utf8").replace("</head>", () => run + "</head>")); k++; }
console.log(k, "pages prepared");
