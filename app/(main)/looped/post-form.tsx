"use client";

import { useRef, useState, useTransition } from "react";
import { Camera, Image as ImageIcon } from "lucide-react";
import { submitLoop } from "@/app/actions/looped";
import { createClient } from "@/lib/supabase/client";
import { compressImage } from "@/lib/compress-image";
import type { ActionResult } from "@/lib/errors";
import { makeT, type Locale } from "@/lib/i18n";

// Camera first. Browsers cannot force "camera only", so a smaller "choose from gallery" button sits beside it.
export function LoopPostForm({ schoolId, userId, prompt, locale }: { schoolId: string; userId: string; prompt: string; locale: Locale }) {
  const t = makeT(locale);
  const camera = useRef<HTMLInputElement>(null);
  const gallery = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [caption, setCaption] = useState("");
  const [result, setResult] = useState<ActionResult>(null);
  const [pending, startTransition] = useTransition();

  function pick(f: File | undefined) {
    if (!f) return;
    if (preview) URL.revokeObjectURL(preview);
    setFile(f);
    setPreview(URL.createObjectURL(f));
    setResult(null);
  }

  function send() {
    if (!file) return;
    startTransition(async () => {
      try {
        const [full, thumb] = await Promise.all([
          compressImage(file, { maxSide: 900, webpQuality: 0.7, jpegQuality: 0.72 }),
          compressImage(file, { maxSide: 320, webpQuality: 0.6, jpegQuality: 0.65 }),
        ]);
        const ext = full.type === "image/webp" ? "webp" : "jpg";
        const base = `${schoolId}/${userId}/${crypto.randomUUID()}`;
        const supabase = createClient();
        const up1 = await supabase.storage.from("looped").upload(`${base}.${ext}`, full, { contentType: full.type });
        const up2 = await supabase.storage.from("looped").upload(`${base}-t.${ext}`, thumb, { contentType: thumb.type });
        if (up1.error || up2.error) {
          await supabase.storage.from("looped").remove([`${base}.${ext}`, `${base}-t.${ext}`]);
          setResult({ error: t("The photo didn't upload. Check your connection and try again.") });
          return;
        }
        setResult(await submitLoop({ image: `${base}.${ext}`, thumb: `${base}-t.${ext}`, caption }));
      } catch {
        setResult({ error: t("That photo can't be used. Try a different one.") });
      }
    });
  }

  return (
    <div className="card space-y-3 p-4">
      <p className="text-xs font-semibold tracking-wide text-brand-700 uppercase">{t("Today's prompt")}</p>
      <p className="text-lg font-bold">{prompt}</p>
      {preview ? (
        // eslint-disable-next-line @next/next/no-img-element -- local preview of the chosen photo
        <img src={preview} alt={t("Your photo")} className="aspect-[4/5] w-full rounded-xl object-cover" />
      ) : (
        <button type="button" onClick={() => camera.current?.click()} className="flex aspect-[4/5] w-full flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-brand-600/40 bg-sage-soft/50 text-brand-800">
          <Camera className="size-10" strokeWidth={1.5} aria-hidden="true" />
          <span className="font-semibold">{t("Take a photo")}</span>
        </button>
      )}
      <input ref={camera} type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => pick(e.target.files?.[0])} />
      <input ref={gallery} type="file" accept="image/*" className="hidden" onChange={(e) => pick(e.target.files?.[0])} />
      <div className="flex gap-2">
        <button type="button" className="btn-secondary flex-1" onClick={() => camera.current?.click()}>
          <Camera className="size-4" aria-hidden="true" /> {preview ? t("Retake") : t("Camera")}
        </button>
        <button type="button" className="btn-ghost flex-1 text-sm" onClick={() => gallery.current?.click()}>
          <ImageIcon className="size-4" aria-hidden="true" /> {t("Choose from gallery")}
        </button>
      </div>
      <input value={caption} onChange={(e) => setCaption(e.target.value)} maxLength={140} className="input" placeholder={t("Add a short caption (optional)")} aria-label={t("Add a short caption (optional)")} />
      {result?.error && <p className="text-sm text-red-700">{result.error}</p>}
      {result?.message && <p className="text-sm text-brand-800">{t(result.message)}</p>}
      <button type="button" className="btn-primary w-full" disabled={!file || pending} onClick={send}>
        {pending ? t("Posting…") : t("Post my Loop")}
      </button>
      <p className="text-xs text-black/50">{t("Only people at your school can see it. It leaves the feed after 24 hours. You can post once a day.")}</p>
    </div>
  );
}
