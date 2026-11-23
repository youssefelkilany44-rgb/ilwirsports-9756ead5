# Spec 037 — Independent review R8: four P2 source remediations

24 Nov 2026 MYT · Integration Agent 5 · **LOCAL ONLY / NOT MERGED / NOT DEPLOYED**

Independent review: `D:/app/ilwirsports2/_qa/spec037-candidate-independent-review-20261124.txt`, Codex separate execution `codex exec review --base origin/main --ephemeral`, completed exit 0. Reviewed baseline candidate `186f99d518d0d12335b3e7a8886bd9d17bf67618` and produced four P2 source findings (no claimed P0/P1 in the examined diff). The review was not a PostgreSQL, provider or live QA sign-off.

| P2 | Source-level remediation | Negative/evidence control |
|---|---|---|
| Admin order list missing physical kind | `listOrders` now batches server-authoritative `product_variants -> products.product_kind` by variant; unresolvable/failed reads remain `unclassified` and parcel actions are disabled with a visible warning | `037-review-order-kind-provenance.test.ts` verifies physical/digital/competition/mixed, missing variant, fail-closed database denial, 205-item batching |
| Checkout analytics cart-row IDs | Explicit `variant_id` carried through live/preview cart normalization; `catalogCheckoutItems` requires every line to resolve via server quote, never falls back to cart-row IDs, and does not block payment if analytics fails | `037-agent5-attribution-source-contract.test.ts` + `026-meta-pixel-feed-ids.test.ts` |
| Purchase event legacy unmatched IDs | Missing quote/variant mappings now decline browser Purchase emission **before consuming a server claim**; never send bare variant/order-line UUIDs as merchant feed IDs. Real payment/receipt is independent of advertising | `037-agent5-attribution-source-contract.test.ts` and prior consent/dedupe tests |
| MCP audit page timestamp ties | Both actor-scoped product audit and error-code-only import failure tools now encode `(created_at,id)` in one opaque cursor; decode checks base64url, canonical UTC timestamp and UUID; continuation uses a compound PostgREST filter and re-applies actor/product/role scopes. Legacy timestamp-only cursors fail visibly rather than silently omitting records | `037-mcp-remote-receipts-and-import-failures.test.ts`: same-timestamp tie, scope preservation, bad cursor denial |

Post-review focused run: eight suites **51/51 PASS**, exit 0. GitHub source release, independent re-review of remedies, full guard on remedies, hosted MCP pagination and provider build remain separate checkpoints.

Financial/gift stock migrations from #184/#183 were **not** imported or executed. Full A01–A28 and 16 MCP families are not LIVE_ACCEPTED by this report. New UCP buyer capabilities have no accepted hosted boundary or grants; no buyer privilege is inferred from staff merchant MCP.
