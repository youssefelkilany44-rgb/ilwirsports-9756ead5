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

### 2026-11-24 MYT — independent P2 re-review (microsecond audit pagination)
- Separate Codex peer review of exact candidate range `186f99d518d0d12335b3e7a8886bd9d17bf67618..23c0421be757ec26b0e010937bfee8b335bc068d` completed exit0 in 498.39s. Its only definite introduced issue: `src/lib/mcp/tools/_audit-page-cursor.ts` normalized PostgreSQL fractional microseconds via `Date.toISOString()` (e.g. `.123456Z` to `.123Z`), causing potential skipped audit rows. Reviewer report `D:/app/ilwirsports2/_qa/spec037-review-remediation-recheck-20261124.txt`.
- Corrective source preserves the exact validated RFC3339 PostgreSQL timestamp and UUID across encode/decode, permits up to six decimal places and explicit timezone offset, rejects crafted invalid dates/unsafe filter characters. Does not broaden actor/product filters, return PII, or query external systems.
- New `.123456Z` page-tie continuation and `+00:00` roundtrip plus invalid-calendar/injection negative controls added in `src/test/037-mcp-remote-receipts-and-import-failures.test.ts`.
- Post-fix focused tests **20/20 PASS** across 3 suites, owner-ledger test **8/8 PASS**. Full exact-commit TS/guard and independent final re-review on corrective latest are still required before claiming reviewed/release-ready.
- **STORE NOT READY**: source fixes do not prove hosted PostgREST pagination, branch protection replacement, target PG migrations, GitHub main merge, Lovable build, or owner live acceptance.
