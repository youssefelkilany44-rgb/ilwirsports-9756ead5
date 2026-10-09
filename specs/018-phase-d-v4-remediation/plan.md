# Implementation Plan: Spec 018 — Phase D v4 remediation + HitPay store readiness

**Branch**: `fix/017-launch-blockers` | **Date**: 2026-10-09 (written retroactively; implementation is commit `c421d1d1d`) | **Spec**: [spec.md](./spec.md)

## Summary
Fix every Phase D v4 finding that is in scope (D-055 → D-344, 46 findings; see spec.md), so that sandbox checkout, refunds and webhooks work end-to-end and the Store, Sessions, Leagues, MCP and SEO surfaces reach the "no customer ever reports an error" bar. The approach is root-cause fixes in the owning module, plus a focused regression test per defect. There are no new subsystems.

## Technical Context
- **Language/Version**: TypeScript 5 (strict), React 19, TanStack Start/Router SSR on Cloudflare Workers (Lovable).
- **Primary Dependencies**: Supabase (Postgres + RLS + PostgREST + pg_cron), `@lovable.dev/mcp-js`, zod, sonner, shadcn/ui, Firebase Cloud Messaging, HitPay REST v1.
- **Storage**: Supabase Postgres (live project `mvsmlwgemeyhdeaecimf`). Schema truth is `src/integrations/supabase/types.ts`.
- **Testing**: Vitest + happy-dom, run with `node node_modules/vitest/vitest.mjs run …`; typecheck with `node node_modules/typescript/bin/tsc --noEmit -p .`. Live verification is done in Phase D with Playwright and read-only SQL.
- **Target Platform**: PWA (375px first-class, 7 locales including RTL) plus a Capacitor Android shell.
- **Constraints**:
  - HitPay stays in sandbox until the owner flips it.
  - No edits to applied migrations.
  - The preview-auth A-B-A guard must survive.
  - No Lovable-agent prompts without owner authorisation.

## Constitution Check (`.specify/memory/constitution.md` + AGENTS.md)
| Gate | Status |
|---|---|
| Forward-only, idempotent migrations | ✅ The single new migration uses `to_regprocedure` guards plus a trigger, with no unique index on live data |
| RLS and least privilege preserved | ✅ The service_role grant is scoped to one function; no anon grants |
| Money is fail-closed and idempotent | ✅ Refund retry uses a CAS (`failed→processing`); UNVERIFIED is never re-sent; the simulator can no longer mark orders paid |
| Never invent data | ✅ Prices come from the tier source; columns come from types.ts |
| Mobile-first, a11y, 7 locales | ✅ 84 keys × 7 locales; AlertDialogs; 44px targets |
| Sandbox until owner says otherwise | ✅ No mode or key change in code |

## Architecture decisions
1. **i18n merge:** one 119 KB shared dictionary (`src/lib/i18n-domain-resources.ts`). Lanes write per-lane JSON files and the lead merges them, so concurrent edits to one file are avoided. `en` is the type source (`keyof typeof en`), so every key must exist in `en`.
2. **Deletion rule:** `canDeleteSession` and `checkSessionDeletable` live in `session-host-ops.server.ts` and are used by both the MCP tool and the UI server fn. There is one rule, not two.
3. **Flex confirm:** staff force-confirm reuses the RPC `confirm_flex_match_result` (the same authority as dispute resolution).
4. **Simulator:** the gate is driven by the request host. Env-only checks fail open on Workers, because `NODE_ENV` is unset and `PUBLIC_APP_ORIGIN` is unset.
5. **Paid-delivery evidence:** a captured (`succeeded`) payment is required. `orders.status` alone is never trusted.
6. **hreflang:** `buildHreflangAlternates` is the single helper, and it is silent where no locale twin exists.

## Lanes (files are disjoint)
P payments/store/membership · M MCP/sessions · L leagues + migration · S SEO/auth/push · X simulator security. Detail is in tasks.md.

## Risks
| Risk | Mitigation |
|---|---|
| A shared i18n file is corrupted | Per-lane JSON files and a lead merge with a per-locale count check. This caught the `as const` boundary bug |
| Migration fails on live data | Trigger instead of a unique index; `to_regprocedure` guard |
| Refund retry double-charges | CAS update and a concurrency test (exactly 1 provider call) |
| Lovable bot strips the guard (7×) | Pinned test plus the pre-push gate R10 |

## Phase status
Phase A = this plan and tasks. Phase B = `c421d1d1d` (partial: see the tasks.md "Remaining"). Phase C = review, push gate, migration, receipt-job SQL, Publish. Phase D v5 = live verification.
