# Spec 028 — Product Implementation Plan (PIP)

## Ground truth (checked 2026-10-31 via GitHub + Lovable read-only SQL + live /version.json)
| # | Fact | Class |
|---|---|---|
| G1 | main = Lovable = live build = `9a387626e0cecc3aaf64097164b745bd8097e255`; build identity defect FIXED | VERIFIED (DEPLOYED) |
| G2 | 4 Lovable-bot commits on main 2026-10-30: `0d90beb8`, `cfbe6e1c`, `f89e243d`, `9a387626` ("Added RLS policy to standings") → bot-sync first in Phase C | VERIFIED |
| G3 | Multi-rail DB objects live: `hitpay_settings` (14 cols incl. rails, whatsapp/duitnow fields, domain_rules), `public_payment_methods` (RLS, anon/auth SELECT), `payments.receipt_ocr/confidence/status/analyzed_at`, RPCs `admin_update_payment_rail`, `admin_update_domain_rule`, `admin_update_whatsapp_duitnow` (SECURITY DEFINER, service_role only), `get_public_payment_methods()` | VERIFIED (REAL_DB) |
| G4 | **DEFECT**: mode sandbox, all rails enabled, DuitNow has no QR image and no account number | VERIFIED (REAL_DB) |
| G5 | Realtime publication: orders, payments, session_participants, session_match_state, hitpay_settings, public_payment_methods — NOT session_lineup_spots | VERIFIED |
| G6 | Unapplied migrations: 20261026170000 guest_review_claim, 20261026180000 league_staff_stage_rpcs, 20261026181000 league_create_review_status, 20261028100000 whatsapp_opt_in_and_log, 20261028110000 session_include_host_seat, 20261028120000 session_series, 20261028130000 waitlist_promotion_prompt, 20261029120000 marketing_email_delivery_idempotency, 20261030100000 product_parcels | VERIFIED |
| G7 | Drift: `sessions.include_host`, `session_participants.promoted_at`, `marketing_email_deliveries` already exist although their migrations are unrecorded | VERIFIED → C2 must prove no-op |
| G8 | Local multi-rail code (settings fns, runtime, command center, OCR, checkout gating; tsc clean; MCP 155) | ASSUMED (from session log) → T001 |
| G9 | Spec 027 exists only locally; 028 new | VERIFIED (remote) |
| G10 | ILWIR MCP connector unreachable from cloud (connect failure ×2) | VERIFIED → owner re-auth |
| G11 | Ledger: "200 open" (main `28d7e76d`) vs "364" (plan) | UNKNOWN → T006 recount |
| G12 | Absent: product_type / tier_restriction columns, product_parcels, whatsapp_* tables, store_digital_entitlements, session_messages | VERIFIED → map to `products.metadata`, `order_entitlements`/`product_entitlements`, `session_chat_messages` |

## Workstreams
A Multi-rail engine · B Buyer journey · C MCP · D Admin ops · E Sessions/Arena · F Comms compliance · G Marketplace exports · H Phase C carry-over · I Push/FCM · J Live verification (Phase D).

## Sequencing
1. L0 R0 verify (single writer) → 2. L1 PAY + L6 SESSIONS + L7 MARKET in parallel → 3. L2 ADMIN-PAY + L3 STOREFRONT (need L1 contracts) + L4 OPS + L5 MCP → 4. L8 COMMS → 5. LZ self-audit → Phase C (apply migrations chronologically, push, publish) → Phase D.

## Risks
| Risk | Mitigation |
|---|---|
| Lovable bot rewrites files (A-B-A guard stripped 9×) | Bot-sync first in Phase C; re-check `previewAuthStorage.ts` guard |
| Out-of-order migration versions | Apply via query tool chronologically + read-back + record row; never `db push` without `--include-all` review |
| Drifted objects | `if not exists` proofs; classify NO-OP before recording |
| Enum commit hazard ("unsafe use of new value") | No new enum values in 028 |
| Lock timeouts (product_parcels hit 55P03) | `set lock_timeout='8s'`, retry off-peak, small statements |
| 429 / 504 from Lovable SQL | Back off; one statement per call; read-back after ambiguous errors |
| Cheap implementer invents columns | Tasks list exact columns; R0 per lane; ESCALATE on doubt |
| Money correctness | Server quote hash only; paid CAS single path; manual never auto-paid |

## Owner gates
Production SQL (C3) · main merge/push (C9) · Lovable Publish · HitPay GO LIVE · WhatsApp connector + Meta template (T057 legacy) · Mapbox token (T027) · iOS real device · second test identity · force push · deletes.

## Decisions (defaults apply if owner says nothing)
- **D1 Tests**: zero new test files. Proof = tsc + DB read-back + server response + click path. Existing suites untouched.
- **D2 HitPay**: stays sandbox. Live switch = owner types `GO LIVE REAL MONEY` + server live probe passes.
- **D3 WhatsApp**: transactional only (review link, receipt, check-in), flag OFF until connector + Meta template + opt-in + daily cap. Marketing = click-to-chat share cards, never blasts.
- **D4 Production lock**: additive `orders.production_locked_at/by` + RPC; no enum change.
- **D5 Pillar Guarantee**: rendered only when `products.metadata.pillar_guarantee_approved = true` (owner-approved per product). No AggregateRating unless real reviews exist.
- **D6 FCM evidence**: Android Studio emulator (Google Play image) + desktop Chrome/Edge = EMULATOR class; iOS = real device, owner-gated.
- **D7 Anonymous live arena**: signed-out users see a static scoreboard snapshot + "Sign in to follow live"; no RLS widening for anon on `session_match_state`.

PRD+PIP READY — APPROVE TO START PHASE A. (Owner pre-approved on 2026-10-31: "Try to do the Phase A and Phase 0" → Phase A executed.)
