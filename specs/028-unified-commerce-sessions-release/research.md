# Spec 028 — Research & decisions

| # | Decision | Why | Rejected |
|---|---|---|---|
| R1 | Secrets in Supabase Vault via existing `hitpay_admin_set_secret` / `hitpay_runtime_credentials`; metadata in `hitpay_secret_meta` | Already live; no key material in tables | AES columns in app tables (key management burden) |
| R2 | Rail readiness computed in the DB projection (`public_payment_methods.*_ready`) | One truth for checkout, memberships, league entry, MCP; fixes G4 fail-closed | Client-side checks (client money truth) |
| R3 | Realtime: `postgres_changes` → invalidate query → refetch server fn | Payload is a trigger, server stays the truth; tolerates missed events | Rendering straight from realtime payloads |
| R4 | Realtime fallback: on `CHANNEL_ERROR`/`TIMED_OUT` poll every 15 s + exponential resubscribe (1,2,4,8,16 s cap 30 s) | "live 24/7" | Silent stale UI |
| R5 | OCR reuses the AI-vision call in `payments-flow.functions.ts` | Proven path, no new SDK | New OCR vendor |
| R6 | Manual approve calls the same paid CAS function as the webhook (`639feb1e`) | Identical stock/entitlement/Honours behaviour | Separate "mark paid" update |
| R7 | WhatsApp: Meta Cloud API business-initiated messages need an approved template + user opt-in; marketing via click-to-chat only | Policy compliance, ban risk | Bulk sends from personal numbers |
| R8 | JSON-LD: Product + Offer (price, currency MYR, availability); AggregateRating only with real reviews; pillar claims gated (D5) | Google structured-data policy; truthful claims | Static fake ratings |
| R9 | Marketplace templates: copy owner files to `src/assets/marketplaces/`; generator reads headers from the template at build time of the export (runtime), not hardcoded lists | Exact parity survives template updates | Hand-typed header arrays |
| R10 | FCM evidence: Android emulator with Google Play system image (Play Services needed for FCM) + desktop Chrome/Edge; iOS web push requires iOS 16.4+ home-screen PWA on a real device | D6 | Claiming iOS from simulator |
| R11 | Migrations: additive, `if not exists`, `set lock_timeout='8s'`, explicit GRANT/REVOKE, no enum values, chronological apply via query tool + `schema_migrations` row after read-back | Out-of-order versions + drift (G6/G7) | `supabase db push` blindly; editing applied files |
| R12 | Production lock as columns, not enum value | Enum commit-ordering hazard seen before | `ALTER TYPE order_status ADD VALUE` |

## Migration hazards checklist
1. Read the file; list each object. 2. Query live catalog for each object. 3. If all exist with same shape → NO-OP-COMPATIBLE (record row only after owner OK). 4. If partial → write a forward-only reconcile file; never edit the original. 5. One statement per call when the tool times out (504). 6. After `55P03` retry once after 60 s, then ESCALATE. 7. After any ambiguous error, read back before retrying.

## Unknowns (resolved inside tasks, never guessed)
- `sync_public_payment_methods` body and whether it is a trigger fn → Q8 in quickstart.
- `get_public_payment_methods` return type → Q9.
- `admin_audit_log` columns → Q11.
- `hitpay_secret_meta` columns → Q12.
- Existing restock / Notify-Me mechanism (`8108679c`) → `rg -n "restock" src supabase`.
- Official J&T Malaysia tracking URL → verify on jtexpress.my before coding.
