import { Suspense } from "react";
import Link from "next/link";
import { requireMe } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { getT } from "@/lib/i18n-server";
import { untyped } from "@/lib/untyped";
import { Avatar } from "@/components/avatar";
import { Empty } from "@/components/empty";
import { PageHeader } from "@/components/page-header";
import { PageSkeleton } from "@/components/skeleton";

export const metadata = { title: "Yearbook" };

type PageRow = { id: string; user_id: string; school_year: number; quote: string };

async function Yearbook({ searchParams }: { searchParams: PageProps<"/yearbook">["searchParams"] }) {
  const me = await requireMe();
  const { t } = await getT();
  const supabase = await createClient();
  const db = untyped(supabase);
  const { data: cur } = await db.rpc<number>("current_school_year");
  const sp = await searchParams;
  const year = Number(typeof sp.year === "string" ? sp.year : cur) || (cur ?? new Date().getFullYear());
  const grade = typeof sp.grade === "string" ? Number(sp.grade) : null;
  const archived = cur != null && year < cur;

  const { data: pageRows } = await db.from("yearbook_pages").select("id, user_id, school_year, quote").eq("school_year", year).eq("status", "approved").limit(400);
  const pages = (pageRows ?? []) as unknown as PageRow[];
  const { data: people } = pages.length ? await supabase.from("profiles").select("id, full_name, avatar, grade").in("id", pages.map((p) => p.user_id)) : { data: [] };
  const byId = new Map((people ?? []).map((p) => [p.id, p]));
  const grades = [...new Set((people ?? []).map((p) => p.grade).filter((g): g is number => g != null))].sort((a, b) => a - b);
  const shown = pages.filter((p) => grade == null || byId.get(p.user_id)?.grade === grade).sort((a, b) => (byId.get(a.user_id)?.full_name ?? "").localeCompare(byId.get(b.user_id)?.full_name ?? ""));
  const [{ data: clubs }, { data: council }] = await Promise.all([
    supabase.from("clubs").select("id, name").eq("status", "approved").order("name").limit(40),
    supabase.from("council_members").select("position, profile:profiles(full_name)").order("sort").limit(30),
  ]);
  const link = (o: Record<string, string | number | null>) => `/yearbook?${new URLSearchParams(Object.entries({ year, ...o }).filter(([, v]) => v != null).map(([k, v]) => [k, String(v)]))}`;

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <div className="flex flex-wrap gap-2">
        {me.isStudent && !archived && <Link href="/yearbook/me" className="btn-primary px-3 py-1.5 text-sm">{t("My page")}</Link>}
        <Link href="/yearbook/superlatives" className="btn-secondary px-3 py-1.5 text-sm">{t("Superlatives")}</Link>
        {me.isStaff && <Link href="/yearbook/review" className="btn-ghost px-3 py-1.5 text-sm">{t("Review")}</Link>}
      </div>
      <p className="text-sm text-black/60">{archived ? t("Archive {y}/{z}. Read only.", { y: year, z: year + 1 }) : t("Yearbook {y}/{z}", { y: year, z: year + 1 })}
        {cur != null && year > 2000 && <> · <Link className="underline" href={link({ year: year - 1, grade: null })}>{t("Earlier year")}</Link>{archived && <> · <Link className="underline" href={link({ year: cur, grade: null })}>{t("This year")}</Link></>}</>}</p>
      {grades.length > 1 && (
        <div className="flex gap-1.5 overflow-x-auto pb-1">
          <Link href={link({ grade: null })} className={`chip whitespace-nowrap ${grade == null ? "bg-brand-700 text-white" : ""}`}>{t("All")}</Link>
          {grades.map((g) => <Link key={g} href={link({ grade: g })} className={`chip whitespace-nowrap ${grade === g ? "bg-brand-700 text-white" : ""}`}>{t("Grade")} {g}</Link>)}
        </div>
      )}
      {shown.length === 0 ? <Empty emoji="📖" title={t("No pages yet")}>{t("Pages appear here once students write them and an admin approves them.")}</Empty> : (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {shown.map((p) => { const s = byId.get(p.user_id); return (
            <li key={p.id}><Link href={`/yearbook/${p.id}`} className="card flex h-full flex-col items-center gap-2 p-3 text-center hover:bg-white">
              {s && <Avatar avatar={s.avatar} size="lg" />}<span className="text-sm font-semibold">{s?.full_name}</span>
              {p.quote && <span className="line-clamp-2 text-xs text-black/55">“{p.quote}”</span>}</Link></li>); })}
        </ul>
      )}
      {(clubs ?? []).length > 0 && <section><h2 className="mb-2 text-sm font-semibold text-black/60">{t("Clubs")}</h2><ul className="flex flex-wrap gap-2">{(clubs ?? []).map((c) => <li key={c.id}><Link href={`/clubs/${c.id}`} className="chip">{c.name}</Link></li>)}</ul></section>}
      {(council ?? []).length > 0 && <section><h2 className="mb-2 text-sm font-semibold text-black/60">{t("Student Council")}</h2><ul className="space-y-1 text-sm">{(council ?? []).map((c, i) => <li key={i}>{(c.profile as unknown as { full_name: string } | null)?.full_name} <span className="text-black/45">· {c.position}</span></li>)}</ul></section>}
    </div>
  );
}

export default function YearbookPage(props: PageProps<"/yearbook">) {
  return (
    <>
      <PageHeader title="Yearbook" back="/school-life" />
      <Suspense fallback={<PageSkeleton />}><Yearbook searchParams={props.searchParams} /></Suspense>
    </>
  );
}
