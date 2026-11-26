# Spec 038 — OmniCommerce
Authority: [master-specification.md](master-specification.md) (verbatim owner-supplied specification, Library version 1, 593 lines). This companion never narrows its scope. Spec 036 and 037 remain intact; all existing obligations remain applicable.
## Functional requirements
- FR-01: Master sections 4–5, 7–8: modular MCP, developer guidance, real OAuth, role/ownership, typed schemas, idempotency, receipts and safe recovery.
- FR-02: Master domain 1–4 and 8–14: existing commerce authority, catalog, pricing, inventory, payments, fulfillment, customer privacy and entitlement.
- FR-03: Master domain 5–7: media, versioned themes/pages/sections/blocks, verified links, drafts and safe preview/rollback.
- FR-04: Master domain 15–20: marketplace, Article Brain, analytics, campaigns, durable workflows, extensions and operational reliability.
- FR-05: Master sections 9–14: independent integration, reviewed migrations, protected release and all production acceptance criteria.
Every named capability is indexed in requirements.json. Exact source name is a candidate, not functional completion. Domain behavior and common security/acceptance requirements in the master remain mandatory even when the same existing tool implements multiple proposed names.
## Success criteria
- SC-01: All required functionality has per-requirement implementation, tests, merge, deployment and applicable live acceptance; source registration alone is not completion.
- SC-02: No regression in protected existing sports or store flows, no real customer charges, no unsafe SQL, no OAuth bypass.
- SC-03: Eight complete acceptance journeys plus all master section 13 checks, with actual receipts and exact deployed identity or recorded identity gap.
