# R75 native payment-authority review evidence

Base: cfa05181cef63458e5cddf600878daab4411a698 (PR #211).
Tested code: d5d4815fcdf884186c3820d50b5ce6c723f65b14.
2026-11-27T09:42:09Z: isolated PostgreSQL 17.12 rehearsal returned exit 0.

Scope: production catalog metadata subset (38 public tables, 123 functions, role/ACL metadata, constraints, policies and triggers), 551 historical version/name entries, local synthetic auth/Vault and synthetic administrator/users. No production rows, secret values, or payment-provider calls. Local bootstrap is a superuser, but the candidate ran as non-superuser postgres. Fixture deliberately does not represent full production schema, real Vault behavior, provider acceptance, or migration statement history parity.

Two genuine errors fixed in review candidate:
- PL/pgSQL record c shadowed pg_class alias c in the ACL inspection.
- aclexplode(coalesce(at.attacl,'{}'::aclitem[])) raised "ACL arrays must be one-dimensional" for absent column ACLs. A null ACL has no explicit column grants; aclexplode(at.attacl) returns no rows. Existing effective privilege and unexpected named-grant checks remain.

Local prerequisite versions 20261124223400, 20261124223500, 20261124223700 executed successfully. 19/23 canonical preimages match; four actual installed body fingerprints were separately inspected and target-bound in the disposable draft (formatting/comments differences). No installed historical SQL replay. The review-only SQL retains its unconditional stop; only the temporary isolated copy had a fixture identity guard substituted.

Native assertions: missing sandbox credentials fail closed; synthetic credential pair yields Vault readiness; non-admin secret save refused; memberships and boosts retain HitPay-only restrictions; global WhatsApp disable persisted with exactly one audit receipt; identical replay returns same receipt; stale revision and unauthorized actor refused; unreleased Live switch refused; authenticated direct settings write and legacy mode write refused.

Evidence: R75c-payment-native.json / R75c-payment-native.log in coordinator bus.
Log SHA256: 667c86d24482ae605a0d7075f1170e75f20d6ea5ddb03c678ea56dc34d67077f
Fixture SHA256: 5448295f5372762c55b600161713539249a3df0d652f22be6ef8a7729768f0f6
Lease fe7060f8-f63b-4e10-97c4-e74fd1cada82: terminal PASSED; released/archived.

Remaining gates: full target migration preimages/history and schema parity; isolated real sandbox credentials via secure injection; checkout creation and membership authority candidates, signed webhook/charge and replay tests; reviewed owner-confirmed Live activation (currently explicitly refused); independent review; final migration versions/ordering; Lovable connector deployment and post-deploy functional verification. Do not remove the incident freeze, replay installed SQL, switch payment mode, or deploy this review-only change as a functional recovery.
