"use server";

import { refresh } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireMe } from "@/lib/auth";
import { friendlyError, type ActionResult } from "@/lib/errors";
import { loopedDb, REACTIONS } from "@/lib/looped";

// The photo is already uploaded (by the browser, into the student's own folder). The database decides whether the
// post is allowed, whether it is on time, and whether a moderator must check it first.
export async function submitLoop(input: { image: string; thumb: string; caption: string }): Promise<ActionResult> {
  await requireMe();
  const supabase = await createClient();
  const { data, error } = await loopedDb(supabase).rpc<{ status: string }>("post_looped", {
    p_image: input.image,
    p_thumb: input.thumb,
    p_caption: input.caption.slice(0, 140),
  });
  if (error) {
    // The photo was not used, so do not leave it behind.
    await supabase.storage.from("looped").remove([input.image, input.thumb]);
    return { error: friendlyError(error) };
  }
  refresh();
  if (data?.status === "held") return { ok: true, message: "Posted! A moderator will check your first few Loops before others see them." };
  return { ok: true };
}

export async function reactToLoop(postId: string, emoji: string): Promise<ActionResult> {
  await requireMe();
  if (!REACTIONS.some((r) => r.id === emoji)) return { error: "Unknown reaction." };
  const supabase = await createClient();
  const { error } = await loopedDb(supabase).rpc("react_looped", { p_post: postId, p_emoji: emoji });
  if (error) return { error: friendlyError(error) };
  refresh();
  return { ok: true };
}

export async function deleteMyLoop(formData: FormData) {
  await requireMe();
  const supabase = await createClient();
  const { data } = await loopedDb(supabase).rpc<{ image_path: string; thumb_path: string }[]>("delete_my_looped_post", { p_post: String(formData.get("postId")) });
  const paths = (data ?? []).flatMap((r) => [r.image_path, r.thumb_path]);
  if (paths.length) await supabase.storage.from("looped").remove(paths);
  refresh();
}

export async function keepLoop(formData: FormData) {
  await requireMe();
  const supabase = await createClient();
  await loopedDb(supabase).rpc("set_looped_preserved", { p_post: String(formData.get("postId")), p_keep: formData.get("keep") === "1" });
  refresh();
}

export async function hideLoop(_: ActionResult, formData: FormData): Promise<ActionResult> {
  await requireMe("staff");
  const supabase = await createClient();
  const { error } = await loopedDb(supabase).rpc("hide_looped_post", { p_post: String(formData.get("postId")), p_reason: String(formData.get("reason") ?? "") });
  if (error) return { error: friendlyError(error) };
  refresh();
  return { ok: true, message: "Post hidden. The student was told." };
}

// ---- prompts (admins and Student Council members; the database checks who may) ----
export async function savePrompt(_: ActionResult, formData: FormData): Promise<ActionResult> {
  const me = await requireMe();
  const date = String(formData.get("date") ?? "");
  const prompt = String(formData.get("prompt") ?? "").trim();
  const challengeId = String(formData.get("challengeId") ?? "") || null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return { error: "Choose a date." };
  if (prompt.length < 3 || prompt.length > 140) return { error: "The prompt must be 3 to 140 characters." };
  const supabase = await createClient();
  const { error } = await loopedDb(supabase).from("looped_prompts").insert({ school_id: me.school_id, prompt_date: date, prompt, challenge_id: challengeId, created_by: me.id });
  if (error?.code === "23505") return { error: "There is already a prompt for that date. Delete it first to change it." };
  if (error) return { error: friendlyError(error) };
  refresh();
  return { ok: true, message: "Prompt scheduled." };
}

export async function deletePrompt(formData: FormData) {
  await requireMe();
  const supabase = await createClient();
  await loopedDb(supabase).from("looped_prompts").delete().eq("id", String(formData.get("id")));
  refresh();
}
