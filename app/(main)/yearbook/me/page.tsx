import { Suspense } from "react";
import { redirect } from "next/navigation";
import { requireMe } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { getT } from "@/lib/i18n-server";
import { untyped } from "@/lib/untyped";
import { signLooped } from "@/lib/images";
import { decideNote, saveMyPage, setHighlight } from "@/app/actions/yearbook";
import { ActionForm } from "@/components/action-form";
import { PageHeader } from "@/components/page-header";
import { PageSkeleton } from "@/components/skeleton";
import { SubmitButton } from "@/components/submit-button";

export const metadata = { title: "My yearbook page" };

async function Mine() {
  const me = await requireMe();
  if (!me.isStudent) redirect("/yearbook");
  const { t } = await getT();
  const supabase = await createClient();
  const db = untyped(supabase);
  const { data: year } = await db.rpc<number>("current_school_year");
  const { data: page } = await db.from("yearbook_pages").select("id, quote, bio, favorite_memory, link, status, review_note").eq("user_id", me.id).eq("school_year", year ?? 0).maybeSingle();
  const [{ data: notes }, { data: chosen }, { data: posts }] = page ? await Promise.all([
    db.from("yearbook_notes").select("id, body, status").eq("page_id", String(page.id)).order("created_at", { ascending: false }).limit(100),
    db.from("yearbook_highlights").select("post_id").eq("page_id", String(page.id)).limit(50),
    db.from("looped_posts").select("id, day, image_path, thumb_path").eq("user_id", me.id).eq("status", "visible").order("day", { ascending: false }).limit(40),
  ]) : [{ data: [] }, { data: [] }, { data: [] }];
  const on = new Set((chosen ?? []).map((c) => String(c.post_id)));
  const available = (posts ?? []).filter((p) => p.image_path && !String(p.image_path).startsWith("x"));
  const urls = await signLooped(supabase, available.map((p) => String(p.thumb_path)));

  return (
    <div className="mx-auto max-w-xl space-y-5">
      {page && <p className="chip">{t("Status")}: {t(({ draft: "Draft", pending: "Waiting for approval", approved: "Live", rejected: "Needs changes" } as Record<string, string>)[String(page.status)] ?? String(page.status))}</p>}
      {page?.review_note && page.status === "rejected" ? <p className="card border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">{String(page.review_note)}</p> : null}
      <ActionForm action={saveMyPage} className="card space-y-3 p-4">
        <label className="block"><span className="label">{t("Quote")}</span><input name="quote" maxLength={160} defaultValue={String(page?.quote ?? "")} className="input" /></label>
        <label className="block"><span className="label">{t("About me")}</span><textarea name="bio" maxLength={400} rows={4} defaultValue={String(page?.bio ?? "")} className="input" /></label>
        <label className="block"><span className="label">{t("Favourite memory")}</span><textarea name="memory" maxLength={300} rows={3} defaultValue={String(page?.favorite_memory ?? "")} className="input" /></label>
        <label className="block"><span className="label">{t("Link (optional, https only)")}</span><input name="link" maxLength={200} defaultValue={String(page?.link ?? "")} className="input" inputMode="url" /></label>
        <div className="flex gap-2">
          <SubmitButton className="btn-secondary flex-1" pendingText="…">{t("Save draft")}</SubmitButton>
          <SubmitButton name="submit" value="1" className="btn-primary flex-1" pendingText="…">{t("Send for approval")}</SubmitButton>
        </div>
      </ActionForm>

      {page && (
        <section className="card space-y-3 p-4">
          <h2 className="font-semibold">{t("Photos from your Loops")}</h2>
          <p className="text-xs text-black/55">{t("Nothing appears unless you choose it. Choosing a photo shows it to students at your school on your page, and keeps it past the 30-day clean-up. You can remove it at any time.")}</p>
          {available.length === 0 ? <p className="text-sm text-black/45">{t("You have no Loop photos to choose from yet.")}</p> : (
            <ul className="grid grid-cols-3 gap-2">
              {available.map((p) => (
                <li key={String(p.id)} className="space-y-1">
                  {urls.get(String(p.thumb_path)) && (
                    // eslint-disable-next-line @next/next/no-img-element -- private signed URL
                    <img src={urls.get(String(p.thumb_path))} alt="" className="aspect-[4/5] w-full rounded-lg object-cover" />
                  )}
                  <ActionForm action={setHighlight}>
                    <input type="hidden" name="postId" value={String(p.id)} />
                    <input type="hidden" name="on" value={on.has(String(p.id)) ? "0" : "1"} />
                    {!on.has(String(p.id)) && <label className="flex items-start gap-1 text-[11px] leading-tight"><input type="checkbox" name="consent" value="yes" className="mt-0.5 accent-brand-700" />{t("I agree to show this photo")}</label>}
                    <SubmitButton className="btn-secondary mt-1 w-full px-2 py-1 text-xs" pendingText="…">{on.has(String(p.id)) ? t("Remove") : t("Add")}</SubmitButton>
                  </ActionForm>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {page && (notes ?? []).length > 0 && (
        <section className="space-y-2">
          <h2 className="font-semibold">{t("Notes to approve")}</h2>
          {(notes ?? []).map((n) => (
            <div key={String(n.id)} className="card space-y-2 p-3 text-sm">
              <p>{String(n.body)}</p>
              <p className="text-xs text-black/45">{String(n.status)}</p>
              {(n.status === "pending" || n.status === "approved") && (
                <div className="flex gap-2">
                  {n.status === "pending" && <ActionForm action={decideNote}><input type="hidden" name="noteId" value={String(n.id)} /><input type="hidden" name="approve" value="1" /><SubmitButton className="btn-primary px-3 py-1 text-xs" pendingText="…">{t("Show")}</SubmitButton></ActionForm>}
                  <ActionForm action={decideNote}><input type="hidden" name="noteId" value={String(n.id)} /><input type="hidden" name="approve" value="0" /><SubmitButton className="btn-ghost px-3 py-1 text-xs" pendingText="…">{n.status === "approved" ? t("Hide") : t("Decline")}</SubmitButton></ActionForm>
                </div>
              )}
            </div>
          ))}
        </section>
      )}
    </div>
  );
}

export default function MinePage() {
  return (
    <>
      <PageHeader title="My yearbook page" back="/yearbook" />
      <Suspense fallback={<PageSkeleton />}><Mine /></Suspense>
    </>
  );
}
