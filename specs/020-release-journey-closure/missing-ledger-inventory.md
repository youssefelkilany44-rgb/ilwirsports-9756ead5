# Requirements outside captured task checkboxes

T020 owns this mandatory document-level coverage, independently of the frozen 204-row denominator. Missing tasks.md is not proof of zero obligations. Do not rewrite these original specifications or treat historical status as current proof.

| Source document | Inventory units | Dedicated role/guidance | Required disposition proof |
|---|---|---|---|
| specs/017-launch-blockers-and-premium-mcp/spec.md | Every FR-017 row and OI-1..OI-5, not just open bullets | Senior/security/payment/mobile engineer; security-review, engineering-payments-billing-engineer, engineering-mobile-release-engineer as applicable | Actual owning code/tests; live ACL/provider/device evidence where required; salts/native/connection/publication remain owner or platform gates |
| specs/club-model/spec.md | Every normative requirement and unresolved decision | Club/identity engineer; postgres-patterns, security-review | Ownership from owning record, private memberships, caller-safe public projections; approved club journeys |
| specs/one-link-product-importer/spec.md | Every stated importer/URL/media/catalog requirement | SSRF/catalog engineer; security-review | Verify current implementation before calling missing; no invented scraped prices/stock/IP assets or unapproved publishing |
| specs/store-completion/spec.md | Every customer/admin/payment/fulfilment requirement | Commerce engineer; engineering-payments-billing-engineer, react-testing | Quote/order/delivery truth, denied-side authority and published browser outcomes |
| specs/store-inventory-reservation/design.md | Normative design contracts and retry/expiry/concurrency invariants | Inventory/Postgres engineer; postgres-patterns, database-migrations | Executing reservation/CAS/paid-order guards plus actual live object truth; no blind replay SQL |
| specs/store-launch-readiness/spec.md | Launch gates and blocked owner decisions | Release/security verifier; security-review, webapp-testing | Current exact-SHA gates, published identity, provider/journey evidence |
| specs/store-system-audit/PHASE-A-audit.md | Every unresolved finding with original severity/evidence | Independent code-review role | Reproduce in current owning source; historical screenshots are not evidence against unpublished source |

For each source create stable IDs from original identifiers, or document section+original line when no ID exists. Record original objective, exact source/line, current owning files, status/evidence, approval boundary and required proof class in `missing-ledger-dispositions.json` (Phase B output). No unassessed row can be silently dropped.

T021 also compares the owner request ledger, Spec Registry/coordination and all Phase E PARKED lines. If a cited ledger does not exist, record the exact path as missing and use the latest owner message/source ledger as authority; do not fabricate it. Checked requirements that affect money/auth/privacy/session/results need targeted source and journey verification. A new product capability not authorized by an original specification is PRODUCT_DECISION, not free rein.
