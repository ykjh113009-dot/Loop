"use server";

import { refresh } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getMe, requireMe } from "@/lib/auth";
import { AGREEMENT_VERSION } from "@/lib/agreement";
import { untyped } from "@/lib/untyped";
import { AVATARS } from "@/lib/avatars";
import { friendlyError, type ActionResult } from "@/lib/errors";

function readInterests(formData: FormData) {
  return formData.getAll("interest").map(Number).filter(Number.isInteger).slice(0, 10);
}

export async function completeOnboarding(_: ActionResult, formData: FormData): Promise<ActionResult> {
  if (formData.get("rules") !== "on") return { error: "Please agree to the community rules." };
  const who = await getMe();
  const needsGuardian = !!who && who.role !== "counselor" && who.alumni_year === null;
  const guardian = formData.get("guardian") === "on";
  if (needsGuardian && !guardian) return { error: "A parent or guardian must agree before you join." };
  const avatar = String(formData.get("avatar") ?? "");
  if (!AVATARS.includes(avatar)) return { error: "Please choose an avatar." };

  const supabase = await createClient();
  const { error } = await supabase.rpc("complete_onboarding", {
    p_grade: Number(formData.get("grade")) || 0,
    p_avatar: avatar,
    p_bio: String(formData.get("bio") ?? "").trim().slice(0, 200),
    p_interests: readInterests(formData),
    p_section: String(formData.get("section") ?? ""),
    p_photo: String(formData.get("image_path") ?? ""),
  });
  if (error) return { error: friendlyError(error) };
  // Keep a record of which version of the agreement was accepted, and whether a parent or guardian was confirmed.
  await untyped(supabase).rpc("accept_agreement", { p_version: AGREEMENT_VERSION, p_guardian: guardian });
  // The welcome screen shows next, then the person continues to Home.
  return { ok: true };
}

export async function updateProfile(_: ActionResult, formData: FormData): Promise<ActionResult> {
  const me = await requireMe();
  const avatar = String(formData.get("avatar") ?? "");
  if (!AVATARS.includes(avatar)) return { error: "Please choose an avatar." };

  const supabase = await createClient();
  const { error } = await supabase
    .from("profiles")
    .update({
      avatar,
      bio: String(formData.get("bio") ?? "").trim().slice(0, 200),
      ...(me.isAlumni
        ? {
            university: String(formData.get("university") ?? "").trim().slice(0, 80),
            major: String(formData.get("major") ?? "").trim().slice(0, 80),
          }
        : {}),
    })
    .eq("id", me.id);
  if (error) return { error: friendlyError(error) };

  const { error: interestsError } = await supabase.rpc("set_my_interests", { p_interests: readInterests(formData) });
  if (interestsError) return { error: friendlyError(interestsError) };

  refresh();
  return { message: "Saved!" };
}

export async function toggleBlock(formData: FormData) {
  const me = await requireMe();
  const other = String(formData.get("profileId"));
  const supabase = await createClient();
  if (formData.get("block") === "true") {
    await supabase.from("blocks").insert({ blocker_id: me.id, blocked_id: other });
  } else {
    await supabase.from("blocks").delete().eq("blocker_id", me.id).eq("blocked_id", other);
  }
  refresh();
}
