# Operations registration and composed-domain inventory

## Source outcome

The Agent05 release-status service and its corrected metadata reader are now connected to the actual merchant MCP server. `store_get_release_status` appears exactly once in the central tool array and its owner module appears exactly once in the policy composition. This consumes the reviewed Agent05 implementation from commits `dcb1592922dbb5a18ee1b66713631945e27f3dec` and `4247215381ff99b0f3ad284a5f18cb876a2dcefc`; it does not duplicate the service or introduce another release authority.

The operation permits store managers, admins and super-admins through the real principal, role and staff checks. Signed SDK tests exercise discovery and direct invocation separately, including customer/moderator denial, role loss after discovery, missing authentication and wrong-resource credentials. Release metadata is reported as observed data. A tool response does not independently prove imported source, deployment freshness, applied migrations, backups or signed-in acceptance.

The official SDK extractor and generated manifest contain **237 tools and 66 output schemas**. The inventory observes **190 direct guard references and zero orphan handlers or inventory problems**. There are still **171 registered tools without declared output schemas**; this snapshot is not a coverage target or full-assignment completion claim.

## Inventory correction

The previous inventory script read only the legacy policy table. Runtime policy composition already takes precedence by exact tool-object identity, so the operations tool correctly failed that old inventory gate rather than acquiring a fabricated legacy fallback.

The script now reads the five actually composed owner modules through a bounded, non-executing TypeScript AST evaluator. It resolves their literal declarations, local constants, spreads and the existing pure object helper; checks direct imported composition before the actual tool array; and matches registrations to canonical default-tool imports. The forty explicit registrations override legacy metadata exactly as at runtime. This updates evidence for thirty-nine existing tools and adds the operations policy. It changes no runtime permission.

Unknown imports or expressions, mutable/executing declarations, indirect or late composition, unresolved identities, duplicate registrations and orphan entries fail closed. Three review findings concerning lexical scope and composer alias provenance were fixed with negative controls. The original seven inventory tests remain. Aggregate named-tool exports are outside this grammar and require a separately reviewed extension before their eventual registration.

Review and live-acceptance fields remain incomplete. Static guard observations do not establish resource ownership, confirmation safety or authorization correctness.

## Type-only integration repair

The earlier full guard on `35c845d21915349b4e65105844963881c0467399` found TS2339 errors because strict lineup row helpers inferred only their explicitly normalized identity field. Agent05 prepared `2e9eb2315b6b0062abab45ad6e483c18b2c06379`, imported here as `4fada991f1cce081cd8d862443e8e495a7cd92f5`.

Independent complete-file comparison confirms only three `Array<Record<string, unknown>>` return annotations and signature formatting. All validators, runtime statements and call sites are unchanged. This correction does not turn the earlier failed full gate into a pass; the combined final candidate requires its own gate.

## Executed evidence

| Check | Result |
|---|---|
| Operations, source metadata, build emitter, real staff guard, SDK roles and registry suites | 79/79 across seven files |
| Inventory controls, including the five current owner modules | 48/48 Node tests |
| Lineup, read-state, host contract, generated manifest and registry verification after the type correction | 140/140 across six files |
| Official SDK extraction | 237 tools / 66 outputs |
| Inventory write and check | 237 tools / 66 outputs / 190 guard observations / zero problems |
| D9 parity | 237 tool files / 237 registered / zero orphans |
| New operations test lint | No errors or warnings |
| Changed-line lint on existing registration tests and central index | Zero new findings; preserved baseline debt |
| Independent inventory and lineup source review | No remaining blocking P1/P2 finding |

The test batches overlap and must not be summed as a unique acceptance count. Final exact-commit review, full TypeScript/protected guard, normal feature push and remote SHA verification are subsequent release gates.

## Release boundaries and continuation

This slice adds no SQL, payment operation, campaign activation, schedule change or production deployment. Agent05 retains integration, protected-main promotion, migration application and publication authority. The earlier host/admin release migration remains a separate explicit handoff dependency; its local SQL proof does not establish production application.

The join-lock receipt repair and request-local diagnostic correlation changes remain in separate Agent01 QA work. They are excluded from this candidate until their own contracts, tests and review are complete. Owner media-slot source, migration ordering and read-completeness dependencies remain open. The existing hourly connection soak continues; no elapsed 24/72-hour, refresh/rotation, PC-off or client-revocation result is inferred.

## Exact-candidate fixture type follow-up

The protected guard on `68413d5a20108cf580d6bdb63cbb72892c6c37b6` failed TypeScript after the preceding static checks passed. The visible diagnostics identified SDK optional-property shape and deliberate partial-client fixture typing in the release-status test, plus lost dynamic fields in the order fixture spread. The fixture now supplies the SDK-required optional keys as undefined before spreading the caller input, retaining invalid values and unknown fields. Its deliberate RPC-only test double uses an explicit unknown boundary, and the order uses its existing Row type. Production behavior and all test assertions are unchanged. Independent source review cleared the corrections; both affected suites passed55/55 and release-status test lint passed. The original failed gate is retained. A fresh exact-commit full gate remains required; its external diagnostic capture preserves the guard command, options, exit handling and original error while retaining complete compiler output.

The retained complete compiler output for `9ba79b0bcbce2b361aedd2b77efc0ed7cb0d5165` identified eight remaining diagnostics across three more test fixtures. Direct order/payment handler helpers now supply SDK-required optional properties as undefined before the existing parsed or caller input spread. Six telemetry calls supply the optional reason key as undefined. Existing input parsing, invalid values, business fixtures and every assertion are preserved; no production source changed. The three affected suites passed90/90 under an exclusive reservation, with full ESLint clean. A new exact-commit full guard is required; neither earlier failed candidate is treated as passed.
