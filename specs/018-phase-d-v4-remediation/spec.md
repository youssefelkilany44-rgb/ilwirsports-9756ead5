# Spec 018 — Phase D v4 remediation + HitPay store readiness

**Spec Kit:** 1.1.2 (CLI upgraded 2026-10-08 from 0.16.4; skills synced to all 6 agent roots).
**Inputs:** Phase D v4 report `evidence/store-first/PHASE_D_REPORT_2026-10-08_V4.md` (15 lane reports, D-055 → D-344, in workspace-move-recovery), the Antigravity v4 run (`D:\app\ilwirsports2\evidence\store-first\PHASE_D_REPORT_2026-10-08_V4.md`), and the owner instructions of 2026-10-08.
**Baseline:** `main` 3747e1b17. Production served `edit/edt-91a590ce…`, an unpublished editor build (D-098/D-344).

## Clarifications (resolved 2026-10-08)
- **Q1 — Which salt was missing?** It was `HITPAY_SANDBOX_SALT` or `HITPAY_SALT`, the API-key salt. The owner added `HITPAY_SALT` in Lovable Secrets at 22:59 MYT on 10-08 (screenshot). The code reads `HITPAY_SANDBOX_SALT` first, then `HITPAY_SALT`, so no code change is needed. This applies to live traffic only after **Publish**.
- **Q2 — Webhook salt?** `HITPAY_SANDBOX_WEBHOOK_SALT` is the salt of the single dashboard endpoint `HITPAY_SA…` → `/api/public/webhooks/hitpay` (created Oct 7), which now has 27 topics. One endpoint means one salt.
- **Q3 — Stuck refund row `3f848daa` (UNVERIFIED, "no sandbox HitPay API key")?** The adapter threw before any HitPay call, so no money moved. It is safe to mark `failed` with an audit note. That frees order `26ba7c6d` for a fresh refund after Publish.
- **Q4 — Deletion from the UI?** Only for never-used future sessions, using the same rule as MCP `host_delete_session`.

## Requirements

| ID | Sev | Requirement | Owner lane |
|---|---|---|---|
| FR-018-01 | P0 | HitPay sandbox checkout, refund and webhook verification all work on live. Secrets are present (Q1/Q2), Publish is done, and the stuck refund row is reconciled. | lead + owner Publish |
| FR-018-02 | P1 | Free digital claim accepts `shipping: null` (D-095). | fix-payments |
| FR-018-03 | P1 | Receipts include Subtotal / Discount / Shipping; the breakdown query uses only real `orders` columns (D-275). | fix-payments |
| FR-018-04 | P1 | Paid orders whose payment row lags as `pending` still get their receipt and delivery; the 8 failed jobs are re-queued (D-276). | fix-payments |
| FR-018-05 | P2 | A membership checkout failure shows a friendly message and hides the overlay (D-157). A downgrade or "Manage" requires confirmation (D-176). The upsell shows the real price and tier anchor and has no duplicated brand (D-155/156). Pending-order copy is fixed (D-117). PDP sticky bar is ≤80px (D-097). | fix-payments |
| FR-018-06 | P1 | DuitNow QR accepts EMVCo PFI `01` and `02` (D-135/D-215). A vision guess is never treated as a decoded QR (D-216/D-136). | fix-mcp-sessions |
| FR-018-07 | P1 | Session times without an offset are read as Asia/Kuala_Lumpur in MCP create and edit (D-138). The OG card renders in MYT (D-076). | fix-mcp-sessions |
| FR-018-08 | P2 | MCP-created sessions get a slug (D-139/D-217). The UI can delete an empty future session using the shared eligibility rule (D-075). | fix-mcp-sessions |
| FR-018-09 | P1 | `admin_season_close_readiness` uses real tables and columns (D-257). | fix-mcp-sessions |
| FR-018-10 | P1 | Team HQ renders: profiles are fetched without a PostgREST embed (D-255). service_role can EXECUTE `list_public_league_teams` (D-256). | fix-leagues |
| FR-018-11 | P1 | Staff force-confirm on Flex goes through the same authority as dispute resolution: result, ratings, Honours and notifications (D-236). | fix-leagues |
| FR-018-12 | P2 | Console shows player names (D-235). No cross-team duplicate players (D-259). Team League and console are localised (D-260/D-237). | fix-leagues |
| FR-018-13 | P2 | hreflang is a full reciprocal set on every indexable page (D-335/336/337). Canonicals and real 404s on league and session pages (D-338/339/340). OG image type is correct (D-341). Sitemaps are fixed (D-342/343). | fix-seo-ux |
| FR-018-14 | P2 | The LegalConsentGate does not interrupt recovery routes (D-055). A bare callback resolves in ≤5s (D-056). Signup records agreement versions (D-057). | fix-seo-ux |
| FR-018-15 | P2 | Push: no false-success toast (D-198). delivered_at is reachable (D-196). Platform is not downgraded (D-195). | fix-seo-ux |
| FR-018-16 | P3 | Playbook chip is hidden on checkout (D-321). Provable hydration mismatches are fixed (D-158/238/262). | fix-seo-ux |
| FR-018-17 | P2 | Release integrity: production must serve a Published build whose `/version.json` SHA is an ancestor of `main` (D-098/D-344). | owner Publish + Phase D v5 Step 0 |

## Out of scope (tracked, not in 018)
- D-315/316/317/319/320: LCP, payload, INP and tap targets. This is a performance programme of its own (Spec 019).
- D-295/296/297: SECDEF auth predicates and default privileges. These are security hardening and need a dedicated migration with a dry-run (Spec 019).
- D-258: captain invite/accept flow. This is a new feature.
- D-175/177/178/179: membership card brand, proration copy, i18n and mid-cycle boost. P2/P3 product decisions.
- D-277: test hygiene (owner Gmail recipients). This is an owner decision about QA accounts.
- Assistant-UI reachability (ChatGPT 403, Gemini blocked by Edge App-Bound Encryption). The owner must run C1–C4 by hand.

## Success criteria
- Every FR above is ✅ in source with a focused regression test. tsc is clean, the push gate is OK, and the production build passes.
- After Publish, Phase D v5 Step 0 shows the live SHA equals `main`, `/admin/payments-health` reports API key and salt Configured, and a signed sandbox webhook returns 200.
- B7 sandbox refund settles with a provider_ref.
