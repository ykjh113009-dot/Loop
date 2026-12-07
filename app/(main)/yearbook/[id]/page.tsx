import { Suspense } from "react";
import { notFound } from "next/navigation";
import { requireMe } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { getT } from "@/lib/i18n-server";
import { untyped } from "@/lib/untyped";
import { signLooped } from "@/lib/images";
import { reportNote, signYearbook } from "@/app/actions/yearbook";
import { ActionForm } from "@/components/action-form";
import { Avatar } from "@/components/avatar";
import { PageHeader } from "@/components/page-header";
import { PageSkeleton } from "@/components/skeleton";
import { SubmitButton } from "@/components/submit-button";

export const metadata = { title: "Yearbook page" };

async function Entry({ params }: { params: PageProps<"/yearbook/[id]">["params"] }) {
  const { id } = await params;
  const me = await requireMe();
  const { t } = await getT();
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const supabase = await createClient();
  const db = untyped(supabase);
  const { data: page } = await db.from("yearbook_pages").select("id, user_id, school_year, quote, bio, favorite_memory, link, status").eq("id", id).maybeSingle();
  if (!page) notFound();
  const [{ data: owner }, { data: cur }, { data: hl }, { data: notes }] = await Promise.all([
    supabase.from("profiles").select("full_name, avatar, grade").eq("id", String(page.user_id)).maybeSingle(),
    db.rpc<number>("current_school_year"),
    db.from("yearbook_highlights").select("post_id").eq("page_id", id).limit(12),
    db.from("yearbook_notes").select("id, body, author_id").eq("page_id", id).eq("status", "approved").order("created_at", { ascending: true }).limit(100),
  ]);
  const posts = (hl ?? []).length ? await db.from("looped_posts").select("id, thumb_path, image_path, image_deleted_at").in("id", (hl ?? []).map((h) => String(h.post_id))).limit(12) : { data: [] };
  const urls = await signLooped(supabase, (posts.data ?? []).map((p) => String(p.image_path)));
  const names = new Map(((await supabase.from("profiles").select("id, full_name").in("id", [...new Set((notes ?? []).map((n) => String(n.author_id)))])).data ?? []).map((p) => [p.id, p.full_name]));
  const mine = page.user_id === me.id;
  const canSign = me.isStudent && !mine && page.status === "approved" && cur === page.school_year;
  const link = String(page.link ?? "");

  return (
    <article className="mx-auto max-w-xl space-y-4">
      <div className="card flex flex-col items-center gap-2 p-6 text-center">
        {owner && <Avatar avatar={owner.avatar} size="xl" />}
        <h1 className="text-xl font-bold">{owner?.full_name}</h1>
        {page.quote ? <p className="text-black/70 italic">“{String(page.quote)}”</p> : null}
      </div>
      {page.bio ? <section className="card p-4"><h2 className="mb-1 text-sm font-semibold text-black/55">{t("About me")}</h2><p className="whitespace-pre-wrap">{String(page.bio)}</p></section> : null}
      {page.favorite_memory ? <section className="card p-4"><h2 className="mb-1 text-sm font-semibold text-black/55">{t("Favourite memory")}</h2><p className="whitespace-pre-wrap">{String(page.favorite_memory)}</p></section> : null}
      {(posts.data ?? []).some((p) => urls.get(String(p.image_path))) && (
        <section className="grid grid-cols-3 gap-2">
          {(posts.data ?? []).map((p) => urls.get(String(p.image_path)) && (
            // eslint-disable-next-line @next/next/no-img-element -- private signed URL
            <img key={String(p.id)} src={urls.get(String(p.image_path))} alt="" className="aspect-[4/5] rounded-xl object-cover" loading="lazy" />
          ))}
        </section>
      )}
      {link.startsWith("https://") && <a href={link} target="_blank" rel="noopener noreferrer nofollow" className="btn-secondary block text-center">{t("Link")}</a>}
      <section className="space-y-2">
        <h2 className="text-sm font-semibold text-black/60">{t("Notes from classmates")}</h2>
        {(notes ?? []).length === 0 && <p className="text-sm text-black/45">{t("No notes yet.")}</p>}
        {(notes ?? []).map((n) => (
          <div key={String(n.id)} className="card p-3 text-sm">
            <p>{String(n.body)}</p>
            <p className="mt-1 flex items-center justify-between text-xs text-black/45"><span>{names.get(String(n.author_id))}</span>
              {!mine && n.author_id !== me.id && <ActionForm action={reportNote}><input type="hidden" name="noteId" value={String(n.id)} /><SubmitButton className="underline" pendingText="…">{t("Report")}</SubmitButton></ActionForm>}</p>
          </div>
        ))}
        {canSign && (
          <ActionForm action={signYearbook} className="space-y-2">
            <input type="hidden" name="pageId" value={id} />
            <textarea name="body" required minLength={2} maxLength={240} rows={3} className="input" placeholder={t("Write a short, kind note")} aria-label={t("Write a short, kind note")} />
            <SubmitButton className="btn-primary w-full" pendingText="…">{t("Sign their yearbook")}</SubmitButton>
          </ActionForm>
        )}
      </section>
    </article>
  );
}

export default function EntryPage(props: PageProps<"/yearbook/[id]">) {
  return (
    <>
      <PageHeader title="Yearbook page" back="/yearbook" />
      <Suspense fallback={<PageSkeleton />}><Entry params={props.params} /></Suspense>
    </>
  );
}
