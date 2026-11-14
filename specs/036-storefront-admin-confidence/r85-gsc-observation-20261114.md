# Spec036 R85 — Article Brain reporting must not promote prefinal 0/0 to latest true traffic

Date 2026-11-14 MYT. Derived defect of existing A38/A39/A52/A101 and R67; NOT a new screenshot annotation.

## Phase A — actual current contradiction
- Connected OpenSEO first-party Search Console property https://ilwirsports.app/ returned FINAL Pacific date rows: Nov 9 **51 impressions/0 clicks**, Nov 10 **49 impressions/0 clicks**, no finalized date row for Nov 11–12 at time checked.
- Public gsc_snapshots contains 2026-11-12 0/0 and Nov 11 0/0, created by pre-R67 cron before Google finalized those dates. Latest-by-captured_for UI, MCP and weekly email were incorrectly showing the Nov 12 0/0 as the most current verified traffic. The last positive observed row was Nov 10 with 49 impressions. This is a proven dashboard-provenance defect, NOT proof Google later backfilled those two dates with nonzero.
- The deployed R67 cron now queries FINAL observed Pacific dates and refuses new synthetic zeros. Historical rows are retained without deletion/backfill. Do not invent Search Analytics performance or claim Google indexing.
- Official basis: https://developers.google.com/webmaster-tools/v1/searchanalytics/query (dataState and PT metadata); https://developers.google.com/search/docs/monitor-debug/google-analytics-search-console (PT).

## Phase B — minimal read-only correction
- Shared pure helper summarizeGscSnapshotEvidence examines last 30 saved GSC rows. Returns newest date with positive impressions as observed, newest SAVED date separately, count of newer zero-only rows, and explicitly names nonzero_impressions observation basis. Never treats 0-only row as genuine 0 visitors; no change to stored rows.
- Five staff surfaces use this observed truth: Article Agent page, admin Home Agent pulse, admin_article_agent_status MCP, admin_article_editorial_overview MCP, and weekly admin report. Admin UI warns about newer unverified zero-only saved rows. No GSC credentials, Search Console requests, cron schedule changes, article revisions, content generation, ad serving, or database writes.
- This is not a guarantee that *every* missing Search Console day contains traffic or that only positive days should appear in historical charts; those charts still need separate provenance/backfill review. The helper is explicitly last POSITIVE observed traffic, not complete daily final history.
- 18/18 focused tests PASS across R85 helper, existing R67 exact-site aggregate/Pacific date handling, and Article Agent MCP read-only permissions. Negative cases include malformed dates and all-zero data, where no observed traffic day is invented.

## C/D gates
- [x] A: Source docs and live discrepancy checked against connected first-party GSC; no historical data altered.
- [x] B: Shared helper, five staff/agent outputs, UI warning, unit/source permission tests 18/18.
- [ ] C: TypeScript and protected guard, normal PR/merge, exact Lovable source and two-domain deployment header.
- [ ] D: Connected admin Article Agent MCP returns Nov 10 49 impressions instead of Nov 12 zero; includes latest saved date and two zero-only entries; signed-in desktop/mobile Chrome UI, zero unauthorized data exposures; same HTTP200 crawler-health/AdSense review loader/27 guest smoke.
- [ ] Follow-up in Group G3: independent daily cron finalized-day receipts; historical premature zero backfill/flag policy, actual Google inspection/index coverage and genuine AdSense approval remain separate.
