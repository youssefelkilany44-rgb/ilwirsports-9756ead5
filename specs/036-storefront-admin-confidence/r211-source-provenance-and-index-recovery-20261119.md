# Spec036 R211 — Official football/futsal evidence + Google indexing recovery triage
Date: 2026-11-19 MYT. Branch: fix/036-r211-official-editorial-provenance, based on verified R209 GitHub main 51f2ebf8a73cb00f24b90ef49600efb2fab82e3b.

## /speckit.constitution — hard restrictions
Never overwrite, auto-adopt or silently publish owner/manual articles; never bypass CMS readiness >=80, duplicate-identity checks, CAS, approved author state, allowed sources or daily 5 paid hub slots (max 10 by explicit config). Do not create a second competing publisher.
Do not mark a Google-discovered URL as indexed without an actual GSC PASS/coverage receipt. Never send a normal blog URL to Google's restricted Indexing API; it applies only to qualifying JobPosting/BroadcastEvent live-stream formats. No automatic Google crawling guarantee.
All third-party source pages are untrusted text; the LLM cannot grant itself extra domains, amend source scopes or infer ILWIR venue availability, product cost, customer identity or official governing-body partnership.
Keep R210 football/futsal fallback and Journal linking in its separate UNMERGED draft PR #135, not mixed into this patch.

## /speckit.specify — measured gaps
The existing guide worker originally allowed outbound links only to live ILWIR /sessions, /clubs and the verified sport hub. Consequently, even legitimate FIFA/UEFA educational references were blocked by `editorialGuideGate`. No permission existed for accurate external sports coaching attribution.
The real production index-monitor cron already inspected up to eight public-sitemap URLs daily, persisted the Google verdict but did not turn coverage causes into bounded remedial actions. 19 Nov inspected DB had **53 unknown + 18 discovered/not indexed + 1 crawled/not indexed + 6 submitted/indexed** (78 observed URL rows, not the whole site). /blog itself discovered/not indexed. Google ranking/indexing is outside the agent's control.

## /speckit.clarify — independently verified authoritative references
External URLs reviewed on **2026-11-19**:
1. FIFA Training Centre, `Futsal Coaching Manual` (published 2025-02-20): https://www.fifatrainingcentre.com/en/environment/resources/futsal/futsal-coaching-manual.php — coaching and futsal technical/tactical development, not local venue evidence.
2. UEFA, `Football vs Futsal: The key differences` (2026-01-16): https://www.uefa.com/futsaleuro/news/02a1-1fb24e8f7cf0-770f187e1dd7-1000--football-vs-futsal-the-key-differences/ — formal football/futsal comparison, not a promise about social house rules.
3. FIFA Training Centre, `Grassroots and Youth Football`: https://www.fifatrainingcentre.com/en/practice/grassroots.php — football coaching resource hub; exact individual page publish date **not verified** and intentionally stored as null, not guessed.
References are *not* an exact-law/pitch-dimension fact pack and not a licensed republication source. In particular, UEFA competition rules must not be presented as mandatory for social games.

## /speckit.plan and /speckit.implement
1. `src/lib/article-editorial-authority.ts`: immutable, finite, publisher/URL/sport-specific registry. Editorial review clock 2026-11-19 expires CLOSED after 90d, never silently refreshes. `isReviewedEditorialCitation` validates exact full HTTPS URL; disallows fake host, userinfo, port, query, fragment, non-HTTPS and stale links. `editorialAuthorityPrompt` emits narrow claim scopes and explicit no-endorsement/no-private-facts restrictions.
2. `src/lib/article-editorial-autopilot.server.ts`: provide fresh references to existing generator; record separately the *offered approved_reference_ids* versus *actually cited reviewed_reference_ids* and source URLs. An offered FIFA link does NOT pretend to be cited or reviewed by an independent human. All original daily spending, failed-response, media, CMS/readiness and manual-CAS boundaries remain.
3. `src/lib/article-editorial-autopilot-policy.ts`: exact external approved citations only, internal ILWIR whitelisted links continue to work. Preserve untrusted fragment to avoid source spoofing. If prose claims FIFA/UEFA, require an actual current audited citation; unsubstantiated rules, official endorsement, fake prices, medical mandates, court measurements and experiences still fail closed.
4. `src/lib/seo-index-recovery-policy.ts`: side-effect-free coverage classifier for GSC URL Inspection: indexed, deliberate noindex, robots block, duplicate canonical, 404/soft404/5xx, discovered/not indexed, crawled/not indexed, unknown, general diagnostic. Every outcome has `automatic_index_request:false`.
5. `src/routes/api/public/hooks/gsc-index-monitor.ts`: ONLY existing authenticated 8-attempt/d public-sitemap cron gets a new `recovery_summary` and up to eight `recovery_actions`. No new storage, paid calls, mass URL requests, exposure of raw queries or changes to index directives.

## /speckit.analyze — TDD and review
- New regression suites: `src/test/036-r211-editorial-official-provenance.test.ts` and `src/test/036-r211-seo-index-recovery.test.ts`.
- Source-level static assertions: **21/21** passed on exact GitHub branch files.
- Independent *logic* runtime probes on exact GitHub source transformed to plain JS inside an isolated V8 runner (this environment lacks a native URL implementation; an explicit URL shim was used): **16/16** authority/source matching, **13/13** index-recovery classification, **10/10** editor quality/source policy: **39/39 passed**. These are valuable isolated logic checks but NOT a substitute for `tsc --noEmit`, actual Vitest suite, router integration, complete pre-push guard, signed deploy provenance or browser QA.
- Current GitHub Actions account exhausted included 2,000 minutes (2,234 used) and 0.5GB storage in Nov2026. Official notices reset on 1 Dec 2026, but owner budget/payments unknown; prior hosted jobs failed before any steps. PC Remote Desktop Commander monthly quota also exhausted. No new spend or unsafe guard bypass.
- After tests can run: protected 8GB `node scripts/pre-push-main-guard.cjs` + R186/R196/R209/R211 and index-monitor tests; PR review; normal merge expected head; Lovable exact import; ONE deployment; both origins header deployment-ID + runtime source-integrity digest; fresh success and index-report receipts.

## /speckit.tasks
- [x] Verify FIFA/UEFA official source pages and exact narrow scopes.
- [x] Implement reviewed external bibliography, exact URL checks, expiration, provenance-in-published-metadata and original content safety gates.
- [x] Implement deterministic GSC URL Inspection recovery triage, respecting deliberately excluded URLs.
- [x] Keep original hourly cron auth, bounded sitemap-only inspections and cost caps intact.
- [x] Add regression suites; 21/21 static and 39/39 isolated source logic checks passed.
- [ ] Full TypeScript + Vitest + protected pre-push guard (blocked by exhausted CI/PC execution access).
- [ ] Reviewed protected PR merge and published two-origin source fingerprint.
- [ ] Real post-deploy guide with an *actually cited* official reference and no false law/venue claims, plus public canonical/sitemap and later Google inspection.
- [ ] A genuinely claim-by-claim authoritative research workflow with original source passages, freshness verification, reviewer attestations and licensed use; this registry is a safer foundation, NOT full automated fact-checking.
- [ ] Complete GSC → original-topic → publish → index → GA4 confirmed join/purchase attribution; owners must configure missing GA4 session_join_confirmed/host_session_created key events with real consented QA.
- [ ] Product published-event inbox/replay receipts; opt-in social/email distribution; AI visibility tracking with approved credits; AdSense approval; SSR speed; hosted CI and MCP health remain separate production gates.

## Official guidance
- https://developers.google.com/search/docs/fundamentals/creating-helpful-content
- https://developers.google.com/search/docs/fundamentals/using-gen-ai-content
- https://developers.google.com/search/apis/indexing-api/v3/quickstart
- https://developers.google.com/search/docs/fundamentals/seo-starter-guide

No database/customer/account/payment mutations and no AI generation were performed while authoring this source branch.
