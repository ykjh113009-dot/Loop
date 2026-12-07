import { Suspense } from "react";
import Link from "next/link";
import { requireMe } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { getT } from "@/lib/i18n-server";
import { signLooped } from "@/lib/images";
import { loopedDb, type LoopedFeedRow, type LoopedState } from "@/lib/looped";
import { deleteMyLoop, keepLoop } from "@/app/actions/looped";
import { Empty } from "@/components/empty";
import { PageHeader } from "@/components/page-header";
import { PageSkeleton } from "@/components/skeleton";
import { SubmitButton } from "@/components/submit-button";
import { LoopPostForm } from "./post-form";
import { FeedCard } from "./feed-card";

export const metadata = { title: "Looped" };

type Mine = { id: string; day: string; caption: string; thumb_path: string; status: string; timing: string; preserved: boolean; image_deleted_at: string | null };

async function Looped({ searchParams }: { searchParams: PageProps<"/looped">["searchParams"] }) {
  const me = await requireMe();
  const { t, locale } = await getT();
  const { tab: rawTab } = await searchParams;
  const supabase = await createClient();
  const db = loopedDb(supabase);
  const { data: state } = await db.rpc<LoopedState>("looped_state");

  if (!state?.enabled) return <Empty emoji="📷" title={t("Looped is not open at your school yet.")} />;

  const tab = rawTab === "house" && state.houses ? "house" : rawTab === "grade" ? "grade" : rawTab === "mine" ? "mine" : "all";
  const tabs = [["all", t("All")], ...(state.houses ? [["house", t("My house")]] : []), ["grade", t("My grade")], ["mine", t("My Loops")]] as const;

  let feed: LoopedFeedRow[] = [];
  let history: Mine[] = [];
  if (tab === "mine") {
    const { data } = await db.from("looped_posts").select("id, day, caption, thumb_path, status, timing, preserved, image_deleted_at").eq("user_id", me.id).order("day", { ascending: false }).limit(60);
    history = (data ?? []) as unknown as Mine[];
  } else if (state.posted) {
    const { data } = await db.rpc<LoopedFeedRow[]>("looped_feed", { p_scope: tab, p_limit: 30 });
    feed = data ?? [];
  }
  const urls = await signLooped(supabase, tab === "mine" ? history.map((h) => h.thumb_path) : feed.map((f) => f.image_path));

  return (
    <div className="mx-auto max-w-md space-y-4">
      {state.streak ? <p className="chip">{t("{n}-day streak", { n: state.streak })}</p> : null}

      {tab !== "mine" && !state.has_prompt && <Empty emoji="📷" title={t("No Looped today")}>{t("Come back on the next Looped day.")}</Empty>}
      {tab !== "mine" && state.has_prompt && !state.open && !state.posted && (
        <Empty emoji="⏳" title={t("Looped opens at a surprise time today")}>
          {t("You will get a notification. Then you can post until midnight, and the sooner the better.")}
        </Empty>
      )}
      {tab !== "mine" && state.has_prompt && state.open && !state.posted && me.isStudent && (
        <>
          <LoopPostForm schoolId={me.school_id} userId={me.id} prompt={state.prompt ?? ""} locale={locale} />
          <p className="text-center text-sm text-black/55">{t("Post your Loop to see everyone else's.")}</p>
        </>
      )}
      {state.posted && state.my_post?.status === "held" && tab !== "mine" && (
        <p className="card p-3 text-sm text-black/65">{t("Your Loop is waiting for a moderator. Your first few posts are checked before others can see them.")}</p>
      )}

      <div className="flex gap-1 overflow-x-auto rounded-xl bg-black/5 p-1" role="tablist">
        {tabs.map(([id, label]) => (
          <Link key={id} role="tab" aria-selected={tab === id} href={id === "all" ? "/looped" : `/looped?tab=${id}`} className={`flex-1 rounded-lg px-3 py-1.5 text-center text-sm font-medium whitespace-nowrap ${tab === id ? "bg-brand-700 text-white shadow-sm" : "text-black/55 hover:bg-sage-soft/60"}`}>{label}</Link>
        ))}
      </div>

      {tab === "mine" ? (
        history.length === 0 ? (
          <Empty emoji="📷" title={t("Your Loops will appear here.")} />
        ) : (
          <div className="grid grid-cols-2 gap-3">
            {history.map((h) => (
              <div key={h.id} className="card overflow-hidden">
                {urls.get(h.thumb_path) && h.status !== "removed" ? (
                  // eslint-disable-next-line @next/next/no-img-element -- private signed URL
                  <img src={urls.get(h.thumb_path)} alt={h.caption || h.day} className="aspect-[4/5] w-full object-cover" loading="lazy" />
                ) : (
                  <div className="flex aspect-[4/5] items-center justify-center bg-sage-soft/60 text-xs text-black/45">{h.status === "removed" ? t("Removed") : t("Photo cleaned up")}</div>
                )}
                <div className="space-y-1 p-2 text-xs">
                  <p className="font-semibold">{h.day}{h.status === "held" ? ` · ${t("Waiting")}` : ""}</p>
                  {h.status !== "removed" && (
                    <div className="flex gap-1">
                      {!h.image_deleted_at && (
                        <form action={keepLoop}>
                          <input type="hidden" name="postId" value={h.id} />
                          <input type="hidden" name="keep" value={h.preserved ? "0" : "1"} />
                          <SubmitButton className="btn-secondary px-2 py-1 text-xs" pendingText="…">{h.preserved ? t("Kept ✓") : t("Keep this photo")}</SubmitButton>
                        </form>
                      )}
                      <form action={deleteMyLoop}>
                        <input type="hidden" name="postId" value={h.id} />
                        <SubmitButton className="btn-ghost px-2 py-1 text-xs text-red-700" pendingText="…">{t("Delete")}</SubmitButton>
                      </form>
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        )
      ) : state.posted ? (
        feed.length === 0 ? (
          <Empty emoji="📷" title={t("No Loops here yet.")}>{t("Check back soon.")}</Empty>
        ) : (
          <div className="space-y-4">{feed.map((row) => <FeedCard key={row.id} row={row} url={urls.get(row.image_path)} locale={locale} />)}</div>
        )
      ) : null}
      {tab === "mine" && <p className="text-xs text-black/50">{t("Photos are removed after about 30 days unless you keep them. Kept photos stay for your Wrapped and Yearbook.")}</p>}
    </div>
  );
}

export default function LoopedPage(props: PageProps<"/looped">) {
  return (
    <>
      <PageHeader title="Looped" back="/school-life" />
      <Suspense fallback={<PageSkeleton />}>
        <Looped searchParams={props.searchParams} />
      </Suspense>
    </>
  );
}
