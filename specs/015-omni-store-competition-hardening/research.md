# Research 015

Primary sources (full text, cited URLs inside):
- `research-sources/research-qr-proximity-2026-10-03.md` (proof-of-presence)
- `research-sources/research-uiux-audit-2026-10-03.md` (UI/UX, 11 cited sources, screenshots `uiux-shots/`)
- `research-sources/OWNER_REQUIREMENTS_DELTA_2026-10-03.md` (owner requirements, decisions, NOT-list)

## R1 Proof-of-presence
- **Decision:** rotating single-use 30 s codes + server-computed distance (player↔venue,
  player↔host) + confidence decision accept/review/reject + scheduled anomaly agent; store
  distance only (PDPA). **Rationale:** rotation alone does not prove presence (SafeTix
  lesson); web cannot detect mock GPS, so pair distance + host review + anomaly sweep close
  the relay gap; native attestation is additive later. **Alternatives:** Web Bluetooth /
  Web NFC (no iOS Safari support) — rejected for web; ultrasonic — rejected; PostGIS —
  unnecessary for point-radius checks.

## R2 Omni-store model
- **Decision:** keep `product_kind`; add capability overrides; free = billing policy
  (013 D-1..D-4). **Rationale:** live rows untouched, resolver already exists.
  **Alternatives:** pure capability flags (rejected: migrates live commerce data).

## R3 Digital delivery
- **Decision:** private bucket + entitlement table + authorised route issuing 10-min signed
  URLs, 5 downloads default, refund revokes. **Rationale:** Gumroad-style library UX with
  no permanent public link. **Alternatives:** public URL with obscure path (rejected FR-C01).

## R4 Free claim
- **Decision:** dedicated SECURITY DEFINER RPC creating a `payment_mode='free'` paid order;
  never HitPay. **Rationale:** `commerce-payment.server.ts:19` rejects 0 by design; a
  separate rail keeps money code untouched.

## R5 Session extensibility
- **Decision:** typed registry + bounded hooks + jsonb settings under existing column.
  **Rationale:** no schema churn per feature; contract suite stays the guard.
  **Alternatives:** per-feature tables (rejected: migration per feature), dynamic plugin
  loading (rejected: Workers bundle + security).

## R6 UX conversion (from audit; Baymard: 40 % abandon on extra costs, 13 % returns, 17 % errors)
- **Decision:** real delivery/returns row, honest badges, compact sticky bar, scoped splash,
  no zero-state social proof. **Alternatives:** fabricated scarcity (forbidden).

## R — Risk register
| Risk | Mitigation |
|---|---|
| Lovable bot overwrites guarded code | Diff check in Phase C against list in plan §4 |
| Migration column discovery clash (`auth.sessions`) | `pg_attribute` + decoy in harnesses |
| Indoor GPS inaccuracy → false rejects | low-accuracy → review, never reject on accuracy alone |
| DB load regressions | no unfiltered realtime, bounded polling, deadlines (existing rules) |
| Owner product consent (NOT-02) | no existing product edited; sample products created only as drafts in QA |
