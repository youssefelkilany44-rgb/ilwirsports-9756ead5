/**
 * Spec036 R221: truthful article-only SEO / AEO / GEO evidence.
 *
 * Never claim Google has indexed a page from publication, sitemap presence,
 * AI visibility or Search Analytics. Only an actual GSC URL Inspection PASS
 * confirms Google indexing at observation time.
 */
import {
  classifySeoIndexRecovery, type SeoRecoveryAction,
} from "@/lib/seo-index-recovery-policy";

export type ArticleEvidenceRow = {
  slug: string | null;
  status: string | null;
  metadata: unknown;
};
export type InspectionEvidenceRow = {
  url: string;
  verdict: string | null;
  coverage_state: string | null;
  inspected_at: string | null;
  google_canonical: string | null;
  user_canonical: string | null;
  robots_txt_state?: string | null;
};
export type ArticleIndexCandidate = {
  url: string;
  state: "not_inspected" | "not_confirmed" | "indexed";
  coverage: string | null;
  inspectedAt: string | null;
  recovery: SeoRecoveryAction | "not_inspected";
};
export type EditorialIndexEvidence = {
  basis: "published_and_currently_sitemap_eligible_articles_only";
  published: number;
  eligible: number;
  intentionallyExcluded: number;
  inspected: number;
  indexedObserved: number;
  notConfirmed: number;
  notInspected: number;
  staleInspections: number;
  latestInspectedAt: string | null;
  candidates: ArticleIndexCandidate[];
  disclaimer: string;
};
const CANONICAL = "https://ilwirsports.app/blog/";
const SLUG = /^[a-z0-9](?:[a-z0-9-]{0,158}[a-z0-9])?$/;

function metadata(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  return value as Record<string, unknown>;
}

/** Used by BOTH the sitemap and the admin ledger; no indexing shortcuts. */
export function isSitemapEligiblePublishedArticle(row: ArticleEvidenceRow): boolean {
  if (row.status !== "published" || !row.slug || !SLUG.test(row.slug)) return false;
  const meta = metadata(row.metadata);
  if (meta.session_article === true) return meta.indexable === true;
  // An editor's explicit noindex instruction also excludes a non-session
  // article. Missing indexable defaults to true for legacy public guides.
  return meta.indexable !== false;
}

/**
 * Only if BOTH database inventories are complete should the caller run this
 * reconciliation. A query error or pagination cap must be shown as
 * "unavailable", never as zero indexed or zero eligible.
 */
export function reconcileEditorialIndexEvidence(
  articles: readonly ArticleEvidenceRow[],
  inspections: readonly InspectionEvidenceRow[],
  now: Date = new Date(),
): EditorialIndexEvidence {
  if (!Number.isFinite(now.getTime())) throw new Error("Invalid evidence timestamp");
  const publishedRows = articles.filter(r => r.status === "published");
  const uniqueUrls = new Set(
    publishedRows.filter(isSitemapEligiblePublishedArticle)
      .map(r => CANONICAL + r.slug),
  );
  const byUrl = new Map<string, InspectionEvidenceRow>();
  for (const row of inspections) {
    if (!uniqueUrls.has(row.url)) continue;
    const prior = byUrl.get(row.url);
    if (!prior || Date.parse(row.inspected_at ?? "") > Date.parse(prior.inspected_at ?? "")) {
      byUrl.set(row.url, row);
    }
  }

  let indexedObserved = 0, staleInspections = 0, notInspected = 0;
  let latestInspectedAt: string | null = null;
  const candidates: ArticleIndexCandidate[] = [];
  for (const url of [...uniqueUrls].sort()) {
    const row = byUrl.get(url);
    if (!row) {
      notInspected++;
      candidates.push({url,state:"not_inspected",coverage:null,inspectedAt:null,recovery:"not_inspected"});
      continue;
    }
    const indexed = row.verdict === "PASS";
    if (indexed) indexedObserved++;
    const inspected = Date.parse(row.inspected_at ?? "");
    const maxAgeDays = indexed ? 30 : 7;
    if (!Number.isFinite(inspected) || now.getTime() - inspected > maxAgeDays * 86_400_000) {
      staleInspections++;
    }
    if (row.inspected_at && (!latestInspectedAt || row.inspected_at > latestInspectedAt)) {
      latestInspectedAt = row.inspected_at;
    }
    const recovery = classifySeoIndexRecovery({
      url, verdict: row.verdict === "PASS" || row.verdict === "FAIL" || row.verdict === "NEUTRAL"
        ? row.verdict : "UNKNOWN",
      coverage_state: row.coverage_state,
      google_canonical: row.google_canonical, user_canonical: row.user_canonical,
      robots_txt_state: row.robots_txt_state ?? null,
    });
    candidates.push({
      url, state:indexed ? "indexed" : "not_confirmed",
      coverage:row.coverage_state, inspectedAt:row.inspected_at,
      recovery:recovery.action,
    });
  }
  candidates.sort((a,b) =>
    ({not_inspected:0,not_confirmed:1,indexed:2}[a.state] -
      {not_inspected:0,not_confirmed:1,indexed:2}[b.state])
    || a.url.localeCompare(b.url));
  const eligible = uniqueUrls.size;
  return {
    basis:"published_and_currently_sitemap_eligible_articles_only",
    published:publishedRows.length,
    eligible,
    intentionallyExcluded:publishedRows.length - eligible,
    inspected:eligible - notInspected,
    indexedObserved,
    notConfirmed:eligible - notInspected - indexedObserved,
    notInspected, staleInspections,latestInspectedAt,
    candidates:candidates.slice(0,12),
    disclaimer:"Only current published, sitemap-eligible articles. Indexing is a dated Google URL Inspection observation, not a sitemap guarantee or an AI-answer citation. Full-site inspection samples are a different denominator.",
  };
}
