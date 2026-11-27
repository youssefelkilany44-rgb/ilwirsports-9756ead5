# R76 - Spec 028 payment command center recovery (2026-11-27 MYT)

Existing recovery PR #212; target main observed at cfa05181cef63458e5cddf600878daab4411a698. Owner requests original editable settings and Lovable deployment. This is partial implementation and evidence, NOT production release approval.

## Changes
- cf4ce26d: parenthesize membership quote CASE in checkout creation review SQL; PostgreSQL parser failure reproduced before fix.
- e4160215: fence sandbox_exec direct DML on four membership billing relations in the review-only R34 candidate. Production catalog reports sandbox_exec LOGIN/BYPASSRLS with direct INSERT/SELECT on these relations; do not broaden role changes. Add native checkout recovery and membership lifecycle assertions.
- Restore Spec 028 global rail switches and five-domain matrix on the revision-bound settings panel. Preserve HitPay-only membership/boost constraints, master overrides, explicit preview/confirm, actor isolation and stale revision refusal. Credential, contact and QR writes invalidate actor-scoped configuration/history queries. No optimistic readiness, no live activation bypass.
- Add catalog-only release dependency probe and negative/positive unit tests. Gate is diagnostic, not proof of provider readiness or permission to publish.

## Evidence
- PG17.12 socket-only disposable catalog-subset rehearsal at e4160215c77677bff05821d2a6e1c9c93c26d973: exit 0, 36/36 dependency controls, native synthetic Sandbox credential/global rail/audit tests, checkout recovery and bad digest, membership initial charge/replay/renewal/cancellation/actor/mode fences. No real charge. Receipt R76e-payment-native.log SHA256 464234643cf862fe3d395c60c9cedf4abf94709c340320076810fca922b4f304, lease 640c14dc-88a3-456a-9b7f-a4766882471a archived. Original parser/ACL failures and harness correction retained in local evidence.
- Focused frontend/authority regression: 30/30 across four suites; preflight tests 6/6.
- Production read-only catalog at PG17.6: 4/36 dependency controls pass; missing three numbered prerequisites, payment/checkout/membership authorities and isolated readiness issuer. 551 migration history rows; not complete target parity. Prior rehearsal project unavailable (404).
- Review-only SQL intentionally not promoted or applied. Existing production secrets/settings unchanged.

## Open gates
T085-T090 remain open. Need independently reviewed, exact target-compatible numbered migration sequence with complete schema/history/role/extension rehearsal, atomic cutover receipt, real approved Sandbox checkout and membership provider/webhook acceptance, secure Live activation implementation/acceptance, full protected build/typecheck/review and exact Lovable publish verification. Incident write freeze preserved; no claim that production settings are editable. No local production build or production mutation. Do not bypass the stop guards or deploy just to remove the warning.
