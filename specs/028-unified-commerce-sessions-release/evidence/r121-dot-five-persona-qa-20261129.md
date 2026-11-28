# R121 — Dot live browser QA and digital-delivery corrective acceptance (2026-11-29 MYT)

Preserve all 25 numbered requirements in r120-25-owner-annotations-20261129.md; this is supplemental evidence, not a replacement or a new numbering scheme. Dot tested public R118/R119 db3933076a8676a2842f078b02b389f21ac6b52d, Lovable deployment e8a60d66-9ba8-46f7-a133-4730182469ad. R120 main b204062d09c1fcbfd59d0cc975bc22913d772355 was later confirmed imported/ready in Lovable; exact public digest still needs reconciliation. Production database service-role helper permission confirmed; authenticated remains denied.

## Customer acceptance (supplied independent report)
- Guest PARTIAL: catalog signed out; personalized jersey M name/number 42, quantity 1 RM35 survives checkout reload; 2 standard Match Kits L at RM150. Required personalization blocks incomplete purchase. Guest free PDF email form not submitted. Clean guest Library incorrectly said session expired. No paid settlement/claim/receipt/delivery on tested revision.
- Free PARTIAL: existing ordinary QA customer Free tier confirmed; empty library before authorized zero-value PDF claim. RM0 order, active Library entitlement version 1, five remaining downloads. Two download failures, no browser download, no Read. Initial payment confirmation wording wrong. Physical checkout RM35; brief old RM70 quote after decrement while checkout disabled; quantity restored. No final shipping/payment settlement. Signup fields/policy checkboxes and Google/Apple buttons seen, not completed.
- Plus (RM12 monthly), Pro (RM29), Elite (RM59): monthly/yearly selectors rendered; all purchase buttons paused even signed in as Free. No verified ordinary paid-tier fixture, activation, renewal/cancellation or tier benefits. Sandbox only Store accepting at time of Dot report. Do not open Live.
- Side effects: one authorized zero-value PDF claim, original bag quantity restored; no paid order, refund, dispatch, account creation, deployment, migration or configuration change by Dot.

## Acceptance evidence
| ID | Priority | Requirement / evidence | State |
|---|---|---|---|
| QA-001 | P1 | PDF 25 Quranic Duas for Kids: claim then Library Download and Try again. Production asset metadata and storage size 215025 bytes match, private bucket, active entitlement with zero tickets/events and zero used. Production ticket RPCs execute only as service role. Source reproduced missing optional origin binding refusing before ticket RPC. Canonical-only fallback candidate, no arbitrary Host-derived URLs. | Candidate; real PDF browser download pending |
| QA-002 | P1 | Secure inline PDF reader; ownership/revocation, navigation and read/download allowance semantics | OPEN |
| QA-003 | P2 | Initial receipt pending copy neutral until order authority reports free/paid | Candidate; browser acceptance pending |
| QA-004 | P2 | Clean signed-out library gets sign-in CTA, not expired session; preserve actual lapse handling | Candidate; browser acceptance pending |
| QA-005 | P2 | Refresh quote feedback, no stale checkout, final shipping quote | OPEN |
| QA-006 | P1 | Plus/Pro/Elite: Sandbox preflight, both cycles and ordinary-tier eligibility | OPEN; paused |
| QA-007 | P1 | Guest/Free Sandbox payment and settlement, receipts, cancellation/refund and delivery isolation | OPEN |
| QA-008 | P1 | Persistent MCP resource/issuer binding: fresh four read-only calls rejected resource_binding_required | OPEN |
| QA-009 | P1 | Two-context realtime merchant/customer and unrelated-user negative control | OPEN |
| QA-010 | P1 | Signed HitPay webhooks, duplicate/out-of-order, method truth, refund acceptance | OPEN |

Security boundary: configured explicit origin overrides fallback; unset/empty only permits exact HTTPS ilwirsports.app. Unknown/staging hosts without explicit configuration, non-HTTPS, credentials, alternate ports, lookalike domains rejected before ticket issuance. Current one-use ticket SQL still consumes allowance on issue rather than confirmed server byte delivery; do not assert post-issuance failure compensation. Reader and post-issuance recovery remain separate tasks. Source tests are not browser delivery proof. Keep private bucket and existing quote, payment-mode, and RLS restrictions. No Live activation or real financial QA.

Retest: repeat Dot's exact free QA entitlement without claiming again; assert actual PDF bytes/type/download event and one correct allowance decrement; repeat failures without decrement where issuance is refused. Test unrelated actor, revoked/expired/replayed ticket; retest guest first visit vs true lapse; neutral pending copy then verified zero order; test all five personas and prior 25 annotations on exact deployed source. No fabricated acceptance.

Focused verification: 67/67 passed across four suites (ticket evidence, actual private proxy/route unit coverage, one-use ticket PGlite and store state UI). The older store state suite was repaired to supply the actual actor-scoped fetch identity, SSR loader fixture, and retry timing; no production security was mocked away beyond the existing fixture boundaries. Red/green: 2 canonical unset/empty origin tests failed before source correction; 5 hostile fallback cases refused. No new production transaction.
