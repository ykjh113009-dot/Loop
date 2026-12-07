import { Suspense } from "react";
import { requireMe } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { getT } from "@/lib/i18n-server";
import { untyped } from "@/lib/untyped";
import { addCategory, revealCategory, voteFor } from "@/app/actions/yearbook";
import { ActionForm } from "@/components/action-form";
import { Avatar } from "@/components/avatar";
import { Empty } from "@/components/empty";
import { PageHeader } from "@/components/page-header";
import { PageSkeleton } from "@/components/skeleton";
import { SubmitButton } from "@/components/submit-button";

export const metadata = { title: "Superlatives" };

type Result = { category_id: string; name: string; nominee_id: string; full_name: string; avatar: string; place: number };

async function Superlatives() {
  const me = await requireMe();
  const { t } = await getT();
  const supabase = await createClient();
  const db = untyped(supabase);
  const { data: year } = await db.rpc<number>("current_school_year");
  const [{ data: cats }, { data: results }, { data: votes }, { data: people }] = await Promise.all([
    db.from("yearbook_categories").select("id, name, revealed").eq("school_year", year ?? 0).order("created_at", { ascending: true }).limit(40),
    db.rpc<Result[]>("yearbook_results", { p_year: year }),
    db.from("yearbook_votes").select("category_id, nominee_id").limit(100),
    supabase.from("profiles").select("id, full_name").eq("school_id", me.school_id).is("alumni_year", null).eq("role", "student").order("full_name").limit(400),
  ]);
  const myVote = new Map((votes ?? []).map((v) => [String(v.category_id), String(v.nominee_id)]));
  return (
    <div className="mx-auto max-w-xl space-y-4">
      <p className="text-sm text-black/60">{t("Vote for a classmate in each category. Results are shown only when the admins reveal them.")}</p>
      {(cats ?? []).length === 0 && <Empty emoji="🏆" title={t("No categories yet")} />}
      {(cats ?? []).map((c) => {
        const top = (results ?? []).filter((r) => r.category_id === String(c.id));
        return (
          <section key={String(c.id)} className="card space-y-2 p-4">
            <h2 className="font-semibold">{String(c.name)}</h2>
            {c.revealed ? (
              <ol className="space-y-1.5">{top.map((r) => <li key={r.nominee_id} className="flex items-center gap-2 text-sm"><span className="w-5 font-bold">{r.place}</span><Avatar avatar={r.avatar} size="sm" />{r.full_name}</li>)}</ol>
            ) : me.isStudent ? (
              <ActionForm action={voteFor} className="flex gap-2">
                <input type="hidden" name="categoryId" value={String(c.id)} />
                <select name="nominee" required defaultValue={myVote.get(String(c.id)) ?? ""} className="input flex-1" aria-label={String(c.name)}>
                  <option value="" disabled>{t("Choose a classmate")}</option>
                  {(people ?? []).filter((p) => p.id !== me.id).map((p) => <option key={p.id} value={p.id}>{p.full_name}</option>)}
                </select>
                <SubmitButton className="btn-primary px-3" pendingText="…">{myVote.has(String(c.id)) ? t("Change") : t("Vote")}</SubmitButton>
              </ActionForm>
            ) : null}
            {me.isAdmin && (
              <ActionForm action={revealCategory}><input type="hidden" name="categoryId" value={String(c.id)} /><input type="hidden" name="reveal" value={c.revealed ? "0" : "1"} />
                <SubmitButton className="btn-ghost px-2 py-1 text-xs" pendingText="…">{c.revealed ? "Hide results" : "Reveal results"}</SubmitButton></ActionForm>
            )}
          </section>
        );
      })}
      {me.isAdmin && (
        <ActionForm action={addCategory} className="card flex gap-2 p-3">
          <input name="name" required minLength={3} maxLength={60} placeholder="New category, e.g. Most likely to succeed" className="input flex-1" />
          <SubmitButton className="btn-primary px-3" pendingText="…">Add</SubmitButton>
        </ActionForm>
      )}
    </div>
  );
}

export default function SuperlativesPage() {
  return (
    <>
      <PageHeader title="Superlatives" back="/yearbook" />
      <Suspense fallback={<PageSkeleton />}><Superlatives /></Suspense>
    </>
  );
}
