import type { NavIconName } from "@/components/nav-icon";
import type { Badges } from "@/lib/badges";
import { DEFAULT_FLAGS, type NavFlags } from "@/lib/nav-flags";

export type NavItem = {
  href: string;
  label: string;
  icon: NavIconName;
  /** Other paths that belong to this page, so it stays highlighted. */
  also?: string[];
  badge?: keyof Badges;
  /** A page that explains what is coming; the feature itself is not built yet. */
  soon?: boolean;
};
export type NavCategory = { key: string; href: string; label: string; icon: NavIconName; children: NavItem[] };

// The five main categories, with every feature in its place. School Life depends on what the school has switched on:
// each new feature (Looped, Newspaper, Wrapped, Yearbook) appears only when it is built and enabled, and until then the
// older page it replaces stays in the menu, so nothing disappears early.
export function navCategories(flags: NavFlags = DEFAULT_FLAGS): NavCategory[] {
  const schoolLife: NavItem[] = [
    { href: "/events", label: "Events", icon: "calendar" },
    flags.looped
      ? { href: "/looped", label: "Looped", icon: "camera" }
      : { href: "/challenges", label: "Activities & Challenges", icon: "trophy", also: ["/competitions"] },
    ...(flags.houses ? [{ href: "/houses", label: "Houses", icon: "houses" } as NavItem] : []),
    { href: "/leaderboard", label: "Leaderboards", icon: "medal" },
    { href: "/council", label: "Student Council", icon: "council", also: ["/suggestions", "/leadership", "/announcements"] },
    { href: "/volunteering", label: "Volunteering", icon: "heart" },
    ...(flags.newspaper ? [{ href: "/newspaper", label: "Newspaper", icon: "magazine" } as NavItem] : []),
    ...(flags.yearbook ? [{ href: "/yearbook", label: "Yearbook", icon: "yearbook" } as NavItem] : []),
    flags.wrapped
      ? { href: "/wrapped", label: "Wrapped", icon: "sparkles" }
      : { href: "/passport", label: "Loop Passport", icon: "passport" },
  ];
  // Looped replaces Activities & Challenges, but Challenges stays reachable from inside Looped.
  if (flags.looped) schoolLife[1].also = ["/challenges", "/competitions"];
  return [
    {
      key: "home", href: "/home", label: "Home", icon: "home",
      children: [{ href: "/home", label: "Dashboard", icon: "home", also: ["/post"] }],
    },
    {
      key: "community", href: "/clubs", label: "Community", icon: "users",
      children: [
        { href: "/clubs", label: "Clubs", icon: "clubs" },
        { href: "/groups", label: "Groups", icon: "groups" },
        { href: "/messages", label: "Chats", icon: "chat", badge: "messages" },
        { href: "/polls", label: "Polls", icon: "polls" },
        { href: "/saved", label: "Saved", icon: "saved" },
      ],
    },
    { key: "school-life", href: "/school-life", label: "School Life", icon: "calendar", children: schoolLife },
    {
      key: "learning-hub", href: "/learning-hub", label: "Learning Hub", icon: "book",
      children: [
        { href: "/academic-resources", label: "Academic Library", icon: "library" },
        { href: "/tutors", label: "Tutors Directory", icon: "tutors" },
      ],
    },
    {
      key: "rewards", href: "/shop", label: "Rewards", icon: "gift",
      children: [
        { href: "/shop", label: "Reward Shop", icon: "gift", soon: true },
        { href: "/shop?view=top10", label: "Top 10 Prizes", icon: "crown" },
      ],
    },
  ];
}

// The support link sits with the profile controls, not in the five categories.
export const counselorLink = (user: { isStudent: boolean; isCounselor: boolean } | null) =>
  user?.isCounselor ? { href: "/counselor", label: "Counselor inbox" } : user?.isStudent ? { href: "/counselor", label: "Talk to the counselor" } : null;

// Is this page (and, for a category, any of its pages) the one being viewed?
export function pageActive(pathname: string, search: string, item: NavItem) {
  const [path, query] = item.href.split("?");
  if (query) return pathname === path && search.includes(query);
  // Reward Shop is active on /shop unless the Top 10 view is open.
  if (path === "/shop") return pathname === "/shop" && !search.includes("view=top10");
  return [path, ...(item.also ?? [])].some((h) => pathname === h || pathname.startsWith(h + "/"));
}
export function categoryActive(pathname: string, search: string, cat: NavCategory) {
  return pathname === cat.href || cat.children.some((c) => pageActive(pathname, search, c));
}

// The label used in tabs and breadcrumbs.
const EVERYTHING_ON: NavFlags = { houses: true, looped: true, newspaper: true, wrapped: true, yearbook: true };
export const ROUTES: Record<string, { category: string; label: string }> = Object.fromEntries(
  [...navCategories(DEFAULT_FLAGS), ...navCategories(EVERYTHING_ON)].flatMap((c) => c.children.map((i) => [i.href.split("?")[0], { category: c.key, label: i.label }])),
);
