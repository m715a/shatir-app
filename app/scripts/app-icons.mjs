// Draws every icon and opening picture of the phone apps and the store pages from one drawing (the same one as public/icon-512.png).
// Run from app/ after changing it: node scripts/app-icons.mjs
import sharp from "sharp";
import { existsSync, mkdirSync, readdirSync } from "node:fs";
const petals = (c = "#f5b324") => [0, 45, 90, 135, 180, 225, 270, 315].map((a) => `<ellipse cy="-37" rx="19" ry="26" fill="${c}" transform="translate(389 128) rotate(${a}) translate(0 4)"/>`).join("");
const mark = `<text x="241" y="348" text-anchor="middle" font-size="257" font-weight="700" fill="#fff" font-family="Tahoma">ش</text>${petals()}<circle cx="389" cy="128" r="15.5" fill="#c78309"/>`;
const svg = (inner, w = 512, h = 512, box = "0 0 512 512") => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="${box}">${inner}</svg>`);
const full = `<rect width="512" height="512" fill="#1f3fb5"/><rect y="450" width="512" height="62" fill="#142a80"/>${mark}`;
const png = (s, size, to, round = false) => { let i = sharp(s, { density: 300 }).resize(size, size); if (round) i = i.composite([{ input: svg(`<circle cx="256" cy="256" r="256"/>`, size, size), blend: "dest-in" }]); else i = i.flatten({ background: "#1f3fb5" }); return i.png().toFile(to); };
const small = `<g transform="translate(256 256) scale(.64) translate(-262 -235)">${mark}</g>`; // Android cuts adaptive icons to a circle: the drawing stays inside the middle
const res = "android/app/src/main/res/", jobs = [];
for (const [d, k] of [["mdpi", 1], ["hdpi", 1.5], ["xhdpi", 2], ["xxhdpi", 3], ["xxxhdpi", 4]]) {
  jobs.push(png(svg(full), 48 * k, `${res}mipmap-${d}/ic_launcher.png`), png(svg(full), 48 * k, `${res}mipmap-${d}/ic_launcher_round.png`, true), sharp(svg(small), { density: 300 }).resize(108 * k, 108 * k).png().toFile(`${res}mipmap-${d}/ic_launcher_foreground.png`));
  mkdirSync(`${res}drawable-${d}`, { recursive: true });
  jobs.push(sharp(svg(`<text x="256" y="330" text-anchor="middle" font-size="380" font-weight="700" fill="#fff" font-family="Tahoma">ش</text>`), { density: 300 }).resize(24 * k, 24 * k).png().toFile(`${res}drawable-${d}/ic_stat_shatir.png`)); // the small white sign in the notification bar
}
const splash = async (w, h, to) => { const s = Math.round(Math.min(w, h) * 0.42); await sharp({ create: { width: w, height: h, channels: 3, background: "#1f3fb5" } }).composite([{ input: await sharp(svg(mark), { density: 300 }).resize(s, s).png().toBuffer() }]).png().toFile(to); };
for (const d of readdirSync(res)) if (existsSync(`${res}${d}/splash.png`)) { const m = await sharp(`${res}${d}/splash.png`).metadata(); jobs.push(m.width && splash(m.width, m.height, `${res}${d}/splash.tmp.png`).then(async () => { const { renameSync } = await import("node:fs"); renameSync(`${res}${d}/splash.tmp.png`, `${res}${d}/splash.png`); })); }
const ios = "ios/App/App/Assets.xcassets/"; jobs.push(png(svg(full), 1024, `${ios}AppIcon.appiconset/AppIcon-512@2x.png`)); for (const n of ["", "-1", "-2"]) jobs.push(splash(2732, 2732, `${ios}Splash.imageset/splash-2732x2732${n}.png`));
mkdirSync("store/graphics", { recursive: true }); jobs.push(png(svg(full), 512, "store/graphics/play-icon-512.png"));
jobs.push(sharp(svg(`<rect width="1024" height="500" fill="#1f3fb5"/><rect y="440" width="1024" height="60" fill="#142a80"/><g transform="translate(40 20) scale(.88)">${mark}</g><text x="730" y="215" text-anchor="middle" font-size="120" font-weight="700" fill="#fff" font-family="Tahoma">شاطر</text><text x="730" y="300" text-anchor="middle" font-size="40" fill="#fff" font-family="Tahoma">ذاكر كل موادك كأنك تلعب</text>`, 1024, 500, "0 0 1024 500")).flatten({ background: "#1f3fb5" }).png().toFile("store/graphics/play-feature-1024x500.png"));
await Promise.all(jobs); console.log("icons ready");
