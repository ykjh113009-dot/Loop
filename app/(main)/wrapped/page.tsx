import { Suspense } from "react";
import Link from "next/link";
import { requireMe } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { getT } from "@/lib/i18n-server";
import { signLooped } from "@/lib/images";
import { getWrapped, resolvePeriod } from "@/lib/wrapped";
import { Empty } from "@/components/empty";
import { PageHeader } from "@/components/page-header";
import { PageSkeleton } from "@/components/skeleton";
import { Story, type Card } from "./story";

export const metadata = { title: "Wrapped" };

async function Wrapped({ searchParams }: { searchParams: PageProps<"/wrapped">["searchParams"] }) {
  const me = await requireMe();
  const { t, locale } = await getT();
  if (!me.isStudent) return <Empty emoji="✨" title={t("Wrapped is for current students")} />;
  const sp = await searchParams;
  const period = resolvePeriod(typeof sp.period === "string" ? sp.period : undefined, typeof sp.month === "string" ? sp.month : undefined);
  const d = await getWrapped(period, me.id);
  const urls = d.topLoop ? await signLooped(await createClient(), [d.topLoop.thumb]) : new Map<string, string>();

  const cards: Card[] = [];
  if (d.loops > 0) cards.push({ id: "loops", big: String(d.loops), title: t("Loops you posted"), note: d.bestStreak > 1 ? t("Your best streak was {n} days in a row.", { n: d.bestStreak }) : t("{n} of them on time.", { n: d.onTime }) });
  if (d.topLoop) cards.push({ id: "top", big: String(d.topLoop.reactions), title: t("Reactions on your favourite Loop"), img: urls.get(d.topLoop.thumb), note: t("Only you can see this.") });
  if (d.events > 0) cards.push({ id: "events", big: String(d.events), title: t("Events you joined") });
  if (d.volunteerHours > 0) cards.push({ id: "vol", big: String(d.volunteerHours), title: t("Volunteering hours"), note: t("Thank you for giving your time.") });
  if (d.challenges > 0) cards.push({ id: "ch", big: String(d.challenges), title: t("Challenges completed") });
  if (d.articlesWritten > 0 || d.articlesRead > 0) cards.push({ id: "news", big: String(d.articlesWritten || d.articlesRead), title: d.articlesWritten > 0 ? t("Articles you published") : t("Articles you read") });
  if (d.house) cards.push({ id: "house", big: `#${d.house.rank}`, title: t("{house} in the house race", { house: d.house.name }), note: t("Out of {n} houses. Houses are ranked, people never are.", { n: d.house.of }) });
  cards.push({ id: "points", big: String(d.points), title: t("Points earned"), note: t("Thank you for being part of Loop.") });

  const tab = (kind: string, label: string) => (
    <Link href={`/wrapped?period=${kind}`} className={`flex-1 rounded-lg px-3 py-1.5 text-center text-sm font-medium ${period.kind === kind ? "bg-brand-700 text-white shadow-sm" : "text-black/55 hover:bg-sage-soft/60"}`}>{label}</Link>
  );
  return (
    <div className="mx-auto max-w-md space-y-4">
      <div className="flex gap-1 rounded-xl bg-black/5 p-1">{tab("month", t("This month"))}{tab("year", t("This school year"))}</div>
      {!d.unlocked ? (
        <Empty emoji="🌱" title={t("Not enough yet to make your Wrapped")}>{t("Post a Loop, join an event or finish a challenge. Your Wrapped fills in as you take part.")}</Empty>
      ) : (
        <>
          <Story cards={cards} locale={locale} />
          <div className="flex flex-wrap gap-2">
            <a href={`/api/wrapped/card?period=${period.kind}${period.month ? `&month=${period.month}` : ""}`} download="my-loop-wrapped.png" className="btn-primary flex-1 text-center">{t("Download share card")}</a>
            <Link href="/wrapped/achievements" className="btn-secondary flex-1 text-center">{t("Export my achievements")}</Link>
          </div>
          <p className="text-xs text-black/50">{t("Only you can see your Wrapped. The share card shows numbers only: never photos or other students.")}</p>
        </>
      )}
    </div>
  );
}

export default function WrappedPage(props: PageProps<"/wrapped">) {
  return (
    <>
      <PageHeader title="Wrapped" back="/school-life" />
      <Suspense fallback={<PageSkeleton />}><Wrapped searchParams={props.searchParams} /></Suspense>
    </>
  );
}
