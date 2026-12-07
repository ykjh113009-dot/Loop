"use server";

import { refresh } from "next/cache";
import { requireMe } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { friendlyError, type ActionResult } from "@/lib/errors";
import { untyped } from "@/lib/untyped";

async function call(fn: string, args: Record<string, unknown>, ok: string): Promise<ActionResult> {
  await requireMe();
  const supabase = await createClient();
  const { error } = await untyped(supabase).rpc(fn, args);
  if (error) return { error: friendlyError(error) };
  refresh();
  return { ok: true, message: ok };
}

export async function saveMyPage(_: ActionResult, f: FormData): Promise<ActionResult> {
  return call("save_yearbook_page", {
    p_quote: String(f.get("quote") ?? ""), p_bio: String(f.get("bio") ?? ""), p_memory: String(f.get("memory") ?? ""),
    p_link: String(f.get("link") ?? ""), p_submit: f.get("submit") === "1",
  }, f.get("submit") === "1" ? "Sent to the admins. It goes live once they approve it." : "Draft saved.");
}
export async function setHighlight(_: ActionResult, f: FormData): Promise<ActionResult> {
  const on = f.get("on") === "1";
  if (on && f.get("consent") !== "yes") return { error: "Please tick the box to agree first." };
  return call("set_yearbook_highlight", { p_post: String(f.get("postId")), p_on: on }, on ? "Added to your page." : "Removed from your page.");
}
export async function signYearbook(_: ActionResult, f: FormData): Promise<ActionResult> {
  return call("leave_yearbook_note", { p_page: String(f.get("pageId")), p_body: String(f.get("body") ?? "") }, "Sent! They will choose whether to show it.");
}
export async function decideNote(_: ActionResult, f: FormData): Promise<ActionResult> {
  return call("decide_yearbook_note", { p_note: String(f.get("noteId")), p_approve: f.get("approve") === "1" }, "Saved.");
}
export async function reportNote(_: ActionResult, f: FormData): Promise<ActionResult> {
  return call("report_yearbook_note", { p_note: String(f.get("noteId")) }, "Thank you. A moderator will look at it.");
}
export async function reviewPage(_: ActionResult, f: FormData): Promise<ActionResult> {
  return call("review_yearbook_page", { p_page: String(f.get("pageId")), p_approve: f.get("approve") === "1", p_note: String(f.get("note") ?? "") }, "Saved.");
}
export async function decideHeld(_: ActionResult, f: FormData): Promise<ActionResult> {
  return call("decide_held_note", { p_note: String(f.get("noteId")), p_restore: f.get("restore") === "1" }, "Saved.");
}
export async function addCategory(_: ActionResult, f: FormData): Promise<ActionResult> {
  return call("add_yearbook_category", { p_name: String(f.get("name") ?? "") }, "Category added.");
}
export async function revealCategory(_: ActionResult, f: FormData): Promise<ActionResult> {
  return call("reveal_yearbook_category", { p_category: String(f.get("categoryId")), p_revealed: f.get("reveal") === "1" }, "Saved.");
}
export async function voteFor(_: ActionResult, f: FormData): Promise<ActionResult> {
  return call("vote_yearbook", { p_category: String(f.get("categoryId")), p_nominee: String(f.get("nominee")) }, "Vote saved.");
}
