"use client";

import { useState, useTransition } from "react";
import { saveArticle } from "@/app/actions/newspaper";
import { createClient } from "@/lib/supabase/client";
import { compressImage } from "@/lib/compress-image";
import { SECTIONS } from "@/lib/newspaper";
import type { ActionResult } from "@/lib/errors";
import { makeT, type Locale } from "@/lib/i18n";

type Initial = { id: string | null; section: string; titleEn: string; titleAr: string; bodyEn: string; bodyAr: string; cover: string | null };

// Write in Arabic, English or both. One optional cover picture. Save a draft or send it to the editors.
export function WriteForm({ initial, schoolId, userId, locale }: { initial: Initial; schoolId: string; userId: string; locale: Locale }) {
  const t = makeT(locale);
  const [f, setF] = useState(initial);
  const [file, setFile] = useState<File | null>(null);
  const [result, setResult] = useState<ActionResult>(null);
  const [pending, start] = useTransition();
  const set = (k: keyof Initial) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => setF((p) => ({ ...p, [k]: e.target.value }));

  function send(submit: boolean) {
    start(async () => {
      let cover = f.cover;
      if (file) {
        try {
          const blob = await compressImage(file, { maxSide: 1200, webpQuality: 0.72, jpegQuality: 0.75 });
          const path = `${schoolId}/${userId}/${crypto.randomUUID()}.${blob.type === "image/webp" ? "webp" : "jpg"}`;
          const { error } = await createClient().storage.from("newspaper").upload(path, blob, { contentType: blob.type });
          if (error) { setResult({ error: t("The photo didn't upload. Check your connection and try again.") }); return; }
          cover = path;
        } catch { setResult({ error: t("That photo can't be used. Try a different one.") }); return; }
      }
      const r = await saveArticle({ id: f.id, section: f.section, titleEn: f.titleEn, titleAr: f.titleAr, bodyEn: f.bodyEn, bodyAr: f.bodyAr, cover, submit });
      if (r?.ok && r.clubId) setF((p) => ({ ...p, id: r.clubId!, cover }));
      setResult(r);
    });
  }

  return (
    <div className="card space-y-3 p-4">
      <label className="block"><span className="label">{t("Section")}</span>
        <select value={f.section} onChange={set("section")} className="input">{SECTIONS.map((s) => <option key={s.id} value={s.id}>{t(s.label)}</option>)}</select></label>
      <p className="text-xs text-black/55">{t("Write in English, Arabic, or both. Readers see their own language when it exists.")}</p>
      <div className="grid gap-3 md:grid-cols-2">
        <div className="space-y-2" dir="ltr">
          <input value={f.titleEn} onChange={set("titleEn")} maxLength={140} className="input" placeholder="Title (English)" aria-label="Title (English)" />
          <textarea value={f.bodyEn} onChange={set("bodyEn")} maxLength={8000} rows={10} className="input" placeholder="Article (English)" aria-label="Article (English)" />
        </div>
        <div className="space-y-2" dir="rtl">
          <input value={f.titleAr} onChange={set("titleAr")} maxLength={140} className="input" placeholder="العنوان (بالعربية)" aria-label="العنوان (بالعربية)" />
          <textarea value={f.bodyAr} onChange={set("bodyAr")} maxLength={8000} rows={10} className="input" placeholder="المقال (بالعربية)" aria-label="المقال (بالعربية)" />
        </div>
      </div>
      <label className="block"><span className="label">{t("Cover picture (optional)")}</span>
        <input type="file" accept="image/*" onChange={(e) => setFile(e.target.files?.[0] ?? null)} className="input" />
        {f.cover && !file && <span className="text-xs text-black/50">{t("A cover picture is attached.")}</span>}</label>
      {result?.error && <p className="text-sm text-red-700">{result.error}</p>}
      {result?.message && <p className="text-sm text-brand-800">{t(result.message)}</p>}
      <div className="flex gap-2">
        <button type="button" className="btn-secondary flex-1" disabled={pending} onClick={() => send(false)}>{t("Save draft")}</button>
        <button type="button" className="btn-primary flex-1" disabled={pending} onClick={() => send(true)}>{pending ? t("Saving…") : t("Send to editors")}</button>
      </div>
    </div>
  );
}
