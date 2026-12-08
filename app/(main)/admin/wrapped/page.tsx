import { Suspense } from "react";
import Link from "next/link";
import { requireMe } from "@/lib/auth";
import { saveWrappedEdition, setWrappedPublished } from "@/app/actions/wrapped";
import { AWARDS, CHAPTERS, listEditions, type Edition } from "@/lib/wrapped";
import { ActionForm } from "@/components/action-form";
import { AdminNav } from "@/components/admin-nav";
import { PageHeader } from "@/components/page-header";
import { PageSkeleton } from "@/components/skeleton";
import { SubmitButton } from "@/components/submit-button";

export const metadata = { title: "Wrapped" };

const CHAPTER_LABEL: Record<(typeof CHAPTERS)[number], string> = {
  activity: "Your Loop activity", memories: "Your memories", community: "Your community", achievements: "Your achievements", year: "Your school year",
};

function schoolYearNow(d = new Date()) {
  return d.getUTCMonth() >= 8 ? d.getUTCFullYear() : d.getUTCFullYear() - 1;
}

function EditionForm({ e, year }: { e: Edition | null; year: number }) {
  return (
    <ActionForm action={saveWrappedEdition} className="mt-3 space-y-4">
      <div className="grid grid-cols-3 gap-2">
        <label className="block text-sm"><span className="label">School year</span><input name="school_year" type="number" defaultValue={e?.school_year ?? year} readOnly={!!e} className="input" required /></label>
        <label className="block text-sm"><span className="label">Starts</span><input name="starts_on" type="date" defaultValue={e?.starts_on ?? `${year}-09-01`} className="input" required /></label>
        <label className="block text-sm"><span className="label">Ends</span><input name="ends_on" type="date" defaultValue={e?.ends_on ?? `${year + 1}-06-30`} className="input" required /></label>
      </div>
      <fieldset className="space-y-2">
        <legend className="label">Chapters</legend>
        {CHAPTERS.map((c) => (
          <label key={c} className="flex items-center gap-3 text-sm">
            <input type="checkbox" name={`chapter_${c}`} defaultChecked={e ? e.chapters[c] !== false : true} className="size-5 accent-brand-700" />
            {CHAPTER_LABEL[c]}
          </label>
        ))}
        <p className="text-xs text-black/50">A chapter with nothing real to show for a student is skipped automatically.</p>
      </fieldset>
      <fieldset className="space-y-2">
        <legend className="label">Awards</legend>
        {AWARDS.map((a) => {
          const cfg = e?.awards?.[a.key];
          return (
            <div key={a.key} className="flex items-center gap-3 text-sm">
              <input type="checkbox" name={`award_${a.key}_on`} defaultChecked={cfg ? cfg.on : true} className="size-5 shrink-0 accent-brand-700" aria-label={a.label} />
              <span className="min-w-0 flex-1">{a.label}<span className="block text-xs text-black/50">needs at least this many {a.unit}</span></span>
              <input type="number" name={`award_${a.key}_min`} min={1} max={100000} step="any" defaultValue={cfg?.min ?? 10} className="input w-24" aria-label={`${a.label} threshold`} required />
            </div>
          );
        })}
        <p className="text-xs text-black/50">A student only gets an award when their real numbers reach the threshold.</p>
      </fieldset>
      <SubmitButton className="btn-primary w-full">Save draft</SubmitButton>
    </ActionForm>
  );
}

async function WrappedAdmin() {
  await requireMe("admin");
  const editions = await listEditions();
  const year = schoolYearNow();
  const current = editions.find((e) => e.school_year === year) ?? null;
  const others = editions.filter((e) => e !== current);

  return (
    <div className="space-y-4">
      <section className="card p-4">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-semibold">Wrapped {year}/{year + 1}</h2>
          {current && <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${current.status === "published" ? "bg-brand-700 text-white" : "bg-black/10 text-black/60"}`}>{current.status === "published" ? "Published" : "Draft"}</span>}
        </div>
        <p className="mt-1 text-sm text-black/55">Students see Wrapped only after you publish it. Their numbers come from what they actually did on Loop between the two dates.</p>
        <EditionForm e={current} year={year} />
        {current && (
          <div className="mt-4 space-y-2 border-t border-black/10 pt-4">
            <div className="flex flex-wrap gap-2">
              <Link href={`/wrapped?preview=${current.id}&sample=1`} className="btn-secondary flex-1 text-center">Preview with sample numbers</Link>
              <Link href={`/wrapped?preview=${current.id}`} className="btn-secondary flex-1 text-center">Preview with my numbers</Link>
            </div>
            <form action={setWrappedPublished}>
              <input type="hidden" name="id" value={current.id} />
              <input type="hidden" name="publish" value={current.status === "published" ? "0" : "1"} />
              <SubmitButton className={current.status === "published" ? "btn-secondary w-full" : "btn-primary w-full"}>
                {current.status === "published" ? "Unpublish (hide from students)" : "Publish to all students"}
              </SubmitButton>
            </form>
            <p className="text-xs text-black/50">Sample numbers are made up and are shown only to you, with a banner. Students never see them.</p>
          </div>
        )}
      </section>
      {others.length > 0 && (
        <section className="card p-4">
          <h2 className="font-semibold">Other years</h2>
          <ul className="mt-2 divide-y divide-black/5 text-sm">
            {others.map((e) => (
              <li key={e.id} className="flex items-center justify-between py-2">
                <span>{e.school_year}/{e.school_year + 1} · {e.status}</span>
                <Link href={`/wrapped?preview=${e.id}`} className="text-brand-700 underline">Preview</Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

export default function WrappedAdminPage() {
  return (
    <>
      <PageHeader title="Wrapped" back="/admin" />
      <AdminNav current="/admin/wrapped" />
      <Suspense fallback={<PageSkeleton />}><WrappedAdmin /></Suspense>
    </>
  );
}
