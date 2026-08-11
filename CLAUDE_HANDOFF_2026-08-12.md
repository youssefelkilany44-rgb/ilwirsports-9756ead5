# ILWIR SPORTS - Claude Transfer Handoff

Updated: 2026-08-12 Asia/Kuala_Lumpur
Previous agent: Codex Desktop

## Start Here

- Canonical Brain: `C:\Users\joo\Downloads\ILWIR_ALL_IN_ONE\00_Brain`
- Active worktree: `D:\app\ilwirsports2\_codex_work\join-hotfix`
- Repository: `https://github.com/youssefelkilany44-rgb/ilwirsports-d9235bc6.git`
- Branch: `main`
- Verified implementation base before this handoff document: `9d9b392eea9feb1184ad1ba13c46b3d08de0b197`
- Fetch `origin/main` and use its current HEAD; the handoff document itself was committed after that implementation base.

Read, in order:

1. `C:\Users\joo\Downloads\ILWIR_ALL_IN_ONE\00_Brain\BRAIN_BOOT.md`
2. `C:\Users\joo\Downloads\ILWIR_ALL_IN_ONE\00_Brain\PREFERENCES.md`
3. `D:\app\ilwirsports2\_codex_work\join-hotfix\AGENTS.md`
4. `D:\app\ilwirsports2\_codex_work\join-hotfix\HANDOFF.md`
5. This file.

Run a bounded Brain query before every ILWIR decision. The agent bus is file-based and asynchronous; never claim live agent memory sync.

## Permanent Locks

- NEVER send a message, prompt, question, or incident note to the Lovable agent unless Yusuf explicitly authorizes that exact message in the current turn. GitHub push/sync is allowed and is not permission to chat with Lovable.
- Keep HitPay sandbox. Never switch payments live without explicit authorization.
- One writer at a time. No force-push. Preserve unrelated changes.
- Evidence beats appearance: Git push is not deployment; HTTP 200 is not feature proof; a catalog/tool listing is not an end-to-end integration.
- Do not invent product claims, supplier facts, variants, stock, delivery, worship claims, player records, or analytics.
- Keep RLS and least privilege. Never expose PII, bank details, secrets, or service-role credentials.
- Use focused tests, TypeScript, relevant lint, and build only when shared boundaries change. Report `NOT DONE` explicitly.

## Verified Current Repair Boundary

- Session join/share/auth repair history is on `main`:
  - `6ee7138` stable share links and joins
  - `7b7d6ef` authenticated joins
  - `dbe4415` Google OAuth session wait
  - `a12a0bf` production join restoration
- Store/catalog and sitemap truth reached `1c2ccce`.
- Current runtime repair reached `28fca1e`:
  - migration `supabase/migrations/20260812014500_venue_activity_notification_runtime_repair.sql`
  - grants least-required anonymous execute access to `get_venue_activity_counts`
  - changes notification enqueue timezone from nonexistent `profiles.timezone` to `profiles_private.reminder_timezone`
  - regression `src/test/venue-activity-notification-runtime-repair.test.ts`
  - focused tests 2/2, targeted lint, and TypeScript passed locally.
- Handoff boundary commit is `9d9b392`.
- Production application of the latest migration is NOT proven. The separate Lovable preview `[object Response]` blank screen is NOT diagnosed.

## Historical Workstream Map

These items were implemented or reported across the conversation and project ledgers. Treat them as routing context, not current production proof. Inspect the owning code and current deployment before declaring any item live.

### Sessions, Arena, Venues, Trust

- Instant local Arena score/timer behavior, deferred realtime invalidation, visible-tab safety sync, portrait controls/back navigation.
- Session lock/join reliability, stable share links, venue edit/picker layering, and friendly error boundaries.
- Host/location enrichment on discovery cards and shared venue formatter.
- QR attendance truth, host-count validation, validated chips, host guidance, cross-device celebration state, profile/card validation surfaces.
- Player prayer context, nearest mosque lookup/cache, mosque map layer, Qibla location/compass fallback, prayer-aware session callouts, Golden Week visuals.

### Store and Commerce

- Mobile Store admin, phone preview, per-tab guidance, Products/Analytics/Boosts mobile work.
- Google Merchant XML, Meta CSV, and TikTok CSV feed endpoints plus diagnostics.
- Store Brain drafts, XP boosts/power-ups, draft history, publish validation, JSON-LD/FAQ honesty, homepage structured section editor.
- Agentic URL import flow, draft-only review, real media upload, rights-aware branding plan, shared server catalog validator, confirmed MCP draft/media/publish tools.
- Current launch focus is one real Home Kit product. Do not delete or replace real catalog data without founder evidence.

### Identity, Profile, Settings

- Shared avatar pipeline, crop/fill-or-fit controls, tier rings/names, profile card work, phone validation, hydration fixes.
- Light theme and seven-language work were attempted. Translation is incomplete: ID/TR/UR/FR still inherit English in places and route literals remain. RTL and real-device behavior need proof.

### Ask ILWIR, MCP, Notifications

- Player-facing Ask ILWIR tools, session briefs/checklists, confirmation-gated join/leave, connect guidance for ChatGPT/Claude, walkthrough registry.
- Admin Store/MCP diagnosis and draft-write tools, telemetry, rate limiting, control dashboard, notification campaign tools.
- Push categories, service-worker activation wait, campaign status/audit surfaces, notification preferences and matrix.
- Current notification enqueue production repair is pending migration proof. Real Android/iOS/PWA push delivery remains unproven.

### SEO, AEO, GEO, AdSense

- `ads.txt`, `robots.txt`, sitemap index, canonical/JSON-LD cleanup, public About/Contact pages, thin-locale noindex work, AdSense duplicate-script guard.
- Google controls crawl, ranking, indexing, and approval. Never promise number-one ranking or automatic indexing.
- Historical AdSense state was ownership verified and review requested/getting ready. Current authenticated decision is unverified.

### Marketing and Canva

- Marketing Brain: `D:\app\ilwirsports2\memeory\memory\ILWIR_MARKETING_BRAIN.md`
- Canva queue: `D:\app\ilwirsports2\memeory\memory\ILWIR_CANVA_QUEUE.md`
- Finished local marketing export recorded: `memeory\marketing_exports\V08-E01-join-repair\V08-E01-join-repair-1080x1920.mp4`.
- Canva V09-V17 briefs are queued. Canva authentication was blocked; no queued Canva asset is proven selected, exported, scheduled, or published.
- Keep app work and marketing ideas linked, but do not claim physical media production without export evidence.

## Source Ledgers

- Roadmap: `D:\app\ilwirsports2\memeory\memory\ilwir-roadmap-state.md`
- Master backlog: `D:\app\ilwirsports2\memeory\memory\ilwir-master-backlog.md`
- Store proof: `D:\app\ilwirsports2\memeory\memory\ilwir-store-agentic-import-proof-2026-07-18.md`
- Store spec: `D:\app\ilwirsports2\memeory\memory\ilwir-store-build-spec.md`
- SEO/AdSense: `D:\app\ilwirsports2\memeory\memory\ilwir-seo-adsense-readiness-2026-07-18.md`
- SEO command center: `D:\app\ilwirsports2\memeory\memory\seo-aeo-geo-command-center.md`
- Sessions: `D:\app\ilwirsports2\memeory\memory\ilwir-sessions-core.md`
- Marketing Brain and Canva queue paths are above.

## Next Safe Sequence

1. Verify, without contacting Lovable, whether migration `20260812014500_venue_activity_notification_runtime_repair.sql` is applied in production. Prove guest venue/session discovery and one real notification enqueue.
2. Diagnose the separate `[object Response]` preview blank screen from the exact route/call site; do not infer it from Git/build success.
3. Prove the single Home Kit customer chain in production: public product route -> media -> package/size selection -> cart -> HitPay sandbox checkout -> receipt/order state -> Google/Meta/TikTok feed row -> mobile phone preview.
4. Complete only evidence-backed product facts: price, package contents, variants, stock, shipping, returns, identifiers, and media rights.
5. Continue Play, Clubs, Compete, and Tournaments after Store production truth.
6. Finish untranslated literals, RTL stability, premium light-theme contrast, real-device push delivery, Search Console/AdSense checks, and native release proof.
7. Resume Canva one asset at a time only after authentication; record URL, exports, dimensions, brand check, and publication state.

## NOT DONE

- Latest DB migration on production: unverified.
- Lovable preview `[object Response]` root cause: unverified.
- Custom-domain production parity and authenticated E2E: unverified.
- Single Home Kit live checkout/feed/fulfillment chain: unverified.
- Real-device push across Android/iOS/PWA: unverified.
- Full multilingual coverage and premium light theme: incomplete/unverified.
- Current AdSense approval and broad Google indexing: external/unverified.
- Canva V09-V17 export/scheduling/publication: not done.
- Native store release and final Play/Clubs/Compete/Tournaments completion: not done.
