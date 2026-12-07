"use client";

import { useOptimistic, useTransition } from "react";
import { Flame, Heart, Laugh, PartyPopper, Sparkles } from "lucide-react";
import { reactToLoop } from "@/app/actions/looped";
import { Avatar } from "@/components/avatar";
import { ReportButton } from "@/components/report-button";
import { REACTIONS, type LoopedFeedRow, type ReactionId } from "@/lib/looped";
import { makeT, type Locale } from "@/lib/i18n";

const ICONS = { heart: Heart, laugh: Laugh, fire: Flame, clap: PartyPopper, wow: Sparkles } as const;

export function FeedCard({ row, url, locale }: { row: LoopedFeedRow; url: string | undefined; locale: Locale }) {
  const t = makeT(locale);
  const [, start] = useTransition();
  const [mine, setMine] = useOptimistic<ReactionId | null, ReactionId>(row.my_reaction, (cur, next) => (cur === next ? null : next));

  return (
    <article className="card overflow-hidden">
      <div className="flex items-center gap-2 p-3">
        <Avatar avatar={row.avatar} size="sm" />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold">{row.full_name}</p>
          <p className="truncate text-xs text-black/50">
            {[row.grade ? `${t("Grade")} ${row.grade}` : null, row.house_name].filter(Boolean).join(" · ")}
          </p>
        </div>
        {row.timing === "late" && <span className="chip text-xs">{t("Late")}</span>}
        {!row.mine && <ReportButton targetType="looped_post" targetId={row.id} compact />}
      </div>
      {url ? (
        // eslint-disable-next-line @next/next/no-img-element -- private signed URL, already compressed
        <img src={url} alt={row.caption || t("A Loop photo")} loading="lazy" className="aspect-[4/5] w-full object-cover" />
      ) : (
        <div className="aspect-[4/5] w-full bg-sage-soft/60" />
      )}
      {row.caption && <p className="px-3 pt-2 text-sm">{row.caption}</p>}
      <div className="flex gap-1 p-2" role="group" aria-label={t("Reactions")}>
        {REACTIONS.map((r) => {
          const Ic = ICONS[r.id];
          const on = mine === r.id;
          return (
            <button
              key={r.id}
              type="button"
              aria-pressed={on}
              aria-label={t(r.label)}
              onClick={() => start(async () => { setMine(r.id); await reactToLoop(row.id, r.id); })}
              className={`flex size-10 items-center justify-center rounded-full ${on ? "bg-brand-700 text-white" : "text-brand-800 hover:bg-sage-soft"}`}
            >
              <Ic className="size-5" strokeWidth={1.75} aria-hidden="true" />
            </button>
          );
        })}
      </div>
    </article>
  );
}
