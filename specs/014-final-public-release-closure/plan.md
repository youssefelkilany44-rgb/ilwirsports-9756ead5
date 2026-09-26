# Plan — Spec 014

## Current amendment - 2026-09-26 Store first

Use [store-first-plan.md](store-first-plan.md) and the execution contracts in
[store-first-tasks.md](store-first-tasks.md). Existing repaired source remains
accepted at its recorded evidence level. Older implementer ownership and
performance-first sequencing below are historical, not the current instruction.

**Base:** `3f47df11d168c800292787479edecda80e35fa2b` · **Branch:** `speckit/014-final-public-release-closure`
**Implementer:** OpenCode · **Planner (this document):** not the implementer

---

## 1. Approach

This is an **evolution of a live production application**, so the plan is subtractive before
it is additive:

1. **Measure first.** Three of the largest assumed work items — the PDP gallery, the capability
   seam and the GA4 funnel — already landed in PR #8. The plan closes named gaps against them
   rather than rebuilding.
2. **Unblock evidence before producing more of it.** CI is dead, there is no sandbox credential,
   and the deployed SHA is unreadable. Until those clear, no amount of implementation can move
   a claim from `CODE_READY` to `VERIFIED`. The first wave is therefore proof-infrastructure.
3. **Reverse one wrong decision.** PR #8 pointed the PDP support affordance at the public
   `/contact` email page. FD-6 says support is chat-first. That is reversed before anything is
   built on top of it.
4. **Extend seams, never replace them.** `product-capabilities.ts` and `entitlements.ts` are
   architecturally correct. The work is atoms, not architecture.
5. **Keep launch blockers and enhancements in separate waves.** P0 is the physical Store. P1 is
   digital rails, importer and the remaining journeys. P2 is growth.

---

## 2. Technology context (unchanged, and it stays unchanged)

TanStack Start · React · Supabase (Postgres + RLS + Storage) · Cloudflare · Capacitor · Lovable.
Server functions via `createServerFn`; `supabaseAdmin` for staff paths, request-scoped client
for RLS reads. Vitest `--project unit` is the unit gate; Playwright/CDP is the browser gate;
`tsc --noEmit` and `npm run build` are the static gates.

No framework change, no platform migration, no e-commerce-platform replacement is in scope or
will be proposed.

---

## 3. Untouchable boundaries

An implementer who believes one of these must change stops and reports. It is never edited
quietly.

| Boundary | Why |
|---|---|
| `calculateCommerceQuote()` | Single pricing authority. Constitution Principle II |
| `src/routes/api.public.webhooks.hitpay.ts` | 58 KB money handler with a landed pending-only paid CAS (`639feb1e`). **Never reconstruct it in a sandbox.** Edit in place, with proof |
| The order state machine / `checkOrderTransition` | Server-authoritative transitions are the audit basis |
| `restock_order_items` and its privileges | Physical-only scope landed at `8108679c5`; live privilege matrix is already correct (`authenticated` = false, `service_role` = true) |
| Existing RLS policies | Never widen, never `USING(true)` |
| The 60 live orders and 12 live products | Historic records. Archive, never delete |
| `membership_provider_subscriptions` grants | The `permission denied` result is **correct** and is the point of PR #9 |
| `issuableVia` native-billing policy | Prevents a native digital purchase routing through HitPay |
| Specs 001–012 subjects | 014 owns the remainder, not the subject |

Two already-landed, owner-mandated exceptions stay landed: the webhook paid CAS and the
physical-only restock scope. Any further touch needs the same mandate plus proof.

---

## 4. Do-not-create list

- A second store admin area. There are 20+ `admin.store.*` routes.
- A second audit system. `store_audit_log` / `admin_audit_log` exist.
- A second publish path. `publish_product_with_confirmation` is the two-step pattern.
- A second media skill. Extend `.claude/skills/ilwir-product-media-standard`.
- A second support thread system. `open_or_reuse_support_thread` exists.
- A second notification enqueue. `src/lib/notify.server.ts` is the single path with KL quiet
  hours.
- A second gallery component. `src/components/store/ProductGallery.tsx` exists.
- A second master plan document. The Notion Final Release Control Room plus this spec are it.
- Regenerated lockfiles. `bun.lock`, `package-lock.json` and `pnpm.overrides` coexist deliberately.

---

## 5. Data model — decision

**A `data-model.md` is NOT authored for this spec, and that is a deliberate finding rather than
an omission.**

The launch-blocking set requires **zero** schema change:

- The media gallery is a component plus asset-preparation problem. `thumb_url`, `video_url`,
  `primary_media` and `spin_frames` already back it.
- Capability extension (FR-220..FR-222) is a **resolver** change. 013 T101 proved live
  `product_kind` is `text` with `CHECK (product_kind IN ('physical','power_up'))`, and 013's
  own scope-reduction decision closed the launch to those two kinds. No kind-domain migration
  may be authored for this release.
- Support chat tables exist with RLS.
- Order operations use the existing state machine and audit tables.

Three schema deltas **are** genuinely required, all of them **after** P0, all of them
OG-205 owner-gated, and each is specified where it is used rather than in a speculative
model document:

| Delta | Needed for | Specified in |
|---|---|---|
| Support notification dedupe key + delivery attempt row | FR-235 retry deduplication | `contracts/support-chat-notification.md` |
| Nullable capability columns (`billing_model`, `payment_policy`, `inventory_policy`, `delivery_method`, `fulfillment_type`) | FD-3 beyond the two live kinds | 013 T103 package, revived post-launch |
| `product_versions` + digital entitlement + private asset rows | FD-4 | P1, after OG-206 |

Authoring a full `data-model.md` now would imply those migrations are part of the launch. They
are not, and 013's Phase 0 rule stands: **no migration may be authored before its blocking
discovery task completes.**

---

## 6. Skills router

`.claude/skills/` at `3f47df11` contains exactly seven skills. `tasks.md` binds from this list.
Where the owner's wider library is available, the category column tells the implementer what to
load locally. **Normally 1–3 skills per task. Never preload the library.**

| In-repo skill | Use for |
|---|---|
| `hitpay` | Any checkout, webhook, refund or payment-state task. Carries the official payment-request API, refunds, webhook-events references and `verify-webhook.sh` |
| `ilwir-product-media-standard` | Any product image/video task. **Extend it; never duplicate it** |
| `ilwir-admin-orders` | Admin order detail, transitions, notes, packing |
| `ilwir-product-importer` | Importer adapter work |
| `ilwir-session-broadcaster` | Session notification fan-out patterns |
| `testsprite-onboard` / `testsprite-verify` | Browser acceptance dispatch. Dispatch tests **individually**; `--all` silently dispatches 0 frontend tests |

External categories referenced by name in `tasks.md`: `security-review`, `database-migrations`,
`react-patterns`, `UI UX Pro Max`, `SEO`, `accessibility`, `push/notifications`,
`transactional-email`. If a named external skill is not present in the implementer's
environment, the task proceeds and the SKILLS TABLE records `not available`, never a fabricated
row.

---

## 7. Execution waves

```
Wave 0  Proof infrastructure        T-014-001 .. T-014-006      (blocks everything measurable)
Wave 1  Money path P0               T-014-010 .. T-014-017
Wave 2  Flagship media P0           T-014-020 .. T-014-026
Wave 3  Support chat-first P0       T-014-040 .. T-014-046
Wave 4  Admin console + orders P0   T-014-050 .. T-014-058
Wave 5  Measurement + delivery P0   T-014-070 .. T-014-076
Wave 6  Deployed acceptance P0      T-014-090 .. T-014-095
Wave 7  P1 journeys, digital, importer
Wave 8  P2 growth
```

Wave 0 is strictly first. Waves 1–5 may interleave where `[P]` is marked and file ownership is
disjoint. Wave 6 is strictly last in the P0 set because it consumes a published SHA.

---

## 8. Parallelism and file ownership

| Lane | Owns | Must not touch |
|---|---|---|
| **Money** | `src/lib/commerce-*`, refund/restock helpers, `api.public.webhooks.hitpay.ts` (in place only) | store components, support |
| **Media** | `src/components/store/ProductGallery.tsx`, `ProductDetail.tsx` wiring, media skill, asset ladder | commerce libs |
| **Support** | `src/components/support/**`, support server fns, notification fan-out | commerce libs, gallery |
| **Admin** | `src/routes/admin.store.*`, `admin.orders.*` | customer store routes |
| **Measurement** | `src/lib/commerce-events.ts`, analytics registry | everything else |

`src/components/store/ProductDetail.tsx` is ~110 KB. The media lane makes **wiring edits only**.
No unrelated refactor rides along.

---

## 9. Testing strategy

- **Unit:** `npx vitest run --project unit`. Plain `npx vitest run` is hijacked by the storybook
  workspace. Never report a filtered run as the gate.
- **Static:** `./node_modules/.bin/tsc --noEmit --pretty false` and `npm run build`. The build
  may need `NODE_OPTIONS=--max-old-space-size=8192` on the owner machine.
- **Real Postgres** for any constraint, RLS or race claim. In-memory `Set` proofs of a unique
  constraint are forbidden — 009 T033/T034 established the ephemeral-container pattern and it is
  the standard.
- **Concurrency** is raced at the database with genuinely parallel connections. Same-JS-loop
  `Promise.all` does not model production and trips a vitest dynamic-import mock quirk.
- **Browser:** Playwright where it launches; CDP DOM measurement where it does not — **labelled
  CDP, never reported as a Playwright pass.**
- **Negative control on every finding.** A gate never observed failing is not a gate.
- **TDD where behaviour changes:** write the test, run it, paste the failure, then implement.

### Known traps that have cost days before

- Playwright runs **delete 222 tracked evidence files** under `test-results/`. Restore with
  `git checkout -- test-results` afterwards; do not include untracked paths in that pathspec.
- `typecheck` and `build` stamp `public/version.json` with `build: "unknown"` in some shells.
  Restore it; never commit the stale stamp.
- Test runs regenerate three sport-hub QA JSONs. Restore rather than commit churn.
- A grep returning zero is usually a naming mismatch, not an absence. Customer order
  notifications go through `rpc("create_notification")`, so searching
  `from("notifications").insert` finds nothing and produces the wrong conclusion. **Negative
  control before every reported absence.**

---

## 10. Reporting contract

Every OpenCode report uses the constitution format:

`DID:` / `EVIDENCE:` / `FAILED:` / `BLOCKED:` / `NOT DONE:` / `NEXT:` / `SKILLS TABLE` / self-score.

`NOT DONE:` is mandatory and unsoftened. Unprovable claims are prefixed `UNVERIFIED —`.
Every claim names its evidence class. `in-main` and `live` are separate words and are never
used interchangeably.

---

## 11. Rollback posture

- Docs-only planning branch: rollback is deleting the branch.
- Source changes land as small, single-subject commits so a revert is one commit.
- No migration is applied by an agent, so there is no database rollback an agent can need.
- The media asset ladder is additive beside immutable sources; rollback is deleting derivatives.
- The support CTA reversal is a link target plus i18n keys — revertible in one commit.

---

## 12. Definition of Phase A done

`spec.md`, `research.md`, `reconciliation.md`, `roadmap.md`, `plan.md`,
`checklists/requirements.md`, `tasks.md`, `analyze.md`, `evidence/README.md` and the contracts
exist on this branch; `analyze.md` reports zero unresolved CRITICAL findings; the media skill is
extended rather than duplicated; and no application code was broadly implemented.
