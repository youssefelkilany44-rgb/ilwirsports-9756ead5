# Agent01 native guidance and host contracts

## Status and scope

Prepared 2026-11-25. This slice adds native merchant guidance to the existing authenticated MCP server and tightens the session-host authority and atomic-removal receipt boundaries. The isolated package proof, signed protocol regressions, host regressions, and SQL checks below passed in the integration coordinator's environment. Full repository guard, push, coordinated release, deployment, and applicable live acceptance remain pending. This report does not declare the full Omnicommerce specification complete.

The native surface is one protected static guidance resource and one reusable guidance prompt. It executes no commerce or session operation. Existing domain services, tool permissions, confirmations, OAuth, and REST companions remain authoritative.

## Native server extension

The frozen `@lovable.dev/mcp-js@0.20.0` API did not expose native resource/prompt registration. A bounded package patch adds one optional public option:

```ts
configureServer?: (server: McpServer, ctx: ToolContext) => void | Promise<void>;
```

The SDK awaits this hook after its real request authorizer succeeds and tools are registered, before connecting its fresh per-request MCP server. It passes a `ToolContext` constructed from that verified authorization result. The existing SDK authorizer, MCP initialization, transport, and tool adapter are retained.

The patch changes five installed files with 17 added lines: the shared ESM protocol chunk, the inline protocol/TanStack/Supabase CJS copies, and the shared options declaration used by the public declarations. The direct protocol and TanStack entrypoints expose the option in ESM and CJS. Updating the internal Supabase copy does not add a public Supabase adapter option; this application uses TanStack.

The declared SDK dependency is pinned to exact `0.20.0`, with a Bun `patchedDependencies` entry for that same version. The underlying MCP SDK remains `1.28.0`. No resolved dependency version or original package integrity entry changes. The canonical patch is `patches/lovable-mcp-js-0.20.0-native-hook.patch`, SHA256 `3e40f30c68b2a3f48013a192cf804376fed89b4ae0168cd5ad308ea527c0ed66`.

## Authenticated native behavior

[Scoped transport](../../src/lib/mcp/domains/scoped-transport.server.ts) now resolves full roles for `initialize`, captures user/client/issuer identifiers from its verified private probe, and attaches the native hook only to the final scoped MCP POST. Its base options are explicitly limited to the existing resource path, metadata path, and forwarded-host policy. Probe, preflight, unsupported-method, and REST handlers receive no native hook. No bearer token is copied into the native scope.

[Native registration](../../src/lib/mcp/domains/native-surfaces.server.ts) requires explicit authenticated `true`, verifies route binding against the actual SDK hook context, and matches its user/client/issuer to the same request's private probe. Only the existing authenticated `admin`/`super_admin` guidance predicate permits registration. Every read/get callback repeats the identity, binding, and role predicate checks. Roles are resolved afresh on each HTTP request, so removal of an admin role after initialization affects the next native request. Servers, contexts, registries, and rendered guidance are not cached across actors.

| Native method | Authorized result |
| --- | --- |
| `resources/list` | One resource: `ilwir://merchant/guidance`, MIME `text/markdown`. |
| `resources/templates/list` | Empty template list. |
| `resources/read` | The bounded shared merchant guidance body at that exact URI. |
| `prompts/list` | One zero-argument prompt named `ilwir_merchant_guidance`. |
| `prompts/get` | One user-role guidance message; no operation execution or approval. |

Customers and other roles do not receive these registrations, and guessed URI/name requests cannot read them. The existing HTTP merchant-guidance document remains textually unchanged; [the shared body](../../src/lib/mcp/domains/merchant-guidance.ts) omits its HTTP-specific footer only when used natively.

Capabilities are produced by the actual MCP SDK. After registration and before connection, the public `server.server.registerCapabilities` method sets resources `subscribe: false`, resources `listChanged: false`, and prompts `listChanged: false`. The inspected SDK merge preserves these false overrides. This static, stateless slice implements neither subscriptions nor list-change notification streams.

Guidance output is nonempty and limited to 64 KiB UTF-8. URI/name lookup and protocol shapes use the SDK's real validation. This change does not introduce or claim a global HTTP request-body limit. Registration and callback failures are replaced with constant safe errors before SDK response/log boundaries; native callbacks do not pass through the normal tool-result sanitizer.

## Session-host contract changes

[The host service](../../src/lib/session-host-ops.server.ts) requires explicit authentication, a valid caller UUID, and a nonblank token before service access. It validates the requested and returned session identities and host identity. An admin result is accepted only when its explicit success and verified actor match the original caller. Dependency failures receive safe errors.

Player removal keeps the verified caller as the atomic RPC actor. A successful receipt must explicitly report a coherent transition from `joined`/`waitlist` to `kicked`, with a valid nullable promoted-user identity. Contradictory receipts, truthy success flags, self-promotion, and promotion from a removed waitlist position are refused. Only coherent `left`/`kicked` no-ops are reported as unchanged. Audit, refund-obligation, and notification follow-ups occur only after receipt validation; promotion identity and previous status come from the atomic receipt, without a second promotion or stale preview fallback.

A rejected receipt can follow an already committed database operation. Recovery therefore requires refreshing the roster before retrying; it does not imply rollback. Recording a refund obligation continues to report `money_moved: false`.

One separate authority mismatch remains: the JavaScript guard admits a verified nonhost admin, while the current SQL `host_kick` branch requires the actor to equal the session host. Such a call fails safely. A coordinated forward migration and SQL tests are needed to align these policies; substituting the host's identity would be incorrect. No migration for that mismatch is included in this native/host slice.

## Typed host reads

`host_get_share_links` and `host_get_lineup` now publish concrete, required success schemas and validate actual handler results before returning success. Their failure envelopes are validated separately and carry `isError: true`; an empty or optional success/error envelope cannot satisfy the success contract. Public errors use fixed messages rather than dependency exception text.

The share adapter still consumes the existing host service and canonical URL helpers. Its two validated branches preserve the missing-slug ID fallback and the visibility-dependent public join link. Private, club, and unlisted sessions do not acquire a public join link through this adapter.

The lineup adapter uses the existing canonical loader with an explicit MCP integrity option and the caller's client. This mode checks session/host identity, settings and sport evidence, exact row counts, duplicate and out-of-scope rows, complete profile and participant coverage, and bounded payment history before using the existing payment-tick service. It accepts at most 200 session rows per relevant collection and 1,000 payment-history rows, rejecting hidden truncation or malformed evidence. Payment timestamps are compared at microsecond precision; ambiguous equal-time rows for one payer fail safely. The default browser loader behavior is preserved. These are bounded operational reads, not an atomic database snapshot, and a payment tick is not settlement proof.

The output validator checks team and slot consistency, distinct players, multiple permitted bench occupants, and totals. The existing `023-mcp-lineup` fake was updated to return requested exact counts before limits and explicit nullable profile columns; its original player, slot, and count assertions remain, with an added explicit success assertion.

## Verification evidence and its limits

The following are separate coordinator-run results, not an aggregate count of unique tests:

| Evidence | Recorded outcome | What it establishes |
| --- | --- | --- |
| Full application frozen dry-run, Bun 1.3.14 | Passed; original package tuples unchanged | Exact SDK pin and patch metadata agree with the full application lock. This is not a fresh full application installation. |
| Independent SDK-only frozen installation | Passed; 108 platform packages installed from 186 retained canonical lock entries; fixture lock unchanged | Bun reapplies the tracked patch at the original locked versions in an ordinary independent package tree. All five patched files byte-match QA; the shared SDK remains unpatched. |
| Existing Node export proof | **5/5**; process 39612, exit 0 | Real ESM imports and CJS requires of both protocol and TanStack entrypoints await the hook before connection, create distinct contexts/servers, and return real native resource/prompt results. This fixture deliberately has no configured authentication. |
| Signed native + scoped/SDK/role application suites | **59/59**, four files: native 25, scoped 16, SDK 6, role 12; process 15724, exit 0 | Real signed SDK requests cover application authentication, binding, role isolation/revocation, native reads/gets, safe errors/logs, capabilities, and existing tools/REST behavior. |
| Application export regression | **4/4**; process 25208, exit 0 | The tracked Vitest suite independently exercises both ESM/CJS protocol and TanStack entrypoints against the patched application installation. |
| Host targeted/regression suites | **320/320** | Coordinator-reproduced JavaScript host authority, atomic receipt, and related regression coverage. |
| SQL checks | **39 assertions passed** | Existing disposable SQL contract coverage; it does not prove the remaining nonhost-admin policy mismatch is repaired. |

The native application suites comprise [native surfaces](../../src/test/omni-mcp-native-surfaces.test.ts), [scoped transport](../../src/test/omni-mcp-scoped-transport.test.ts), [SDK transport](../../src/test/omni-mcp-sdk-transport.test.ts), and [role evidence](../../src/test/omni-mcp-role-evidence.test.ts). The new host boundary tests are [host authority](../../src/test/omni-session-host-authority.test.ts). The 320-case host run spans nine files: authority 74, read boundary 63, output transport 8, full control 46, session core 9, lineup server 47, MCP lineup 52, payment tick 13, and read states 8.

Exact agent-bus evidence: `agent01-native-focused-01.log`, `agent01-native-hook-exports.log`, `agent01-host-focused-final.log`, `agent01-host-session-sql-01.log`, `agent01-native-sdk-frozen-fixture.json`, `agent01-native-sdk-frozen-fixture-install.log`, and `agent01-native-sdk-frozen-fixture-exports.log`.

All eleven new or small native/host files pass full ESLint after formatting. Larger existing service files retain prior lint debt; the changed-line check introduced no new formatting findings, and the changed host guard now uses the actual service-client return type instead of adding an `any` cast. Four touched lineup signatures retain their pre-existing `any` client parameters; the total count remains unchanged.

The SDK-only lock is a projection of the canonical dependency closure, including required peers and platform dependencies, with original package tuples/integrities preserved. It excludes unrelated application packages. It proves patch reproduction without exposing shared dependency junctions to installation. Neither this proof nor the successful application dry-run establishes a fresh full application reinstall, deployed code, an authorized provider session, or live client acceptance. The release installer must apply the committed Bun patch mechanism.

## Remaining master-specification applicability

The supplied *Master Engineering Specification*, §5, requires protected merchant guidance, appropriate MCP resources/reusable prompts, and machine-readable manifests. It also requires schemas, examples, workflows, permissions, confirmation rules, failures/recovery, dependencies, version history, and limitations. It sets no fixed native URI list, prompt count, or requirement to duplicate every operation as a resource.

This slice provides the initial protected native guidance resource and reusable prompt. It does not establish complete native coverage of those broader documentation subjects. Remaining applicability should be assessed against existing canonical documentation and registry services: versioned tool/schema/help/example/error/deprecation resources; reusable prompts for supported multi-step workflows; and any justified storefront/customer/account resources under their existing public or ownership rules. The six architectural surfaces in §4 still need their own coverage evidence. Existing guidance tools, HTTP documents, and manifests remain separate surfaces and do not by themselves prove native resource/prompt support.

Each additional surface needs explicit ownership, authoritative source, role/record policy, bounded inputs/results, and actual protocol tests. A workflow prompt must guide existing operations without granting permission or confirmation. Templates, subscriptions, or notifications should be added only when an identified use case and implemented lifecycle justify them.

Under §§13–14, completion also requires served release identity, applicable real MCP/client acceptance, unauthorized-access checks, reconnect/schema-refresh behavior, and deployment evidence. These remain open alongside the full repository guard and coordinated release. No deployment, production migration, provider acceptance, or complete native domain-resource inventory is claimed here.

### Generated registry checkpoint

Official SDK extraction retained236 tool names and identical OAuth metadata; only the two host-read schemas changed. Inventory reports63 declared output contracts,173 still missing,189 direct guard observations and zero orphan/discrepancy findings. D9 and inventory checks pass. The signed full registry, generated-manifest and registry regression batch passed17/17 in3files (agent01-native-host-registry.log, process35748exit0). These source counts are not operation-completion or deployed-acceptance counts.

The final tracked patch removes two unchanged trailing context lines from one type-declaration hunk so git whitespace checks pass; all five resulting SDK files are byte-identical. A second fresh frozen SDK-only installation and Node5/5 export proof passed for final patchSHA3e40f30c68b2a3f48013a192cf804376fed89b4ae0168cd5ad308ea527c0ed66. Receipt:agent01-native-sdk-frozen-fixture-02.json and install/exports-02 logs.
