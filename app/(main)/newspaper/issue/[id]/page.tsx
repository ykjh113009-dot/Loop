import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireMe } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { getT } from "@/lib/i18n-server";
import { untyped } from "@/lib/untyped";
import { SECTIONS, pick, type Article } from "@/lib/newspaper";
import { formatDate } from "@/lib/time";
import { PageHeader } from "@/components/page-header";
import { PageSkeleton } from "@/components/skeleton";

export const metadata = { title: "Issue" };

async function Issue({ params }: { params: PageProps<"/newspaper/issue/[id]">["params"] }) {
  const { id } = await params;
  await requireMe();
  const { t, locale } = await getT();
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const db = untyped(await createClient());
  const { data: issue } = await db.from("newspaper_issues").select("id, title, publish_date").eq("id", id).maybeSingle();
  if (!issue) notFound();
  const { data } = await db.from("newspaper_articles").select("id, section, title_en, title_ar, body_en, body_ar").eq("issue_id", id).order("published_at", { ascending: true });
  const articles = (data ?? []) as unknown as Article[];
  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <div><h2 className="text-xl font-bold">{String(issue.title)}</h2><p className="text-xs text-black/50">{formatDate(String(issue.publish_date))}</p></div>
      {SECTIONS.map((s) => {
        const list = articles.filter((a) => a.section === s.id);
        if (!list.length) return null;
        return (
          <div key={s.id} className="space-y-2">
            <h3 className="text-sm font-semibold text-black/60">{t(s.label)}</h3>
            {list.map((a) => (
              <Link key={a.id} href={`/newspaper/${a.id}`} className="card block p-4 hover:bg-white">
                <p className="font-semibold">{pick(a, locale).title}</p>
                <p className="mt-1 line-clamp-2 text-sm text-black/60">{pick(a, locale).body}</p>
              </Link>
            ))}
          </div>
        );
      })}
    </div>
  );
}

export default function IssuePage(props: PageProps<"/newspaper/issue/[id]">) {
  return (
    <>
      <PageHeader title="Issue" back="/newspaper" />
      <Suspense fallback={<PageSkeleton />}><Issue params={props.params} /></Suspense>
    </>
  );
}
