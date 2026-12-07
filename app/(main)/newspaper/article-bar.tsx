"use client";

import { useEffect, useOptimistic, useTransition } from "react";
import { Flame, Heart, Laugh, PartyPopper, Sparkles } from "lucide-react";
import { markRead, reactToArticle } from "@/app/actions/newspaper";
import { REACTIONS, type ReactionId } from "@/lib/looped";
import { makeT, type Locale } from "@/lib/i18n";

const ICONS = { heart: Heart, laugh: Laugh, fire: Flame, clap: PartyPopper, wow: Sparkles } as const;

// Counts one read when the article is opened, and shows the five reactions with their totals.
export function ArticleBar({ id, mine, counts, locale }: { id: string; mine: ReactionId | null; counts: Partial<Record<ReactionId, number>>; locale: Locale }) {
  const t = makeT(locale);
  const [, start] = useTransition();
  const [state, setState] = useOptimistic({ mine, counts }, (cur, next: ReactionId) => {
    const c = { ...cur.counts };
    if (cur.mine) c[cur.mine] = Math.max(0, (c[cur.mine] ?? 1) - 1);
    if (cur.mine === next) return { mine: null, counts: c };
    c[next] = (c[next] ?? 0) + 1;
    return { mine: next, counts: c };
  });
  useEffect(() => { void markRead(id); }, [id]);
  return (
    <div className="flex flex-wrap gap-2" role="group" aria-label={t("Reactions")}>
      {REACTIONS.map((r) => {
        const Ic = ICONS[r.id];
        const on = state.mine === r.id;
        return (
          <button key={r.id} type="button" aria-pressed={on} aria-label={t(r.label)}
            onClick={() => start(async () => { setState(r.id); await reactToArticle(id, r.id); })}
            className={`flex items-center gap-1.5 rounded-full px-3 py-2 text-sm ${on ? "bg-brand-700 text-white" : "bg-sage-soft/60 text-brand-800 hover:bg-sage-soft"}`}>
            <Ic className="size-4" strokeWidth={1.75} aria-hidden="true" />{state.counts[r.id] ?? 0}
          </button>
        );
      })}
    </div>
  );
}
