import "server-only";
import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import { BUILT, DEFAULT_FLAGS, type NavFlags } from "@/lib/nav-flags";

export type SchoolSettings = {
  houses_enabled: boolean;
  timezone: string;
  looped_window_start: string;
  looped_window_end: string;
  looped_enabled: boolean;
  newspaper_enabled: boolean;
  wrapped_enabled: boolean;
  yearbook_enabled: boolean;
};

export const DEFAULT_SETTINGS: SchoolSettings = {
  houses_enabled: true,
  timezone: "Asia/Hebron",
  looped_window_start: "15:00:00",
  looped_window_end: "21:00:00",
  looped_enabled: false,
  newspaper_enabled: false,
  wrapped_enabled: false,
  yearbook_enabled: false,
};

// The table is new, so the generated database types do not list it yet; this is the one place that says so.
type Result<T> = Promise<{ data: T | null; error: { message?: string; code?: string } | null }>;
export const settingsTable = (supabase: Awaited<ReturnType<typeof createClient>>) =>
  (supabase as unknown as {
    from: (t: "school_settings") => {
      select: (c: string) => { maybeSingle: () => Result<SchoolSettings> };
      update: (v: Partial<SchoolSettings>) => { eq: (c: string, v: string) => Result<null> };
    };
  }).from("school_settings");

// The signed-in person's school settings, once per request. If the settings table is not there yet (or the
// row is missing) the app behaves exactly as it did before: houses on, every new feature off.
export const getSchoolSettings = cache(async (): Promise<SchoolSettings> => {
  const supabase = await createClient();
  const { data, error } = await settingsTable(supabase)
    .select("houses_enabled, timezone, looped_window_start, looped_window_end, looped_enabled, newspaper_enabled, wrapped_enabled, yearbook_enabled")
    .maybeSingle();
  return error || !data ? DEFAULT_SETTINGS : data;
});

export const flagsFrom = (s: SchoolSettings): NavFlags => ({
  houses: s.houses_enabled,
  looped: BUILT.looped && s.looped_enabled,
  newspaper: BUILT.newspaper && s.newspaper_enabled,
  wrapped: BUILT.wrapped && s.wrapped_enabled,
  yearbook: BUILT.yearbook && s.yearbook_enabled,
});

export const getNavFlags = cache(async (): Promise<NavFlags> => {
  try {
    return flagsFrom(await getSchoolSettings());
  } catch {
    return DEFAULT_FLAGS;
  }
});
