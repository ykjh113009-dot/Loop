"use client";

import { makeT, type Locale } from "@/lib/i18n";

export type Card = { id: string; big: string; title: string; note?: string; img?: string | null };

// Full-screen cards you swipe sideways (or scroll down on a computer). Colours follow the Loop palette.
export function Story({ cards, locale }: { cards: Card[]; locale: Locale }) {
  const t = makeT(locale);
  return (
    <div className="flex snap-x snap-mandatory gap-3 overflow-x-auto pb-3 [scrollbar-width:none]" role="list" aria-label={t("Your Wrapped")}>
      {cards.map((c, i) => (
        <section key={c.id} role="listitem" className="relative flex h-[70dvh] min-h-[420px] w-[86%] max-w-md shrink-0 snap-center flex-col items-center justify-center gap-3 overflow-hidden rounded-3xl bg-brand-800 p-6 text-center text-cream shadow-lg" style={{ background: i % 2 ? "var(--color-brand-700, #2f5d46)" : "var(--color-brand-900, #1f3d2e)" }}>
          <p className="text-sm tracking-wide uppercase opacity-80">{c.title}</p>
          {c.img && (
            // eslint-disable-next-line @next/next/no-img-element -- private signed URL
            <img src={c.img} alt="" className="size-40 rounded-2xl object-cover" />
          )}
          <p className="font-heading text-6xl font-bold tabular-nums">{c.big}</p>
          {c.note && <p className="max-w-[18rem] text-sm opacity-90">{c.note}</p>}
          <span className="absolute bottom-4 text-xs opacity-60">{i + 1} / {cards.length}</span>
        </section>
      ))}
    </div>
  );
}
