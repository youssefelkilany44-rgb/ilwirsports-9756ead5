// @vitest-environment node
import {describe,expect,it} from "vitest";
import {readFileSync} from "node:fs";
import {
  isSitemapEligiblePublishedArticle,reconcileEditorialIndexEvidence,
  type ArticleEvidenceRow,type InspectionEvidenceRow,
} from "@/lib/seo-editorial-evidence-policy";
import {
  editorialLimitForHealth,summarizeHubDayReceipts,
} from "@/lib/article-run-evidence-policy";
import {renderSitemapUnavailable} from "@/lib/sitemap-shared";

const ORIGIN="https://ilwirsports.app/blog/";
const NOW=new Date("2026-11-20T02:00:00Z");
const article=(slug:string,metadata:unknown={indexable:true},status="published"):ArticleEvidenceRow=>({slug,metadata,status});
const inspection=(slug:string,verdict:string|null="UNKNOWN",state="URL is unknown to Google",
 at="2026-11-19T04:35:04Z"):InspectionEvidenceRow=>({
  url:ORIGIN+slug,verdict,coverage_state:state,inspected_at:at,
  google_canonical:null,user_canonical:ORIGIN+slug,robots_txt_state:"ALLOWED",
});
const sitemap=readFileSync("src/routes/sitemap-articles[.]xml.ts","utf8");
const status=readFileSync("src/lib/article-agent-status.functions.ts","utf8");
const admin=readFileSync("src/routes/admin.article-agent.tsx","utf8");
const worker=readFileSync("src/lib/article-editorial-autopilot.server.ts","utf8");

describe("Spec036 R221: truthful published article SEO/AEO/GEO evidence",()=>{
  it("keeps drafts, private/index-blocked stories and explicitly noindex editors out of XML",()=>{
    expect(isSitemapEligiblePublishedArticle(article("manual-editor",{indexable:false}))).toBe(false);
    expect(isSitemapEligiblePublishedArticle(article("cancelled-story",{session_article:true,indexable:false}))).toBe(false);
    expect(isSitemapEligiblePublishedArticle(article("ungrounded-story",{session_article:true}))).toBe(false);
    expect(isSitemapEligiblePublishedArticle(article("good-public-story",{session_article:true,indexable:true}))).toBe(true);
    expect(isSitemapEligiblePublishedArticle(article("ordinary-guide",{auto:false}))).toBe(true);
    expect(isSitemapEligiblePublishedArticle(article("draft-guide",{indexable:true},"draft"))).toBe(false);
    expect(isSitemapEligiblePublishedArticle(article("../../../admin",{indexable:true}))).toBe(false);
    expect(isSitemapEligiblePublishedArticle(article("",{indexable:true}))).toBe(false);
  });
  it("uses ONLY current published sitemap-eligible article URLs as indexing denominator",()=>{
    const rows=[
      ...Array.from({length:28},(_,i)=>article("guide-"+i)),
      ...Array.from({length:45},(_,i)=>article("low-quality-"+i,{session_article:true,indexable:false})),
      ...Array.from({length:10},(_,i)=>article("cancelled-"+i,{session_article:true,indexable:false})),
      ...Array.from({length:5},(_,i)=>article("ungrounded-"+i,{session_article:true,indexable:false})),
      article("draft",{indexable:true},"draft"),
    ];
    const inspections=[
      ...Array.from({length:21},(_,i)=>inspection("guide-"+i)),
      inspection("guide-21","FAIL","Crawled - currently not indexed"),
      // Exactly six OTHER site indexed URLs must NOT count as article successes.
      ...Array.from({length:6},(_,i)=>({...inspection("outside-"+i,"PASS","Submitted and indexed"),
         url:"https://ilwirsports.app/sports/football/area-"+i})),
    ];
    const report=reconcileEditorialIndexEvidence(rows,inspections,NOW);
    expect(report).toMatchObject({
      published:88,eligible:28,intentionallyExcluded:60,inspected:22,
      indexedObserved:0,notConfirmed:22,notInspected:6,
    });
    expect(report.candidates[0].state).toBe("not_inspected");
    expect(report.candidates.some(c=>c.url.includes("outside-"))).toBe(false);
    expect(report.candidates).toHaveLength(12);
  });
  it("recognizes only real Google PASS on eligible URLs, with freshness windows",()=>{
    const rows=[article("alpha"),article("beta"),article("gamma")];
    const older=inspection("alpha","FAIL","Discovered - currently not indexed","2026-10-01T00:00:00Z");
    const fresh=inspection("alpha","PASS","Submitted and indexed","2026-11-19T00:00:00Z");
    const report=reconcileEditorialIndexEvidence(rows,[
      older,fresh,inspection("beta","NEUTRAL","Discovered - currently not indexed","2026-10-01T00:00:00Z"),
      {...inspection("gamma","PASS"),url:"https://wrong.example/blog/gamma"},
    ],NOW);
    expect(report.indexedObserved).toBe(1);
    expect(report.inspected).toBe(2);
    expect(report.staleInspections).toBe(1);
    expect(report.notInspected).toBe(1);
    expect(report.candidates.find(c=>c.url.endsWith("/alpha"))?.state).toBe("indexed");
  });
  it("preserves explicit PHP/backend failure semantics instead of a fake empty HTTP 200",()=>{
    const unavailable=renderSitemapUnavailable();
    expect(unavailable.status).toBe(503);
    expect(unavailable.headers.get("cache-control")).toBe("no-store");
    expect(unavailable.headers.get("retry-after")).toBe("300");
    expect(sitemap).toContain("renderSitemapUnavailable()");
    expect(sitemap).toContain('{ count: "exact" }');
    expect(sitemap).toContain("count !== data.length");
    expect(sitemap).toContain("isSitemapEligiblePublishedArticle");
    expect(sitemap).not.toContain("data ?? []");
    expect(sitemap).not.toContain("excludesNonIndexableSessionArticles");
  });
  it("admin-only reconciliation reads both COMPLETE inventories and refuses partial datasets",()=>{
    expect(status).toContain("requireSupabaseAuth");
    expect(status).toContain("await assertAdmin(");
    expect(status).toContain('.select("slug,status,metadata", { count: "exact" })');
    expect(status).toContain("articleInventory.count === (articleInventory.data ?? []).length");
    expect(status).toContain("completeInspections.count === (completeInspections.data ?? []).length");
    expect(status).toContain("editorialIndexEvidence");
    expect(admin).toContain('aria-label="Published article SEO AEO GEO evidence"');
    expect(admin).toContain("Google-confirmed");
    expect(admin).toContain("AEO/GEO citation coverage remains");
    expect(admin).toContain("Article-index reconciliation unavailable");
    expect(admin).not.toContain("submitNewIndexingRequest");
  });
  it("counts Malaysia-day paid attempt reservations separately from publication receipts",()=>{
    const day="2026-11-20";
    const rows=[
      {run_day:day,status:"completed",detail:JSON.stringify({published:true,slug:"guide-a"})},
      {run_day:day,status:"failed",detail:"provider_invalid_json"},
      {run_day:day,status:"skipped",detail:'{"published":false}'},
      {run_day:day,status:"claimed",detail:null},
      {run_day:"2026-11-19",status:"completed",detail:'{"published":true}'},
    ];
    expect(summarizeHubDayReceipts(day,rows,5)).toMatchObject({
      attemptBudget:5,reserved:4,published:1,failed:1,qualitySkipped:1,
      inFlight:1,remainingSlots:1,unresolvedCompleted:0,
    });
    const ambiguous=summarizeHubDayReceipts(day,[{run_day:day,status:"completed",detail:"done"}],5);
    expect(ambiguous.published).toBe(0);
    expect(ambiguous.unresolvedCompleted).toBe(1);
    for(const raw of [undefined,"0","5","10","11","garbage","-1","3.5"]){
      const v=editorialLimitForHealth(raw);
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThanOrEqual(10);
    }
    expect(editorialLimitForHealth(undefined)).toBe(5);
    expect(editorialLimitForHealth("garbage")).toBe(0);
    expect(editorialLimitForHealth("11")).toBe(10);
    expect(worker).toContain("if (value === undefined) return 5");
    expect(status).toContain('editorialLimitForHealth(process.env.ILWIR_AGENT_EDITORIAL_DAILY_LIMIT)');
    expect(admin).toContain("Article Brain · ten first publications per MYT day");
  });
});
