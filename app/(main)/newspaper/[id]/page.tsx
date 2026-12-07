import { Suspense } from "react";
import { notFound } from "next/navigation";
import { requireMe } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { getT } from "@/lib/i18n-server";
import { untyped } from "@/lib/untyped";
import { signNewspaper } from "@/lib/images";
import { pick, SECTIONS, type Article } from "@/lib/newspaper";
import type { ReactionId } from "@/lib/looped";
import { Avatar } from "@/components/avatar";
import { PageHeader } from "@/components/page-header";
import { PageSkeleton } from "@/components/skeleton";
import { ArticleBar } from "../article-bar";

export const metadata = { title: "Article" };

async function ArticleView({ params }: { params: PageProps<"/newspaper/[id]">["params"] }) {
  const { id } = await params;
  const me = await requireMe();
  const { t, locale } = await getT();
  const supabase = await createClient();
  const db = untyped(supabase);
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const { data } = await db.from("newspaper_articles").select("id, author_id, section, title_en, title_ar, body_en, body_ar, cover_path, status, read_count, published_at").eq("id", id).maybeSingle();
  if (!data) notFound();
  const a = data as unknown as Article;
  const published = a.status === "published";
  const [{ data: author }, { data: reacts }, covers] = await Promise.all([
    supabase.from("profiles").select("full_name, avatar, grade").eq("id", a.author_id).maybeSingle(),
    published ? db.rpc<{ emoji: ReactionId; n: number; mine: boolean }[]>("article_reactions", { p_ids: [id] }) : Promise.resolve({ data: [] }),
    signNewspaper(supabase, [a.cover_path]),
  ]);
  const counts: Partial<Record<ReactionId, number>> = {};
  let mine: ReactionId | null = null;
  for (const r of reacts ?? []) { counts[r.emoji] = Number(r.n); if (r.mine) mine = r.emoji; }
  const { title, body } = pick(a, locale);
  const cover = a.cover_path ? covers.get(a.cover_path) : null;

  return (
    <article className="mx-auto max-w-2xl space-y-4">
      {cover && (
        // eslint-disable-next-line @next/next/no-img-element -- private signed URL
        <img src={cover} alt="" className="aspect-video w-full rounded-2xl object-cover" />
      )}
      <p className="text-xs font-semibold tracking-wide text-brand-700 uppercase">{t(SECTIONS.find((s) => s.id === a.section)?.label ?? "")}</p>
      <h1 className="text-2xl font-bold">{title}</h1>
      <div className="flex items-center gap-2 text-sm text-black/60">
        {author && <><Avatar avatar={author.avatar} size="sm" /><span>{author.full_name}</span></>}
        {published && <span className="ms-auto text-xs">{t("{n} reads", { n: a.read_count })}</span>}
      </div>
      <div className="space-y-3 leading-relaxed whitespace-pre-wrap">{body}</div>
      {!published && me.id !== a.author_id && <p className="card p-3 text-sm text-black/60">{t("Not published yet.")}</p>}
      {published && <ArticleBar id={id} mine={mine} counts={counts} locale={locale} />}
    </article>
  );
}

export default function ArticlePage(props: PageProps<"/newspaper/[id]">) {
  return (
    <>
      <PageHeader title="Article" back="/newspaper" />
      <Suspense fallback={<PageSkeleton />}><ArticleView params={props.params} /></Suspense>
    </>
  );
}
