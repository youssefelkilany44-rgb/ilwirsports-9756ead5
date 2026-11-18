# Spec036 R209 — Article Brain gateway output resilience and substance-first guide planning
Date 19 Nov 2026 MYT. Base: GitHub main 27a56f0ee6208a3677baafcb37331dfe63bb6583, matching live R208.

## /speckit.constitution — owner invariants
- Automated publishing remains insert-only for editorial guides, not manual-draft revisions; manual article bodies and statuses are never adopted or silently overwritten.
- One paid request max per editorial tick; durable PostgreSQL `article_agent_runs` spending claim max 5 attempts/day by default, max 10 if explicitly configured; failed/quality-blocked paid requests are spent, never reclaimed.
- Never infer venue inventory, player identity, prices, safety regulations or source links. Existing `editorialGuideGate` factual/source/duplicate/CMS readiness/CAS gate is mandatory.
- A model response, even JSON, cannot decide article slug, author, publication state or source URLs. No output fragment shall ever publish.
- Google indexing and AdSense approval are not programmatically guaranteed.

## /speckit.specify — actual production symptom and user outcome
19 Nov (Malaysia) Article Brain hub slots 1-4: 3 failures (invalid JSON twice, 65-second timeout once), 1 safely quality-blocked guide (`too_few_useful_sections`), **0 published**. There were 81 published articles (not all editorial) and 12 drafts. Prior 18 Nov five attempts gave 2 published / 3 quality blocked.
R196 GSC-to-editorial integration is in current source, and the production `article_agent_memory` contains THREE fresh `gsc_topic_observed` receipts for real futsal queries (141,85,70 impressions), all venue/join intent and therefore excluded from creating generic automated guides. No published `metadata.topic_source=google_search_console` was observed.
The generator requested 2,100–2,600 words of structured JSON, with a 65-second provider AbortSignal and 90-second top-level cron timeout. Gemini 2.5 Flash provider can spend tokens in thinking; long output is a plausible contributor to timeout/partial JSON, NOT proven without finish_reason/usage. Existing code blindly JSON.parse'd the completion and lost the finish-reason diagnosis.

## /speckit.clarify
No new vendor or experimental model. No new AI retries inside the 90s cron, since a second 65s attempt could exceed the bounded request and double AI spend. Retain original `google/gemini-2.5-flash`, JSON mode, `max_tokens:12000`, 65s abort and all existing source/provenance locks.
What IS safe: distinguish finish_reason length/filter, validate schema before CMS insert, unwrap ONLY an entire markdown JSON fence without editing the contents, never regex-repair partial JSON. Optimize prose request length, while retaining seven distinct useful sections, original worked example, checklist, 4-6 helpful FAQ, URLs, attribution and existing safety gates.
Google Search Central's SEO Starter Guide states content length alone doesn't matter for rankings; no magical word count target. Google's AI guidance warns low-value scaled generation violates spam policies. Therefore a substance-first 1600–2000-word prompt and 1400–2800 gated range is more appropriate than an arbitrary >1800 minimum and >2600 target. It is an engineering heuristic, not a ranking promise.

## /speckit.plan
`src/lib/article-editorial-gateway-response.ts`: pure typed `parseEditorialGatewayCompletion(unknown)`. It accepts only one complete JSON object (optional *full* fence), checks finish_reason before parse, refuses malformed/missing body, SEO text, FAQ entries and oversized responses. It returns only the five intended content fields—never model-directed metadata, author, slug, status.
`src/lib/article-editorial-autopilot.server.ts` calls the parser BEFORE draft insert. Prompt requests focused length and explicitly seven sections; no changes to budgets, agent ownership or CAS.
`src/lib/article-editorial-autopilot-policy.ts` adjusts only the word heuristic, retains all factual/readiness/source quality checks and null-safes FAQ entries.
New regression suite and adjust old exact blocker name in R186 test. R196 GSC queue remains intact and passes existing tests.

## /speckit.tasks
- [x] Verify current GitHub main, Lovable source, hourly cron and production results; confirm live R196 GSC research receipts.
- [x] Read R196 source document and current article worker and budget/gates.
- [x] Official Google Search Central guidance checked (helpfulness vs arbitrary word count; AI scaled-content abuse).
- [x] RED new tests: missing strict parser module in old source.
- [x] GREEN 22/22 focused tests, R209 new8 (including ignoring model-authored `slug`/`status`/`sources`), R186 existing7 and R196 GSC integration7.
- [ ] Run complete 8GB protected pre-push guard and source diff review before merge.
- [ ] GitHub scoped PR expected-head merge, verify Lovable exact import and ONE source-based release, fingerprint live both origins.
- [ ] Observe first real postrelease hourly AI attempt, reason category and one actual public article CMS receipt if it passes; no fake publication/index claim.
- [ ] Confirm live Google URL Inspection, original external fact citations, product change events, social/email opt-in, GA4 joins/checkout conversions, and 404 recovery separately. Remain OPEN until independent evidence, not this patch.

## /speckit.analyze — safety/risk
- A shorter target can reduce output latency but does NOT guarantee the next provider response will be valid or fast. The precise root cause of the previous 65-second timeout is unproven without upstream diagnostic fields.
- Markdown-fence unwrapping ONLY when a complete fence surrounds the entire JSON. Schema parser never reconstructs missing sections, facts, citation URLs or user prose. A `length` finish reason fails closed, even if a JSON prefix parses.
- Standalone GSC query text is untrusted and is never copied into the prompt. R196 verified metadata keys remain unchanged.
- Existing provider/call quota limits and no local Vite build per repo AGENTS remain enforced.

## /speckit.implement + /speckit.converge
Current status source worktree implementation green at 21/21. Full guard/release/live receipt PENDING.
No production articles, account permissions, sessions, payments, products or user data changed during source authoring.
