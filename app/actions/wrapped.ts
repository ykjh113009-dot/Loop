"use server";

import { refresh } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireMe } from "@/lib/auth";
import { friendlyError, type ActionResult } from "@/lib/errors";
import { untyped } from "@/lib/untyped";
import { AWARDS, CHAPTERS } from "@/lib/wrapped";

const isDate = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v);

export async function saveWrappedEdition(_: ActionResult, formData: FormData): Promise<ActionResult> {
  await requireMe("admin");
  const year = Number(formData.get("school_year"));
  const starts = String(formData.get("starts_on") ?? "");
  const ends = String(formData.get("ends_on") ?? "");
  if (!Number.isInteger(year) || year < 2020 || year > 2100) return { error: "Enter the school year, like 2026." };
  if (!isDate(starts) || !isDate(ends)) return { error: "Choose a start and an end date." };
  if (ends <= starts) return { error: "The end date must be after the start date." };
  const chapters = Object.fromEntries(CHAPTERS.map((c) => [c, formData.get(`chapter_${c}`) === "on"]));
  const awards: Record<string, { on: boolean; min: number }> = {};
  for (const a of AWARDS) {
    const min = Number(formData.get(`award_${a.key}_min`));
    if (!Number.isFinite(min) || min < 1 || min > 100000) return { error: `Set a number from 1 to 100000 for ${a.label}.` };
    awards[a.key] = { on: formData.get(`award_${a.key}_on`) === "on", min };
  }
  const { error } = await untyped(await createClient()).rpc("wrapped_save_edition", {
    p_year: year, p_starts: starts, p_ends: ends, p_chapters: chapters, p_awards: awards,
  });
  if (error) return { error: friendlyError(error) };
  refresh();
  return { ok: true, message: "Saved. It stays a draft until you publish it." };
}

export async function setWrappedPublished(formData: FormData) {
  await requireMe("admin");
  const id = String(formData.get("id") ?? "");
  const publish = formData.get("publish") === "1";
  if (!id) return;
  await untyped(await createClient()).rpc("wrapped_set_published", { p_id: id, p_publish: publish });
  refresh();
}
