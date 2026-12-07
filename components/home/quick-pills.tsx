import Link from "next/link";
import { Trophy, BookOpen, CalendarDays, Gift, Megaphone, Camera } from "lucide-react";
import { getT } from "@/lib/i18n-server";
import { getNavFlags } from "@/lib/school-settings";

const PILLS = [
  { href: "/challenges", label: "Join a Challenge", Icon: Trophy },
  { href: "/academic-resources", label: "Library", Icon: BookOpen },
  { href: "/events", label: "Events", Icon: CalendarDays },
  { href: "/announcements", label: "Announcements", Icon: Megaphone },
  { href: "/shop?view=top10", label: "Top 10 Prizes", Icon: Gift },
];

export async function QuickPills() {
  const { t } = await getT();
  const flags = await getNavFlags();
  const pills = flags.looped ? [{ href: "/looped", label: "Looped", Icon: Camera }, ...PILLS.slice(0, 4)] : PILLS;
  return (
    <nav aria-label="Quick actions" className="-mx-1 flex gap-2.5 overflow-x-auto px-1 pb-1 [scrollbar-width:none] lg:grid lg:grid-cols-5" data-quick-actions>
      {pills.map(({ href, label, Icon }) => (
        <Link key={href} href={href} className="flex min-h-12 shrink-0 items-center justify-center gap-2 rounded-2xl border border-brand-700/10 bg-white/80 px-3.5 text-sm font-medium whitespace-nowrap text-ink hover:bg-white lg:shrink">
          <Icon className="size-5 shrink-0 text-brand-700" strokeWidth={1.8} aria-hidden="true" />{t(label)}
        </Link>
      ))}
    </nav>
  );
}
