import { Suspense } from "react";
import { requireMe } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { addBlockedWord, addToRoster, removeBlockedWord, removeFromRoster, updateSchool, updateSchoolLife } from "@/app/actions/admin";
import { getSchoolSettings } from "@/lib/school-settings";
import { BUILT } from "@/lib/nav-flags";
import { ActionForm } from "@/components/action-form";
import { AdminNav } from "@/components/admin-nav";
import { PageHeader } from "@/components/page-header";
import { SubmitButton } from "@/components/submit-button";
import { PageSkeleton } from "@/components/skeleton";
import { Glyph } from "@/components/glyph";

export const metadata = { title: "Settings" };

async function Settings() {
  const me = await requireMe("admin");
  const supabase = await createClient();
  const [{ data: school }, { data: roster, count: rosterCount }, { data: words }] = await Promise.all([
    supabase.from("schools").select("name, email_domain, grades, roster_required").eq("id", me.school_id).single(),
    supabase.from("roster").select("email, grade, role, alumni_year", { count: "exact" }).order("email").limit(200),
    supabase.from("blocked_words").select("id, word, school_id").order("word"),
  ]);
  const life = await getSchoolSettings();
  const ours = (words ?? []).filter((w) => w.school_id);
  const shared = (words ?? []).filter((w) => !w.school_id);

  return (
    <div className="space-y-4">
      {me.isSuperAdmin ? (
        <section className="card p-4">
          <h2 className="font-semibold">School</h2>
          <ActionForm action={updateSchool} className="mt-3 space-y-3">
            <label className="block">
              <span className="label">Name</span>
              <input name="name" defaultValue={school?.name} maxLength={100} className="input" />
            </label>
            <label className="block">
              <span className="label">Grades (comma separated)</span>
              <input name="grades" defaultValue={school?.grades.join(", ")} className="input" />
            </label>
            <label className="flex items-start gap-3 text-sm">
              <input type="checkbox" name="roster_required" defaultChecked={school?.roster_required} className="mt-0.5 size-5 accent-brand-700" />
              <span>
                <strong>Only allow emails on the list below.</strong> When off, anyone with an @{school?.email_domain} email can join
                (including staff). Turn it on once you&apos;ve added all students.
              </span>
            </label>
            <SubmitButton className="btn-primary w-full">Save</SubmitButton>
          </ActionForm>
        </section>
      ) : (
        <p className="card p-4 text-sm text-black/60">School name, grades and sign-up rules can only be changed by a Super Admin.</p>
      )}

      {me.isSuperAdmin && (
        <section className="card p-4" data-school-life-settings>
          <h2 className="font-semibold">School Life</h2>
          <p className="mt-1 text-sm text-black/55">Choose which parts of School Life your school uses. Each new feature has its own switch and stays off until it is ready.</p>
          <ActionForm action={updateSchoolLife} className="mt-3 space-y-3">
            <label className="flex items-start gap-3 text-sm">
              <input type="checkbox" name="houses_enabled" defaultChecked={life.houses_enabled} className="mt-0.5 size-5 accent-brand-700" />
              <span><strong>Use houses.</strong> When off, Houses is hidden and grades compete against each other instead.</span>
            </label>
            <div className="grid grid-cols-2 gap-2">
              <label className="block text-sm"><span className="label">Looped window starts</span><input type="time" name="looped_window_start" defaultValue={life.looped_window_start.slice(0, 5)} className="input" required /></label>
              <label className="block text-sm"><span className="label">Looped window ends</span><input type="time" name="looped_window_end" defaultValue={life.looped_window_end.slice(0, 5)} className="input" required /></label>
            </div>
            <label className="block text-sm"><span className="label">Timezone</span><input name="timezone" defaultValue={life.timezone} className="input" required /></label>
            <fieldset className="space-y-2">
              <legend className="label">New features</legend>
              {([["looped_enabled", "Looped", life.looped_enabled, BUILT.looped], ["newspaper_enabled", "Newspaper", life.newspaper_enabled, BUILT.newspaper], ["wrapped_enabled", "Wrapped", life.wrapped_enabled, BUILT.wrapped], ["yearbook_enabled", "Yearbook", life.yearbook_enabled, BUILT.yearbook]] as const).map(([name, label, value, built]) => (
                <label key={name} className="flex items-center gap-3 text-sm">
                  <input type="checkbox" name={name} defaultChecked={built && value} disabled={!built} className="size-5 accent-brand-700" />
                  <span>{label}{!built && <span className="ms-2 text-black/45">Not built yet</span>}</span>
                </label>
              ))}
            </fieldset>
            <SubmitButton className="btn-primary w-full">Save</SubmitButton>
          </ActionForm>
        </section>
      )}

      <section className="card p-4">
        <h2 className="font-semibold">Student email list <span className="font-normal text-black/45">({rosterCount ?? 0})</span></h2>
        <p className="mt-1 text-sm text-black/55">Paste emails (one per line or separated by commas). Their grade — or alumni / counselor account — is set automatically when they join.</p>
        <ActionForm action={addToRoster} className="mt-3 space-y-2">
          <textarea name="emails" rows={4} required placeholder={`ahmad.k@${school?.email_domain}\nsara.m@${school?.email_domain}`} className="input resize-none font-mono text-sm" />
          <div className="grid grid-cols-2 gap-2">
            <select name="kind" className="input" aria-label="Account type" defaultValue="student">
              <option value="student">Students</option>
              <option value="alumni">Alumni mentors</option>
              <option value="counselor">School counselor</option>
            </select>
            <select name="grade" className="input" aria-label="Grade (students)">
              <option value="">Grade: student picks</option>
              {me.school.grades.map((g) => <option key={g} value={g}>Grade {g}</option>)}
            </select>
          </div>
          <div className="flex gap-2">
            <input name="alumni_year" type="number" min={1990} max={2100} placeholder="Graduation year (alumni only)" className="input" aria-label="Graduation year (alumni only)" />
            <SubmitButton className="btn-primary shrink-0">Add</SubmitButton>
          </div>
        </ActionForm>
        {roster && roster.length > 0 && (
          <ul className="mt-3 max-h-64 divide-y divide-black/5 overflow-y-auto rounded-xl border border-black/5 text-sm">
            {roster.map((r) => (
              <li key={r.email} className="flex items-center gap-2 px-3 py-1.5">
                <span className="min-w-0 flex-1 truncate font-mono text-xs">{r.email}</span>
                <span className="text-xs text-black/45">
                  {r.role === "counselor" ? "counselor" : r.alumni_year ? `alumni ${r.alumni_year}` : r.grade ? `G${r.grade}` : ""}
                </span>
                <ActionForm action={removeFromRoster}>
                  <input type="hidden" name="email" value={r.email} />
                  <SubmitButton className="text-xs text-black/40 hover:text-red-600" pendingText="…">Remove</SubmitButton>
                </ActionForm>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="card p-4">
        <h2 className="font-semibold">Blocked words</h2>
        <p className="mt-1 text-sm text-black/55">
          Posts and messages with these words are hidden until a moderator checks them. Matching ignores capital letters,
          Arabic vowel marks and stretched letters (&quot;heyyyy&quot;). {shared.length} words are built in.
        </p>
        <ActionForm action={addBlockedWord} className="mt-3 flex gap-2">
          <input name="word" required minLength={2} maxLength={60} placeholder="Add a word or phrase" className="input" aria-label="Add a word or phrase" />
          <SubmitButton className="btn-primary shrink-0">Add</SubmitButton>
        </ActionForm>
        {ours.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-1.5">
            {ours.map((w) => (
              <ActionForm key={w.id} action={removeBlockedWord}>
                <input type="hidden" name="id" value={w.id} />
                <button className="chip hover:bg-red-50 hover:text-red-700" title="Remove">{w.word} <Glyph e="✕" /></button>
              </ActionForm>
            ))}
          </div>
        )}
        <details className="mt-3 text-sm">
          <summary className="cursor-pointer text-black/50">Show built-in words</summary>
          <p className="mt-2 text-xs leading-relaxed text-black/50" dir="auto">{shared.map((w) => w.word).join(" · ")}</p>
        </details>
      </section>
    </div>
  );
}

export default function AdminSettingsPage() {
  return (
    <>
      <PageHeader title="Settings" />
      <AdminNav current="/admin/settings" />
      <Suspense fallback={<PageSkeleton />}>
        <Settings />
      </Suspense>
    </>
  );
}
