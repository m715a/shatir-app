/** A PDF with one JPEG picture on every page (PDF stores JPEG as it is, so nothing is lost and no library is needed). */
export async function pdfOf(pics: { blob: Blob; w: number; h: number }[]): Promise<Blob> {
  const enc = new TextEncoder(); const parts: Uint8Array[] = []; const at: number[] = []; let size = 0;
  const add = (x: string | Uint8Array) => { const b = typeof x === "string" ? enc.encode(x) : x; parts.push(b); size += b.length; };
  const obj = (n: number, body: () => void) => { at[n] = size; add(`${n} 0 obj\n`); body(); add("\nendobj\n"); };
  add("%PDF-1.4\n"); obj(1, () => add("<</Type/Catalog/Pages 2 0 R>>"));
  obj(2, () => add(`<</Type/Pages/Count ${pics.length}/Kids[${pics.map((_, i) => `${3 + i * 3} 0 R`).join(" ")}]>>`));
  for (const [i, p] of pics.entries()) {
    const n = 3 + i * 3, k = Math.min(1, 1600 / Math.max(p.w, p.h)), w = (p.w * k * 0.55).toFixed(2), h = (p.h * k * 0.55).toFixed(2), data = new Uint8Array(await p.blob.arrayBuffer()), draw = `q ${w} 0 0 ${h} 0 0 cm /I Do Q`;
    obj(n, () => add(`<</Type/Page/Parent 2 0 R/MediaBox[0 0 ${w} ${h}]/Resources<</XObject<</I ${n + 2} 0 R>>>>/Contents ${n + 1} 0 R>>`));
    obj(n + 1, () => add(`<</Length ${draw.length}>>stream\n${draw}\nendstream`));
    obj(n + 2, () => { add(`<</Type/XObject/Subtype/Image/Width ${p.w}/Height ${p.h}/ColorSpace/DeviceRGB/BitsPerComponent 8/Filter/DCTDecode/Length ${data.length}>>stream\n`); add(data); add("\nendstream"); });
  }
  const start = size, count = 3 + pics.length * 3;
  add(`xref\n0 ${count}\n0000000000 65535 f \n${at.slice(1).map((x) => `${String(x).padStart(10, "0")} 00000 n \n`).join("")}trailer\n<</Size ${count}/Root 1 0 R>>\nstartxref\n${start}\n%%EOF`);
  return new Blob(parts as BlobPart[], { type: "application/pdf" });
}
