import "server-only";
import { createClient } from "@/lib/supabase/server";
import { untyped } from "@/lib/untyped";
import { getSchoolSettings } from "@/lib/school-settings";

export const CHAPTERS = ["activity", "memories", "community", "achievements", "year"] as const;
export type ChapterKey = (typeof CHAPTERS)[number];

// Each award counts one thing, fixed here. The admin only chooses the threshold and whether the award exists.
export const AWARDS = [
  { key: "community_builder", label: "The Community Builder", unit: "posts and comments", pick: (s: Stats) => s.posts + s.comments },
  { key: "photographer", label: "The Photographer", unit: "Loops posted", pick: (s: Stats) => s.loops },
  { key: "volunteer", label: "The Volunteer", unit: "volunteer hours", pick: (s: Stats) => s.volunteerHours },
  { key: "event_enthusiast", label: "The Event Enthusiast", unit: "events joined", pick: (s: Stats) => s.events },
  { key: "academic_achiever", label: "The Academic Achiever", unit: "tutoring, answers and library contributions", pick: (s: Stats) => s.academic + s.resources },
  { key: "challenge_champion", label: "The Challenge Champion", unit: "challenges completed", pick: (s: Stats) => s.challenges },
] as const;
export type AwardKey = (typeof AWARDS)[number]["key"];

export type Edition = {
  id: string;
  school_year: number;
  starts_on: string;
  ends_on: string;
  status: "draft" | "published";
  chapters: Record<ChapterKey, boolean>;
  awards: Record<AwardKey, { on: boolean; min: number }>;
};

const asEdition = (r: Record<string, unknown>): Edition => r as unknown as Edition;
const COLS = "id, school_year, starts_on, ends_on, status, chapters, awards";

// What students see: the newest published edition of their school (the database hides drafts from them).
export async function getPublishedEdition(): Promise<Edition | null> {
  const db = untyped(await createClient());
  const { data } = await db.from("wrapped_editions").select(COLS).eq("status", "published").order("school_year", { ascending: false }).limit(1);
  return data?.[0] ? asEdition(data[0]) : null;
}

// Admins only (the database refuses drafts to everyone else).
export async function getEditionById(id: string): Promise<Edition | null> {
  const db = untyped(await createClient());
  const { data } = await db.from("wrapped_editions").select(COLS).eq("id", id).maybeSingle();
  return data ? asEdition(data) : null;
}

export async function listEditions(): Promise<Edition[]> {
  const db = untyped(await createClient());
  const { data } = await db.from("wrapped_editions").select(COLS).order("school_year", { ascending: false }).limit(20);
  return (data ?? []).map(asEdition);
}

export type Stats = {
  daysActive: number; loginStreak: number; posts: number; comments: number; reactionsGiven: number; pollVotes: number; resources: number;
  points: number; events: number; clubs: number; challenges: number; achievements: number; badges: number;
  volunteerEntries: number; volunteerHours: number; academic: number; articlesWritten: number; articlesRead: number;
  loops: number; onTime: number; bestLoopStreak: number; activity: number;
};
export type Memory = { thumb: string; day: string; reactions: number };
export type WrappedData = {
  edition: Edition;
  sample: boolean;
  stats: Stats;
  memories: Memory[];
  house: { name: string; rank: number; of: number } | null;
  awards: { key: AwardKey; label: string; value: number; min: number; unit: string }[];
  unlocked: boolean;
};

export function period(e: Edition, now = new Date()) {
  const today = now.toISOString().slice(0, 10);
  return { from: e.starts_on, to: e.ends_on < today ? e.ends_on : today };
}

export function earnedAwards(s: Stats, cfg: Edition["awards"]) {
  return AWARDS.flatMap((a) => {
    const c = cfg[a.key];
    const value = Math.round(a.pick(s) * 10) / 10;
    return c?.on && value >= c.min ? [{ key: a.key, label: a.label, value, min: c.min, unit: a.unit }] : [];
  });
}

const n = (v: unknown) => Number(v ?? 0) || 0;

// Everything is read as the signed-in student; the database only ever returns their own numbers.
export async function getWrapped(edition: Edition, userId: string): Promise<WrappedData> {
  const supabase = await createClient();
  const db = untyped(supabase);
  const settings = await getSchoolSettings();
  const p = period(edition);
  const [stats, posts, prompts, mem, mine, board] = await Promise.all([
    db.rpc<Record<string, unknown>>("wrapped_my_stats", { p_from: p.from, p_to: p.to }),
    settings.looped_enabled ? db.from("looped_posts").select("day, timing, status").eq("user_id", userId).gte("day", p.from).lte("day", p.to).limit(400) : Promise.resolve({ data: [] }),
    settings.looped_enabled ? db.from("looped_prompts").select("prompt_date").gte("prompt_date", p.from).lte("prompt_date", p.to).order("prompt_date", { ascending: true }).limit(400) : Promise.resolve({ data: [] }),
    settings.looped_enabled ? db.rpc<{ thumb_path: string; day: string; reactions: number }[]>("wrapped_my_memories", { p_from: p.from, p_to: p.to }) : Promise.resolve({ data: [] }),
    settings.houses_enabled ? supabase.rpc("my_house") : Promise.resolve({ data: null }),
    settings.houses_enabled ? supabase.rpc("house_leaderboard", { p_period: "all" }) : Promise.resolve({ data: [] }),
  ]);
  const r = stats.data ?? {};
  const loopRows = ((posts.data ?? []) as { day: string; timing: string; status: string }[]).filter((x) => x.status !== "removed");
  const posted = new Set(loopRows.map((x) => x.day));
  let best = 0, run = 0;
  for (const x of (prompts.data ?? []) as { prompt_date: string }[]) { run = posted.has(x.prompt_date) ? run + 1 : 0; best = Math.max(best, run); }
  const ranked = [...(board.data ?? [])].sort((a, b) => Number(b.points) - Number(a.points));
  const idx = ranked.findIndex((h) => h.house_id === (mine.data as unknown as string | null));
  const s: Stats = {
    daysActive: n(r.days_active), loginStreak: n(r.login_streak), posts: n(r.posts), comments: n(r.comments), reactionsGiven: n(r.reactions_given),
    pollVotes: n(r.poll_votes), resources: n(r.resources), points: n(r.points), events: n(r.events), clubs: n(r.clubs), challenges: n(r.challenges),
    achievements: n(r.achievements), badges: n(r.badges), volunteerEntries: n(r.volunteer_entries),
    volunteerHours: Math.round(n(r.volunteer_hours) * 10) / 10, academic: n(r.academic), articlesWritten: n(r.articles_written),
    articlesRead: n(r.articles_read), loops: loopRows.length, onTime: loopRows.filter((x) => x.timing === "on_time").length, bestLoopStreak: best,
    activity: n(r.activity),
  };
  return {
    edition, sample: false, stats: s,
    memories: ((mem.data ?? []) as { thumb_path: string; day: string; reactions: number }[]).map((m) => ({ thumb: m.thumb_path, day: m.day, reactions: Number(m.reactions) })),
    house: idx >= 0 ? { name: String(ranked[idx].name), rank: idx + 1, of: ranked.length } : null,
    awards: earnedAwards(s, edition.awards),
    unlocked: s.activity >= 3,
  };
}

// Clearly labelled sample numbers so an admin can judge the design before there is real data. Admin preview only.
export function sampleWrapped(edition: Edition): WrappedData {
  const stats: Stats = {
    daysActive: 128, loginStreak: 21, posts: 46, comments: 320, reactionsGiven: 1840, pollVotes: 12, resources: 3, points: 1250, events: 6, clubs: 3,
    challenges: 8, achievements: 5, badges: 5, volunteerEntries: 4, volunteerHours: 12, academic: 2, articlesWritten: 1, articlesRead: 14,
    loops: 52, onTime: 44, bestLoopStreak: 11, activity: 900,
  };
  return { edition, sample: true, stats, memories: [], house: { name: "Sample", rank: 2, of: 4 }, awards: earnedAwards(stats, edition.awards), unlocked: true };
}

export type GroupStats = {
  hidden?: boolean; students: number; activeStudents: number; events: number; clubs: number; posts: number; comments: number;
  challenges: number; volunteerHours: number; points: number; loops: number; articles: number; yearbookPages: number;
};

// Totals for a whole grade (or the whole school when grade is null). The database hides it when fewer than 5 students took part.
export async function getGroupWrapped(edition: Edition, grade: number | null): Promise<GroupStats> {
  const p = period(edition);
  const { data } = await untyped(await createClient()).rpc<Record<string, unknown>>("wrapped_group_stats", { p_from: p.from, p_to: p.to, p_grade: grade });
  const r = data ?? {};
  return {
    hidden: r.hidden === true || !r.students, students: n(r.students), activeStudents: n(r.active_students), events: n(r.events), clubs: n(r.clubs),
    posts: n(r.posts), comments: n(r.comments), challenges: n(r.challenges), volunteerHours: Math.round(n(r.volunteer_hours) * 10) / 10,
    points: n(r.points), loops: n(r.loops), articles: n(r.articles), yearbookPages: n(r.yearbook_pages),
  };
}
