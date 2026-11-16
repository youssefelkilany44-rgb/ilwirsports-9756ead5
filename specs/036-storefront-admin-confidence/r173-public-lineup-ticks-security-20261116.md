# Spec 036 R173 — owner lineup visibility A174/A175 and Lovable security triage

**16 November 2026, MYT. Session:** `abb1befa-56cc-45e1-8393-2f95e527784f` (public, open, MYR 5). Source: two owner screenshot browser comments after seven store annotations A167–A173.

## R172 previous seven — not lost

- GitHub PR #90 merged `d4ae1f8db98fd96336fbe4a752134a8a8d52c01a`; Lovable imported exact source.
- Domain `https://ilwirsports.app/` responded 200 with `x-deployment-id` starting `psr2.0f48d65b-8d33-4efe-a519-7bea90ac3cfa`, matching Lovable release request. R172 **source and deployment** are done.
- A167–A173 importer/agent JSON, copy prompt, optional Apify, Firecrawl managed connector project link, live-only marketplace scope, real seller template files are implemented; retail acceptance is **not** established.
- Firecrawl connector link alone does not configure `ILWIR_FIRECRAWL_IMPORT_ENABLED` / `FIRECRAWL_API_KEY` for existing app adapter. No owner-approved live protected-marketplace scrape verified; external source may give 429/CAPTCHA. No media rights assumed.
- Actual live physical product has 30 variants and four images, with missing product-level parcels and marketplace category codes; `public.product_parcels` does not exist in production. Seller Centre uploads (TikTok/Shopee), verified digital category handling and image rights remain blocked. Do not invent seller fields or call workbooks upload-ready.

## A174/A175 owner screenshots: root cause and solution

- Host screenshot: green confirmed markers visible on lineup. A non-host participant and guest public view show portraits without marks.
- The public function `loadPublicSessionLineup` already reads active participants/payment rows through a gated service client, but omitted `tick` from the returned `PublicLineupSpot`. Client `guestAsView` also forcibly set `tick:null`.
- The signed-in `loadSessionLineup` read participant payments through the caller's Supabase RLS client. Non-host users can therefore see others' names but not their payment approval state. The public-session response now uses a trusted service-role status reader *only for public sessions*. Private sessions remain caller-scoped; anonymous private sessions return counts only.
- `tickFor` global rule now emits green ✅ only for joined/attended host, free player, or approved paid player. A clean OCR/receipt scan awaiting host approval is amber ⏳, not green. Rejected/withdrawn/left rows do not claim confirmation.
- Public guest profile/slot projection now includes **only** sanitized `tick:{symbol,label}`; no payment row, receipt path, amount, payer ID or private account data. Existing RLS/visibility gate is preserved.
- `useSessionLineupQuery` refetches every 10 seconds while page is visible, on tab focus, and uses available role-authorized Realtime table events to accelerate. Payment RLS may prevent direct event delivery to guests; automatic polling is fallback. Do not claim instantaneous zero-latency refresh. Guest and non-host see state without manual reload.
- Read-only database check: session has 5 lineup spots, 4 active, 2 approved paid records, 1 pending payment. Refined lineup status aggregate: **1 host confirmed, 2 other approved, 1 awaiting approval, 1 inactive**. No player roles or money changed.
- Focused 6 regression suites 148/148 PASS (lineup server, payment tick, guest/host pitch, join UI, read errors, host tick) before R173 migration/source guard. Static source coverage also added.

## Lovable security screenshot triage (do not auto-mark fixed)

1. **Critical: admin by one email address.** Historical migration `20260519174227_b8f1e809-872a-47f7-b5ee-84fd74686655.sql` created `support_auto_grant_admin_trg` on auth.users INSERT/UPDATE email with no email verification. Live read-only DB: trigger count **0**, matching account count **1**, unverified matching count **0**, unverified admin count **0**, and the legacy function was initially present (**1**). The idempotent migration `20261116195500_spec036_r173_remove_email_based_admin_bootstrap.sql` was subsequently applied to production, with **0 trigger and 0 function remaining** verified read-only; no existing admin roles changed. Lovable scanner rescan is still pending.
2. **Two spreadsheet formula warnings:** Current source `src/lib/host-ops.functions.ts` and `src/lib/venue-coverage-export.ts` use `csvSpreadsheetCell` for host poll and venue rerank exports (R169 source fixes); current Lovable scanner has not been re-run/cleared, spreadsheet-client round-trip evidence still open. Do not assert safe based solely on source.
3. **Revoked private session access warning:** OPEN. Live `can_view_session(uuid,uuid)` grants read through participant, unrevoked invite, or `session_access_requests` statuses **pending OR approved**, even when the link-mode invite itself was revoked. Host revocation updates the invite row only; redeemed user grants can remain separate. Fix needs coordinated authorization and revocation semantics with tests, not a blind RLS change. Only two nonpublic sessions currently exist, no pending/approved private access requests or revoked private invites; no live access changed.
4. **Short invite guesses expose venue/schedule warning:** OPEN scanner validation. Current host minting uses 18 random bytes -> 24 URL-safe characters (144-bit entropy); live read-only aggregate: 14 non-null tokens, minimum and maximum length 24, zero short links, 10 unrevoked strong active links. The client accepts min 8 as validation, but no short live link was found. Keep this warning open for endpoint-rate-limit/authorization tests, not an unsupported claim that production tokens are guessable.
5. **Store staff URL fetch warning:** OPEN dynamic proof. `product-import.functions.ts` `fetchWithTimeout` sets `redirect: manual` and runs `assertSafeUrl` on each redirect hop (maximum four), with DoH resolution and private-range rejection in `ssrf-guard.server.ts`. DNS rebind/pinning and real storage rehost constraints still need explicit security verification; do not automatically enable Firecrawl or mark scanner clear.
6. **Dependencies 89 packages / 148 known issues, 2 ignored findings:** Snapshot only; severity/affected runtime unverified, no blind dependency upgrades.

## Release gates

- [x] A174/A175 source patch and focused 148/148 regression.
- [x] Historical auto-admin mechanism identified and idempotent cleanup migration authored.
- [x] Full 8GB TypeScript PASS and protected PRE-PUSH GUARD OK (auth guard, migration check, tests, lockfile, diff review).
- [x] Reviewed PR #91 merged to GitHub main a3278c56, exact Lovable imported source, production deploy request 5964a05b confirmed by custom-domain HTTP 200 and `x-deployment-id` prefix psr2.5964a05b.
- [x] Live idempotent admin cleanup SQL applied; old function and trigger both absent (0/0) on production DB query.
- [x] Anonymous public-browser Playwright 320/375/505/1280: 3 green ✅ and 1 amber ⏳ across Team Green/Gold/White, zero JS errors and zero horizontal overflow. [ ] Authenticated host/non-host browser and safe moderation transition proof remain open. MCP read-only lineup call currently fails internally; no real user writes.
- [ ] Re-run Lovable security scanner and independently verify each warning/critical; static source and scanner findings must be tracked separately.
