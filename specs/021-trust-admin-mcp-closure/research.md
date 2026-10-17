# Research — Spec 021 v2 (Phase 0)

Detailed evidence lives in `research/R1-user-evidence.md` (owner voice × live QA, contradictions C1–C18, repeats R1–R13),
`research/R2-competitive-consumer.md` (12 patterns / 6 anti-patterns, Malaysia context, PDPA 2024) and each PRD §4/§19.
This file records only the decisions that shape the plan.

| # | Decision | Rationale | Alternatives rejected | Source |
|---|---|---|---|---|
| D1 | Per-request locale store created in a React context provider seeded from root loader data; delete module singleton | Workers initialise modules outside request scope; zustand v5 freezes `getInitialState()` as SSR snapshot → English SSR (PHD5-003 live 8/8) | Cookie read at module init (shipped 2ca85e8e7, failed live); `skipHydration` tweaks; global store reset per request (races under concurrency) | HANDOFF 2026-10-16; zustand SSR guidance "no global stores, per-request store via context" (R2 §5); `src/lib/i18n.tsx:6907-6923` |
| D2 | Locale precedence route → choice cookie → profile → weighted Accept-Language → `en` | Explicit user choice wins; deep links stay shareable; M3/Apple RTL rules | Accept-Language first (overrides choice) | R2 §5 [61][62]; AUTH-FR-04 |
| D3 | One `getOpenSessionSnapshot` with exact head count, fixed predicate, shared `asOf` bucket | Home ≠ /play today (`home.functions.ts:286-291` vs `play-page.functions.ts:33-38`, both unfiltered) | Two separately-fixed queries (drift returns) | R2 pattern 5 (Pickleheads honest counters); Constitution V |
| D4 | Collapse ad slot to `null` for non-staff on failure/idle/unconfigured; route deny-list before loader | AdSense policy: unfilled slots must collapse, label only "Advertisements/Sponsored"; no ads on worship/private | Placeholder card; CSS hide (still loads SDK) | R2 §6 [64][65]; `AdsterraNativeBanner.tsx:150,231` |
| D5 | `has_role(_uid,'admin')` ⇒ also true for `super_admin`; other roles exact | Owner holds super_admin and is locked out (R1 C6); minimal blast radius | New `is_admin()` fn (requires rewriting ~all RLS policies) | `20260510100008…sql:44-51`; review-diff R11 (`scripts/review-diff.cjs:208`) |
| D6 | Exact totals via `count:"exact", head:true` (or aggregate RPC), lists via `.range()` + stable order | Supabase returns max 1000 rows by default; `count` with `range` returns full filtered total (Supabase select docs) | Raise PostgREST max-rows (still capped, payload risk) | https://supabase.com/docs/reference/javascript/select |
| D7 | Journey = server merge of per-source keyset adapters, cursor `(occurred_at, source, id)`, page+1 per source | Exact pages with no per-source lifetime cap; reversible (no 12-table view migration) | OFFSET paging (drift, O(n)); UNION view (grant complexity) | use-the-index-luke keyset principle; Shopify/Stripe customer timeline pattern (PRD 10 §4) |
| D8 | MCP mutations: preview `{diff,diffHash}` → confirm(diffHash) re-auth + re-read → single transaction write + one audit keyed by idempotency key | MCP spec: human in the loop SHOULD deny; servers MUST validate inputs and access; clients log for audit; validation errors as `isError:true` | Trust client-side confirm; best-effort post-write audit | https://modelcontextprotocol.io/specification/2025-11-25/server/tools (fetched 2026-10-17) |
| D9 | Safe delete via SECURITY DEFINER RPC with product row lock + NOT EXISTS over all variants' order_items | TOCTOU safe; FK `order_items.variant_id … on delete restrict` (`20260510100008…sql`) is DB backstop | Count-then-delete in TS (race; capped variant fetch) | Shopify: archive ordered products rather than delete (PRD 08 §4) |
| D10 | Signed upload: preview metadata only; confirm issues `createSignedUploadUrl` grant; attach binds stored path | Issuing a capability is itself a side effect (owner rule) | Issue URL in preview | `admin.functions.ts` `getDigitalAssetUploadUrl` (~1085) |
| D11 | Recurring rail readiness = plan-backed ∨ ad-hoc; fail closed only on none/guard failure | Code supports ad-hoc when plan IDs NULL (`membership-billing.functions.ts:9-12`); all tiers NULL live (D5 read) | Require plan IDs (would close every paid door) | R1 C2; Constitution X |
| D12 | Worship context drops all analytics incl. global page events; no ad loader | Muslim Pro/X-Mode location sale anti-pattern; Pillars privacy-first benchmark; AGENTS rule | "Anonymous aggregate is fine" (still observation) | R2 §7 [70][71][74][76]; REQ-DEN-01 |
| D13 | `.env` secret scan with publishable allow-list in CI; keep `.env` tracked pending owner (OD-10) | Supabase publishable/anon key is public by design; service-role must never be committed | Untrack `.env` now (may break Lovable builds) | HANDOFF 2026-10-16 (`.env` tracked; `git ls-files .env` confirmed 2026-10-17) |
| D14 | Spec Kit: stay on 1.1.2 skills for Phase A/B; upgrade to v1.2.1 after Phase C | v1.2.1 changes (empty-plan-template rejection, PS literal paths, `taskstoissues` deprecated) don't alter the chain | Mid-flight upgrade (template drift risk) | https://github.com/github/spec-kit/releases (fetched 2026-10-17) |

## Benchmarks used for UX targets (cited, not invented)

- Baymard (updated 2025-09-22): 70.22% average abandonment; extra costs 40%, slow delivery 20%, card distrust 19%, forced account 18%, long checkout 17%, errors 17%, returns 13%, no up-front total 12%; ideal checkout 12–14 elements vs 23.48 average; up to 35.26% conversion gain. https://baymard.com/lists/cart-abandonment-rate
- Session discovery empty state: status + "Widen radius" / "Any day" + "Host this" (NN/g; R2 pattern 3).
- Membership: honest "Coming soon", no pledge-as-perk; FTC click-to-cancel rule vacated by 8th Circuit 2025-07-08 (Proskauer, Sidley) — not binding in MY, but cancel-at-period-end parity kept as trust norm.

## Not completed (honest)

- R3 commerce/admin/MCP competitive file and R4 metrics/instrumentation file were interrupted by provider usage limits; their
  key facts are cited directly above and in PRDs 07–10. No R3/R4 content was fabricated.
