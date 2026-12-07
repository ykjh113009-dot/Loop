import { Suspense } from "react";
import { requireMe } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { getT } from "@/lib/i18n-server";
import { loopedDb } from "@/lib/looped";
import { deletePrompt, savePrompt } from "@/app/actions/looped";
import { ActionForm } from "@/components/action-form";
import { Empty } from "@/components/empty";
import { PageHeader } from "@/components/page-header";
import { PageSkeleton } from "@/components/skeleton";
import { SubmitButton } from "@/components/submit-button";

export const metadata = { title: "Looped prompts" };

type Prompt = { id: string; prompt_date: string; prompt: string; challenge_id: string | null };

async function Schedule() {
  const me = await requireMe();
  const { t } = await getT();
  const supabase = await createClient();
  const { data: council } = await supabase.rpc("is_council_member");
  const canEdit = me.isAdmin || !!council;
  const today = new Date().toISOString().slice(0, 10);
  const [{ data: prompts }, { data: challenges }] = await Promise.all([
    loopedDb(supabase).from("looped_prompts").select("id, prompt_date, prompt, challenge_id").gte("prompt_date", today).order("prompt_date", { ascending: true }).limit(90),
    supabase.from("challenges").select("id, title").eq("status", "approved").gt("ends_at", new Date().toISOString()).order("ends_at").limit(50),
  ]);
  const list = (prompts ?? []) as unknown as Prompt[];

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <p className="text-sm text-black/60">{t("One prompt per day. Days without a prompt have no Looped. A prompt cannot be changed once someone has posted to it.")}</p>
      {canEdit && (
        <section className="card p-4">
          <ActionForm action={savePrompt} className="space-y-3">
            <label className="block"><span className="label">{t("Date")}</span><input type="date" name="date" min={today} required className="input" /></label>
            <label className="block"><span className="label">{t("Prompt")}</span><input name="prompt" required minLength={3} maxLength={140} className="input" placeholder={t("Show us your view right now")} /></label>
            <label className="block">
              <span className="label">{t("Linked challenge (optional)")}</span>
              <select name="challengeId" className="input" defaultValue="">
                <option value="">{t("None")}</option>
                {(challenges ?? []).map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}
              </select>
            </label>
            <SubmitButton className="btn-primary w-full">{t("Schedule prompt")}</SubmitButton>
          </ActionForm>
        </section>
      )}
      {list.length === 0 ? (
        <Empty emoji="📷" title={t("No prompts scheduled.")} />
      ) : (
        <ul className="space-y-2">
          {list.map((p) => (
            <li key={p.id} className="card flex items-center gap-3 p-3">
              <div className="min-w-0 flex-1">
                <p className="text-xs font-semibold text-brand-700">{p.prompt_date}</p>
                <p className="truncate font-medium">{p.prompt}</p>
              </div>
              {canEdit && (
                <form action={deletePrompt}>
                  <input type="hidden" name="id" value={p.id} />
                  <SubmitButton className="btn-ghost px-2 py-1 text-xs text-red-700" pendingText="…">{t("Delete")}</SubmitButton>
                </form>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export default function SchedulePage() {
  return (
    <>
      <PageHeader title="Looped prompts" back="/looped" />
      <Suspense fallback={<PageSkeleton />}>
        <Schedule />
      </Suspense>
    </>
  );
}
