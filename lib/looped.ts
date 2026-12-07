import type { NavIconName } from "@/components/nav-icon";

// The fixed set of reactions. Line icons, like the rest of Loop, instead of emoji.
export const REACTIONS = [
  { id: "heart", label: "Love it" },
  { id: "laugh", label: "Funny" },
  { id: "fire", label: "Fire" },
  { id: "clap", label: "Well done" },
  { id: "wow", label: "Wow" },
] as const;
export type ReactionId = (typeof REACTIONS)[number]["id"];

export type LoopedState = {
  enabled: boolean;
  day?: string;
  has_prompt?: boolean;
  prompt?: string | null;
  challenge_id?: string | null;
  notify_at?: string | null;
  open?: boolean;
  ends_at?: string;
  posted?: boolean;
  my_post?: { id: string; status: "visible" | "held" | "removed"; timing: "on_time" | "late"; caption: string; thumb_path: string; image_path: string } | null;
  streak?: number;
  window_start?: string;
  window_end?: string;
  houses?: boolean;
};

export type LoopedFeedRow = {
  id: string; user_id: string; full_name: string; avatar: string; grade: number | null; section: string | null; house_name: string | null;
  image_path: string; thumb_path: string; caption: string; timing: "on_time" | "late"; created_at: string;
  reactions: Partial<Record<ReactionId, number>>; my_reaction: ReactionId | null; mine: boolean;
};

export const LOOPED_ICON: NavIconName = "camera";

// The Looped tables and functions are new, so the generated database types do not list them yet; this is the one
// place that says so. Replace with the generated types after `supabase gen types` has run on the live database.
type Err = { message?: string; code?: string } | null;
export type LoopedDb = {
  rpc: <T = unknown>(fn: string, args?: Record<string, unknown>) => PromiseLike<{ data: T | null; error: Err }>;
  from: (table: "looped_prompts" | "looped_posts") => {
    select: (cols: string) => {
      order: (col: string, o?: { ascending: boolean }) => { limit: (n: number) => PromiseLike<{ data: Record<string, unknown>[] | null; error: Err }> };
      gte: (col: string, v: string) => { order: (col: string, o?: { ascending: boolean }) => { limit: (n: number) => PromiseLike<{ data: Record<string, unknown>[] | null; error: Err }> } };
      eq: (col: string, v: string) => { order: (col: string, o?: { ascending: boolean }) => { limit: (n: number) => PromiseLike<{ data: Record<string, unknown>[] | null; error: Err }> } };
    };
    insert: (v: Record<string, unknown>) => PromiseLike<{ error: Err }>;
    update: (v: Record<string, unknown>) => { eq: (c: string, v: string) => PromiseLike<{ error: Err }> };
    delete: () => { eq: (c: string, v: string) => PromiseLike<{ error: Err }> };
  };
};
export const loopedDb = (supabase: unknown) => supabase as LoopedDb;
