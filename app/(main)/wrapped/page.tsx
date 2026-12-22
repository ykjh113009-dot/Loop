import { Suspense } from "react";
import { requireMe } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { getT } from "@/lib/i18n-server";
import { signLooped } from "@/lib/images";
import { getEditionById, getGroupWrapped, getPublishedEdition, getWrapped, sampleWrapped, type Edition, type GroupStats, type WrappedData } from "@/lib/wrapped";
import { Empty } from "@/components/empty";
import { PageHeader } from "@/components/page-header";
import { PageSkeleton } from "@/components/skeleton";
import { Story, type Slide } from "./story";

export const metadata = { title: "Wrapped" };

type T = (key: string, vars?: Record<string, string | number>) => string;

function buildSlides(d: WrappedData, t: T, photos: string[]): Slide[] {
  const { stats: s, edition: e } = d;
  const on = (c: keyof typeof e.chapters) => e.chapters[c] !== false;
  const years = `${e.school_year}–${e.school_year + 1}`;
  const stat = (value: number, label: string, decimals?: number) => (value > 0 ? [{ value, label, decimals }] : []);
  const slides: Slide[] = [
    { id: "open", kind: "opening", theme: "cream", eyebrow: t("Loop Wrapped {y}", { y: years }), title: t("Your year.\n*Your people.*\nYour memories."), note: t("A year worth remembering."), images: photos.slice(0, 4) },
  ];

  const activity = [
    ...stat(s.daysActive, t("Days active")), ...stat(s.loginStreak, t("Best login streak (days)")), ...stat(s.posts, t("Posts")),
    ...stat(s.comments, t("Comments")), ...stat(s.reactionsGiven, t("Reactions given")), ...stat(s.pollVotes, t("Poll votes")),
    ...stat(s.loops, t("Loops posted")), ...stat(s.resources, t("Resources shared")),
  ].slice(0, 6);
  if (on("activity") && activity.length > 0) slides.push({ id: "activity", theme: "sage", eyebrow: t("Your Loop activity"), title: t("You *showed up.*"), stats: activity });

  if (on("memories") && photos.length > 0) slides.push({ id: "memories", theme: "cream", eyebrow: t("Your memories"), title: t("Moments that *mattered.*"), images: photos, note: t("Only you can see these photos here.") });

  const community = [
    ...stat(s.events, t("Events joined")), ...stat(s.clubs, t("Clubs joined")), ...stat(s.volunteerHours, t("Volunteer hours"), 1), ...stat(s.volunteerEntries, t("Volunteer activities")),
  ];
  if (on("community") && community.length > 0) slides.push({ id: "community", theme: "sky", eyebrow: t("Your community"), title: t("You weren't doing it *alone.*"), stats: community });

  const achievements = [
    ...stat(s.points, t("Points earned")), ...stat(s.challenges, t("Challenges completed")), ...stat(s.badges, t("Badges earned")), ...stat(s.achievements, t("Achievements unlocked")),
  ];
  if (on("achievements") && (achievements.length > 0 || d.awards.length > 0)) {
    slides.push({
      id: "achievements", theme: "forest", eyebrow: t("Your achievements"), title: t("Look what *you did.*"), stats: achievements,
      list: d.awards.map((a) => ({ title: t(a.label), sub: t("You reached {n} {unit}", { n: a.value, unit: t(a.unit) }) })),
    });
  }

  const year: { title: string; sub: string }[] = [];
  if (d.house) year.push({ title: t("{house} house", { house: d.house.name }), sub: t("Ranked {r} of {n}. Houses are ranked, people never are.", { r: d.house.rank, n: d.house.of }) });
  if (s.articlesWritten > 0) year.push({ title: t("Articles you published"), sub: t("{n} in Loop Times", { n: s.articlesWritten }) });
  if (s.articlesRead > 0) year.push({ title: t("Articles you read"), sub: t("{n} in Loop Times", { n: s.articlesRead }) });
  if (on("year") && year.length > 0) slides.push({ id: "year", theme: "cream", eyebrow: t("Your school year"), title: t("You were part of the *story.*"), list: year });

  slides.push({ id: "final", kind: "final", theme: "sky", eyebrow: t("Loop Wrapped {y}", { y: years }), title: t("And that's *a wrap.*"), note: t("Your {y} story. See you next year.", { y: years }), images: photos.slice(0, 3) });
  return slides;
}

function groupSlides(g: GroupStats, e: Edition, grade: number | null, t: T): Slide[] {
  const years = `${e.school_year}–${e.school_year + 1}`;
  const on = (c: keyof typeof e.chapters) => e.chapters[c] !== false;
  const stat = (value: number, label: string, decimals?: number) => (value > 0 ? [{ value, label, decimals }] : []);
  const who = grade ? t("Grade {g}", { g: grade }) : t("Our school");
  const slides: Slide[] = [{ id: "open", kind: "opening", theme: "cream", eyebrow: `${who} · ${years}`, title: t("Our year.\n*Our people.*\nOur memories."), note: t("A year worth remembering.") }];
  const activity = [...stat(g.activeStudents, t("Students took part")), ...stat(g.posts, t("Posts")), ...stat(g.comments, t("Comments")), ...stat(g.loops, t("Loops posted"))];
  if (on("activity") && activity.length) slides.push({ id: "activity", theme: "sage", eyebrow: t("Our Loop activity"), title: t("We *showed up.*"), stats: activity });
  const community = [...stat(g.events, t("Events joined")), ...stat(g.clubs, t("Clubs joined")), ...stat(g.volunteerHours, t("Volunteer hours"), 1)];
  if (on("community") && community.length) slides.push({ id: "community", theme: "sky", eyebrow: t("Our community"), title: t("We weren't doing it *alone.*"), stats: community });
  const ach = [...stat(g.points, t("Points earned together")), ...stat(g.challenges, t("Challenges completed"))];
  if (on("achievements") && ach.length) slides.push({ id: "ach", theme: "forest", eyebrow: t("Our achievements"), title: t("Look what *we did.*"), stats: ach });
  const year = [...stat(g.articles, t("Articles in Loop Times")), ...stat(g.yearbookPages, t("Yearbook pages"))];
  if (!grade && on("year") && year.length) slides.push({ id: "year", theme: "cream", eyebrow: t("Our school year"), title: t("We were part of the *story.*"), stats: year });
  slides.push({ id: "final", kind: "final", theme: "sky", eyebrow: `${who} · ${years}`, title: t("And that's *a wrap.*"), note: t("Totals only. Nobody's own numbers are shown here.") });
  return slides;
}

async function Wrapped({ searchParams }: { searchParams: PageProps<"/wrapped">["searchParams"] }) {
  const me = await requireMe();
  const { t, locale } = await getT();
  const sp = await searchParams;
  const previewId = typeof sp.preview === "string" ? sp.preview : null;
  const wantSample = sp.sample === "1";

  // Only an admin can open a draft. Everyone else sees the published edition, or a waiting screen.
  if (previewId && !me.isAdmin) return <Empty emoji="✨" title={t("Wrapped is not open yet")} />;
  if (!previewId && !me.isStudent) return <Empty emoji="✨" title={t("Wrapped is for current students")} />;
  const edition = previewId ? await getEditionById(previewId) : await getPublishedEdition();
  if (!edition) return <Empty emoji="🎁" title={t("Your Wrapped isn't ready yet")}>{t("Your school hasn't published this year's Wrapped. Check back at the end of the year.")}</Empty>;

  const view = sp.view === "class" ? "class" : sp.view === "school" ? "school" : "me";
  const labelsBase = { start: t("Start your story"), next: t("Next"), back: t("Back"), close: t("Close"), share: t("Share your Wrapped"), replay: t("Replay your Wrapped"), of: t("of"), sample: t("Sample numbers: made up, shown only to you.") };
  if (view !== "me") {
    const gradeParam = typeof sp.grade === "string" ? Number(sp.grade) : NaN;
    const grade = view === "class" ? (Number.isInteger(gradeParam) && previewId ? gradeParam : me.grade) : null;
    if (view === "class" && !grade) return <Empty emoji="🏫" title={t("Not enough students to show this yet")} />;
    const g = await getGroupWrapped(edition, grade);
    if (g.hidden) return <Empty emoji="🏫" title={t("Not enough students to show this yet")}>{t("Class and school totals appear once at least 5 students have taken part.")}</Empty>;
    return <Story slides={groupSlides(g, edition, grade, t)} dir={locale === "ar" ? "rtl" : "ltr"} exitHref={previewId ? "/admin/wrapped" : "/wrapped"} shareHref="#" sample={false} labels={labelsBase} links={[{ href: previewId ? `/wrapped?preview=${previewId}` : "/wrapped", label: t("Back to my Wrapped") }]} />;
  }

  const d = previewId && wantSample ? sampleWrapped(edition) : await getWrapped(edition, me.id);
  if (!d.unlocked) return <Empty emoji="🌱" title={t("Not enough yet to make your Wrapped")}>{t("Post a Loop, join an event or finish a challenge. Your Wrapped fills in as you take part.")}</Empty>;

  const urls = d.memories.length ? await signLooped(await createClient(), d.memories.map((m) => m.thumb)) : new Map<string, string>();
  const photos = d.memories.flatMap((m) => (urls.get(m.thumb) ? [urls.get(m.thumb)!] : []));
  const slides = buildSlides(d, t, photos);

  return (
    <Story
      slides={slides}
      dir={locale === "ar" ? "rtl" : "ltr"}
      exitHref={previewId ? "/admin/wrapped" : "/school-life"}
      shareHref={previewId ? "#" : "/api/wrapped/card"}
      links={[{ href: previewId ? `/wrapped?preview=${previewId}&view=class&grade=${me.grade ?? 10}` : "/wrapped?view=class", label: t("See your grade's Wrapped") }, { href: previewId ? `/wrapped?preview=${previewId}&view=school` : "/wrapped?view=school", label: t("See the school's Wrapped") }]}
      sample={d.sample}
      labels={labelsBase}
    />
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
