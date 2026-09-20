# Task-Debt Reconciliation — Specs 001–013 and parked directories

**Measured at:** `3f47df11d168c800292787479edecda80e35fa2b` · **Date:** 2026-09-20
**Rule:** nothing is `PROVEN_DONE` because a previous agent said so. `PROVEN_DONE` here means
*this pass* found evidence in current source, current live DB, or an explicit owner-supplied
proof recorded in-repo.

---

## 0. Coverage statement (read this before trusting any count)

This ledger was built by reading the actual `tasks.md` files at the SHA above, not by copying
prior summaries. Coverage is **not** 100% and pretending otherwise would be the exact failure
this programme keeps producing.

| Spec | `tasks.md` read | Enumeration |
|---|---|---|
| 001-connected-competition-platform | yes (middle of file truncated in transport) | partial — Phase 1–2 and Phase 10+ enumerated |
| 002-club-chat | yes, complete | complete |
| 003-competition-operations | yes, complete | complete |
| 004-ilwir-experience-expansion | yes (middle truncated) | partial — Phases 1–9 and the S-Z block enumerated |
| 005-mcp-staff-operations | yes, complete | complete |
| 006-store-commerce-operations | yes (middle truncated) | partial — Phases 0–4 and Phases 11–12 enumerated |
| 007-launch-readiness-programme | yes (middle truncated) | partial — Phases 1–6 and Phase 11 enumerated |
| 008-club-competition-journey | yes, complete | complete |
| 009-admin-operating-surface | yes, complete | complete |
| 010-adsense-monetisation | yes, complete | complete — **zero unchecked** |
| 011-store-cutover | **no** | **not enumerated** |
| 012-final-release-convergence | yes (middle truncated) | partial — Phases 0–1 and Phase 8 enumerated |
| 013-store-platform-expansion | yes, complete | complete |
| admin-order-management | yes, complete | complete — **zero unchecked** |
| club-page-rebuild | yes, complete | complete |
| tier-ranker | yes, complete | complete |
| supabase-env-hotfix | yes, complete | complete |
| parked: store-completion, store-launch-readiness, store-system-audit, store-inventory-reservation, club-model | registry-level | disposition by rule (§8) |

**Residue.** Spec 011 and the truncated middles of 001, 004, 006, 007 and 012 are not
line-enumerated here. They are closed by task **T-014-001**, which is a mechanical census, not
a judgement call. The classification **rules** in §9 are deterministic, so the residue can be
classified without re-deriving any architecture.

The owner's estimate of ≈185 raw unchecked boxes is consistent with what was found: this
ledger enumerates **131** items directly, and the residue is expected to be 40–60 more, heavily
weighted toward `STALE` and `POST_LAUNCH`.

---

## 1. REAL_OPEN_LAUNCH_BLOCKER

These gate the public Store launch. Every one is either a money-path proof, a
deployed-build proof, or a flagship-media proof.

| Spec | Task | Evidence now | Why it blocks |
|---|---|---|---|
| 006 | S-C01 | No recorded guest-checkout walk against a deployed SHA | The primary purchase journey has never been walked end to end on a deployed build |
| 006 | S-C02 (+a–f) | `reserved = 0` on all 32 flagship variants; no lifecycle record | Six-step reservation lifecycle unproven; oversell risk is unmeasured |
| 006 | S-C03 | No recorded member-checkout walk | Member pricing path unproven at runtime |
| 006 | S-C12r | `guest-checkout-promo.test.ts` 8/8 SOURCE only | Reward/promo redemption never proven against a real order row |
| 006 | S-C13r | `checkout-signup-discount.test.ts` 6/6 SOURCE only | Quoted total vs `orders.total_cents` never reconciled live |
| 006 | S-X02 | Unit idempotency only | Duplicate HitPay event never observed in sandbox |
| 006 | S-K06 | 28 sequential SQL cases; separate-session races open | Concurrent reservation is the oversell case and is unproven |
| 006 | S-K12 | Never run | The owner-requested journey matrix on **one** published SHA |
| 004 | S-Z21 | Handler reads a body `hmac`; real delivery shape never observed | If the real shape differs, no order ever reaches `paid` |
| 004 | S-Z22 | `hitpay-mode.ts:88` fails closed on missing salt | A *wrong* salt fails identically to a missing one; match unverified |
| 004 | S-Z23 | Classic webhook field unset | Today's code verifies the classic shape; the event endpoint may not reach it |
| 007 | T078b | `cuj-6-buy.md` verdict PARTIAL; sandbox merchant has no webhook URL | No order has reached `paid` via a real webhook |
| 007 | T079 | CUJ-7 never walked | Admin fulfilment chain unproven on a deployed build |
| 008 | T018b | Live `/version.json` reports an orphan build | **Every** `live` claim in the programme is unanchored until this passes |
| 012 | T010 | Never run | Storefront journey probe, guest + member |
| 012 | T017 | 6 memberships / 46 intents read-only | Purchase → entitlement mapping unproven end to end |
| 013 | T102 | Never produced | The admin route-by-route field matrix; FR-241 cannot be scoped without it |
| 013 | T112 | Baseline numbers stale (says 9 paid orders / 461505 cents; live is 60 orders / 470405 cents) | Backward-compatibility gate must be re-pinned before it can pass honestly |
| 013 | T122 | Not implemented | FD-2 requires package selection to focus matching media |
| 013 | T124 | Never measured | CLS proof on the new gallery |
| 013 | T160 | Never run | Six-width browser matrix across store surfaces |
| 013 | T161 | Never run | Trust sweep for fake stock / fake success / dead buttons |

**Count: 22** (28 boxes including S-C02a–f).

---

## 2. REAL_OPEN_NONBLOCKING

Genuinely open, genuinely worth doing, does not gate launch.

| Spec | Tasks | Theme |
|---|---|---|
| 004 | S-Z24 | Unknown HitPay topic must 2xx-and-ignore, not 500-and-retry |
| 004 | S-Z30 | 25 denied-side rows still inferred rather than probed |
| 004 | T113 | Co-host grant/revoke UI |
| 006 | S-U07 | Extend mobile-shell measurement to every tab route |
| 007 | T013, T015, T018 | Admin resolver contextual/fallback/URL-state tests |
| 007 | T020, T021 | Admin surface guides + guide-completeness test |
| 007 | T022, T023, T024 | C1 re-verification, orphan-profile exclusion, account classification |
| 007 | T025, T027, T031, T032 | Session host/roster/action-sheet tests |
| 007 | T071, T072 | Name and map the eight CUJs |
| 007 | T074, T075, T076, T077 | CUJ-2 play, CUJ-3 pay entry, CUJ-4 organise, CUJ-5 club |
| 007 | T080, T081 | CUJ-8 Deen, end-to-end suite share check |
| 007 | T086, T088 | Synthetic monitoring, standing regression measure |
| 009 | T012, T018, T019, T021, T038 | Honest empty states, 375px, contrast, purpose lines, hydration re-probe |
| 009 | T015, T020, T022 | **Ledger contradiction** — the header table marks these PENDING while the body marks them `[x]` with evidence. Re-run `node specs/009-admin-operating-surface/analyze.mjs` and make the two agree. Do not close from either side alone. |
| 012 | T020 | Live join matrix (function-level half already verified live) |
| 012 | T087, T089 | Session-detail settled-state e2e + Phase 8 report |
| 013 | T100 | Media / variant / entitlement table question |
| 013 | T104 | Slug mutability policy |
| 013 | T113 | Security regression for new surface area |
| 013 | T120, T125 | Admin media manager + media readiness in the publish gate |
| 013 | T130, T131, T132, T133, T134, T135 | Capability-conditional form, lifecycle actions, preview parity, readiness checklist, member-pricing policy, SEO/slug |
| 013 | T162, T163, T199 | Security suite consolidation, telemetry, honest completion report |

**Count: 47.**

---

## 3. PROVEN_DONE (verified in this pass, not inherited)

| Spec | Task | Proof found in this pass |
|---|---|---|
| 013 | T101 | `product_kind` is `text` with `CHECK (product_kind IN ('physical','power_up'))` — owner-supplied live schema proof recorded in `decisions/release-scope-reduction-2026-09-16.md` §2, and the task itself is annotated CLOSED |
| 010 | all 18 | Every box is `[x]`; T018 is owner-only and annotated with a live probe result |
| admin-order-management | all | Every box `[x]`; `order_notes` + `refund_requested` enum confirmed present in migration `20260820000000` and referenced by live RLS coverage reports |
| — | Membership ledger migration `20260919120000` | **LIVE_DB**: `membership_provider_subscriptions` returns `permission denied for table`, not `table not found`. The table exists and carries no raw grant. This is the first independent confirmation that the migration applied. |

**Count: 4 groups.** Note this is deliberately short. Most "done" claims in this repository are
`SOURCE` or `TESTED_LOCAL`, which is a real class but is not the same as done.

---

## 4. STALE

Written against a baseline that no longer exists. Closing them costs nothing; carrying them
forward pollutes every count.

| Spec | Task | Why stale |
|---|---|---|
| 001 | T004 | Pins baseline `67b6e5aa5`; main is `3f47df11` and has been through eight merges |
| 004 | T001, T002, T003 | Baseline recording, directory scaffolding, and a `.specify/feature.json` check that now points at 013 |
| 007 | T001, T002 | Create worktrees `feat/007-customer` / `feat/007-admin` at `8bc19ffc2`; both lanes were superseded by the program branches |

**Count: 6.** Action: strike through with a one-line reason. Do not silently delete — the
registry's own rule is that history is preserved.

---

## 5. SUPERSEDED

| Spec | Task | Successor | Why |
|---|---|---|---|
| 009 | T013 | 009 T035 | Class-B reconciliation delivered under T035 (`inventory/class-b-reconciliation.md`, 16 sound / 3 static / 1 harness / 7 needs-runtime) |
| 009 | T014 | 009 T036 | Class-C refusal + Class-D banner delivered under T036 |
| 009 | T016 | 009 T023 | Denied-side sweep delivered under T023 with real 307/42501 probes; the claim was honestly narrowed |
| 013 | T110 | **T-014-030** | `src/lib/product-capabilities.ts` landed in PR #8. The seam exists and is correct; only the atom set is incomplete |
| 013 | T121 | **T-014-020 .. T-014-024** | `src/components/store/ProductGallery.tsx` (+490) landed in PR #8 under a different filename than the task specified. The component exists; named gaps remain |
| 013 | T123 | **T-014-022** | The optional lightbox is no longer optional — a fullscreen viewer with focus trap and scroll lock is already in the shipped gallery contract |
| parked | store-completion, store-launch-readiness | 006 (Phase 10) | `SPEC-REGISTRY.md` §C: ledgers, not specs; subject owned by 006 |
| parked | store-system-audit, store-inventory-reservation | 006 | Audit report and design note; no `spec.md` |
| parked | club-model | 008 | Self-described UI/product contract; subject owned by 008 |

**Count: 9.**

---

## 6. DUPLICATE

| Spec | Task | Duplicate of |
|---|---|---|
| 006 | S-C04 (parent tracker) | Decomposed into S-C05..S-D07, all checked. The tracker row is a second copy of a closed set |
| 006 | S-A07 (parent tracker) | The real S-A07 is `[x]` with a recorded DECIDED-document outcome |
| 006 | S-M01 (parent tracker) | The real S-M01 is `[x]`, evidenced by `mcp-tools.md` and `all-mcp-tools-registered.test.ts` |

**Count: 3.** These three are already annotated `DUPLICATE parent tracker` in-file and are the
clearest example of why the raw box count overstates the work.

---

## 7. OWNER_GATED and EXTERNAL_GATED

### OWNER_GATED

| Spec | Task | Owner action |
|---|---|---|
| 001 | T005 | Run the read-only FK query in the Supabase SQL editor |
| 001 | T007 | Answer R2 (competition service fee) and R6 (motion measurement device) |
| 002 | C-05 | Apply `20260904120000_club_chat_schema.sql` |
| 003 | T003-053 | Apply `20260904030800_fix_guest_order_support_trigger.sql` — **note:** until applied, any status write on a **guest** order can die with Postgres 23502 inside `post_order_support_message`. This is the root-cause candidate for the original "Mark Packed → Something went wrong" report and it touches the admin order chain the launch depends on |
| 005 | T005-032, T005-033, T005-034 | `has_role` source read, `anon` EXECUTE revoke decision, role census |
| 007 | T041, T042 | Run the SECURITY DEFINER sweep SQL |
| 009 | T031, T037 | Re-run observations against a frozen published SHA |
| 012 | T012 | Supply HitPay sandbox credentials (OG-2) |
| club-page-rebuild | T058 | Republish |
| supabase-env-hotfix | Publish, post-publish verify | Publish, then confirm `/store` loads and re-run TestSprite |

**Count: 14.**

### EXTERNAL_GATED

| Spec | Task | Blocked by |
|---|---|---|
| 003 | T003-034 | HitPay sandbox keys **and** real devices for quiet-hours push |
| 012 | T005 | Deployed build identity is unreadable from the agent plane |

**Count: 2.**

---

## 8. POST_LAUNCH

Real work, correctly specified, deliberately after launch.

| Spec | Tasks | Theme |
|---|---|---|
| 004 | T091–T099 | `/teams` directory and `/teams/:teamId` profile (9 boxes) |
| 006 | S-K09 | Committed domain-event outbox for the importer |
| 007 | T038, T039, T040 | Post-session recap surface, waitlist backfill, concurrency control |
| 013 | T103, T105 | Kind-domain migration and storage bucket audit — both explicitly annotated POST_LAUNCH in-file |
| 013 | T111 | Feed/JSON-LD handling for kinds that the live CHECK constraint forbids |
| 013 | T136 | Admin list ergonomics / bulk actions |
| 013 | T140–T145 | Digital asset storage, entitlement on paid, delivery, no-shipping-for-digital, external link |
| 013 | T150–T152 | Free-claim rail, receipt/history, mixed-capability proof |
| tier-ranker | all 10 | Tier-boosted ordering; also needs three founder decisions before Phase 2 |

**Count: 34.**

---

## 9. Deterministic rules for the residue (task T-014-001)

Apply in order; the first matching rule wins.

1. Box pins a SHA, a worktree, or a baseline count that no longer exists → **STALE**.
2. Box is a parent tracker whose decomposed children are all checked → **DUPLICATE**.
3. Box names a file or capability that now exists in source at `3f47df11` under a different
   name, and the remaining delta is smaller than the original task → **SUPERSEDED**, and it
   must name its successor task id in 014.
4. Box requires production SQL, a merge, a publish, provider credentials, account settings, or
   a physical device → **OWNER_GATED**.
5. Box requires a capability the agent plane does not have (browser launch, deployed SHA read,
   provider dashboard) → **EXTERNAL_GATED**.
6. Box is in the money path, the deployed-build proof ladder, or flagship media →
   **REAL_OPEN_LAUNCH_BLOCKER**.
7. Box is annotated POST_LAUNCH in-file, or belongs to digital rails / free claim / importer
   build / teams directory / tier-ranker → **POST_LAUNCH**.
8. Otherwise → **REAL_OPEN_NONBLOCKING**.
9. **PROVEN_DONE** is never reached by rule. It requires new evidence found in this pass and a
   named evidence class.

Census command for the residue:

```bash
rg -n '^\s*-\s*\[ \]' specs --glob 'tasks*.md' --glob '!specs/014-*' \
  | sed -E 's#^(specs/[^/]+)/.*:([0-9]+):\s*-\s*\[ \]\s*#\1\t\2\t#' \
  | sort
```

Run it, diff the result against §1–§8 above, and classify only the lines this ledger does not
already name. Record the output under `specs/014-final-public-release-closure/evidence/`.

---

## 10. Summary

| Classification | Enumerated |
|---|---:|
| REAL_OPEN_LAUNCH_BLOCKER | 22 (28 boxes) |
| REAL_OPEN_NONBLOCKING | 47 |
| PROVEN_DONE | 4 groups |
| STALE | 6 |
| SUPERSEDED | 9 |
| DUPLICATE | 3 |
| OWNER_GATED | 14 |
| EXTERNAL_GATED | 2 |
| POST_LAUNCH | 34 |
| **Enumerated total** | **131** |
| Residue for T-014-001 | 011 + truncated middles of 001/004/006/007/012 |

**The headline this produces:** of the debt enumerated, only **22 items** are launch blockers,
and **13 of those 22 are proofs rather than builds** — they need a deployed build, sandbox
credentials, and a browser far more than they need new code. That is the real shape of the
remaining work, and it is why OG-201 (CI), OG-202 (HitPay sandbox) and OG-204 (Publish) are
worth more to the launch than any amount of further implementation.
