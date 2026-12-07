import { Suspense } from "react";
import { requireMe } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { untyped } from "@/lib/untyped";
import { decideHeld, reviewPage } from "@/app/actions/yearbook";
import { ActionForm } from "@/components/action-form";
import { Empty } from "@/components/empty";
import { PageHeader } from "@/components/page-header";
import { PageSkeleton } from "@/components/skeleton";
import { SubmitButton } from "@/components/submit-button";

export const metadata = { title: "Review yearbook" };

// English only, like the other staff pages.
async function Review() {
  const me = await requireMe("staff");
  const supabase = await createClient();
  const db = untyped(supabase);
  const [{ data: pages }, { data: held }] = await Promise.all([
    db.from("yearbook_pages").select("id, user_id, quote, bio, favorite_memory, link").eq("status", "pending").order("updated_at", { ascending: true }).limit(100),
    db.from("yearbook_notes").select("id, body, author_id, page_id").eq("status", "held").order("created_at", { ascending: true }).limit(100),
  ]);
  const ids = [...new Set([...(pages ?? []).map((p) => String(p.user_id)), ...(held ?? []).map((n) => String(n.author_id))])];
  const names = new Map(((ids.length ? await supabase.from("profiles").select("id, full_name").in("id", ids) : { data: [] }).data ?? []).map((p) => [p.id, p.full_name]));
  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <section className="space-y-3">
        <h2 className="font-semibold">Pages waiting ({(pages ?? []).length})</h2>
        {(pages ?? []).length === 0 && <Empty emoji="✅" title="Nothing waiting" />}
        {(pages ?? []).map((p) => (
          <article key={String(p.id)} className="card space-y-2 p-4 text-sm">
            <p className="font-semibold">{names.get(String(p.user_id))}</p>
            <p>“{String(p.quote)}”</p><p className="whitespace-pre-wrap">{String(p.bio)}</p><p className="whitespace-pre-wrap text-black/65">{String(p.favorite_memory)}</p>
            {p.link ? <p className="text-black/55">Link: {String(p.link)}</p> : null}
            {me.isAdmin ? (
              <ActionForm action={reviewPage} className="space-y-2">
                <input type="hidden" name="pageId" value={String(p.id)} />
                <input name="note" maxLength={300} placeholder="Note for the student (needed to ask for changes)" className="input text-sm" />
                <div className="flex gap-2">
                  <SubmitButton name="approve" value="1" className="btn-primary px-3 py-1.5 text-sm" pendingText="…">Approve</SubmitButton>
                  <SubmitButton name="approve" value="0" className="btn-secondary px-3 py-1.5 text-sm" pendingText="…">Ask for changes</SubmitButton>
                </div>
              </ActionForm>
            ) : <p className="text-xs text-black/45">Only admins approve pages.</p>}
          </article>
        ))}
      </section>
      <section className="space-y-3">
        <h2 className="font-semibold">Reported notes ({(held ?? []).length})</h2>
        {(held ?? []).length === 0 && <Empty emoji="✅" title="No reported notes" />}
        {(held ?? []).map((n) => (
          <article key={String(n.id)} className="card space-y-2 p-4 text-sm">
            <p>{String(n.body)}</p><p className="text-xs text-black/45">From {names.get(String(n.author_id))}</p>
            <div className="flex gap-2">
              <ActionForm action={decideHeld}><input type="hidden" name="noteId" value={String(n.id)} /><input type="hidden" name="restore" value="1" /><SubmitButton className="btn-secondary px-3 py-1.5 text-sm" pendingText="…">It is fine, show it</SubmitButton></ActionForm>
              <ActionForm action={decideHeld}><input type="hidden" name="noteId" value={String(n.id)} /><input type="hidden" name="restore" value="0" /><SubmitButton className="btn-danger px-3 py-1.5 text-sm" pendingText="…">Remove</SubmitButton></ActionForm>
            </div>
          </article>
        ))}
      </section>
    </div>
  );
}

export default function ReviewPage() {
  return (
    <>
      <PageHeader title="Review yearbook" back="/yearbook" />
      <Suspense fallback={<PageSkeleton />}><Review /></Suspense>
    </>
  );
}
