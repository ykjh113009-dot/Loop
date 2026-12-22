"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";

export type Theme = "cream" | "sage" | "forest" | "sky";
export type Slide = {
  id: string;
  theme: Theme;
  eyebrow: string;
  // Words between *stars* are set in italics.
  title: string;
  stats?: { value: number; label: string; decimals?: number }[];
  images?: string[];
  list?: { title: string; sub: string }[];
  note?: string;
  kind?: "opening" | "final";
};
export type StoryLabels = { start: string; next: string; back: string; close: string; share: string; replay: string; of: string; sample: string };

const THEMES: Record<Theme, { bg: string; fg: string; soft: string }> = {
  cream: { bg: "#E9E4D9", fg: "#254B38", soft: "rgba(37,75,56,.12)" },
  sage: { bg: "#E8F0E7", fg: "#254B38", soft: "rgba(37,75,56,.12)" },
  forest: { bg: "#254B38", fg: "#E9E4D9", soft: "rgba(233,228,217,.14)" },
  sky: { bg: "#DFE9F1", fg: "#254B38", soft: "rgba(37,75,56,.12)" },
};

function Title({ text, size }: { text: string; size: string }) {
  const parts = text.split(/(\*[^*]+\*)/g).filter(Boolean);
  return (
    <h2 className={`${size} leading-[1.02] font-semibold tracking-tight whitespace-pre-line`} style={{ fontFamily: "var(--font-serif-stack)" }}>
      {parts.map((p, i) => (p.startsWith("*") ? <em key={i} className="font-medium">{p.slice(1, -1)}</em> : <span key={i}>{p}</span>))}
    </h2>
  );
}

// Counts up to the real number. With reduced motion (or the calm setting) it just shows the number.
function Count({ to, decimals = 0 }: { to: number; decimals?: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const fmt = (v: number) => v.toLocaleString("en", { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches || document.documentElement.classList.contains("a11y-calm");
    if (calm) { el.textContent = fmt(to); return; }
    let raf = 0;
    const t0 = performance.now();
    const tick = (now: number) => {
      const p = Math.min(1, (now - t0) / 900);
      el.textContent = fmt(to * (1 - Math.pow(1 - p, 3)));
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [to, decimals]);
  return <span ref={ref}>{to.toLocaleString("en", { minimumFractionDigits: decimals, maximumFractionDigits: decimals })}</span>;
}

const TILT = ["-rotate-3", "rotate-2", "rotate-3", "-rotate-2", "rotate-1", "-rotate-1"];

function Collage({ images, big }: { images: string[]; big?: boolean }) {
  const shown = images.slice(0, big ? 4 : 6);
  return (
    <div className={`grid ${shown.length === 1 ? "grid-cols-1 px-12" : "grid-cols-2"} gap-3`}>
      {shown.map((src, i) => (
        // eslint-disable-next-line @next/next/no-img-element -- private signed URL
        <img key={src} src={src} alt="" loading={i < 2 ? "eager" : "lazy"} className={`aspect-square w-full rounded-sm border-[6px] border-b-[18px] border-white object-cover shadow-md ${TILT[i % TILT.length]}`} />
      ))}
    </div>
  );
}

export function Story({ slides, labels, dir, exitHref, shareHref, sample, links = [] }: { slides: Slide[]; labels: StoryLabels; dir: "ltr" | "rtl"; exitHref: string; shareHref: string; sample: boolean; links?: { href: string; label: string }[] }) {
  const [i, setI] = useState(0);
  const touch = useRef<number | null>(null);
  const last = slides.length - 1;
  const go = useCallback((d: number) => setI((v) => Math.max(0, Math.min(last, v + d))), [last]);
  // Arrow keys follow the reading direction.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const fwd = dir === "rtl" ? "ArrowLeft" : "ArrowRight";
      const back = dir === "rtl" ? "ArrowRight" : "ArrowLeft";
      if (e.key === fwd || e.key === " ") go(1);
      else if (e.key === back) go(-1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [dir, go]);

  const s = slides[i];
  const th = THEMES[s.theme];
  const opening = s.kind === "opening";
  const final = s.kind === "final";

  return (
    <div
      className="fixed inset-0 z-[70] flex flex-col"
      dir={dir}
      style={{ background: th.bg, color: th.fg, transition: "background-color .4s" }}
      onTouchStart={(e) => { touch.current = e.touches[0].clientX; }}
      onTouchEnd={(e) => {
        if (touch.current == null) return;
        const dx = e.changedTouches[0].clientX - touch.current;
        touch.current = null;
        if (Math.abs(dx) > 50) go((dx < 0) === (dir === "ltr") ? 1 : -1);
      }}
    >
      <div className="mx-auto flex h-full w-full max-w-md flex-col px-6 pt-5 pb-6">
        <div className="flex gap-1.5" role="progressbar" aria-valuemin={1} aria-valuemax={slides.length} aria-valuenow={i + 1} aria-label={`${i + 1} ${labels.of} ${slides.length}`}>
          {slides.map((x, k) => (
            <span key={x.id} className="h-[3px] flex-1 rounded-full" style={{ background: k <= i ? th.fg : th.soft }} />
          ))}
        </div>
        <div className="mt-3 flex items-center justify-between text-sm">
          <span className="font-semibold tracking-wide">Loop<span style={{ opacity: 0.6 }}>.</span></span>
          <Link href={exitHref} className="rounded-full px-3 py-1 text-sm font-medium" style={{ background: th.soft }}>{labels.close}</Link>
        </div>
        {sample && <p className="mt-2 rounded-lg px-3 py-1.5 text-center text-xs font-semibold" style={{ background: th.soft }}>{labels.sample}</p>}

        <div key={s.id} className="wrapped-in relative flex min-h-0 flex-1 flex-col justify-center gap-5 overflow-y-auto py-4">
          <p className="text-[11px] font-semibold tracking-[.18em] uppercase" style={{ opacity: 0.75 }}>{s.eyebrow}</p>
          <Title text={s.title} size={opening ? "text-[2.9rem]" : "text-[2.3rem]"} />
          {s.note && <p className="max-w-[20rem] text-lg" style={{ opacity: 0.85 }}>{s.note}</p>}
          {s.stats && (
            <dl className={`grid gap-x-6 gap-y-5 ${s.stats.length === 1 ? "grid-cols-1" : "grid-cols-2"}`}>
              {s.stats.map((st) => (
                <div key={st.label} className="border-t pt-3" style={{ borderColor: th.soft }}>
                  <dd className="text-[2.6rem] leading-none font-semibold tabular-nums" style={{ fontFamily: "var(--font-serif-stack)" }}><Count to={st.value} decimals={st.decimals} /></dd>
                  <dt className="mt-1 text-sm" style={{ opacity: 0.8 }}>{st.label}</dt>
                </div>
              ))}
            </dl>
          )}
          {s.list && (
            <ul className="space-y-3">
              {s.list.map((l) => (
                <li key={l.title} className="rounded-2xl px-4 py-3" style={{ background: th.soft }}>
                  <p className="font-semibold">{l.title}</p>
                  <p className="text-sm" style={{ opacity: 0.8 }}>{l.sub}</p>
                </li>
              ))}
            </ul>
          )}
          {s.images && s.images.length > 0 && <Collage images={s.images} big={opening || final} />}
        </div>

        <div className="flex flex-col gap-2">
          {opening && <button type="button" onClick={() => go(1)} className="rounded-full px-6 py-4 text-lg font-semibold" style={{ background: th.fg, color: th.bg }}>{labels.start}</button>}
          {final && (
            <>
              {links.map((l) => (
                <Link key={l.href} href={l.href} className="rounded-full px-6 py-3 text-center font-semibold" style={{ background: th.soft }}>{l.label}</Link>
              ))}
              {shareHref !== "#" && <a href={shareHref} download="my-loop-wrapped.png" className="rounded-full px-6 py-4 text-center text-lg font-semibold" style={{ background: th.fg, color: th.bg }}>{labels.share}</a>}
              <button type="button" onClick={() => setI(0)} className="rounded-full px-6 py-3 font-semibold" style={{ background: th.soft }}>{labels.replay}</button>
            </>
          )}
          {!opening && !final && (
            <div className="flex gap-2">
              <button type="button" onClick={() => go(-1)} className="flex-1 rounded-full py-3 font-semibold" style={{ background: th.soft }}>{labels.back}</button>
              <button type="button" onClick={() => go(1)} className="flex-[2] rounded-full py-3 font-semibold" style={{ background: th.fg, color: th.bg }}>{labels.next}</button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
