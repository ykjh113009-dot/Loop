import { Suspense } from "react";
import { redirect } from "next/navigation";
import { requireMe } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { untyped } from "@/lib/untyped";
import { pick, SECTIONS, type Article } from "@/lib/newspaper";
import { publishIssue, reviewArticle } from "@/app/actions/newspaper";
import { ActionForm } from "@/components/action-form";
import { Empty } from "@/components/empty";
import { PageHeader } from "@/components/page-header";
import { PageSkeleton } from "@/components/skeleton";
import { SubmitButton } from "@/components/submit-button";

export const metadata = { title: "Editor desk" };

// The editor desk is English only, like the admin pages.
async function Desk() {
  const me = await requireMe();
  const supabase = await createClient();
  const { data: council } = await supabase.rpc("is_council_member");
  if (!me.isStaff && !council) redirect("/newspaper");
  const db = untyped(supabase);
  const { data } = await db.from("newspaper_articles").select("id, author_id, section, title_en, title_ar, body_en, body_ar, status, created_at").in("status", ["submitted", "in_review", "approved"]).order("created_at", { ascending: true }).limit(100);
  const rows = (data ?? []) as unknown as (Article & { author_id: string })[];
  const names = new Map(((await supabase.from("profiles").select("id, full_name").in("id", [...new Set(rows.map((r) => r.author_id))])).data ?? []).map((p) => [p.id, p.full_name]));
  const queue = rows.filter((r) => r.status !== "approved");
  const approved = rows.filter((r) => r.status === "approved");

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <section className="space-y-3">
        <h2 className="font-semibold">To review ({queue.length})</h2>
        {queue.length === 0 && <Empty emoji="✅" title="Nothing waiting" />}
        {queue.map((a) => (
          <article key={a.id} className="card space-y-2 p-4">
            <p className="text-xs text-black/50">{SECTIONS.find((s) => s.id === a.section)?.label} · by {names.get(a.author_id)} · {a.status === "in_review" ? "In review" : "New"}</p>
            <h3 className="font-semibold">{pick(a, "en").title}</h3>
            <p className="max-h-60 overflow-auto text-sm whitespace-pre-wrap text-black/75">{pick(a, "en").body}</p>
            <ActionForm action={reviewArticle} className="space-y-2">
              <input type="hidden" name="id" value={a.id} />
              <input name="note" maxLength={500} placeholder="Note for the author (needed to ask for changes)" className="input text-sm" />
              <div className="flex flex-wrap gap-2">
                <SubmitButton name="action" value="approve" className="btn-primary px-3 py-1.5 text-sm" pendingText="…">Approve</SubmitButton>
                <SubmitButton name="action" value="changes" className="btn-secondary px-3 py-1.5 text-sm" pendingText="…">Ask for changes</SubmitButton>
                {a.status === "submitted" && <SubmitButton name="action" value="review" className="btn-ghost px-3 py-1.5 text-sm" pendingText="…">Mark in review</SubmitButton>}
              </div>
            </ActionForm>
          </article>
        ))}
      </section>

      <section className="card space-y-3 p-4">
        <h2 className="font-semibold">Publish this week&apos;s issue</h2>
        {approved.length === 0 ? <p className="text-sm text-black/55">Approved articles will appear here so you can group them into an issue.</p> : (
          <ActionForm action={publishIssue} className="space-y-3">
            <input name="title" required minLength={3} maxLength={100} placeholder="Issue title, e.g. Week 12" className="input" />
            <input type="date" name="date" className="input" />
            <ul className="space-y-1.5">
              {approved.map((a) => (
                <li key={a.id}><label className="flex items-start gap-2 text-sm"><input type="checkbox" name="articles" value={a.id} defaultChecked className="mt-1 size-4 accent-brand-700" />
                  <span>{pick(a, "en").title} <span className="text-black/45">({SECTIONS.find((s) => s.id === a.section)?.label}, {names.get(a.author_id)})</span></span></label></li>
              ))}
            </ul>
            <SubmitButton className="btn-primary w-full" pendingText="Publishing…">Publish issue</SubmitButton>
          </ActionForm>
        )}
      </section>
    </div>
  );
}

export default function ReviewPage() {
  return (
    <>
      <PageHeader title="Editor desk" back="/newspaper" />
      <Suspense fallback={<PageSkeleton />}><Desk /></Suspense>
    </>
  );
}
