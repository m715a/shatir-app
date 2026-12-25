"use client";
import { useRef, useState } from "react";
import { Camera } from "lucide-react";
import { Avatar, AVATAR_COLORS } from "./ui";

const MAX_UPLOAD = 40 * 1024 * 1024; // it is made small on the device first

/** A 256×256 square JPEG data URL. */
async function toSquareDataUrl(file: File, size = 256): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((ok, bad) => { const i = new Image(); i.onload = () => ok(i); i.onerror = bad; i.src = url; });
    const side = Math.min(img.width, img.height);
    const c = document.createElement("canvas");
    c.width = size; c.height = size;
    c.getContext("2d")!.drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, size, size);
    return c.toDataURL("image/jpeg", 0.85);
  } finally { URL.revokeObjectURL(url); }
}

export function AvatarPicker({ value, onChange, name }: { value: string; onChange: (v: string) => void; name?: string }) {
  const input = useRef<HTMLInputElement>(null);
  const [err, setErr] = useState<string | null>(null);
  return (
    <div>
      <div className="flex items-center gap-4">
        <Avatar size={88} src={value} name={name} />
        <div>
          <button type="button" className="btn3d secondary" onClick={() => input.current?.click()}><Camera size={18} />رفع صورة</button>
          <input ref={input} type="file" accept="image/*" className="hidden" aria-label="رفع صورة شخصية"
            onChange={async (e) => {
              const f = e.target.files?.[0]; e.target.value = ""; setErr(null);
              if (!f) return;
              if (f.size > MAX_UPLOAD) { setErr("الصورة أكبر من 40 ميغا"); return; }
              try { onChange(await toSquareDataUrl(f)); } catch { setErr("المتصفح ما يفتح هذا النوع من الصور. خذ لها لقطة شاشة وارفع اللقطة."); }
            }} />
          {err && <p role="alert" className="mt-2 text-[13px] font-bold text-danger">{err}</p>}
        </div>
      </div>
      <p className="mb-2 mt-4 text-[13px] font-bold text-muted">أو اختر لونًا (يظهر عليه أول حرف من اسمك)</p>
      <div role="radiogroup" className="flex flex-wrap gap-2">
        {AVATAR_COLORS.map((c) => (
          <button type="button" key={c} role="radio" aria-checked={value === `color:${c}`} aria-label={`لون ${c}`} onClick={() => onChange(`color:${c}`)}
            className={`rounded-full border-2 p-0.5 ${value === `color:${c}` ? "border-info-btn" : "border-transparent"}`}><Avatar size={44} src={`color:${c}`} name={name} /></button>
        ))}
      </div>
    </div>
  );
}
