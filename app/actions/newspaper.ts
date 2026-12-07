"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { requireMe } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { friendlyError, type ActionResult } from "@/lib/errors";
import { untyped } from "@/lib/untyped";
import { SECTIONS } from "@/lib/newspaper";
import { REACTIONS } from "@/lib/looped";

export async function saveArticle(input: {
  id: string | null; section: string; titleEn: string; titleAr: string; bodyEn: string; bodyAr: string; cover: string | null; submit: boolean;
}): Promise<ActionResult> {
  await requireMe();
  if (!SECTIONS.some((s) => s.id === input.section)) return { error: "Choose a section." };
  const supabase = await createClient();
  const { data, error } = await untyped(supabase).rpc<string>("save_article", {
    p_id: input.id, p_section: input.section, p_title_en: input.titleEn.trim(), p_title_ar: input.titleAr.trim(),
    p_body_en: input.bodyEn, p_body_ar: input.bodyAr, p_cover: input.cover, p_submit: input.submit,
  });
  if (error) return { error: friendlyError(error) };
  refresh();
  return { ok: true, message: input.submit ? "Sent to the editors. You will be told when they decide." : "Draft saved.", clubId: data ?? undefined };
}

export async function deleteArticle(formData: FormData) {
  await requireMe();
  const supabase = await createClient();
  await untyped(supabase).rpc("delete_my_article", { p_id: String(formData.get("id")) });
  refresh();
}

export async function reviewArticle(_: ActionResult, formData: FormData): Promise<ActionResult> {
  await requireMe();
  const supabase = await createClient();
  const { error } = await untyped(supabase).rpc("review_article", {
    p_id: String(formData.get("id")), p_action: String(formData.get("action")), p_note: String(formData.get("note") ?? ""),
  });
  if (error) return { error: friendlyError(error) };
  refresh();
  return { ok: true, message: "Saved." };
}

export async function publishIssue(_: ActionResult, formData: FormData): Promise<ActionResult> {
  await requireMe();
  const ids = formData.getAll("articles").map(String);
  if (ids.length === 0) return { error: "Tick at least one approved article." };
  const supabase = await createClient();
  const { data, error } = await untyped(supabase).rpc<string>("publish_issue", {
    p_title: String(formData.get("title") ?? "").trim(), p_date: String(formData.get("date") || "") || null, p_cover: null, p_articles: ids,
  });
  if (error) return { error: friendlyError(error) };
  redirect(`/newspaper/issue/${data}`);
}

export async function reactToArticle(id: string, emoji: string): Promise<ActionResult> {
  await requireMe();
  if (!REACTIONS.some((r) => r.id === emoji)) return { error: "Unknown reaction." };
  const supabase = await createClient();
  const { error } = await untyped(supabase).rpc("react_article", { p_id: id, p_emoji: emoji });
  if (error) return { error: friendlyError(error) };
  refresh();
  return { ok: true };
}

export async function markRead(id: string) {
  await requireMe();
  const supabase = await createClient();
  await untyped(supabase).rpc("record_article_read", { p_id: id });
}
