# Lane PUB — self-audit (T021)

Spec 021 · lane PUB · T011–T021 · 2026-10-18
Branch `fix/017-launch-blockers` · no push, no build, no Publish, no production SQL.

## Requirements re-read

FR-001, FR-002, FR-004, FR-005, FR-006, FR-007, FR-009, FR-010, FR-040, FR-041, FR-042, FR-043, plus FR-003 via T013.

## Checklist

| Check | Result | Evidence |
|---|---|---|
| No module-level locale singleton remains | PASS | `021-locale-consumers` 5/5 — AST scan finds zero static accesses/instances; nested `persist.rehydrate()` and aliased imports are covered by negative controls |
| Request locale is serialized, not recomputed per component | PASS | `__root.tsx` loader returns `{requestLocale, documentAttributes}`; `RootDocumentShell` and `RootComponent` both read it |
| `<html lang/dir>` and body text come from the same source | PASS | `021-root-locale` 4/4 — header-only Arabic now yields Arabic body **and** `lang="ar" dir="rtl"`; 50 overlapping mixed requests assert both |
| Hydration raises no #418 | PASS | `rtl-locale-ssr-hydration` 9/9 through `hydrateRoot` with the provider |
| A stored preference cannot override the request | PASS | `021-locale-provider` 5/5 (persisted `tr` vs server `ur`) |
| No TODO / stub / compatibility shim added | PASS | `useLocaleStore` throws outside the provider; no fallback singleton |
| One open-session definition, shared | PASS | `public-discovery-stats.server.ts`; `021-public-count-predicate` + `021-public-stats-handlers` green |
| Missing count is never rendered as 0 | PASS | `countStateFor` separates loading/unknown/zero/ok; tile fallback is `—` |
| No fabricated proof copy | PASS | hardcoded "Kuala Lumpur" and "verified venues" removed from HomeIntro; /play city and player count removed |
| Ad failures collapse for visitors | PASS | `021-ads-collapse` 4/4; diagnostic card is staff-debug only |
| Ads/pixels gated by route before load | PASS | `adsAllowedOnRoute` + loader gate + root pixel conditional; `021-ads-route-boundary` 4/4 |
| QA products excluded from public readers | PASS | `isPublicCatalogueEligible` exact-slug deny-list in the shared reader, home rails and product sitemap; `021-public-catalogue-exclusion` 5/5 and `store-buyer-qa-projection` 3/3 |
| One h1 per rendered page | PASS | `021-public-headings` 4/4 |
| Recovery paths not hijacked by consent | PASS | `021-consent-recovery`, `021-auth-recovery`, `021-auth-redirects` green |
| Worship analytics absent on both boundaries | PASS | client 5/5 + DB trigger proven in PGlite |
| Redirect allow-list unchanged | PASS | `021-auth-redirects` 3/3, hostile destinations rejected |

## Focused tests run (serial, one process at a time)

| File | Result | Exit |
|---|---|---|
| 021-locale-consumers.test.ts | 5 passed | 0 |
| 021-locale-provider.test.tsx | 5 passed | 0 |
| 021-locale-resolution.test.ts | 12 passed | 0 |
| 021-locale-navigation.test.tsx | 6 passed | 0 |
| 021-root-locale.test.tsx | 4 passed | 0 |
| 021-public-count-predicate.test.ts | 2 passed | 0 |
| 021-public-stats-handlers.test.ts | 3 passed | 0 |
| 021-foundation-keys.test.ts | 8 passed | 0 |
| 026-worship-instrumentation.test.ts | 4 passed | 0 |
| 026-worship-origin-events.test.tsx | 5 passed | 0 |
| 021-ads-collapse.test.ts | 4 passed | 0 |
| 021-ads-route-boundary.test.ts | 4 passed | 0 |
| 021-home-trust-copy.test.tsx | 5 passed | 0 |
| 021-public-catalogue-exclusion.test.ts | 5 passed | 0 |
| store-buyer-qa-projection.test.ts | 3 passed | 0 |
| 021-public-headings.test.ts | 4 passed | 0 |
| 021-consent-recovery.test.ts | 2 passed | 0 |
| 021-auth-recovery.test.ts | 4 passed | 0 |
| 021-auth-redirects.test.ts | 3 passed | 0 |
| rtl-locale-ssr-hydration.test.tsx | 9 passed | 0 |
| root-shell-hydration.test.tsx | 5 passed | 0 |
| club-action-tiers / club-actions-grouping / club-room-honest-state | passed | 0 |
| home-feed-waterfall.test.ts | passed | 0 |

`tsc --noEmit` (direct installed compiler, 4096 MiB): see `outputs/SPEC021_TSC_PUB2_20261018.log`.

## Skills actually loaded for this lane

| Skill | Invoked how | Applied to |
|---|---|---|
| speckit-implement | Skill tool | Task order and evidence recording |
| engineering-i18n-engineer | Skill tool | Locale precedence, RTL, seven-locale keys |
| react-patterns | Skill tool | Loader-owned state vs provider |
| security-appsec-engineer | Skill tool | Route gating, closed redirects, worship boundary |
| postgres-patterns | Skill tool | Worship analytics write boundary |
| database-migrations | Skill tool | Forward-only migration shape |

## Ownership and boundary notes

- `src/lib/store-public-catalogue.server.ts`, `src/routes/sitemap-products[.]xml.ts` and `src/lib/store.functions.ts` are named by T018 itself, so the QA guard there is in scope for this lane.
- `src/routes/membership.tsx` was edited in error and reverted to HEAD; it is COM-owned and runs after T050. T019 is therefore only partially done and is not ticked.
- Club test files **were** migrated to the provider helper `renderInLocale` in commit `a6a1feae8`. An earlier draft said they were not; that was wrong and is withdrawn.

## Honest limits

- Source evidence only. No deployed build, no live RTL matrix, no real crawler check.
- The QA deny-list is a temporary source control; it is removed once the owner data fix (OD-2) is verified live.
- `021-public-headings` is structural (source-level) rather than a browser measurement.
- `021-auth-recovery` proves route wiring and the absence of a consent detour, not measured callback latency.
