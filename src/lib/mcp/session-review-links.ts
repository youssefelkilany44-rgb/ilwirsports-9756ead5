import { APP_ORIGIN } from "@/lib/routes";
import { recapArticleCreationStatus } from "@/lib/recap-seo";

export function buildSessionReviewMcpLinks({
  sessionId,
  slug,
  verifiedReviewCount,
}: {
  sessionId: string;
  slug: string | null | undefined;
  verifiedReviewCount: number;
}) {
  const safeId = encodeURIComponent(sessionId);
  const cleanSlug = typeof slug === "string" ? slug.trim() : "";
  const reviewPath = cleanSlug
    ? `/session/${encodeURIComponent(cleanSlug)}/review`
    : `/sessions/${safeId}/review`;

  return {
    review_url: `${APP_ORIGIN}${reviewPath}`,
    recap_url: `${APP_ORIGIN}/sessions/${safeId}/recap`,
    ...recapArticleCreationStatus(verifiedReviewCount),
  };
}
