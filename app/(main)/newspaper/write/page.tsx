import { Suspense } from "react";
import { redirect } from "next/navigation";
import { requireMe } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { getT } from "@/lib/i18n-server";
import { untyped } from "@/lib/untyped";
import { deleteArticle } from "@/app/actions/newspaper";
import { PageHeader } from "@/components/page-header";
import { PageSkeleton } from "@/components/skeleton";
import { SubmitButton } from "@/components/submit-button";
import { WriteForm } from "./write-form";

export const metadata = { title: "Write an article" };

async function Write({ searchParams }: { searchParams: PageProps<"/newspaper/write">["searchParams"] }) {
  const me = await requireMe();
  if (!me.isStudent) redirect("/newspaper");
  const { t, locale } = await getT();
  const { id: raw } = await searchParams;
  const id = typeof raw === "string" && /^[0-9a-f-]{36}$/.test(raw) ? raw : null;
  let initial = { id: null as string | null, section: "news", titleEn: "", titleAr: "", bodyEn: "", bodyAr: "", cover: null as string | null };
  let note: string | null = null;
  if (id) {
    const { data } = await untyped(await createClient()).from("newspaper_articles").select("*").eq("id", id).eq("author_id", me.id).maybeSingle();
    if (!data) redirect("/newspaper");
    if (!["draft", "changes_requested"].includes(String(data.status))) redirect("/newspaper");
    initial = { id, section: String(data.section), titleEn: String(data.title_en), titleAr: String(data.title_ar), bodyEn: String(data.body_en), bodyAr: String(data.body_ar), cover: (data.cover_path as string | null) ?? null };
    note = (data.editor_note as string | null) ?? null;
  }
  return (
    <div className="mx-auto max-w-3xl space-y-3">
      {note && <p className="card border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">{t("Editor's note")}: {note}</p>}
      <WriteForm initial={initial} schoolId={me.school_id} userId={me.id} locale={locale} />
      {id && (
        <form action={deleteArticle}><input type="hidden" name="id" value={id} /><SubmitButton className="btn-ghost text-sm text-red-700" pendingText="…">{t("Delete this draft")}</SubmitButton></form>
      )}
    </div>
  );
}

export default function WritePage(props: PageProps<"/newspaper/write">) {
  return (
    <>
      <PageHeader title="Write an article" back="/newspaper" />
      <Suspense fallback={<PageSkeleton />}><Write searchParams={props.searchParams} /></Suspense>
    </>
  );
}
