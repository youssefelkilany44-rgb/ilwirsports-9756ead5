---
name: payment-guard-owner-decision
description: Owner chose option (b) for the participant_payments guard — narrow SECURITY DEFINER payer RPCs; applied live 2026-10-19
metadata:
  node_type: memory
  type: project
  originSessionId: df0c73ec-2592-4c30-8416-5b791d7003e3
  modified: 2026-10-19T12:35:29.254Z
---

`guard_participant_payment_update` blocked player re-uploads after "Re-upload required"/"Rejected" and every refund
request. It also had a live enum bug (`payment_review_status <> payment_status`) that made every payer update error.
On 2026-10-19 the owner chose **option (b)**: narrow SECURITY DEFINER RPCs (`resubmit_my_payment_receipt`,
`request_my_refund`) that the guard trusts via a transaction-local flag, only for exact transition shapes
(migration 20261019130000). It was applied live the same day, together with the other 9 Phase B/C migrations.

**Why:** a service-role write approach was refused by the permission classifier as security-weakening.
**How to apply:** use the same flag-plus-shape-check RPC pattern for any further payer-side write (payer OCR and the
host refund ledger follow it in 20261019140000/150000). Never route payer writes through the service role.
Related: [[git-credential-override]].
