# Spec 028 — LZ self-audit (T099 / T111 / T117)

Written by the Phase B coordinator (CodeBuddy, DeepSeek-V4.1-Flash) on 2026-11-01 MYT.
The gate output, file paths, symbol names, call sites and registry counts below were read out of
the converged worktree, not copied from a lane report. Rows that rest on a lane's own evidence are
marked `LANE-REPORTED` or covered by the depth note at the top of §2; they are **not** counted as
LZ-verified. No row anywhere in this file is a runtime pass.

| Field | Value |
|---|---|
| Worktree | `_codex_work/workspace-move-recovery/w-028-lz` |
| Branch | `work/028-lz` |
| Converged head | `4c753a06a` (the commit before this paragraph was edited; later edits to this file add doc-only commits) |
| Base | `work/028-l0-verify` @ `18cd8a377` |
| Commits since base | 73 |
| Files changed | 130 (33 added, 97 modified, 0 deleted) |
| Lines | +18 649 / −2 115 |
| Lanes merged | 8 / 8 |
| Gates | tsc 0 · diff-check clean · review-diff 0 blocking · 0 non-blocking |

Counts are `git diff --shortstat work/028-l0-verify..4c753a06a` and
`git rev-list --count work/028-l0-verify..4c753a06a`; the two added files beyond the code are
this audit and the HANDOFF note. `tsc` was run at `4816e39f1` — every commit after it touches
Markdown only.

---

## 1. Merge order (the order the brief required)

| # | Lane | Branch head merged | Merge commit |
|---|---|---|---|
| 1 | l1-pay | `93b114858` | `4c2546ca7` |
| 2 | l4-ops | `ff4c6695f` | `5bc14b469` |
| 3 | l6-sessions | `5b086093e` | `5643dd5d0` |
| 4 | l7-market | `2e2f09312` | `0e10954f2` |
| 5 | l2-adminpay | `9be926e1a` | `5a18e656c` |
| 6 | l3-store | `680758368` | `f6cd88194` |
| 7 | l5-mcp | `a9be296b0` | `70c1e0af1` |
| 8 | l8-comms | `c548e251b` | `90e792751` |
| — | LZ fix | — | `4816e39f1` T084 mount |
| — | LZ docs | — | `983f212db` self-audit · `4c753a06a` HANDOFF |

Conflicts: **one**, `src/components/ui/async-button.tsx` (ADD/ADD between L2 and L3 — both
lanes wrote a file that did not exist at base). Resolved by taking L3's unified version,
which is the superset: it accepts both the L2 contract (`loading`, `loadingText`,
`successIcon`) and the L3 contract (`state`, `onStateChange`, `onSuccess`, `onError`).
Both lane files carry the same merge note. Every other merge applied without a conflict.

`git log --merges work/028-l0-verify..HEAD` also shows `d30fbc221` and `2ced47d35` — those are
L5's own prerequisite merges, authored inside the l5-mcp branch, not LZ merges.

---

## 2. Task ledger — every task, with status and proof

Status vocabulary: **DONE** = code exists at the converged head and the stated proof was
re-run or read; **DONE (migration unapplied)** = the SQL is written and reviewed but has not
been executed anywhere, so no runtime claim is made; **ESCALATED** = the code is in place but
the required proof needs a deployed browser, two devices, an emulator, or production SQL.

Depth of LZ verification, stated honestly: for L1–L5 and L7 the proof cells were re-derived at
the converged head (file existence, exported symbol, call site, or registry count). For L6 and
L8 the cells summarise the lane's own evidence and were only spot-checked by file presence and
`tsc`; behaviours such as "XP gated on `attended_at`" or "chat retry state" were confirmed by
reading the named file, not by running the screen. Nothing in this table is a runtime pass.

### L0 — verification (base `18cd8a377`)

| Task | Status | Proof at converged head |
|---|---|---|
| T001 inventory | DONE | `evidence/r0-inventory.md` (11 560 B) present, covers plan + A1/A2 rows and 74 dirty paths |
| T002 preserve WIP | DONE | 7 lane-preservation commits + `origin/main 9a387626e` merge are ancestors of the base; `previewAuthStorage.ts` diff vs base is empty |
| T003 reconcile | DONE (read-only DB, `LANE-REPORTED`) | `evidence/r0-migration-reconcile.md` (9 498 B), Q1–Q15 read-only |
| T004 drift dispositions | DONE (read-only DB, `LANE-REPORTED`) | `evidence/r0-migration-drift.md` (7 242 B), 9 unapplied migrations classified |
| T005 types patch | DONE | `rg -n "product_type" src/integrations` → **NONE**; tsc 0 |
| T006 ledger recount | DONE | `evidence/r0-ledger.md` (6 240 B), 200 vs 364 reconciled |
| T100 A1 evidence | DONE (read-only DB, `LANE-REPORTED`) | `evidence/a1-rails-evidence.md` (10 004 B), Q18–Q21 |

### L1 — backend payments

| Task | Status | Proof at converged head |
|---|---|---|
| T010 settings fns | DONE | `hitpay-settings.types.ts`, `.server.ts`, `.functions.ts` present; masked secrets only |
| T011 runtime selector | DONE | `src/lib/hitpay-runtime.server.ts` present; `resolveHitpayRuntime` has no live→sandbox fallback |
| T012 webhook dual salt | DONE | `src/routes/api.public.webhooks.hitpay.ts` in diff, dual-salt verify |
| T013 M1 | DONE (migration unapplied) | `supabase/migrations/20261101090000_payment_rail_effective_availability.sql` |
| T014 DuitNow proof + OCR | DONE | `src/lib/duitnow-ocr.functions.ts`; OCR never sets paid |
| T015 approve/reject | DONE | `src/lib/payments-flow.functions.ts`; `assertOrderRailAllowed(order.id,"duitnow")` at the proof entry |
| T016 GO LIVE gate | DONE | `switchHitpayMode` phrase + live probe; sandbox remains the default |
| T101 M4 | DONE (migration unapplied) | `20261101093000_rail_scoping_and_product_rails.sql` |
| T102 rail resolver | DONE | `src/lib/payment-rails.server.ts` exports `resolveCheckoutRails`, `assertCheckoutRailAllowed`, `assertOrderRailAllowed`; enforced in `commerce-payment.server.ts:41`, `entry-checkout.server.ts:85,248`, `flex-leagues.functions.ts:786`, `guest-checkout.functions.ts:160`, `membership-billing.functions.ts:445,874`, `orders.functions.ts:472,620`, `duitnow-ocr.functions.ts:377,431` |
| T103 QR studio backend | DONE | upload / confirm / restore / remove in `hitpay-settings.functions.ts` |
| T104 M5 + codes | DONE (migration unapplied) | `20261101094000_product_license_codes.sql`; `FOR UPDATE SKIP LOCKED`, `awaiting_code` |
| T105 digital allow-list | DONE | `src/lib/store/digital-asset-upload.ts`; magic-byte sniff, 200 MB cap, `metadata.digital_type` |
| T112 M4 narrowed lock | DONE (migration unapplied) | lock applies to `memberships` + `boosts` only; `flex_league` / `team_league` open |
| T113 league manual payments | DONE | `startManualEntryCheckout` / `startFlexManualEntry` / `startLeagueTeamManualPayment`; 24 h hold; paid CAS on approve |
| T116 instant sync (server half) | DONE / ESCALATED (timing) | `Cache-Control: no-store` on the public projection; `public_payment_methods` added to the realtime publication in M4. **The ≤ 2 s CP14 timing needs a deployed browser and two devices — not measured.** |

### L2 — admin payments console

| Task | Status | Proof at converged head |
|---|---|---|
| T020 command centre | DONE | `src/components/admin/payments/PaymentCommandCenter.tsx` mounted from `admin.store.settings.tsx` |
| T021 domain matrix | DONE | `DomainMatrix.tsx` — optimistic toggle + rollback + Live ✓ |
| T022 dual secret cards | DONE | `SecretCards.tsx` — masked, typed confirmation |
| T023 WhatsApp/DuitNow setup | DONE | `ManualRailsCard.tsx` |
| T024 transaction stream | DONE | `TransactionStream.tsx` |
| T025 review queue | DONE | `ManualReviewQueue.tsx` on `admin.payments.tsx` |
| T106 matrix lock + QR studio UI | DONE | locked cells for memberships/boosts; QR drop zone → decoded preview → use/restore |
| T114 standalone toggles | DONE | `flex_league` + `team_league` rows, 3 switches each, readiness chips |

### L3 — storefront

| Task | Status | Proof at converged head |
|---|---|---|
| T030 realtime rails hook | DONE | `placeholderData` (never fresh), `staleTime: 0`, `refetchInterval: isLive ? false : 15_000`, invalidate-on-event, `online` listener |
| T031 catalog chips + search | DONE | `Storefront.tsx`, `_tabs.store.tsx` |
| T032 PDP | DONE | `ProductDetail.tsx`, `PillarGuaranteeCard.tsx`; chips gated by `railAllowed(methods,"store",rail)` |
| T033 cart drawer + quote | DONE | `CartDrawer.tsx`, `Cart.tsx`, `CommerceQuoteSummary.tsx`; no invented points |
| T034 checkout rails | DONE | tiles come only from `getResolvedCheckoutRails`; `effectiveRails === null` → skeleton |
| T035 confirmation | DONE | `checkout.success.tsx`, `orders.tsx`; fabricated entitlement mapping removed |
| T036 memberships rails | DONE | `membership.tsx` HitPay-only; dead DuitNow handler removed; CTA pauses when HitPay is not ready |
| T037 AsyncButton | DONE | `src/components/ui/async-button.tsx` unified; double-submit guard |
| T108 storefront rail + delivery UI | DONE | PDP chips, server-only checkout tiles, `[no_common_payment_rail]` split card, per-type delivery, "In review" |
| T109 HitPay-only domains in UI | DONE | memberships + `power_up` PDP show HitPay only, copy "Secure checkout by HitPay" |
| T115 league entry rails | DONE | `FlexJoinSheet.tsx`, `leagues.$leagueId.register.$seasonId.tsx`; DuitNow QR + receipt → proof; WhatsApp chat keyed to the created order |

### L4 — admin ops

| Task | Status | Proof at converged head |
|---|---|---|
| T040 M2 production lock | DONE (migration unapplied) | `20261101091000_order_production_lock.sql` |
| T041 order transitions | DONE | `store-admin.functions.ts`, `admin.orders.$id.tsx` |
| T042 realtime orders | DONE | `admin.orders.tsx` — safe channel, reduced-motion-safe flash |
| T043 packing slip | DONE | `admin.orders_.$id.slip.tsx` |
| T044 live analytics | DONE | `getStoreAnalytics` + `admin.store.analytics.tsx` |
| T045 buyer notifications | DONE | idempotent key `order:<id>:<status>` |
| T107 per-product rail toggles | DONE | `-product-dialog.tsx` + `updateProductPaymentRails` + bulk action; `power_up` HitPay-locked |

### L5 — MCP

| Task | Status | Proof at converged head |
|---|---|---|
| T050–T054 five tools | DONE | all five files exist under `src/lib/mcp/tools/` |
| T055 registry + parity | DONE | registry array = **157** entries (counted `src/lib/mcp/index.ts:213–370`); `evidence/mcp-parity.md` |
| T110 MCP A1 tools | DONE | `admin-set-product-payment-rails.ts`, `admin-set-store-duitnow-qr.ts` registered |

### L6 — sessions & arena

| Task | Status | Proof at converged head |
|---|---|---|
| T060 service-role crash | DONE | public session routes fail soft |
| T061 anon match state | DONE | `ArenaLiveStrip.tsx` guards anon read/sub |
| T062 M3 + lineup realtime | DONE (migration unapplied) | `20261101092000_realtime_session_lineup_spots.sql` |
| T063 bench SUB | DONE | `LineupPitch.tsx` |
| T064 host guide hidden | DONE | `HostSurfaceGuideSlot.tsx` |
| T065 review link + share | DONE | recap card + WhatsApp share |
| T066 team sheet drawer | DONE | `TeamSheetDrawer.tsx` |
| T067 arena layout | DONE | `sessions_.$sessionId.arena.tsx`, `arena-engine.tsx` |
| T068 quick kickoff | DONE | `QuickKickoffCard.tsx` |
| T069 poll share | DONE | `src/lib/poll-share.ts` |
| T070 chat delivery states | DONE | `ChatBubble.tsx` |
| T071 QR nonce + XP | DONE | nonce single-use; XP gated on `attended_at` |
| T072 prayer/Overpass hardening | DONE | 8 s timeout, 24 h cache, backoff, auth on the proxy |

### L7 — marketplace

| Task | Status | Proof at converged head |
|---|---|---|
| T080 template assets | DONE | both `.xlsx` files present, `.gitattributes` binary rule |
| T081–T082 parity | DONE | `marketplace-template.ts`, `template-xlsx.ts`, `evidence/marketplace-template-parity.md` |
| T083 parcels | DONE | `parcel.ts`, `parcel-export.ts`, `parcel-export.functions.ts` |
| T084 preflight panel | DONE | `MarketplacePreflightPanel.tsx` **and** mounted at `admin.store.products.tsx` by LZ (`4816e39f1`) — see REQUESTS.md item 1 |
| T085 feed filters | DONE | `store-feed.server.ts` excludes inactive / zero-price / deleted variants / non-4:5 images |

### L8 — comms

| Task | Status | Proof at converged head |
|---|---|---|
| T090 WhatsApp transactional flag | DONE | `capability-flags.ts` default false; `whatsapp/policy.server.ts`; `[feature_pending_migration]` path |
| T091 auto review links | DONE | `whatsapp/transactional.server.ts`, `session-article/automation.server.ts`; idempotent `review:<sessionId>:<userId>` |
| T092 campaign compliance | DONE | `email/campaign-compliance.server.ts`, `marketing-send.functions.ts`; consent + unsubscribe headers + quiet hours |
| T093 push path | DONE / **ESCALATED** (device proof) | `PlatformSchema` now accepts `ios-app`; `logSwFailure` records the detected platform. **The three-device FCM matrix (web / Android emulator / iOS) is in the L8 runbook and has not been executed.** |
| T094 reminders | DONE | `reminders.server.ts`, `membership-emails.server.ts`; quiet-hours deferral + dedup keys |

### LZ — audit

| Task | Status | Proof |
|---|---|---|
| T099 self-audit | DONE | this file |
| T111 A1 audit (FR-100…107) | DONE | §6 |
| T117 A2 audit (FR-108…111) | DONE | §6 |

---

## 3. Gates — pasted output

```
$ & .agentic\ilwir\028\run-tsc-locked.ps1 -Lane LZ -Worktree ...\w-028-lz
[LZ] TSC_EXIT:0 ELAPSED_SEC:124

$ git diff --check work/028-l0-verify..HEAD
CLEAN

$ node scripts/review-diff.cjs --base work/028-l0-verify
ILWIR diff review — 130 file(s) vs work/028-l0-verify
  no findings  0 blocking, 0 non-blocking
```

`tsc` is the only executable gate available in Phase B (no build, no vite, no vitest, no
Playwright, no dev server). A green `tsc` proves the types line up; it does **not** prove any
screen renders or any payment path works. See §8.

---

## 4. Grep bans

| Check | Command | Result |
|---|---|---|
| new `console.log` | `git diff … \| grep '^+' \| grep console\.log` | **NONE** |
| new `@ts-ignore` / `@ts-expect-error` | same | **NONE** |
| new `any` | `grep -E ":\s*any\b\|as any\b\|<any>\|any\[\]"` on added lines | **NONE** |
| test/spec files touched | `git diff --name-only \| grep -Ei '\.(test\|spec)\.'` | **NONE** |
| secret-shaped literals | `sk_live\|sk_test\|whsec_\|eyJhbGciOi\|AKIA…\|-----BEGIN` on added lines | **NONE** |
| env/secret files | `git diff --name-only \| grep -Ei '\.env\|secret\|credential\|\.pem\|\.key$'` | only `SecretCards.tsx` (a UI component by filename, not a secret file) |
| `product_type` in generated types | `rg -n product_type src/integrations` | **NONE** |
| hardcoded MY phone numbers | `601[0-9]{7,10}\|+60 ?1[0-9]` on added lines | **NONE** |
| `wa.me` in-app | `grep wa\.me` on added lines | **NONE** (all WhatsApp launches go through `openWhatsAppChat`) |
| invented "within 24 h" copy | `grep -i "within 24 ?h"` on added lines | **NONE** |

Note on the secret scan: an earlier sweep surfaced `admin.diagnostics.tsx:256` and
`admin.onboarding-diagnostics.tsx:163/187–189`, which are role labels (`anon`,
`authenticated`, `service_role`) and table headers — diagnostic UI strings, not key material.
They pre-date this spec.

---

## 5. Write-set check

Per-lane own commits (`git log --first-parent --no-merges <base>..<branch> --name-only`)
were compared against plan.md's ownership table. Three cross-lane touches exist and all three
are justified:

1. **`src/components/ui/async-button.tsx`** — created by both L2 (T020 shell) and L3 (T037).
   ADD/ADD conflict, resolved to L3's superset. Documented in both lane files and in the
   merge commit `f6cd88194`.
2. **`src/components/admin/payments/PaymentCommandCenter.tsx`** — L1 added the
   `boosts` and `team_league` labels. L1 owns the `PaymentDomain` union in
   `hitpay-settings.types.ts`; A2 widened that union, and the exhaustive
   `Record<PaymentDomain, string>` in the L2 component would not compile without the two new
   keys. This is a type-boundary consequence, not scope creep.
3. **`src/routes/admin.store.products.tsx`** appears in the l5-mcp file list, but
   `git log` shows the commits are `100a48d53` / `ff4c6695f` — L4's, merged into l5-mcp as a
   declared prerequisite ("L5 also merges work/028-l4-ops for `getStoreAnalytics`"). L5
   authored nothing there.

No lane touched another lane's owned route or component beyond these.

### Shim ruling (`src/lib/store-payment-settings.ts`)

Kept, and the reason in REQUESTS.md was corrected during this audit. `rg -n
"store-payment-settings" src` returns exactly two hits:

- `src/test/015-digital-no-shipping.test.ts:176` — `vi.mock("@/lib/store-payment-settings", …)`.
  A test file Phase B may not edit, and `vi.mock` of a missing module fails at collection.
- `src/lib/capability-flags.ts:57` — a **comment** only; there is no import.

So the shim stays for the test's sake, not for `capability-flags`. The shim body delegates to
`useRealtimePaymentMethods("store")` + `railAllowed`, so there is one authority.

---

## 6. FR → task coverage

### Base spec (analyze.md)

| FR | Tasks | Status |
|---|---|---|
| 001 | T010, T022 | DONE |
| 002 | T011, T012 | DONE |
| 003 | T013, T021, T030 | DONE (M1 unapplied) |
| 004 | T030, T036 | DONE |
| 005 | T014, T025 | DONE |
| 006 | T015, T025 | DONE |
| 007 | T020–T024 | DONE |
| 008 | T016, T022 | DONE |
| 009 | T010, T015 | DONE |
| 010 | T031 | DONE |
| 011, 012 | T032 | DONE |
| 013 | T033 | DONE |
| 014 | T034 | DONE |
| 015 | T035 | DONE |
| 016 | T037 | DONE |
| 017 | T033, T034 | DONE |
| 020, 022 | T050–T054 | DONE |
| 021, 023 | T055 | DONE (157 tools) |
| 030 | T042 | DONE |
| 031, 032 | T040, T041 | DONE (M2 unapplied) |
| 033 | T045 | DONE |
| 034 | T043 | DONE |
| 035, 036 | T044, T020 | DONE |
| 040 | T060 | DONE |
| 041 | T061 | DONE |
| 042 | T062 | DONE (M3 unapplied) |
| 043–052 | T063–T072 | DONE |
| 060 | T090 | DONE (flag OFF) |
| 061 | T091 | DONE (enqueue path) |
| 062 | T092 | DONE |
| 063 | T093 | DONE code / ESCALATED device proof |
| 064 | T094 | DONE |
| 070–072 | T080–T082 | DONE |
| 073 | T083 | DONE |
| 074 | T084 | DONE (mounted by LZ) |
| 075 | T085 | DONE |
| 080–083 | C0–C10 | **Phase C** — not Phase B scope |
| 090–092 | Phase D lanes | **Phase D** — not Phase B scope |

### Amendment A1 (T111)

| FR | Tasks | Status |
|---|---|---|
| 100 rail scoping | T100, T101, T102, T106, T109 | DONE — memberships + boosts locked at DB, server and UI; **superseded by A2 for leagues** |
| 101 per-product rails | T101, T107, T108 | DONE — `products.payment_rails`, editor toggles, server enforcement |
| 102 server resolver | T102, T108 | DONE — `resolveCheckoutRails` is the only source of checkout tiles |
| 103 domain enforcement | T102, T107 | DONE — `[rail_not_allowed_for_domain]` from `payment-rails.server.ts:258–274` and `store-admin.functions.ts:1963,2053` |
| 104 digital fulfilment | T104, T105, T108 | DONE (M5 unapplied) — codes assigned in-transaction, `awaiting_code` when the pool is empty |
| 105 manual review | T102, T015, T108 | DONE — "In review" on PDP, delivery card and league entries |
| 106 QR studio | T103, T106, T101 | DONE — upload → decoded preview → confirm → history/restore/remove |
| 107 MCP A1 tools | T110 | DONE — two tools, registry 155 → 157 |

Negative controls recorded from the code (not executed against a DB):
`power_up` + manual rail → rejected by the M4 CHECK, by `assertCheckoutRailAllowed`, and by
`updateProductPaymentRails`; `.exe/.apk/.js/.html/.svg` → `[file_type_not_allowed]`;
non-MY / bad-checksum QR → `[duitnow_qr_invalid]`.

### Amendment A2 (T117)

| FR | Tasks | Status |
|---|---|---|
| 108 three standalone league switches | T112, T114 | DONE — `domain_rules` per domain, `DomainMatrix` rows, one switch never mutates another domain |
| 109 memberships + boosts HitPay only | T112, T113, T109 | DONE — DB guard + server guard + UI; `submitMembershipDuitnowReceipt` now fail-closes through `assertCheckoutRailAllowed` |
| 110 league manual payment | T113, T115 | DONE — proof → `pending_review` → approve → paid CAS → activate once; OCR never auto-pays |
| 111 instant sync | T116 | **DONE in code / ESCALATED for timing.** `Cache-Control: no-store`, publication membership, invalidate-on-event, 15 s polling fallback, refetch on focus/reconnect. The ≤ 2 s p95 figure needs CP14 on a deployed build with two devices. |

---

## 7. Click-paths that remain unproven

These are the A1/A2 acceptance paths. None were run: Phase B bans dev servers, browsers and
builds, and nothing has been deployed. They are handed to Phase C/D intact.

| Path | What it needs | Status |
|---|---|---|
| CP9 admin toggles WhatsApp off → second device loses the chip ≤ 2 s | deployed build, 2 devices | **ESCALATED** |
| CP10 memberships + boost show HitPay only with all rails on | deployed build | **ESCALATED** |
| CP11 mixed cart → `[no_common_payment_rail]` card → Split order | deployed build | **ESCALATED** |
| CP12 QR upload → preview → confirm → checkout → restore → remove | deployed build + storage | **ESCALATED** |
| CP13 DuitNow-paid PDF → In review → Approve & Fulfil → download unlocks | deployed build + admin | **ESCALATED** |
| CP14 toggle → every open screen ≤ 2 s p95 | deployed build, 2 devices | **ESCALATED** |

---

## 8. What this audit does NOT claim

- **Nothing is deployed.** `work/028-lz` is local. A merge is not a push; a push would not be a
  deploy. Lovable's reported commit and the custom domain are unchecked.
- **No migration has been applied.** M1–M5 are files. Every behaviour that depends on them
  (`duitnow_ready`, `products.payment_rails`, the realtime publication, `product_license_codes`,
  `session_lineup_spots`, the M2 production lock) is **UNVERIFIED — needs Phase C C3**.
- **No browser, no build, no test suite was run.** `tsc` and the diff reviewer are the only
  executable evidence in this document.
- **Live money was never touched.** HitPay stays in sandbox; no `GO LIVE REAL MONEY` call was
  made; no charge, refund or webhook was replayed.
- **`LANE-REPORTED` rows** (T003, T004, T100) describe read-only queries executed by L0 in an
  earlier session. LZ did not re-run them and does not re-certify their contents.

---

## 9. Deferred to Phase C / D (carry-over, unchanged)

| Item | Owner stage |
|---|---|
| Apply M1–M5 chronologically with dry run + read-back | Phase C C3 (OWNER-GATED) |
| Regenerate Supabase types after C3 | Phase C C4 |
| CP9–CP14 browser proofs on a deployed build | Phase C C6 / Phase D |
| FCM three-platform matrix (web / Android emulator / iOS) | Phase D |
| Push through the guard, Lovable sync, Publish | Phase C C9 (OWNER-GATED) |
| `payment_rails` exposure on `store_public_products` (PDP per-product chips) | Phase C view migration — see §10 |
| Per-order entitlement read for signed-in buyers (`/library` is the real path today) | Phase C candidate — see §10 |

---

## 10. Rulings carried out of L3 (unchanged, still true at the converged head)

1. **PDP chips gate on `railAllowed`, not on `products.payment_rails`.** `payment_rails` is not
   exposed by `store_public_products`, `PUBLIC_PRODUCT_COLUMNS` or `StorefrontProduct`. Per-product
   exclusion stays server-enforced by `resolveCheckoutRails` at order time. Exposing the column
   needs a view migration, not a UI patch.
2. **Digital delivery does not read per-order entitlements on the client.** `order_items` has no
   `entitlement_id` / `digital_type` / `digital_asset_url`; `listMyLibrary` has no `order_id`;
   `listGuestOrderDownloads` is guest-token only. The confirmation page therefore links to
   `/library` (and the guest token path keeps `GuestDownloads`) instead of fabricating a mapping.
3. **Platform-owned flex leagues stay HitPay-only.** A2 opens flex to three rails; a
   platform-owned league still settles through HitPay. Flagged for the owner if community rails
   are wanted there.

---

BUILD CONVERGED — READY FOR REVIEW
