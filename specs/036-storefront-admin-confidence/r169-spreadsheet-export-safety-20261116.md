# Spec036 R169 — human-facing spreadsheet CSV injection protection

**Scope**: Existing R163 Lovable spreadsheet/export security warning, not a new owner screenshot. Started 16 Nov 2026 MYT from merged R168 SHA 84a6b6728. Risk/intent: protect administrators and session hosts opening untrusted venue names, filter values, poll questions and poll choices in spreadsheet software. Never change the app's machine-readable Shopify/TikTok/Shopee product feeds or live payment/attendance data.

## A — Evidence and bounded spec
- Legacy R163 notes accurately report no CSV function directly in `src/lib/venues.functions.ts`. The actual client CSV is `src/lib/venue-coverage-export.ts` and had a `csvEscape` that doubled quotes but **did not neutralize = + - @ formula cells**, including wide Unicode and leading controls. Its raw `# Filters` metadata interpolated input without per-cell quoting.
- A separate authenticated host-only `exportPollSummary` in `src/lib/host-ops.functions.ts` used `.join(",")` for user-authored poll question and quoted but unneutralized answer labels.
- Existing `serializeCSV` from `src/lib/admin-export.ts` already handled some Excel-resistant prefixes, and existing `csvSafeCell` is consumed by invite CSV. Do not replace it with incompatible behavior.
- OWASP CSV Injection WSTG-INJT-21: field separators and embedded quotes must be escaped, formula-sensitive prefixes include ASCII, controls, whitespace and some Unicode full-width variants; for human-facing Excel export a tab inside a quoted cell is an observed mitigation, but no universal protection exists. Source: https://owasp.github.io/www-project-web-security-testing-guide/latest/4-Web_Application_Security_Testing/07-Injection/21-CSV_Injection

## B — Implementation
- [x] New pure `csvSpreadsheetCell` in `csv-safe.ts` for human-readable sheet exports: double-quote all text, escape inner quotes, guard leading formula and Unicode/control prefixes via tab inside quoted field, preserve finite numeric cells. Legacy `csvSafeCell` untouched.
- [x] `admin-export.ts` now delegates to the same helper without changing its golden fixture.
- [x] Venue coverage rows, zero coverage and metadata filters use shared helper; a pure `buildVenueCoverageCsv` allows bytes-level test. PDF is not a CSV surface and is unchanged.
- [x] Host poll CSV question/options/values use the same helper, under unchanged host authorization.
- [x] No server SQL, secrets, marketplace feeds, prices, payment, review, attendance or customer records changed.
- [x] Focused **43/43** tests PASS (19 R169 formula/Unicode/rfc/venue/poll, 24 unchanged admin export/packing tests). Eslint new code is clean; host-ops source has pre-existing any/prettier errors unrelated to changed lines; lint host with those preexisting rules disabled, tracked for separate cleanup.
- [ ] 8GB protected pre-push guard + PR and Lovable import/deployment; live browser unchanged routes/status and export safe bytes read-only QA.
- [ ] Actual Excel and LibreOffice **open > save > reopen** testing with authorized spreadsheet clients is not proven. Never mark the scanner warning fully closed or claim universal spreadsheet protection.
- [ ] Broad spreadsheet inventory for attendance, audit, SEO and customer exports remains independent; do not blanket dismiss the Lovable warning.

## Existing groups reconciliation
- R168 merge 84a6b6728 / Lovable deploy 4102ea4f-7e60-4d58-8ba7-1f92a110b6d1: 12/12 guest/admin/player Chrome 375/505 recap/article checks PASS, one signed 720px photograph and approved five-star member review visible; real XP 25/+480, Yusuf +75 including immutable +40 review_attendance. Post-release client_error_occurrences 20m query returned no rows at verification; no new XP write. Earlier unchecked R168 tasks were stale.
- `fix/spec036-r101-city-switch-clarity`, `fix/036-r162-recap-review-visibility`, `fix/036-r163-admin-test-communications` and `fix/spec036-gsc-snapshot-freshness-20261113` branch tips are all ancestors of production `origin/main`; code should not be reimplemented. Their physical device/authenticated end-to-end/paid-provider QA is NOT implied by ancestry.
- GSC daily cron reappeared with true Nov13 first-party 1 click/61 impressions captured on 16 Nov; Nov11 stored zero is still inconsistent with connected Google source. Keep source-comparison and finalized snapshots monitoring; do not overwrite historical rows without verified correction policy.
- ILWIR MCP admin_errors and admin_live_pulse returned internal tool failure this session. Read-only SQL/production browser are valid scoped fallbacks; don't mark those MCP tools healthy.
