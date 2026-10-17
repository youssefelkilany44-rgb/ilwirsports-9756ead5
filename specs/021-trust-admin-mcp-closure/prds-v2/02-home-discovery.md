# PRD 02 — Home, Discovery, SEO & Advertising (BRD + PRD)
Version 2.0 · 2026-10-17 · Status: partial · Owning specs: 007, 016, 018, 020, 021 · Owner gates: counter/player policy, content execution, data cleanup, Publish
Live baseline: e9d1a328 (recorded, not freshly measured) · Supersedes: _superseded-2026-10-16/prds/02-home-discovery.md
Repository root: D:/app/ilwirsports2/_codex_work/phase-c-0929/. This is a source-backed specification, not deployment proof.

## 0. TL;DR (5 lines max)
- 021 makes public numbers reproducible, ads invisible on failure, city copy honest and first-paint language deterministic.
- “Open sessions” means visibility public AND status scheduled/live AND start_at >= the same asOf; past-started live sessions do not count.
- Home and /play consume one count snapshot, not two independently timed/cached queries or one capped card list.
- Public SEO must describe reachable content, real inventory and real supported language twins, without fake proof or official-status claims.
- Broad navigation/content-engine/SEO expansion is next; Deen and private messaging are never advertising inventory.

## 1. Business context (BRD)
### 1.1 Problem statement
- Owner wants Phase D5 trust leaks closed: inconsistent counters, hardcoded geography, public QA items and failure ads (spec.md:24-39).
- Home counts every session at src/lib/home.functions.ts:284-290; /play separately counts every session/profile at src/lib/play-page.functions.ts:27-38.
- HomeIntro's city list and “verified venues” wording are hardcoded, not evidence of a visitor's location or verified inventory (src/components/home/HomeIntro.tsx:38-41).
### 1.2 Business objectives
- Correctness: same-snapshot Home and /play counts match in every acceptance comparison, including exact boundary instants.
- Trust: zero QA products, public advertising error frames, fake metrics, unsourced venue verification or false locality claims on tested surfaces.
- Reachability: public discovery and truthful metadata remain available to guests/crawlers without weakening private-data controls.
### 1.3 Why now / unlock / cost
- Numbers visible on the first screen are independently checkable; contradictions undermine every later membership or commerce claim.
- The work unlocks credible discovery acceptance; no conversion lift, revenue forecast or fabricated user research is asserted.
### 1.4 Constraints
- Constitution III/V require sanctioned public projections and distinguish failed reads from zero; I/IV/XV keep runtime proof separate.
- VII/XIV bind covered-knee sports imagery, one primary action, readable contrast and first-class 375px layouts.

## 2. Users & jobs-to-be-done (personas table: persona | JTBD | pains | trust needs)
| Persona | JTBD | Pains | Trust needs |
|---|---|---|---|
| First-time guest | Find a real upcoming sports session | Inflated totals and empty local list | Exact scope, honest zero, next action |
| Returning player | Resume relevant discovery | Lost filters/scroll and wrong city | Persisted intent, clear distance context |
| Host | Bring players to an eligible session | Hidden discovery entry or stale share preview | Stable link and current facts |
| Search visitor | Answer a sport/city question | Boilerplate hubs and dead links | Useful real content and accurate metadata |
| Advertiser/operator | Show a legitimate filled placement | Failure frames damage the brand | Consent/policy controls and staff-only diagnostics |

## 3. Current state (what is shipped, file:line; what live QA found; ledger status table)
| Surface | Verified source fact | Evidence status |
|---|---|---|
| Home | Feature-gated route, HomeIntro and feed components exist | src/routes/_tabs.index.tsx:22-49,74-135 |
| Counters | Home caches unfiltered sessions; /play queries independently | src/lib/home.functions.ts:284-290; src/lib/play-page.functions.ts:33-38 |
| Home feed | Future start filter plus not-cancelled, limit-based feed | src/lib/home.functions.ts:136-142; not exact public counter semantics |
| “Live” rail | Defined as next 90 minutes in source | src/lib/home.functions.ts:341-343; not status=live counter authority |
| Discover | SSR deadline/fallback and indexed rails | src/routes/discover.tsx:18-44,65-86 |
| Discovery rails | Only scheduled public future sessions | src/lib/discovery-rails.functions.ts:153-158; predicate differs from requested scheduled/live |
| City SEO | Explicit public session projection and scheduled future filter | src/lib/seo-public.functions.ts:116-122 |
| Adsterra | Public failure card and retry diagnostics rendered | src/components/ads/AdsterraNativeBanner.tsx:231-280 |
| Static guides | Blog index contains fixed POSTS entries | src/routes/blog.index.tsx:5-115; empty articles table does not mean no guides |
| CMS article | Timeout/backend hiccup becomes notFound | src/routes/blog.$slug.tsx:17-33; error versus missing must be reconciled |
| Locale heads | Regional city pages build canonical/hreflang | src/routes/$locale.$sportCity.tsx:46-90; live head parity UNVERIFIED |
- R1 C8 records broad SEO DONE versus historical canonical/hreflang failures; current source head builders must be re-tested rather than declared absent.
- R1 C7 records QA product leakage despite catalogue DONE; public product exclusion is a shared commerce dependency, not a Home-only CSS filter.
- Historical Home cold LCP 4.7–5.7s is F-005, not a newly measured current value (research/R1-user-evidence.md:120-136).

## 4. Competitive & best-practice benchmark (matrix ✅/⚠️/❌ vs 4–7 products + patterns to copy + anti-patterns) [cite]
Key: documented reflects R2's cited evidence, not a fresh competitor audit; unknown makes no feature claim.
| Pattern | ILWIR | Pickleheads | Playtomic | Reclub | Plei | Spond |
|---|---|---|---|---|---|---|
| Public useful discovery | Existing routes | Documented [1] | Find-match flow [2] | Public meets [3] | Find/reserve [4] | Public beta [5] |
| Reproducible counts | Partial, wrong predicate | Local counts including zero [1] | Registered team lists in R2 | Unknown | Unknown | Unknown |
| Guest entry | Existing public tabs | Documented [1] | Account to join [2] | Public meet facts [3] | Public product page [4] | Public signup [5] |
| Empty-result recovery | Sessions handoff needed | Unknown | User-controlled distance in R2 | Unknown | Unknown | Unknown |
- Copy real local inventory, visible per-player facts, zero-friendly status and direct recovery links [1][6].
- Avoid invented popularity, hardcoded “near you”, unfilled ad error frames, and duplicate city templates without substantive content.
- SEO and ad recommendations are technical implementation guidance [7][8][9], not a guarantee of ranking or advertising approval.

## 5. Scope
### 5.1 In scope (v1 = spec 021 slice)
- Shared count definition/snapshot, neutral-or-real city, collapse unfilled/failed/disabled/blocked ads, honest h1 and public QA exclusion verification.
- Session radius recovery is specified here as the cross-area handoff; implementation remains PRD 03's sessions owner.
- Root locale integration consumes PRD 01 AUTH-FR-01..04 without duplicating locale state.
### 5.2 Next (v2, future spec)
- Proposed 025-discovery-content-seo: complete hub metadata/content quality, navigation ≤5, scroll/filter restoration, editorial article engine and recommendations evaluation.
- Full performance optimization is next after measurement; PHD5-004 is record-only unless explicitly promoted with new scoped evidence.
### 5.3 Non-goals
- No venue marketplace, invented courts/prices, guaranteed search ranking, fake review/social proof, or automatic external content publication.
- No ad slots in Deen, prayer overlays, chats/DMs/support, auth/account, cart/checkout or payment surfaces.
### 5.4 Parking lot
- QA/test data cleanup requires owner authorization; exact players metric exclusion policy remains open rather than guessed.
- Adsterra removal versus retained filled inventory is owner policy; collapse-on-failure is already resolved and not blocked by that choice.

## 6. Key features (feature list with one-paragraph behaviour each)
- Public truth snapshot: exact aggregate with one UTC asOf, a shared cache identity, age and state; surfaces cannot relabel totals or approximate card lengths as open sessions.
- Discovery continuity: a visitor can choose sport/area/time and reach a real result or a clear broaden/show-all/host option; denied location is not silently “KL”.
- Clean presentation: unavailable ads collapse for public viewers; any staff diagnostics are authorized and separate from consumer layout.
- Search-ready public pages: canonical, language alternatives, social images and JSON-LD describe the same visible real page; unknown IDs are not success-shaped pages.
- Editorial integrity: static and CMS guides are distinct sources; content generation remains draft/review-first and never fabricates experts, venue validation or results.

## 7. User flows (numbered happy path + alternate + failure paths per flow; mermaid flowchart allowed)
1. Guest opens / → gets translated intro and count snapshot → chooses Find sessions → sees eligible public results.
   - Alternate: guest selects a city manually rather than granting location; label says selected city, not detected location.
   - Failure: count read fails → count unavailable/omitted, never zero; discovery links remain usable.
2. Guest opens /play → receives same snapshot as Home → taps Find a session → public session hub.
   - Alternate: ad fills only on permitted consented placement → clearly labeled advertisement.
   - Failure: ad fails/blocked/no-fill/disabled → no label, frame, retry button, reserved gap or ad diagnostic announcement.
3. Searcher opens a sport×city URL → reads useful local content → follows an actual eligible session or host action.
   - Alternate: no inventory but valid editorial value → truthful empty content and related choices; indexing eligibility follows approved content policy.
   - Failure: invalid slug is real 404; transient provider failure is unavailable/retry, not false nonexistence.
4. Returning player filters a long list → opens card → returns → selected filters/tab and content-ID anchor restore after data settles.
   - Alternate: anchor item removed → nearest surviving item with explanation, not stale pixel coordinates.
   - Failure: no sessions in radius → user chooses Widen radius or Show all; never widen silently or claim guaranteed results.
5. Editor prepares an article → validates source facts → reviews draft → owner-authorized publication → sitemap/public readback.
   - Failure: no admin session or content evidence → task remains blocked; no fabricated article inventory.

## 8. Screen-by-screen UX spec
Binding contract for each H-screen: loading skeleton never flashes “none”; empty is authorized successful absence plus next action; error says what failed and offers retry; restricted is a sign-in/role explanation; success uses server-confirmed facts; offline labels cached age and cannot claim freshness.
At 375px all screens use 16–20px gutters, ≥44px controls, no page overflow and safe bottom space. At ≥1024px content is bounded, columns preserve DOM order. All support seven UI locales, ar/ur logical RTL, isolated dates/fees/URLs, visible-label names, AA light/dark contrast, keyboard focus and reduced motion.
### H01 — / Home (src/routes/_tabs.index.tsx:74-147)
- Purpose/entry: public front door from search/nav/share; primary Find a session; secondary clubs, compete, store and guides.
- 375px order: brand/region → one h1 and factual introduction → primary CTA → explicit-scope counts → nearby/upcoming rails → real clubs/compete/store → helpful links.
- Desktop: intro/count summary beside discovery controls; bounded rail/card grids, not stretched empty slabs.
- Components: HomeIntro, PremiumSessionCard, StackedDiscoveryRail, GlobalProofTiles, RegionPicker and DiscoveryPrefsSheet (imports at :11-49).
- Loading retains intro and skeleton; empty names filter scope and discovery action; error preserves static links; guest is not restricted; success shows snapshot age; offline never says live.
- Copy/trust: “Open public sessions” with exact scope; “Choose your area” if absent; remove unsupported “verified venues” and implied nationwide activity.
### H02 — Home region/preferences sheet (same route; RegionPicker and DiscoveryPrefsSheet)
- Purpose: set area/sport without coerced GPS; primary Apply; secondary Use location/Clear/Cancel.
- 375px bottom sheet: title → manual area → optional location request → sport/distance preferences → apply; desktop centered dialog with same order.
- Loading preserves choice; empty options provide neutral browse; error is inline; restricted browser permission gives manual choice; success updates relevant query keys; offline local choice says not refreshed.
- Focus traps inside sheet then returns to trigger; no location permission on mount; RTL labels mirror but coordinate/number text does not.
### H03 — /play (src/routes/play.tsx:57-79,137; src/lib/play-page.functions.ts:27-83)
- Purpose: public action landing; primary Find a session; secondary real store/social/install links.
- 375px: brand/h1 → same public count snapshot → action grid → legitimate sponsors → permitted filled ad → trust/footer; desktop max-width action grid.
- Loading count skeleton, empty count is real zero, error hides only failed data, guest has no account restriction, success uses common asOf, offline shows unavailable count.
- Replace “Near you in KL” unless user selected KL, and “Members only” unless store authority actually requires membership.
- Existing public links come from validated configuration; no new social/community URL is invented in this specification.
### H04 — /discover (src/routes/discover.tsx:18-86)
- Purpose: taxonomy and indexed listings; primary choose a relevant discovery result; secondary existing sessions map link (map implementation owned by sessions).
- 375px: title/context → sport/city choices → latest eligible sessions/clubs/articles → related links; desktop grid with clearly named rails.
- Loading static taxonomy is labeled browse content, not fresh trends; empty result provides sessions/host route; error offers retry; guest allowed; success avoids unsourced “popular”; offline cached rails indicate age.
- DiscoveryRails is existing component; do not describe fallback taxonomy as live local inventory.
### H05 — /$locale market home (src/routes/$locale.index.tsx:18-80)
- Purpose: localized market entry; primary choose supported sport/city; secondary language navigation and unprefixed home.
- 375px: language/market label → one h1 → factual intro → real sport/city links; desktop bounded taxonomy columns.
- Loading does not switch to English; empty market availability is honest; invalid locale handled by PRD 01; restricted has no login gate; success preserves route language; offline keeps readable static content.
- Market content is not evidence of operating communities there; no false geographic service claim.
### H06 — /sports-malaysia and sport-country landing family
- Source shells: src/routes/sports-malaysia.tsx:25-79; src/routes/futsal-malaysia.tsx:25-36; SportLanding imported at :2.
- Actual family includes badminton-malaysia.tsx, football-malaysia.tsx, padel-malaysia.tsx and pickleball-malaysia.tsx; each uses its own factual sport title, not a fabricated result list.
- Purpose: explain supported sport discovery; primary Find sessions with actual sport filter; secondary host and useful guides.
- 375px: breadcrumb → h1 → real sport explanation → eligible listings if available → hosting → FAQ; desktop editorial column plus live list.
- Loading/empty/error/restricted/success/offline follow binding contract; empty inventory never means “Every sport. Every week” as an activity guarantee.
- “Two taps”, default no-clash prayer guarantees and nationwide session claims in existing copy require behavioral proof or replacement with modest feature descriptions.
### H07 — Static sport×city family, e.g. /badminton-petaling-jaya and /padel-subang
- Source: src/routes/badminton-petaling-jaya.tsx:25-36 and src/routes/padel-subang.tsx; shared PublicCityPage and getCitySeoData.
- Purpose: answer a genuine city/sport need; primary View matching sessions; secondary broaden region/host/guides.
- 375px: city/sport h1 → verified editorial facts → actual future public sessions → permitted public clubs → questions; desktop content/list columns.
- Loading keeps subject; empty says no eligible sessions, not no venues; error preserves retry; guest public; success matches list/query scope; offline labels data age.
- Every family member must be enumerated from route registration at execution; no mass generation or indexability approval by pathname count alone.
### H08 — /$locale/$sportCity (src/routes/$locale.$sportCity.tsx:7-26,46-104)
- Purpose: localized H07 equivalent; primary matching listing action; secondary existing language twin.
- 375px/desktop layouts follow H07 with translated route-owned headings and same factual inventory; route prefix wins this navigation under PRD 01.
- Loading/error/empty stay translated; invalid slug 404; restricted private entity omitted; success canonical self-references real page; offline not reclassified as an empty market.
- Canonical/hreflang targets must resolve and be reciprocal; do not advertise every regional registry locale as translated UI support.
### H09 — /blog index (src/routes/blog.index.tsx:5-115)
- Purpose: discover sports guides; primary open article; secondary sport/city navigation.
- 375px: back/title → actual static/CMS article sections → cards with factual title/date/excerpt; desktop two/three-column cards.
- Loading affects dynamic section only; empty CMS section does not erase static guides; error says CMS unavailable; public access remains; success links to real article route; offline cached editorial text remains readable.
- No fake readership count, expert endorsement or generated “updated today” date.
### H10 — /blog/$slug CMS reader (src/routes/blog.$slug.tsx:17-104)
- Purpose: read a published guide; primary relevant next discovery action; secondary related guides/share.
- 375px: back/breadcrumb → one h1 → actual author/date → hero → readable body/FAQ → related links; desktop main text plus nonintrusive related navigation.
- Loading is article skeleton; missing publication is genuine 404; transient read error is unavailable/retry rather than false 404 in target behavior; restricted draft never public; success uses real dates; offline indicates cache.
- Sanitize authored HTML at owning boundary; no invented datePublished fallback to current time or fabricated author credentials.
### H11 — Static blog article routes
- Existing files: blog.best-futsal-courts-kuala-lumpur.tsx, blog.padel-malaysia-2026-guide.tsx, blog.how-to-host-your-first-sports-session.tsx, blog.badminton-petaling-jaya-courts.tsx.
- Existing files: blog.padel-subang-where-to-play.tsx, blog.sports-community-malaysia.tsx, blog.women-sports-malaysia.tsx, blog.sports-near-me-malaysia.tsx.
- Existing files: blog.subang-futsal-playbook.tsx, blog.kl-padel-court-guide.tsx, blog.pj-badminton-hall-reviews.tsx, blog.sunway-pickleball-scene.tsx.
- Existing files: blog.bangsar-running-routes.tsx, blog.halal-sports-nutrition-malaysia.tsx, blog.match-day-prayer-scheduling.tsx, blog.futsal-tactics-5-a-side-guide.tsx.
- Each listed route has H10's reading layout but static loading is not a DB spinner; source facts must be reviewed per article before claiming venue/pricing accuracy.
- Each route's primary action is its relevant sports/hosting destination, not an invented universal sales CTA; restricted state applies only to nonpublic linked actions.
- Empty sections are omitted, actual rendering errors retry, success is readable static content, offline works only for cached assets; shared RTL/a11y applies to each route.
### H12 — /authors/$slug (src/routes/authors.$slug.tsx:64-79,135-145)
- Purpose: identify actual editorial attribution; primary view a real authored article; secondary return to guides.
- 375px: back → name/h1 → verified bio → actual published articles; desktop bounded author summary plus list.
- Loading skeleton; empty no articles yet; unknown author 404; read error retry; public bio only; success no invented credentials; offline stale list labeled.
### H13 — /about and /contact (src/routes/about.tsx:7-25,48; src/routes/contact.tsx:7-29)
- About: brand purpose → factual values/capabilities → public discovery CTA → policy/contact links; primary Explore sessions.
- Contact: purpose/title → actual supported contact methods → expected next action without invented SLA; primary contact the verified support channel.
- 375px stacked readable blocks; desktop bounded editorial layout; static loading is immediate; empty contact configuration says unavailable; error offers alternate real channel; private account context never exposed; success means navigation/request acknowledgement, not human reply; offline provides existing readable details.
- Keep language respectful, contrast AA and directional navigation mirrored; no community totals, awards, partnerships or guarantee claims without source.
### H14 — /faq alias and public error/not-found
- /faq redirects to /settings/support/faq, not a public FAQ page (src/routes/faq.tsx:3-12); auth gate behavior must be explained, not advertised as public AEO content.
- Alias primary is navigate; fallback readable link; 375px/desktop status only; loading/offline/error distinguish failed navigation from missing FAQ.
- Root 404 source: src/routes/__root.tsx:169-199; primary Go home; secondary Find session/Guides; genuine 404 and noindex, not blanket localized redirect.
- Preserve a single h1, focus the error heading and keep original supported locale; never silently describe a provider outage as no records.
### H15 — Advertisement placement state on permitted public pages
- Source: src/components/ads/AdsterraNativeBanner.tsx:185-280; root exclusion boundary src/routes/__root.tsx:700-720.
- Filled: clear network-appropriate label and visually distinct card with no disguised navigation; Google labels use “Advertisements” or “Sponsored Links” [8].
- Loading/no-fill/error/disabled/blocked/offline: public layout has zero visible wrapper/label/gap/alert/retry; internal vendor host may exist invisibly if required but cannot be a failure card.
- Restricted staff diagnostic: authorized opt-in debug only; never make consumer chrome wait for a role read or expose script diagnostics publicly.
- At 375px no ad overlaps nav/CTA; desktop same policy; no animation/auto-scroll; no ads or tracking loaders on Deen/private communications.

## 9. Design preferences (luxury obsidian/gold/emerald tokens, typography, spacing, motion ≤200ms, imagery modesty (Constitution VII; knees covered), one primary CTA per view, light-mode contrast, no pop-ups in money flows)
- Existing semantic obsidian/gold/emerald tokens, restrained surfaces, 8px spacing and readable body copy; avoid excessive micro-uppercase text.
- Count labels remain visible with scope and age; gold styling cannot make unproven stats look authoritative.
- Use a single primary discovery action; ad placement is never styled as that action and never overlays commerce or messaging.
- Motion ≤200ms, reduced-motion safe; sports people imagery must cover knees and reflect real product context without fake endorsements.

## 10. Functional requirements
| ID (AREA-FR-nn) | Requirement (MUST/SHOULD) | Priority P0/P1/P2 | Source (ledger/finding) | Acceptance (Given/When/Then) | Release (021 / next) |
|---|---|---|---|---|---|
| HOME-FR-01 | MUST use exact original open-session predicate and same asOf | P0 | 021 FR-003; explicit owner instruction | Given public scheduled/live rows at, before and after asOf, When counted, Then only start_at>=asOf rows count and past-started live is excluded | 021 |
| HOME-FR-02 | MUST share one aggregate snapshot/cache path across Home and /play | P0 | 021 FR-003; COUNTERS | Given same scope and snapshotId, When both pages render, Then value/asOf/definitionVersion match and no card-limit count is substituted | 021 |
| HOME-FR-03 | MUST distinguish zero, unknown, error and stale counts | P0 | Constitution V; 021 FR-004 | Given one count query fails, When UI renders, Then only that metric is unavailable and never becomes zero or an old unlabeled success | 021 |
| HOME-FR-04 | MUST use actual/selected city or neutral copy | P0 | 021 FR-005; R1 §2 | Given no location/profile city, When Home and /play render, Then neither claims the visitor is in KL or near a default city | 021 |
| HOME-FR-05 | MUST collapse all public ad failure/unfilled states | P0 | 021 FR-006 | Given timeout, script error, consent denial, no fill or blocker, When H15 renders, Then no failure text, label, alert, retry or reserved gap appears | 021 |
| HOME-FR-06 | MUST exclude QA products at every public boundary | P0 | 021 FR-007; REQ-STR-04; C7 | Given known QA product records, When Home/store/search/PDP/sitemap/JSON-LD load, Then no QA item is listed or publicly reachable | 021 cross-area |
| HOME-FR-07 | MUST provide explicit radius recovery via sessions owner | P1 | 021 FR-008 | Given successful radius-zero result, When Widen radius or Show all is chosen, Then filters change explicitly and any eligible wider results appear | 021 via PRD 03 |
| HOME-FR-08 | MUST render one h1 on scoped public views | P1 | PHD5-002; 021 FR-010 | Given Home, /compete or membership view, When inspected after hydration, Then one semantic h1 remains without removing meaningful section headings | 021 scoped handoff |
| HOME-FR-09 | MUST supply truthful head/canonical/hreflang/JSON-LD | P1 | ORL A1/A2/H2; REQ-SEO-01; OL L130/L186 | Given a supported public page, When raw HTML and linked alternates are fetched, Then metadata matches visible facts and only real reciprocal twins are emitted | next 025; verify existing now |
| HOME-FR-10 | MUST preserve public reachability and real 404s | P1 | OL L129/L186; FR-016-30..33 | Given guest and nonsense path, When requested, Then real public content renders without login and unknown content returns honest not-found | next 025; regression now |
| HOME-FR-11 | SHOULD restore filters/tab and content-ID scroll anchor | P2 | OL L045/L046 | Given selected filters and opened card, When returning after refetch, Then same filters and nearest valid anchor are visible | next 025 |
| HOME-FR-12 | MUST review article facts before publication | P1 | ORL H1/H2; OL L130 | Given generated/static editorial copy, When published, Then sources/date/real content are checked and no fake venue, metrics, credentials or automatic current date is introduced | next 025 |
| HOME-FR-13 | MUST exclude worship/private/transactional routes from ads and ad loaders | P0 | REQ-DEN-01; REQ-SEO-02; PRD 12 | Given direct or SPA entry into /deen or a private chat, When root runs, Then no ad request, placement or carry-over callback emits there | 021 privacy regression; wider changes next |
| HOME-FR-14 | SHOULD keep primary mobile navigation ≤5 with reachable overflow | P2 | OL L096 | Given 375px main navigation, When rendered, Then ≤5 primary tabs have 44px targets and secondary areas remain reachable | next 025 |
| HOME-FR-15 | MUST avoid fabricated professional-brand proof | P0 | OL L130; Constitution V/VII | Given count/venue/price/claim lacks evidence, When any page/meta renders, Then it is omitted or qualified, not invented or called verified | 021 scoped copy; broader audit next |
| HOME-FR-16 | MUST use PRD 01 request-owned locale and responsive accessible states | P0 | PHD5-003; OL L124/L125/L133 | Given localized guest routes in ar/ur, When SSR and first client render at 375px/desktop, Then text/dir match without overflow or unlabeled actions | 021 root regression |

## 11. Non-functional requirements (security/RLS/column grants, privacy/PDPA, performance p75 targets, SSR determinism, i18n/RTL, a11y WCAG 2.2 AA, observability, idempotency for money)
- Public reads use allowlisted projections; counts reveal no participant contact, QR token, private session existence or account lookup data.
- Performance targets (not current claims): p75 LCP≤2.5s, INP≤200ms, CLS≤0.1; failed-ad collapse must not create late user-visible layout jumps.
- SSR is deterministic in language/time/counters; asOf and root locale come from serialized request/snapshot data, not client Date.now/navigator during hydration.
- WCAG 2.2 AA with ≥44px product controls, valid headings and descriptive link names across all seven UI locales.
- Observability records count read failures and definition/snapshot version without PII; no ad or page-event observability on Deen.
- Advertising consent/route exclusion checked before script loading; route changes cancel or ignore pending ad callbacks.

## 12. Data & technical design (tables/columns from types.ts, RPCs, server fns, MCP tools, events; what changes)
- Existing inputs: sessions visibility/status/start_at; profiles identity; play_page_config key/value; public product views and articles publication state.
- Existing Home reads: src/lib/home.functions.ts:85,136-147,284-290; PlayPageStats contains nullable counts/degraded at src/lib/play-page.functions.ts:13-17.
### Proposed shared public stats contract
- Proposed src/lib/public-discovery-stats.server.ts exports getPublicDiscoverySnapshot(scope), consumed by both existing server functions; no duplicate aggregate SQL/query builders.
- Exact predicate: visibility = 'public' AND status IN ('scheduled','live') AND start_at >= :asOf.
- :asOf is a single validated UTC instant chosen server-side for a shared snapshot; equality counts, one millisecond before does not.
- Do not substitute status not-in(cancelled,completed), next-90-min “live”, end_at>now, or a separately captured timestamp per subquery.
- Past-started live remains excluded unless an explicit owner decision creates a new versioned definition, label and test; no unilateral expansion.
- Proposed output: {snapshotId, definitionVersion, asOf, expiresAt, scope, openSessions:{state,value}, players:{state,value}}; value is null unless a successful exact count produced it.
- Use one global 60s count snapshot for the global figures on both pages; scope is explicitly global, not radius/user-city dependent.
- If a future city count is introduced, it has separate scope/key/label; do not compare city totals to global totals or silently alter the original figure.
- All subqueries in a snapshot use the same asOf; Home/Play reuse its identifier. Crossing expiry legitimately yields a new snapshot; tests pin/fetch the same snapshot rather than requiring impossible equality across database writes/time boundaries.
- Failed refresh may present a labeled stale prior snapshot or unavailable state, never silently claim freshness or create a new snapshot with old values.
- Player definition decision: prefer hide until approved; one shared exact query after policy is chosen. Do not guess test/orphan exclusions or relabel orphan users as test (OL L112).
### Query and publishing boundaries
- Do not derive counts from Home's limited session list or discovery rail ranking; keep exact aggregate and selected cards distinct.
- QA products must be suppressed by authoritative catalogue/readiness data and all public readers, including direct PDP and sitemap; no slug-only UI patch.
- Migrations only if proven needed for a durable test flag/shared aggregate; forward-only, owner applies with lock_timeout≤8s.
- Article errors should distinguish not_found from unavailable in next 025; existing CMS timeout-to-404 behavior is verified source, not endorsed behavior.
- Locale comes from PRD 01 serialized root provider; SEO locale serializers receive explicit language/market, not global state.
- No new MCP tool is needed for baseline public stats; existing discovery tools must use approved projections without making private data public.

## 13. Edge cases & alternative scenarios (≥10 per area; think one step ahead: concurrency, refunds, timezones/prayer times, deleted users, role changes mid-session, slow network, duplicate taps, locale switch, guest→signed-in)
1. Public scheduled session starts exactly at asOf: include; explicit equality test.
2. Public live session started one millisecond before asOf: exclude, even if still active.
3. Future completed/cancelled/draft session: exclude even with future start time.
4. Future private/invite-only scheduled/live session: exclude without revealing its existence.
5. Null/invalid start time: does not match; never coerce to now.
6. Home and /play cross a cache expiry: show each asOf, compare only shared snapshot; no forced stale merge.
7. Session cancellation after cached read: next snapshot changes; cached scope/age remains visible and detail rechecks authority.
8. Counter query error versus zero rows: unavailable versus 0, independently per metric.
9. Location denied/unavailable: manual area or neutral global discovery, not KL or estimated “nearby”.
10. Empty radius with real distant sessions: widen/show-all explicit; beyond-radius count uses same eligible predicate and scope.
11. Ad blocked before load, after timeout or after SPA route change: public wrapper absent and no stale callback inserts on Deen/chat.
12. Staff role read fails: never expose diagnostic ad card under assumed staff state.
13. QA product guessed by direct slug: public not-found/noindex and no structured-data leak.
14. Localized URL conflicts with saved language: PRD 01 route-navigation precedence without overwriting saved choice.
15. Unknown city/slug: actual 404; valid city with no sessions: true empty content, not fabricated venue inventory.
16. CMS article read timeout: unavailable, not false deletion in target behavior; next 025 owns change.
17. Filter return after anchor deleted: nearest stable content ID; never restore arbitrary pixel offset before data settles.
18. Guest→signed-in: public count remains global; personalized rails rekey by identity without affecting public truth.

## 14. Dependencies (other areas/PRDs, owner gates, external providers)
- PRD 01 owns request locale; PRD 03 owns sessions radius UI; PRD 04 owns club official/directory distinction and cleanup.
- Store buyer/staff areas own authoritative QA hiding; this area verifies Home/discovery/search/SEO propagation.
- Admin authority owner supplies canonical staff check for optional diagnostics; scope does not grant store_manager blanket admin.
- PRD 12 requires no Deen ads or tracking; PRD 11 excludes private communications advertising.
- Owner approves data cleanup, actual content-engine run and Publish; no agent message or publication is authorized by this plan.

## 15. Metrics (North Star, inputs, guardrails; each with source table/event "exists file:line" or "missing")
- North Star: consistent actionable public discovery; release acceptance measure is same-snapshot count equality, not invented MAU.
- Exists: Home sessions aggregate at src/lib/home.functions.ts:286-290 and Play stats at src/lib/play-page.functions.ts:33-38; both currently have wrong semantics.
- Exists: generic analytics persistence src/lib/analytics.ts:195-226; using it requires privacy route exclusion and never applies to Deen.
- Proposed/missing: shared snapshotId/definitionVersion contract and count-mismatch test artifact; no production dashboard is claimed.
- Guardrails: zero QA leakage, zero ad failure DOM/gap, zero false city claims and zero worship/private ad requests.
- Performance: collect p75 only from defined permitted sources/sample; historical F-005/PHD5-004 values are findings, not current percentile baselines.

## 16. Risks (likelihood × impact, mitigation)
| Risk | Likelihood × impact | Mitigation |
|---|---|---|
| Count silently includes past live | High × High | Exact predicate and one-millisecond negative fixture |
| Same definition but different snapshots still disagrees | High × High | Single service/cache/asOf contract and boundary-aware acceptance |
| Failure ad leaks via shared root | Medium × High | Pre-loader route policy and SPA navigation test |
| City SEO copy sounds like real local inventory | High × Medium | Content/inventory separation and claims audit |
| Broad SEO redesign expands 021 | Medium × High | Only trust fixes now; editorial/metadata expansion next |
| QA hiding only filters Home cards | High × High | Direct URL/search/sitemap/JSON-LD checks at authoritative seam |

## 17. Open questions / owner decisions (only genuinely open; cite contradiction IDs)
- Players: approve exact public definition and test/orphan treatment; pending approval omit metric rather than invent legitimacy rules (OL L112).
- R1 C8: source heads now contain some fixes; live canonical/hreflang status remains UNVERIFIED until matched-build browser/GET evidence.
- R1 C7: owner chooses data cleanup execution; temporary public hiding must be durable across every reader without deleting ordered records.
- Adsterra retention remains open; public failure collapse is already required, so provider selection does not block it.
- An owner may propose including past-started live later, but current requested rule excludes them; no implicit decision is recorded here.

## 18. Ledger traceability (every ledger row for this area → FR id or explicit non-goal/deferral with reason)
| Original row / lineage | FR or explicit disposition | PIP phase / required evidence |
|---|---|---|
| ORL A1/A2, OWNER_REQUEST_LEDGER.md:18-19 | HOME-FR-09 distinct raster OG, preserve actual page-specific images | P3/P4 GET + share preview |
| ORL H1/H2, OWNER_REQUEST_LEDGER.md:78-79 | HOME-FR-09/12; next 025 editorial run, requires admin session | P3 owner-approved draft/readback |
| ORL H3/H4/H5, OWNER_REQUEST_LEDGER.md:142,182-183 | HOME-FR-06/12; product article publication/readiness/hero is commerce dependency, no duplicated importer | P3 cross-area verification |
| ORL B3/B7, OWNER_REQUEST_LEDGER.md:27,186 | HOME-FR-09/15; directory is not official community; primary ownership PRD 04 | P3 next metadata/content |
| ORL J1/J3, OWNER_REQUEST_LEDGER.md:93-95 | HOME-FR-16; light-mode state parity, broader work next | P4 measured contrast |
| REQ-SEO-01/02/03, master ledger:177-179 | HOME-FR-05/09/10/13; PWA cache regression, not blind DONE closure | P2/P3/P4 |
| REQ-STR-04, master ledger:27; R1 C7 | HOME-FR-06; public catalogue exclusion shared with store | P1/P4 direct PDP and search |
| REQ-UUX-01..04, master ledger:156-159 | HOME-FR-08/14/16; typography/navigation/a11y contract | P3/P4 |
| OL L045 → specs/004-ilwir-experience-expansion/tasks.md:752 | HOME-FR-11 content-ID restoration; next 025, list owners implement | P3 navigation test |
| OL L046 → specs/004-ilwir-experience-expansion/tasks.md:753 | HOME-FR-11 tab/filter restore; next 025 | P3 fresh-context return |
| OL L096 → specs/006-store-commerce-operations/tasks.md:389 | HOME-FR-14 ≤5 primary nav; next 025 not silently discarded | P3 375px target count |
| OL L111 → specs/007-launch-readiness-programme/tasks.md:116 | HOME-FR-05/13 admin sponsor/ad write auth sub-obligation; admin owner implements | P2 negative unauthorized write |
| OL L112 → specs/007-launch-readiness-programme/tasks.md:117 | HOME-FR-03 player-policy dependency; no orphan relabel/delete | P0 owner ruling |
| OL L119 → specs/007-launch-readiness-programme/tasks.md:144 | Post-session recap on Home; explicit next sessions/host-ops dependency, not new 021 feature | P3 defer with PRD 03 |
| OL L124/L125/L133 → specs/007-launch-readiness-programme/tasks.md:195,197,224 | HOME-FR-16 strings/RTL/light states; owner-gated broader polish retained | P4 matrix |
| OL L129 → specs/007-launch-readiness-programme/tasks.md:212 | HOME-FR-10 public play/Home crawlability and nonsense-path control | P3/P4 |
| OL L130 → specs/007-launch-readiness-programme/tasks.md:213 | HOME-FR-09/15 structured data/sitemap/canonical and remove unproven metrics | P3/P4 |
| OL L186 → specs/018-phase-d-v4-remediation/tasks.md:74 | HOME-FR-09/10; D-338/339/340/341/342/343 preserve session/league/PDP owner boundaries | P3/P4 |
| OL L189 → specs/018-phase-d-v4-remediation/tasks.md:77 | HOME-FR-13/16 no overlays on checkout; hydration handoff AUTH | P2/P4 |
| OL L199 → specs/tier-ranker/tasks.md:13 | Weighted discovery ordering next; no fabricated paid ranking benefit | P3 dependency, membership owner |
| PHD5-002/F-005/PHD5-004, R1:120-124 | HOME-FR-08; performance measurement next, PHD5-004 record-only | P4 not blanket closure |
| 021 FR-003..008/010, spec.md:176-183 | HOME-FR-01..08 exact scoped trust work | P1/P2/P4 |
| FR-016-30..33, specs/016-launch-money-and-growth/spec.md:54-61 | HOME-FR-09/10/13, private worship data exclusion via PRD 12 | P3/P4 |
- Original open-ledger evidence is null; mappings do not certify runtime or rewrite ledger statuses.
- R1 repeats R6/R11 remain broad design/navigation work next, with 021 correctness regressions checked now.

## 19. Sources
- Owner: OWNER_REQUEST_LEDGER.md:14-19,74-79,131-185; master ledger evidence/store-first/OWNER_REQUIREMENTS_LEDGER.md:24-27,173-179.
- Release: specs/021-trust-admin-mcp-closure/spec.md:15-20,24-39,174-183,240-243 plus explicit user exact-predicate instruction.
- Original functional requirements: specs/016-launch-money-and-growth/spec.md:28,54-61; frozen OL paths/lines in section 18.
- Source: src/lib/home.functions.ts:136-147,284-343; src/lib/play-page.functions.ts:13-83; src/lib/discovery-rails.functions.ts:128-169.
- Source: src/routes/discover.tsx:18-86; src/routes/blog.$slug.tsx:17-104; src/routes/blog.index.tsx:5-115; src/routes/$locale.$sportCity.tsx:46-104.
- Source: src/components/home/HomeIntro.tsx:26-57; src/components/ads/AdsterraNativeBanner.tsx:185-280; src/routes/__root.tsx:700-720.
- Research: research/R1-user-evidence.md:97-144; research/R2-competitive-consumer.md:326-363; external findings reused as documented research, not newly fetched claims.
- [1] Pickleheads: https://www.pickleheads.com/
- [2] Playtomic open matches: https://playerhelp.playtomic.com/hc/en-gb/articles/19832151055121-How-to-sign-up-for-an-Open-Match-Padel-Tennis
- [3] Reclub public meets: https://reclub.co/
- [4] Plei: https://www.plei.com/
- [5] Spond public events: https://help.spond.com/app/en/articles/682684-public-events-beta
- [6] Empty-state design: https://www.nngroup.com/articles/empty-state-interface-design/
- [7] AdSense unfilled unit handling: https://support.google.com/adsense/answer/10762946
- [8] Ad placement technical policy: https://support.google.com/adsense/answer/1346295
- [9] Helpful public content: https://developers.google.com/search/docs/fundamentals/creating-helpful-content
