import "server-only";
import { createClient } from "@/lib/supabase/server";
import { untyped } from "@/lib/untyped";
import { getSchoolSettings } from "@/lib/school-settings";

export type Period = { kind: "month" | "year"; from: string; to: string; label: string; month?: string };

// "month" is a calendar month (YYYY-MM). "year" is the school year so far (September to today).
export function resolvePeriod(kind: string | undefined, month: string | undefined, now = new Date()): Period {
  const iso = (d: Date) => d.toISOString().slice(0, 10);
  if (kind === "year") {
    const y = now.getUTCMonth() >= 8 ? now.getUTCFullYear() : now.getUTCFullYear() - 1;
    return { kind: "year", from: `${y}-09-01`, to: iso(now), label: `${y}/${y + 1}` };
  }
  const m = month && /^\d{4}-(0[1-9]|1[0-2])$/.test(month) ? month : iso(now).slice(0, 7);
  const [yy, mm] = m.split("-").map(Number);
  const last = new Date(Date.UTC(yy, mm, 0));
  return { kind: "month", from: `${m}-01`, to: iso(last), label: m, month: m };
}

export type WrappedData = {
  period: Period;
  points: number;
  events: number;
  challenges: number;
  clubs: number;
  articlesWritten: number;
  articlesRead: number;
  volunteerHours: number;
  loops: number;
  onTime: number;
  bestStreak: number;
  topLoop: { thumb: string; day: string; reactions: number } | null;
  house: { name: string; rank: number; of: number } | null;
  activity: number;
  unlocked: boolean;
};

// Everything here is read as the signed-in student, so the database only ever returns their own rows.
export async function getWrapped(period: Period, userId: string): Promise<WrappedData> {
  const supabase = await createClient();
  const db = untyped(supabase);
  const settings = await getSchoolSettings();
  const fromTs = `${period.from}T00:00:00Z`;
  const toTs = `${period.to}T23:59:59Z`;
  const [ev, posts, prompts, top, vol, mine, board] = await Promise.all([
    db.from("activity_events").select("type, points").gte("created_at", fromTs).lte("created_at", toTs).limit(5000),
    settings.looped_enabled ? db.from("looped_posts").select("day, timing, status").eq("user_id", userId).gte("day", period.from).lte("day", period.to).limit(400) : Promise.resolve({ data: [] }),
    settings.looped_enabled ? db.from("looped_prompts").select("prompt_date").gte("prompt_date", period.from).lte("prompt_date", period.to).order("prompt_date", { ascending: true }).limit(400) : Promise.resolve({ data: [] }),
    settings.looped_enabled ? db.rpc<{ thumb_path: string; day: string; reactions: number }[]>("looped_my_top", { p_from: period.from, p_to: period.to }) : Promise.resolve({ data: [] }),
    supabase.rpc("volunteer_history", { p_profile: userId }),
    settings.houses_enabled ? supabase.rpc("my_house") : Promise.resolve({ data: null }),
    settings.houses_enabled ? supabase.rpc("house_leaderboard", { p_period: "all" }) : Promise.resolve({ data: [] }),
  ]);
  const count = (t: string) => (ev.data ?? []).filter((e) => e.type === t).length;
  const points = (ev.data ?? []).reduce((a, e) => a + Number(e.points ?? 0), 0);
  const loopRows = ((posts.data ?? []) as { day: string; timing: string; status: string }[]).filter((p) => p.status !== "removed");
  const posted = new Set(loopRows.map((p) => p.day));
  let best = 0, run = 0;
  for (const p of (prompts.data ?? []) as { prompt_date: string }[]) { run = posted.has(p.prompt_date) ? run + 1 : 0; best = Math.max(best, run); }
  const hours = (vol.data ?? []).filter((v) => v.activity_date >= period.from && v.activity_date <= period.to).reduce((a, v) => a + Number(v.hours), 0);
  const ranked = [...(board.data ?? [])].sort((a, b) => Number(b.points) - Number(a.points));
  const idx = ranked.findIndex((h) => h.house_id === (mine.data as unknown as string | null));
  const topRow = (top.data ?? [])[0];
  const data: WrappedData = {
    period, points,
    events: count("rsvp"), challenges: count("challenge"), clubs: count("club_join"),
    articlesWritten: count("article_published"), articlesRead: count("article_read"),
    volunteerHours: Math.round(hours * 10) / 10,
    loops: loopRows.length, onTime: loopRows.filter((p) => p.timing === "on_time").length, bestStreak: best,
    topLoop: topRow && topRow.reactions > 0 ? { thumb: topRow.thumb_path, day: topRow.day, reactions: Number(topRow.reactions) } : null,
    house: idx >= 0 ? { name: String(ranked[idx].name), rank: idx + 1, of: ranked.length } : null,
    activity: (ev.data ?? []).length,
    unlocked: false,
  };
  data.unlocked = data.activity >= 3;
  return data;
}
