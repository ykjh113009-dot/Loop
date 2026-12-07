export const SECTIONS = [
  { id: "news", label: "School News" },
  { id: "recaps", label: "Event Recaps" },
  { id: "spotlight", label: "Spotlight" },
  { id: "opinion", label: "Opinion" },
  { id: "sports", label: "Sports" },
  { id: "creative", label: "Creative" },
] as const;
export type SectionId = (typeof SECTIONS)[number]["id"];

export const STATUS_LABEL: Record<string, string> = {
  draft: "Draft", submitted: "Sent to editors", in_review: "In review", changes_requested: "Changes requested", approved: "Approved", published: "Published",
};

export type Article = {
  id: string; author_id: string; section: SectionId; title_en: string; title_ar: string; body_en: string; body_ar: string;
  cover_path: string | null; status: string; editor_note: string | null; issue_id: string | null; published_at: string | null; read_count: number; created_at: string;
};

// Show the article in the reader's language, and fall back to the other one when only one was written.
export function pick(a: Pick<Article, "title_en" | "title_ar" | "body_en" | "body_ar">, locale: "en" | "ar") {
  const title = (locale === "ar" ? a.title_ar || a.title_en : a.title_en || a.title_ar) || "";
  const body = (locale === "ar" ? a.body_ar || a.body_en : a.body_en || a.body_ar) || "";
  return { title, body };
}
