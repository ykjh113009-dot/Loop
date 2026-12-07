import { Suspense } from "react";
import { requireMe } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { getT } from "@/lib/i18n-server";
import { untyped } from "@/lib/untyped";
import { leadershipLabel } from "@/lib/leadership";
import { formatDate } from "@/lib/time";
import { PageHeader } from "@/components/page-header";
import { PageSkeleton } from "@/components/skeleton";
import { PrintButton } from "./print-button";

export const metadata = { title: "My achievements" };

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (<section className="break-inside-avoid"><h2 className="mb-1 border-b border-black/10 pb-1 text-sm font-bold tracking-wide uppercase">{title}</h2>{children}</section>);
}

// A clean one-page list for college applications. "Print → Save as PDF" makes the file.
async function Achievements() {
  const me = await requireMe();
  const { t } = await getT();
  const supabase = await createClient();
  const [{ data: rsvps }, { data: vol }, { data: subs }, { data: roles }, { data: clubs }, { data: arts }] = await Promise.all([
    supabase.from("event_rsvps").select("event:events(title, starts_at, status)").eq("profile_id", me.id).limit(100),
    supabase.rpc("volunteer_history", { p_profile: me.id }),
    supabase.from("challenge_submissions").select("challenge:challenges(title)").eq("profile_id", me.id).eq("status", "approved").limit(100),
    supabase.from("leadership_roles").select("id, kind, scope, club:clubs(name)").eq("profile_id", me.id),
    supabase.from("club_members").select("club:clubs(name, status)").eq("profile_id", me.id),
    untyped(supabase).from("newspaper_articles").select("title_en, title_ar, published_at").eq("author_id", me.id).eq("status", "published").limit(100),
  ]);
  const events = (rsvps ?? []).map((r) => r.event).filter((e): e is NonNullable<typeof e> => !!e && e.status !== "cancelled" && new Date(e.starts_at) < new Date());
  const hours = (vol ?? []).reduce((a, v) => a + Number(v.hours), 0);
  const none = <p className="text-sm text-black/45">—</p>;
  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <PrintButton label={t("Print or save as PDF")} />
      <header><h1 className="text-2xl font-bold">{me.full_name}</h1><p className="text-sm text-black/60">{t("Grade")} {me.grade} · {me.school.name}</p></header>
      <Section title={t("Leadership roles")}>{(roles ?? []).length ? <ul className="list-disc ps-5 text-sm">{(roles ?? []).map((r) => <li key={r.id}>{leadershipLabel(r.kind, r.scope, (r.club as unknown as { name: string } | null)?.name)}</li>)}</ul> : none}</Section>
      <Section title={t("Clubs")}>{(clubs ?? []).filter((c) => c.club?.status === "approved").length ? <ul className="list-disc ps-5 text-sm">{(clubs ?? []).filter((c) => c.club?.status === "approved").map((c, i) => <li key={i}>{c.club!.name}</li>)}</ul> : none}</Section>
      <Section title={`${t("Volunteering")} (${Math.round(hours * 10) / 10} ${t("hours")})`}>{(vol ?? []).length ? <ul className="list-disc ps-5 text-sm">{(vol ?? []).map((v, i) => <li key={i}>{v.organization}: {v.hours} {t("hours")}, {formatDate(v.activity_date)}</li>)}</ul> : none}</Section>
      <Section title={t("Challenges completed")}>{(subs ?? []).length ? <ul className="list-disc ps-5 text-sm">{(subs ?? []).map((s, i) => <li key={i}>{s.challenge?.title}</li>)}</ul> : none}</Section>
      <Section title={t("Events attended")}>{events.length ? <ul className="list-disc ps-5 text-sm">{events.map((e, i) => <li key={i}>{e.title}, {formatDate(e.starts_at)}</li>)}</ul> : none}</Section>
      <Section title={t("Articles published")}>{(arts ?? []).length ? <ul className="list-disc ps-5 text-sm">{(arts ?? []).map((a, i) => <li key={i}>{String(a.title_en || a.title_ar)}</li>)}</ul> : none}</Section>
      <p className="text-xs text-black/40">{t("Created from Loop. Volunteering hours are as approved by the school.")}</p>
    </div>
  );
}

export default function AchievementsPage() {
  return (
    <>
      <PageHeader title="My achievements" back="/wrapped" />
      <Suspense fallback={<PageSkeleton />}><Achievements /></Suspense>
    </>
  );
}
