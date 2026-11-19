// @vitest-environment node
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { classifySeoIndexRecovery, summarizeSeoIndexRecovery } from "@/lib/seo-index-recovery-policy";
import type { IndexObservation } from "@/lib/seo-index-monitor-policy";

const inspectedAt = "2026-11-19T05:00:00Z";
const row = (coverage: string, verdict: IndexObservation["verdict"]="NEUTRAL",
  patch: Partial<IndexObservation>={}): IndexObservation => ({
  url: "https://ilwirsports.app/blog/example-guide",
  coverage_state: coverage, verdict, inspected_at: inspectedAt,
  robots_txt_state: null, google_canonical: null, user_canonical: null,
  last_crawl_time: null, source: "gsc_url_inspection", ...patch,
});
const cron = readFileSync("src/routes/api/public/hooks/gsc-index-monitor.ts","utf8");

describe("Spec036 R211: no-index and Google coverage recovery without fake indexing",()=>{
  it.each([
    ["Submitted and indexed","PASS","confirmed_indexed","ok"],
    ["Discovered - currently not indexed","NEUTRAL","improve_link_discovery","watch"],
    ["Crawled - currently not indexed","FAIL","review_originality_and_page_substance","review"],
    ["URL is unknown to Google","UNKNOWN","check_public_sitemap_and_links","watch"],
    ["Duplicate, Google chose different canonical than user","FAIL","repair_canonical_or_duplicate","review"],
    ["Soft 404","FAIL","repair_broken_public_page","review"],
    ["Not found (404)","FAIL","repair_broken_public_page","review"],
    ["Server error (5xx)","FAIL","repair_broken_public_page","review"],
    ["Excluded by 'noindex' tag","FAIL","respect_site_exclusion","review"],
    ["Blocked by robots.txt","FAIL","audit_robots_and_policy","review"],
    ["Unspecified new Google state","UNKNOWN","manual_index_diagnostic","watch"],
  ] as const)("maps a genuine GSC coverage state %s to %s without claiming an index push",(
    coverage,verdict,action,severity,
  )=>{
    const found=classifySeoIndexRecovery(row(coverage,verdict));
    expect(found).toMatchObject({action,severity,automatic_index_request:false});
    expect(found.url).toBe("https://ilwirsports.app/blog/example-guide");
  });
  it("never overrides explicit noindex/robots exclusion even when Google verdict says PASS",()=>{
    expect(classifySeoIndexRecovery(row("Excluded by 'noindex' tag","PASS")).action)
      .toBe("respect_site_exclusion");
    expect(classifySeoIndexRecovery(row("Submitted and indexed","PASS",{
      robots_txt_state:"BLOCKED",
    })).action).toBe("audit_robots_and_policy");
  });
  it("classifies mismatching Google/site canonical only if the page was not PASS",()=>{
    const mismatch={
      google_canonical:"https://ilwirsports.app/blog/preferred-guide",
      user_canonical:"https://ilwirsports.app/blog/example-guide",
    };
    expect(classifySeoIndexRecovery(row("Unknown", "FAIL", mismatch)).action)
      .toBe("repair_canonical_or_duplicate");
    expect(classifySeoIndexRecovery(row("Submitted and indexed", "PASS", mismatch)).action)
      .toBe("confirmed_indexed");
  });
  it("calculates deterministic bounded counters and never emits personal search terms",()=>{
    const all=[row("Submitted and indexed","PASS"),row("Discovered - currently not indexed"),
      row("Crawled - currently not indexed","FAIL"),row("Not found (404)","FAIL")];
    const result=summarizeSeoIndexRecovery(all);
    expect(result).toMatchObject({
      inspected:4,indexed:1,watch:1,needs_review:2,
      by_action:{confirmed_indexed:1,improve_link_discovery:1,
        review_originality_and_page_substance:1,repair_broken_public_page:1},
    });
    expect(JSON.stringify(result)).not.toMatch(/session_id|user_id|payment|phone/i);
  });
  it("keeps cron auth, sitemap allowlist and eight inspection attempts, with no Indexing API or mutation",()=>{
    expect(cron).toContain("await requireCronAuth(request)");
    expect(cron).toContain("canonicalPublicSitemapUrls(sources)");
    expect(cron).toContain("prioritizedInspectionBatch(");
    expect(cron).toContain("recovery_summary: summarizeSeoIndexRecovery(successful)");
    expect(cron).toContain("successful.map(classifySeoIndexRecovery)");
    expect(cron).not.toContain("indexing.googleapis.com");
    expect(cron).not.toContain("urlNotifications");
    expect(cron).not.toContain('.from("articles").update(');
  });
});
