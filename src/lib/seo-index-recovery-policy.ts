/**
 * Spec036 R211 — deterministic recovery triage for REAL GSC URL Inspection
 * observations. Never uses Google's restricted indexing API, scrapes SERPs,
 * manufactures a URL, overrides noindex, or claims that a sitemap guarantees
 * indexing. Source is limited to canonical public sitemap rows already
 * authenticated and selected by the cron hook.
 */
import type { IndexObservation } from "@/lib/seo-index-monitor-policy";

export type SeoRecoveryAction =
  | "confirmed_indexed"
  | "respect_site_exclusion"
  | "audit_robots_and_policy"
  | "repair_canonical_or_duplicate"
  | "repair_broken_public_page"
  | "improve_link_discovery"
  | "review_originality_and_page_substance"
  | "check_public_sitemap_and_links"
  | "manual_index_diagnostic";

export type SeoRecoveryFinding = Readonly<{
  url: string;
  action: SeoRecoveryAction;
  severity: "ok" | "watch" | "review";
  why: string;
  automatic_index_request: false;
}>;

type Input = Pick<IndexObservation,
  "url" | "verdict" | "coverage_state" | "google_canonical" |
  "user_canonical" | "robots_txt_state">;

function finding(
  url: string, action: SeoRecoveryAction,
  severity: SeoRecoveryFinding["severity"], why: string,
): SeoRecoveryFinding {
  return { url, action, severity, why, automatic_index_request: false };
}

/** Use structured observations, never guess from the user's raw search terms. */
export function classifySeoIndexRecovery(row: Input): SeoRecoveryFinding {
  const state = (row.coverage_state ?? "").toLowerCase();
  const robots = (row.robots_txt_state ?? "").toLowerCase();
  if (/noindex|excluded by.*noindex/.test(state)) {
    return finding(row.url, "respect_site_exclusion", "review",
      "The site excluded this URL. Confirm ownership and public eligibility before changing any index directive.");
  }
  if (/blocked by robots|robots\.txt|not allowed/.test(state) ||
      /disallow|blocked/.test(robots)) {
    return finding(row.url, "audit_robots_and_policy", "review",
      "Verify robots policy and route privacy; never bypass a deliberate private-page block.");
  }
  if (/soft 404|not found|server error|5xx|404/.test(state)) {
    return finding(row.url, "repair_broken_public_page", "review",
      "Verify the publicly rendered route, real HTTP status and canonical sitemap inclusion; do not invent content to mask a missing page.");
  }
  if (/duplicate|alternate page|canonical/.test(state) &&
      !/submitted and indexed/.test(state)) {
    return finding(row.url, "repair_canonical_or_duplicate", "review",
      "Compare Google-selected and user-selected canonicals, redirects and duplicate pages; keep one truthful primary URL.");
  }
  if (row.google_canonical && row.user_canonical &&
      row.google_canonical !== row.user_canonical && row.verdict !== "PASS") {
    return finding(row.url, "repair_canonical_or_duplicate", "review",
      "Google and site selected different canonicals; inspect the actual live HTML and redirects.");
  }
  if (row.verdict === "PASS" || /submitted and indexed|indexed, not submitted/.test(state)) {
    return finding(row.url, "confirmed_indexed", "ok",
      "Google reported indexed at inspection time; continue observing clicks, canonical and crawl freshness.");
  }
  if (/discovered.*not indexed/.test(state)) {
    return finding(row.url, "improve_link_discovery", "watch",
      "Page is known but unindexed. Prioritize crawlable contextual links, real content and server response reliability.");
  }
  if (/crawled.*not indexed/.test(state)) {
    return finding(row.url, "review_originality_and_page_substance", "review",
      "Google crawled but has not indexed this page. Review duplication, relevance, factual sources, and low-value/thin sections.");
  }
  if (/unknown to google|url is unknown/.test(state)) {
    return finding(row.url, "check_public_sitemap_and_links", "watch",
      "Google does not yet recognize this URL. Verify public sitemap, internal links, canonical and ability to fetch the URL.");
  }
  return finding(row.url, "manual_index_diagnostic", "watch",
    "Insufficient GSC evidence for an automatic conclusion. Inspect URL and check crawl errors manually.");
}

/** Deterministic bounded counters; no personal data or raw GSC queries. */
export function summarizeSeoIndexRecovery(
  observations: readonly Input[],
): {
  inspected: number;
  indexed: number;
  needs_review: number;
  watch: number;
  by_action: Partial<Record<SeoRecoveryAction, number>>;
} {
  const by_action: Partial<Record<SeoRecoveryAction, number>> = {};
  let indexed = 0, needs_review = 0, watch = 0;
  for (const row of observations) {
    const { action, severity } = classifySeoIndexRecovery(row);
    by_action[action] = (by_action[action] ?? 0) + 1;
    if (severity === "ok") indexed++;
    else if (severity === "review") needs_review++;
    else watch++;
  }
  return { inspected: observations.length, indexed, needs_review, watch, by_action };
}
