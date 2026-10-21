# Plan — spec 022

## Architecture (no new systems; reuse what exists)

| Concern | Reuse (file) | Change |
|---|---|---|
| MCP auth | `src/lib/mcp/_admin.ts` (`requireAdmin`), `_staff.ts` (`requireStaff`, STAFF/STORE/COMPETITION role lists) | new tools call the **existing server functions**, never raw table writes |
| MCP audit | `src/lib/mcp/_telemetry.ts` (`wrapTool` → `mcp_tool_calls`), `_admin-audit.ts` (`logAdminMutation` → `store_audit_log`) | add `reason` and `args_hash` (sha256 of the canonical JSON args) to `mcp_tool_calls`; never raw args |
| Preview → confirm | `src/lib/store/mutation-protocol.server.ts` and the existing `*_with_confirmation` tools | every new destructive/money tool uses the same confirm-token pattern |
| Masking | `src/lib/mcp/_mask.ts` (`maskEmail`, `maskPhone`); `admin-select.ts:13-25` denylist | extend the denylist and masks to `profiles` sensitive columns and worship tables |
| Staff lens | `src/lib/staff-lens.functions.ts`, `staff-surfaces.functions.ts` | prove server-side role checks; add tests |
| Flex | `src/lib/flex-leagues.functions.ts` (propose / accept / report / confirm / dispute / auto-confirm / close), `admin.flex-disputes.*` | conduct gate, missing steps, staff MCP wrapper |
| Team league | `src/lib/leagues.functions.ts`, `league-sheet-confirm.functions.ts`, console route | conduct gate, single auto-confirm, organizer dispute action |
| Articles | `src/lib/admin-articles.functions.ts` (`buildReadinessReport`, `upsertArticle`), `publish-scheduled.ts` cron, `publish-effects.server.ts` | MCP create/delete, gate in set-status, drip via `published_at` |
| HitPay | `src/lib/hitpay-mode.ts`, `/admin/payments-health`, `specs/016-.../HITPAY_LIVE_FLIP_RUNBOOK.md` | docs fixes, MCP health read; **the owner does the flip** |
| SEO | `public/robots.txt`, `seo-jsonld.ts`, `sitemap*.xml.ts`, `$sportCity.tsx`, `SportLanding.tsx` | robots group, new trust pages, data-driven city copy |

## Data and contract changes (forward-only, idempotent, `set lock_timeout='8s'`)

Each migration's timestamp is assigned up front so lanes never collide.

| Timestamp | Lane | Content |
|---|---|---|
| `20261022090000_league_conduct_acceptances.sql` | LG | table + RLS (own rows; staff read) + `accept_league_conduct(season_id, role, version_hash)` SECURITY DEFINER pinned to `auth.uid()` + checks inside the join/register RPCs or server functions |
| `20261022091000_refund_ceiling.sql` | S | refund guard: status precondition + cumulative refunds ≤ amount paid, row-locked (`FOR UPDATE`) inside `record_refund_with_ledger` / the order refund path |
| `20261022092000_rpc_exposure_d10.sql` | SEC | revoke anon/authenticated EXECUTE on the AOV/GWP RPCs; `has_role` and `get_active_membership_tier` answer for others only when the caller is staff |
| `20261022093000_membership_expiry_supersede.sql` | MEM | expiry job (DELETE-free: `UPDATE status='expired'` where `period_end < now()`), `pg_try_advisory_xact_lock`, never TRUNCATE; supersede rule |
| `20261022094000_mcp_tool_calls_reason.sql` | MCP | add the `reason text`, `args_hash text` columns |
| `20261022095000_session_participants_grants.sql` | SEC | column-level grants that hide `reference_id`, `last_payment_id` and the moderation fields from non-owners |
| `20261022096000_publish_cron_host.sql` | AD | re-schedule `ilwir-publish-scheduled-articles` against the production host via the existing cron-secret pattern |

Phase C applies them live: dry run first, re-read to prove, add a tracking row.

## Risk list

- **`has_role` narrowing** can break RLS policies or server code that call `has_role(other_user, …)`. Mitigation: grep
  every caller first; staff/service paths keep working; PGlite test covering policies.
- **Refund guard** must not block the existing host-refund ledger RPC (`record_payment_refund_event`). Re-run
  `phase-c-payer-payment-rpcs.test.ts`.
- **Conduct gate** blocks existing members of running seasons. Mitigation: a backfill marks existing entries as
  accepted with `version_hash='legacy'`, and the gate applies only to new joins.
- **MCP surface growth** gives more power to a stolen token. Mitigation: every new write tool is admin/staff,
  reason-required and confirm-token; super_admin only for roles; rate limits stay.
- **The `mcp.ts` banner removal** (D9 fix) stops Lovable regenerating the route. Kept, because the route is now
  owned code; documented in the file header.
- **Lovable bot** strips the A-B-A guard. The Phase C gate re-checks it.
- **Article engine** quality drift. The gate blocks below 60 and on slop flags; one per slot; the owner can pause by
  setting `cadence: paused`.

## Lanes (disjoint files; one Haiku 5.5 max agent per lane)

| Lane | Owns (only these paths) |
|---|---|
| **S** store | `src/lib/orders.functions.ts`, `src/lib/admin.functions.ts` (store parts), `src/lib/store/*`, `src/routes/admin.store.*`, `src/routes/admin.orders*`, migration 091000, `src/test/022-s-*` |
| **SE** sessions | `src/routes/sessions*`, `src/routes/sitemap-sessions[.]xml.ts`, `src/components/sessions/*`, `src/lib/payments-flow.functions.ts`, `scripts/qa/d5-paid-join.mjs`, `src/test/022-se-*` |
| **LG** leagues | `src/lib/flex-leagues.functions.ts`, `leagues.functions.ts`, `league-sheet-confirm.functions.ts`, `honours-code.ts`, `src/components/leagues/*`, `src/routes/leagues*`, `flexmatch*`, `admin.flex-disputes*`, `admin.leagues*`, **`src/lib/i18n.tsx` (conduct keys only)**, migration 090000, `docs/journeys/*`, `src/test/022-lg-*` |
| **SEC** security | migrations 092000, 095000, `src/lib/staff-surfaces.functions.ts` (checks only), `src/lib/mcp/tools/admin-select.ts`, `_mask.ts`, `src/test/022-sec-*` |
| **MCP** tools | `src/lib/mcp/index.ts` (**only this lane edits it**), new `src/lib/mcp/tools/admin-*.ts` / `staff-*.ts` / `store-create-article.ts` / `store-delete-article.ts` / `seo-route-audit.ts` / `site-adsense-readiness.ts` / `admin-payments-health.ts`, `store-set-article-status.ts`, `_telemetry.ts`, migration 094000, `src/test/022-mcp-*` |
| **ADM** admin UI | `src/routes/admin.sessions*.tsx` (new), `admin.promo-codes.tsx` (new), `admin.signups.tsx` (new), `admin.features.tsx`, new `src/lib/feature-flags.functions.ts`, `admin.tsx` nav, `src/test/022-adm-*` |
| **UX** perf/a11y | `src/routes/index.tsx`, `src/routes/leagues.index.tsx` (CLS), map components, `src/components/root/*` (labels/headings), `nearest_mosque_retry` emitter, the consent route, `src/test/022-ux-*` |
| **MEM** membership | `src/lib/membership-*.ts`, migration 093000, `src/test/022-mem-*` |
| **AD** AdSense/content | `public/robots.txt`, `public/*.json` QA files, new `src/routes/cookies.tsx`, `disclaimer.tsx`, `editorial-policy.tsx`, `faq.tsx`, `authors.$slug.tsx`, `src/components/layout/Footer*`, `$sportCity.tsx`, `SportLanding.tsx` and static city routes, `publish-effects.server.ts` (article on delete), migration 096000, `src/lib/ads-config.ts`, `docs/content/*`, `.claude/skills/ilwir-article-engine/*`, `src/test/022-ad-*` |
| **HP** HitPay | `specs/016-launch-money-and-growth/HITPAY_LIVE_FLIP_RUNBOOK.md`, `OWNER_REQUEST_LEDGER.md` (HitPay rows), `src/routes/admin.payments-health.tsx` (read-only display), `docs/hitpay-live-checklist.md` |
| **REC** reconciliation | `specs/022-launch-exit-control-and-growth/reconciliation.md` only (read everything, write one file) |

| **RV** reviews/recap/journal | migrations 097000, 098000; new `src/lib/session-reviews*.ts`, `src/components/reviews/*`, `src/lib/mcp/tools/{get-session-reviews,host-request-reviews,admin-reviews-moderate,share-article,admin-article-comments-moderate}.ts`, `settings.account.connections.tsx`; **after hand-over:** `sessions.$sessionId.recap.tsx` (from SE after T021), `blog.$slug.tsx` and `blog.index.tsx` (from AD after T101/T102); `src/test/022-rv-*` |
| **DX** diagnostics/staff lens | `src/components/staff/*` (Diagnostics, StaffLensToggle, StaffLensBanner), `src/hooks/use-staff-lens.ts`, the admin diagnostics panels, `src/test/022-dx-*` |
| **SM** MCP final stage | the existing `src/lib/mcp/tools/store-*.ts`, `admin-*product*.ts`, `publish-product-page.ts`, `attach-product-media-with-confirmation.ts`, `host-*.ts`, `draft-edit-*.ts`; `scripts/qa/dsm-*`; `src/test/022-sm-*` |
| **RF** refactor | runs after all the other lanes converge; touches only provably dead code |
| **RS** research | `docs/research/*` only |

**Hand-over rule:** a lane that needs a file another lane owns waits until that lane's `lanes/<x>.md` shows the
named task done, then writes "TAKEN OVER <file> from <lane>" in both lane files. Migration order:
`20261022080000` (drizzle mirror, already live) → 090000 … 098000.

Shared files are resolved by owning lane: `src/lib/mcp/index.ts` belongs to MCP and `src/lib/i18n.tsx` to LG. Any
other lane that needs a change in those files writes it as a request in its lane report, and the owning lane applies
it.

## Tools

- **Tests:** vitest one file at a time via `node node_modules/vitest/vitest.mjs run <file>`. PGlite for SQL.
- **Types:** `node node_modules/typescript/bin/tsc --noEmit -p tsconfig.json`.
- **Never** vite build in Phase B.
- **Phase D:** Playwright scripts in `scripts/qa/`, `@axe-core/playwright`, TestSprite CLI, chrome-devtools Lighthouse.
- **SEO:** OpenSEO (`every-app/open-seo`, MCP + seo-audit skill; needs the owner's DataForSEO key) is an optional
  owner-connected tool. Until then, FR-029 `seo_route_audit` covers the crawl.
