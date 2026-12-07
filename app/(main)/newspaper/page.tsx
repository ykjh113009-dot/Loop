import { Suspense } from "react";
import Link from "next/link";
import { requireMe } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { getT } from "@/lib/i18n-server";
import { untyped } from "@/lib/untyped";
import { SECTIONS, STATUS_LABEL, pick, type Article } from "@/lib/newspaper";
import { formatDate } from "@/lib/time";
import { Empty } from "@/components/empty";
import { PageHeader } from "@/components/page-header";
import { PageSkeleton } from "@/components/skeleton";

export const metadata = { title: "Newspaper" };

type Issue = { id: string; title: string; publish_date: string };

async function Newspaper() {
  const me = await requireMe();
  const { t, locale } = await getT();
  const supabase = await createClient();
  const db = untyped(supabase);
  const { data: editor } = await supabase.rpc("is_council_member");
  const canEdit = me.isStaff || !!editor;
  const { data: issueRows } = await db.from("newspaper_issues").select("id, title, publish_date").order("publish_date", { ascending: false }).limit(30);
  const issues = (issueRows ?? []) as unknown as Issue[];
  const latest = issues[0];
  const { data: arts } = latest ? await db.from("newspaper_articles").select("id, section, title_en, title_ar, body_en, body_ar, read_count").eq("issue_id", latest.id).order("published_at", { ascending: true }) : { data: [] };
  const articles = (arts ?? []) as unknown as Article[];
  const { data: mineRows } = me.isStudent ? await db.from("newspaper_articles").select("id, section, title_en, title_ar, status, editor_note").eq("author_id", me.id).order("created_at", { ascending: false }).limit(20) : { data: [] };
  const mine = (mineRows ?? []) as unknown as Article[];

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <div className="flex flex-wrap gap-2">
        {me.isStudent && <Link href="/newspaper/write" className="btn-primary px-3 py-1.5 text-sm">{t("Write an article")}</Link>}
        {canEdit && <Link href="/newspaper/review" className="btn-secondary px-3 py-1.5 text-sm">{t("Editor desk")}</Link>}
        <Link href="/polls" className="btn-ghost px-3 py-1.5 text-sm">{t("Weekly poll")}</Link>
      </div>

      {latest ? (
        <section className="space-y-3">
          <div>
            <p className="text-xs font-semibold tracking-wide text-brand-700 uppercase">{t("This week's issue")}</p>
            <h2 className="text-xl font-bold">{latest.title}</h2>
            <p className="text-xs text-black/50">{formatDate(latest.publish_date)}</p>
          </div>
          {SECTIONS.map((s) => {
            const list = articles.filter((a) => a.section === s.id);
            if (!list.length) return null;
            return (
              <div key={s.id} className="space-y-2">
                <h3 className="text-sm font-semibold text-black/60">{t(s.label)}</h3>
                {list.map((a) => {
                  const { title, body } = pick(a, locale);
                  return (
                    <Link key={a.id} href={`/newspaper/${a.id}`} className="card block p-4 hover:bg-white">
                      <p className="font-semibold">{title}</p>
                      <p className="mt-1 line-clamp-2 text-sm text-black/60">{body}</p>
                    </Link>
                  );
                })}
              </div>
            );
          })}
        </section>
      ) : (
        <Empty emoji="📰" title={t("No issue yet")}>{t("The first issue of Loop Times will appear here.")}</Empty>
      )}

      {issues.length > 1 && (
        <section>
          <h3 className="mb-2 text-sm font-semibold text-black/60">{t("Archive")}</h3>
          <ul className="space-y-1.5">
            {issues.slice(1).map((i) => (
              <li key={i.id}><Link href={`/newspaper/issue/${i.id}`} className="card flex items-center justify-between p-3 text-sm hover:bg-white"><span className="font-medium">{i.title}</span><span className="text-xs text-black/45">{formatDate(i.publish_date)}</span></Link></li>
            ))}
          </ul>
        </section>
      )}

      {mine.length > 0 && (
        <section>
          <h3 className="mb-2 text-sm font-semibold text-black/60">{t("My articles")}</h3>
          <ul className="space-y-1.5">
            {mine.map((a) => (
              <li key={a.id}>
                <Link href={a.status === "published" ? `/newspaper/${a.id}` : `/newspaper/write?id=${a.id}`} className="card block p-3 text-sm hover:bg-white">
                  <span className="flex items-center justify-between gap-2"><span className="truncate font-medium">{pick(a, locale).title}</span><span className="chip shrink-0 text-xs">{t(STATUS_LABEL[a.status] ?? a.status)}</span></span>
                  {a.editor_note && a.status === "changes_requested" && <span className="mt-1 block text-xs text-amber-800">{t("Editor's note")}: {a.editor_note}</span>}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

export default function NewspaperPage() {
  return (
    <>
      <PageHeader title="Loop Times" back="/school-life" />
      <Suspense fallback={<PageSkeleton />}><Newspaper /></Suspense>
    </>
  );
}
