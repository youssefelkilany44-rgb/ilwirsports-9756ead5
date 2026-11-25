# R10-ARTICLE10: pinned upstream capability map

Updated 2026-11-25 UTC for the runtime follow-up to frozen article source `a70b55f7767c8c9a8b451c719b48abd464bad7a0`. This map supersedes the earlier inspection-only checkpoint. It distinguishes executable original equivalents, tested candidate behavior and external acceptance. It does not claim upstream packages were installed or that every optional feature in those repositories is applicable to a text article publisher.

The coordinated requirement is **R10-ARTICLE10**. The source ledger retains the original 778 requirements and contains 783 after the current additions. A complete observed MYT day with ten distinct qualifying first publications, public verification and reconciled production receipts is still required for live acceptance. Agent05 owns release, production migrations and the existing schedule.

### Reviewed repositories

| Repository and exact pin | Inspected primary material | License conclusion and integration decision |
| --- | --- | --- |
| [AgriciDaniel/claude-blog](https://github.com/AgriciDaniel/claude-blog/tree/4f9c2cb8fd17f594e868d6c2ce0e8fb2c971f987), `4f9c2cb8fd17f594e868d6c2ce0e8fb2c971f987` | Recursive tree; all 32 `skills/*/SKILL.md` files and `brain/SKILL.md`; root LICENSE and NOTICE | Root MIT, copyright 2025–2026 AgriciDaniel. NOTICE identifies Apache-2.0 methodology attribution, MIT last30days methods, CC BY 4.0 FLOW prompt content and SIL OFL font assets. Original ILWIR equivalents avoid copying the nested assets. There are 32 skill files plus the brain entry at this pin, not an assumed advertised count. |
| [Illyism/seo-skills](https://github.com/Illyism/seo-skills/tree/a158c36a1c2c84a44ee7a1ae69c009caf73e1a35), `a158c36a1c2c84a44ee7a1ae69c009caf73e1a35` | Recursive tree, README, all 30 `SKILL.md` files | README declares MIT; inspected tree has no standalone LICENSE or NOTICE text. Do not copy prompt text on the basis of a badge alone. Implement original equivalents and preserve exact provenance. |
| [HeyPuter/everything](https://github.com/HeyPuter/everything/tree/97b07c0f16f0883b22348f0df52dd73bbb45fe8d), `97b07c0f16f0883b22348f0df52dd73bbb45fe8d` | README and root LICENSE | Root MIT, copyright 2026 Puter Technologies Inc. This is an applications monorepo, not an SEO skill package. No application source or dependencies are imported. Any later selected app/asset needs its own dependency and notice inspection. |
| [blader/humanizer](https://github.com/blader/humanizer/tree/a32f24407364c74c812b43c15926d638bee1e072), `a32f24407364c74c812b43c15926d638bee1e072` | SKILL.md version 4.0.0; license already preserved in candidate notice file | MIT, copyright 2025 Siqi Chen. The new original TypeScript pass records the pin and 26 semantic pattern IDs. Full required MIT notice is in `article-runtime-third-party-notices.md`. Pinning a string is not evidence that those patterns ran. |

Reproducible license links: [claude-blog LICENSE](https://github.com/AgriciDaniel/claude-blog/blob/4f9c2cb8fd17f594e868d6c2ce0e8fb2c971f987/LICENSE), [claude-blog NOTICE](https://github.com/AgriciDaniel/claude-blog/blob/4f9c2cb8fd17f594e868d6c2ce0e8fb2c971f987/NOTICE), [seo-skills README](https://github.com/Illyism/seo-skills/blob/a158c36a1c2c84a44ee7a1ae69c009caf73e1a35/README.md), [everything LICENSE](https://github.com/HeyPuter/everything/blob/97b07c0f16f0883b22348f0df52dd73bbb45fe8d/LICENSE), [humanizer LICENSE](https://github.com/blader/humanizer/blob/a32f24407364c74c812b43c15926d638bee1e072/LICENSE). These were read through the GitHub connector; public web open returned DisabledError. No installer was run.

## Runtime and evidence key

Paths are repository-relative, with library paths under `src/lib/` unless stated otherwise.

| Key | Actual implementation | Evidence and scope |
| --- | --- | --- |
| P | `article-pipeline-policy.ts`, `article-pipeline.server.ts`, `article-autopilot.server.ts`; frozen `article-pipeline-policy.sql` plus forward runtime candidate | Existing authenticated cron, leases, bounded stages and first-publication MYT reconciliation. Ten shared writing/revision attempts, ten separate review attempts and one hero attempt are finite allowances, not a guarantee of ten outcomes. |
| W | `product-article.functions.ts`, `article-editorial-autopilot.server.ts` | Actual existing model gateway and parsed drafts. Current catalog/snapshot facts and fetched approved source packs precede paid provider start; `omnicommerce-article-runtime-writing.test.ts` exercises the actual hub writer. |
| Q | `article-skill-registry.ts`, `article-skill-runner.server.ts`, `article-independent-review.server.ts`, `article-editorial-review.server.ts` | Existing private skill receipts now carry typed runtime evidence. Fresh separate review requires score at least 90, no quality/critical/style flags and supported source coverage, bound to the server-selected runtime fingerprint. |
| R | `article-runtime-policy.ts`, `article-runtime-evidence.server.ts`, `article-runtime-evidence.sql` | Fourteen registry capability definitions; twelve pre-review results because writing and periodic research have their existing separate receipts. Ten deterministic gates, pending fact-check and pending independent review do not misrepresent model review as already passed. Complete derived corpus includes manual and draft articles. |
| S | `article-style-policy.ts`, `article-agent-system-prompt.ts` | Bounded original prose edits with protected spans, deterministic flags and the existing fresh review for the remaining 26 semantic Humanizer categories. Full MIT notice and exact reviewed upstream pin are preserved. |
| G | `article-autopilot-gsc.server.ts`, `article-editorial-opportunities.ts`, `article-editorial-gsc-queue.ts` | Existing observed query visibility plus adjacent finalized 28-day page windows. Top-row coverage, missing data, dates and site-wide geography are explicit. No market-volume or live SERP claims. |
| M | `article-agent-memory.server.ts`; private `article_agent_memory.runtime_evidence` | Existing topic memory gains daily/weekly/monthly period claims, six-hour failed-attempt backoff and at most three attempts per period. No second scheduler or memory subsystem. |
| U | `article-public-evidence.server.ts`, `article-run-evidence-policy.ts`, `article-source-binding.server.ts` | Existing source/gallery fences and actual public HTTP/SSR/canonical/hero/schema receipts. Public availability and sitemap discovery remain distinct from indexing and rankings. |
| H | `article-hero-autopilot.server.ts` and runtime media gate | Existing approved gallery/brand media and separately capped hero attempt. Current runtime checks approved hero and descriptive title used for article alt text; no independent image-content accessibility audit is claimed. |
| O | `article-runtime-observation.server.ts`, `article-shortfall.server.ts`, admin route and existing transactional transport | Executable daily public sample, weekly/monthly paired-window planning reports, exact closed-day shortfall and confirmed-admin-only logical notices. Actual provider acceptance/delivery is not tested or claimed here. |

### Candidate validation

`article-runtime-r10-evidence.md` contains exact SQL/native hashes and the author-run results. Focused coverage is 88 distinct tests in 12 suites: the last broad run passed 87/88, then the remaining old four-argument source assertion was updated for the exact fifth stage-context argument and its full seven-test suite passed. Native PostgreSQL 17.6 covers source/author/content binding, manual and oversized/missing corpus entries, real review/publication fences, expiry, private ACLs, disjoint in-flight capacity, period claims, concurrent admin claims, role revocation and uncertain fail-stop. This is isolated candidate proof; independent pinned-commit review and exact integrated release gates remain separate.

## claude-blog: all 32 skills and brain entry

Each skill source is `https://github.com/AgriciDaniel/claude-blog/blob/4f9c2cb8fd17f594e868d6c2ce0e8fb2c971f987/skills/<name>/SKILL.md`; the brain source is `brain/SKILL.md`. This maps capability intent, not a claim that the upstream Python/scripts were installed.

| Capability | ILWIR implementation and runtime evidence | Remaining scope / acceptance |
| --- | --- | --- |
| `blog` orchestration | P + Q + M; durable stage, paid attempt and first-publication receipts | Frozen pipeline source approved. Runtime orchestration now has focused and native tests; independent review and deployed readback are separate gates. |
| `blog-write` | W + S + Q, generated draft and paid generation receipt | Current catalog and bounded retrieved source packs reach the existing writer before provider start. Two behavioral tests prove missing hub evidence consumes no writing allowance and valid evidence is supplied to the actual writer. Product guide length remains evidence-dependent. |
| `blog-rewrite` | Product refresh path in W, source binding in U, revision allowance in P | Owned drafts only; manual content remains protected. Weekly and monthly decay triage now executes and records a recommendation. Existing bounded owned-draft revision remains the only automatic prose repair; published/manual prose is not rewritten. |
| `blog-outline` | W prompt and structured editorial topic angle | The saved editorial brief and its angle gate are the original planning equivalent; no separate paid outline call or unsupported outline-quality score is claimed. |
| `blog-brief` | G topic selection; saved `editorial_brief`; R `brief_and_intent` | Exact brief/title/slug/angle binding exists in candidate. Live SERP/competitor gap research is unavailable without a separately authorized source adapter. |
| `blog-style` | S bounded edits and Q independent review | No learned author-specific voice profile shown. Preserve actual canonical author identity and never fabricate experience. |
| `blog-persona` | Existing writer audience/brand instructions; protected author values | No separate persona CRUD or tested persona evidence. Runtime can use explicit approved audience fields; persona claims need real evidence. |
| `blog-brand` | `article-agent-system-prompt.ts` and saved brief metadata | Existing ILWIR instructions cover voice/boundaries; no external BRAND.md auto-loader is required or installed. Retrieved material remains data. |
| `blog-strategy` | G + M + O partial planning/report data | Monthly strategy now executes in O with a period receipt, paired GSC windows, candidate gaps and decay triage. Organic revenue is explicitly unavailable until verified organic-session-to-authoritative-money attribution exists. |
| `blog-calendar` | P fair scheduled staging and M `next_review_at` | Operational calendar is present; dated editorial mix/calendar is partial. No new scheduler should be created. |
| `blog-cluster` | G safe sport/facet intent; R competing intent and public-link inventory | O persists safe sport/intent groups from observed GSC queries and candidate title coverage. Live SERP overlap, competitor clusters and a full hub/spoke graph require additional authorized observations. |
| `blog-discourse` | No fresh discourse adapter observed | Current GSC signals and evergreen seeds cannot be called trending. Public discourse research needs an approved fetch/search adapter, retrieval dates and geography. |
| `blog-notebooklm` | No NotebookLM dependency | Optional research organization, not necessary for article correctness. Existing private source receipts are the applicable equivalent; no NotebookLM output claimed. |
| `blog-analyze` | Existing readiness checks + Q; candidate R stage report | Preserve readiness ≥60 and stricter active hub/review gates. R persists exact stage evidence and Q binds the fresh review; no upstream score-equivalence claim. |
| `blog-seo-check` | Metadata/FAQ/canonical/source checks in Q/R/U | Runtime metadata validation is tested against the draft and binds author/FAQ/SEO fields; U continues actual public structured-data checks. Daily technical coverage is one rotating page plus all new publication receipts, not a whole-site audit. |
| `blog-factcheck` | Current catalog/snapshot rules, R fetched passages and Q source-coverage verdict | W now fetches and supplies bounded sources before paid generation, and Q receives current source evidence before independent review. A 900-character opening excerpt may miss the relevant claim: missing support must block, not imply full-source verification. |
| `blog-audit` | U per-article public probes; R complete inventory/corpus | O now executes a daily public probe and closed-day receipt reconciliation in the existing maintenance tick. Its explicit scope is one rotating page plus all new publication receipts; no full-site crawler is claimed. |
| `blog-cannibalization` | R complete title/slug and exact `intent_key` checks; G title overlap | Candidate covers local exact identity and declared intent. It is not semantic equivalence or SERP cannibalization proof. Ensure writers persist meaningful intent keys. |
| `blog-decay` | G current snapshot; O weekly summary | G fetches adjacent finalized 28-day page windows; O compares measured overlapping rows with minimum prior volume and a 30% decline threshold. Missing top rows stay unknown; recommendations are triage, not causal attribution. |
| `blog-geo` | Answer-first writing, FAQ, source passages, Q evaluation, U public schema | Citation readiness can be evaluated; actual AI mentions/citations require a provider observation. No live AI visibility metric is implied. |
| `blog-schema` | W FAQ/metadata and U public structured-data checks | Preserve visible-content agreement and real author/hero. No arbitrary invented schema entities or guarantees of rich results. |
| `blog-google` | G Search Console visibility and U public availability | URL Inspection, GA4 organic attribution, Keyword Planner, CrUX/PSI, NLP and YouTube are separate credentials/ownership dependencies. Never use restricted Indexing API for ordinary articles/products. |
| `blog-flow` | P/W/Q/U offer original research→write→verify loop | FLOW prompt content is CC BY 4.0 and is not copied or synced. No FLOW installation claimed. |
| `blog-multilingual` | R explicitly declares `en-MY`; Malaysian context in W | No multilingual publishing/translation parity implementation. Locale labels must not overstate evidence geography; SG content needs explicit scope if enabled. |
| `blog-translate` | Not implemented in inspected runtime | Conditional on target language approval, original-source revision binding and qualified review; no automatic translation rollout. |
| `blog-localize` | Existing MY sports/city context and no invented local supply; R locale stage | Current stage checks city context, not comprehensive localized currency/rules fidelity. Additional locales remain blocked pending suitable facts and review. |
| `blog-locale-audit` | No multilingual variants shown | Not currently applicable to a single en-MY article pipeline. If variants are introduced, add hreflang/canonical/translation-age parity tests. |
| `blog-image` | H existing approved media flow and hero receipts | Use existing adapter and paid allowance. No new Gemini SDK, installer or unsourced product image; actual gallery/revision provenance is mandatory. |
| `blog-chart` | No chart-rendering adapter shown | Conditional when real structured data supports a useful chart. Keep figures sourced, accessible and revision-bound; do not generate decorative/fabricated data. |
| `blog-audio` | No audio adapter or audio budget | Optional separate product capability, not needed for ten article publications. Requires explicit paid allowance and reviewed accessibility/hosting. |
| `blog-repurpose` | No article distribution adapter in this inspected slice | Campaign/journey owner handles authorized distribution, consent and transport receipts. Publication is not permission to send marketing. |
| `blog-taxonomy` | Sport/facet selection in G, article agent kind, current tags/categories in W | No general taxonomy cleanup or redirect rewrite. Existing URLs/manual labels stay protected; controlled taxonomy receipt remains partial. |
| `claude-blog-brain` (`brain/SKILL.md`) | P + M + Q/R private persistent evidence | Existing database/cron replaces the upstream Obsidian workflow for this application. No second vault, scheduler or separate agent runtime is needed. |

## seo-skills: all 30 skills

Each source is `https://github.com/Illyism/seo-skills/blob/a158c36a1c2c84a44ee7a1ae69c009caf73e1a35/<path>/SKILL.md`. All adaptations below are original; prompts were not copied.

| Exact skill path | ILWIR mapping and evidence | Remaining dependency / scope |
| --- | --- | --- |
| `seo/seo-autopilot` | P/U/G/M/O existing worker and receipts; R candidate | Daily technical, weekly paired keyword/decay and monthly strategy receipts now execute through the same leased maintenance tick. Organic revenue remains an explicit unavailable value pending the real attribution contract. |
| `seo/seo-roast` | U public probe, Q readiness, R inventory; owner integration reviews | Broader robots/crawl/UX/performance fixes require shared Agent03/release ownership. No revenue-ranked backlog without real revenue attribution. |
| `seo/blitz-seo` | G observed query opportunity; M topic review plan | Focused page work is possible. No Top-3/ranking guarantee or automatic backlink spend; manual pages require owner-controlled edits. |
| `seo/ahrefs-research` | G offers a narrower first-party visibility equivalent | No Ahrefs MCP/API adapter observed. Competitor traffic/backlinks and volume require authorized credentials, unit budget and observation receipts. |
| `seo/dataforseo-serp` | G safe intent facets; R anti-duplicate checks | No live SERP/volume/CPC adapter. Do not call heuristic clusters SERP overlap; approved DataForSEO or other real provider data remains conditional. |
| `seo/proof-kb` | U canonical product source fences; public-session snapshot; R source receipts | Strong applicable equivalent for current catalog/public facts. No fabricated first-hand proof cards; source-to-claim routing and scope must remain explicit. |
| `seo/vs-and-alternatives` | Existing narrow sports comparison authorities in W/R | No commercial competitor comparison route generator. Product switching/pricing claims require current sourced evidence; preserve existing URLs. |
| `seo/internal-linking` | R exact canonical/public inventory and fetched source link proof | New path can allow verified nonproduct links. Hub and product writers now receive verified sources; product candidates use at most two real public destinations sharing meaningful catalog-title terms. Tests cover unapproved/redirected links and the actual writer input. Full graph/orphan analysis is not implemented; manual content is protected. |
| `seo/domain-migration` | Existing canonical URLs preserved by U | No domain migration requested or implemented. Avoid redirect/slug changes and false zero-ranking-loss promises. |
| `seo/seo-title-optimization` | W title generation; R metadata bounds; G observed visibility | No live SERP-aware bulk title rewriting. Owned draft title changes still need independent review and source revision fences. |
| `seo/blog-refresher` | Controlled product revision in W/P, Q review | Weekly decline detection and bounded source/intent refresh recommendations now run. Automatic published-page edits and competitor top-ten comparisons remain conditional on reviewed source evidence and ownership. |
| `seo/block-ai-scrapers` | Existing app security/robots ownership outside this slice | Not automatically applicable: upstream HTTP-200 gating is not adopted and could conflict with public evidence/crawl access. No bot or access-control policy changes. |
| `marketing/customer-journey` | G observed intent and editorial audience; separate campaign lane | No five-stage observed buyer map in article receipts. Do not infer real customer research from generated personas. |
| `seo/aiseotracker` | Q/R citation readiness only | No AI SEO Tracker connection or live scans observed. Missing credentials are unavailable, never zero mentions. |
| `seo/ai-seo-report` | O operational report and G visibility | No live AI citation report without provider scans; report readiness and missing data accurately. |
| `seo/content-coverage` | G intent-safe differentiated queue; R duplicate/intent checks | O now persists observed-query candidate gaps, explicitly requiring brief/intent review. Competitor AI prompt/citation gaps require actual scanner data. |
| `seo/reddit-serp` | No Reddit discovery/posting adapter | Public research conditional; community posting requires explicit authorization and rule review. No autonomous posting from article task. |
| `seo/directory-submissions` | No directory-submission adapter | Product listing/distribution is separate scope with exact destination and authorization. No submissions made. |
| `seo/linkdr` | No managed-backlink purchase adapter | External budget/purchase approval dependency. Neither existing writing allowance nor SEO task authorizes backlink spending. |
| `seo/honest-link-outreach` | No outreach sends in article slice | Can draft approved-contact outreach in campaign lane; explicit message authorization and resolved recipients required. No fabricated relationships. |
| `seo/awesome-tools` | No Awesome Tools listing adapter | Optional external listing workflow; no application replacement or submission assumed. |
| `content/intro` | W answer-first instruction, S style pass, Q editorial check | Actual quality depends on fresh independent verdict. Prompt guidance alone is not measured intro quality. |
| `content/scribiz` | W existing approved gateway is the chosen writer | No Scribiz service integrated; reuse existing gateway and bounded spend. External credentials unnecessary for original equivalent. |
| `content/seo-blog-images` | H approved hero/gallery and R media gate | Screenshot/benchmark evidence is not fabricated. No image-placement audit beyond current hero/title checks yet. |
| `content/unslop-seo` | S bounded edits, Q semantic review, R source/corpus gates | Behavioral tests require zero semantic flags and supported source coverage, bind the server-selected fingerprint, and reject absent proof. Original implementation, not copied prompt; no authorship-detector claim. |
| `content/youtube-seo` | No YouTube publication or keyword adapter | Optional video scope, provider/channel authorization and real metrics needed. Not required for text article pipeline. |
| `copywriting/blitz-copy` | W useful product guidance and real source facts; Q | No autonomous sales/campaign copy rollout; separate campaign review and consent gates apply. |
| `copywriting/understand-customers` | Existing catalog and G query evidence, explicit audience brief | No interviews/testimonials collected or inferred. Approved first-party research would be an input, not invented persona facts. |
| `marketing/diff-marketing` | Source revisions and private operational reports | Release-to-distribution automation belongs to coordinated campaigns; code changes alone do not authorize customer messaging. |
| `marketing/parasite-and-pr` | No syndication or third-party posting adapter | Conditional authorized distribution with canonical and privacy checks. No copying benchmark proof or promises of fast rankings. |

## Humanizer 4.0.0 capability boundary

The new `ARTICLE_HUMANIZER_PATTERN_IDS` enumerates all 26 upstream pattern categories: empty contrast, repeated closer, empty aphorism, staged opener, unraised objection, forced triad, repeated opening, dash overuse, stacked qualifiers, hyphen pairs, missing actor, stock words, inflated significance, vague relationship, unsupported participle, sales language, borrowed authority, inflated simple verb, decorative bold, decorative heading, mismatched quotes, chatbot residue, knowledge guesses, heading echo, document narration and wrong reader.

The inspected TypeScript implements a limited deterministic subset and safe exact substitutions. It deliberately protects fenced code, blockquotes, links, URLs, double-quoted spans and inline code. The semantic remainder is routed to the existing independent model review, without a second style-model call. That review must return zero semantic style flags and supported source coverage, bound to the precise runtime fingerprint. Behavioral and native fixtures now establish the binding for the candidate. Production proof still requires real review receipts after controlled activation.

Regression coverage preserves protected factual/quoted/URL/code spans, detects structural residue, prevents a provider-selected trusted fingerprint, rejects unsupported source coverage and stale content/metadata/author evidence. Native tests include actual review/publication rejection and receipt expiry. No regex or model style verdict proves human authorship, and no claim should say that all prose is objectively “human.”

## HeyPuter/everything applicability

The reviewed README describes a broad collection of standalone applications. It is not an installable article-skill registry. The applicable ideas map to existing ILWIR infrastructure as follows; importing apps would duplicate the established stack.

| Application family / relevant idea | Existing ILWIR equivalent | Decision |
| --- | --- | --- |
| Documents, notes, records | W draft storage, M topic memory, Q/R private evidence | Keep current database-backed content and receipts; no Puter document/data store dependency. |
| Spreadsheet and chart tools | Admin article reconciliation and prospective evidence-backed charts | Use existing counts/report UI. No spreadsheet app imported; a future chart needs actual data and accessibility tests. |
| Photo/vector/creative editors | H approved media pipeline | Reference only; no source/assets copied. Existing media provenance and brand/author protections prevail. |
| Calendar, tasks and collaboration | Existing cron, pipeline leases, topic memory and project bus | Do not create a competing scheduler or second workflow system. |
| Email/contact applications | Existing transactional adapter for admin reports; campaign lane for marketing | Do not replace transport, import contacts or reuse customer audiences for operations alerts. |
| AI site builder and developer tools | Existing repository, reviewed commits and Agent05 release flow | No unreviewed installer, alternate deployment path or app rewrite. |
| Finance, CAD/engineering, games and unrelated productivity apps | No Article Brain requirement | Outside this slice. Their presence in the repository is not a runtime SEO capability or evidence of integration. |

## Remaining external acceptance and deliberate boundaries

- No actual provider review, charge, production publication, recipient send, Search Console account read, or complete-day ten-publication record was created by these fixtures. Activate only through the Agent05 code/SQL/flag/cadence sequence in the evidence handoff.
- First-party GSC query/page rows are a narrower original research equivalent. Full-market volume/difficulty, live SERP overlap, competitor backlinks, public discourse trends and live AI citation visibility require authorized sources, credentials and explicit bounded call policy. Their absence is not reported as zero.
- Monthly strategy executes, but organic revenue remains unavailable until a verified organic session can be joined to authoritative live transaction and refund facts. Article clicks or generic campaign attribution are insufficient.
- Originality is exact normalized five-word shingle overlap; cannibalization is complete title/slug plus explicit intent-key collision, supplemented by existing safe topic selection. Neither is semantic similarity or a live SERP overlap proof.
- Fetched passages are bounded to 900 characters and may not contain the relevant fact. Independent review must reject unsupported claims; a reachable URL alone does not prove an assertion. The reviewed authority allowlist expires after its fixed 90-day review window.
- Daily public checking is one rotating existing page plus all new publication receipts. Published inventory above 1,000 is explicitly incomplete for weekly/monthly planning. Complete originality uses the separate full database corpus; missing or oversized corpus entries block rather than truncate-pass.
- Current locale is en-MY. Translation, multilingual parity, additional regional claims, audio/video, fabricated charts, external listings/backlinks and outreach are not silently enabled by an article implementation. Any future applicable work needs real source/owner/provider inputs and its own acceptance evidence.
- Scoped implementation extends existing runners, budget ledger, gateway, topic memory and transport. No upstream installer, application import, competing job system or customer marketing audience was introduced.
