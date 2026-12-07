import { NextResponse, type NextRequest } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { createAdminClient } from "@/lib/supabase/admin";

// Deletes Looped photos older than 30 days (unless the student chose to keep them). The thumbnail stays.
// Called once a day by a scheduled job in Supabase, protected by CRON_SECRET. Safe to run twice: files that are
// already gone are skipped, and a post is marked as cleaned only after its file was really removed.
export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  const sent = Buffer.from(request.headers.get("authorization") ?? "");
  const wanted = Buffer.from(`Bearer ${secret}`);
  if (!secret || sent.length !== wanted.length || !timingSafeEqual(sent, wanted)) {
    return NextResponse.json({ error: "Not allowed" }, { status: 401 });
  }
  const admin = createAdminClient();
  const { data: expired } = await admin.rpc("looped_expired" as never, { p_limit: 200 } as never) as { data: { id: string; image_path: string }[] | null };
  if (!expired?.length) return NextResponse.json({ removed: 0 });
  const { error } = await admin.storage.from("looped").remove(expired.map((p) => p.image_path));
  if (error) return NextResponse.json({ removed: 0, error: "Storage could not remove the files; will retry tomorrow." }, { status: 500 });
  await admin.rpc("looped_mark_purged" as never, { p_ids: expired.map((p) => p.id) } as never);
  return NextResponse.json({ removed: expired.length });
}
