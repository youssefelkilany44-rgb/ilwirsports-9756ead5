# D9 — MCP connector (spec 021, Phase D)

Date: 2026-10-20. Live MCP endpoint `https://ilwirsports.app/mcp`, founder session
(`c4e67932-ac7a-4510-a21e-050992e5aaa7`, owner seat). The whole D3/D4/D10 lane drove this surface, so
the error shapes below are from real calls, not fixtures.

---

## 1. Tool inventory — 110 registered, matches the spec

`src/lib/mcp/index.ts` registers **110** tools (the D9 target). Every one of the store/order/admin
tools used in this lane responded; none returned a transport error, a dropped connection or a stack
trace.

## 2. Error shapes — `[code] message`, never a dropped connection

14 distinct refusals observed live, all in the same shape (`[code]` first, then a human sentence):

| Tool | Trigger | Exact response |
| --- | --- | --- |
| `store_set_variants` | set changed after preview | `[stale_preview] The variants changed after the preview. Preview again for a new diff_hash.` |
| `store_set_variants` | two variants share a SKU | `[sku_conflict] Two variants share a SKU. Make each SKU unique, or leave it blank.` |
| `store_publish_product_with_confirmation` | token no longer matches | `[confirm_token_stale] Publish refused…` |
| `store_manage_product_packages` | link onto an occupied slot | `[packages_update_failed] Package update failed` |
| `store_manage_product_packages` | unlink the last package | `[requires_package] …` |
| `store_manage_product_media` | photo belongs to another product | `[not_found] That photo is not on this product.` |
| `store_manage_product_media` | remove the only photo of a live product | `[last_live_image] This is the only photo of a LIVE product. Add another photo first, then remove this one.` |
| `store_delete_product` | product has order history | `[has_orders] …` |
| `store_update_order_status` | illegal edge (packed → delivered) | `[invalid_transition] cannot move an order from packed to delivered. From packed it can go to: shipped, cancelled, refund_requested.` |
| `store_update_order_status` | hand-set `paid` | `[payment_unverified] Payment must be verified through the provider or a reviewed receipt before an order is marked paid.` |
| `store_refund_order` | no captured payment | `[no_captured_payment] This order has no captured payment to refund.` |
| `feed_preview_diff` | packaged products | `[read_failed] Could not read products` |
| `store_get_order` | nil UUID | `[not_found] Order not found.` |
| `get_session_brief` | nil UUID | `[not_found] Session not found or not visible to you.` |

Every refusal is machine-parseable (`[code]` prefix), human-readable, and actionable — and not one
produced a dropped connection, a 500 or a stack trace. The best ones (`invalid_transition`,
`last_live_image`, `sku_conflict`) tell the caller exactly what to do next; `invalid_transition`
even lists the legal next states from the current one.

**D9-F1 (P3) — hints are inconsistent.**
The D9 contract is `[code] message — hint`. The `[code]` and message are always present, but a
distinct hint is not: `[read_failed] Could not read products`, `[packages_update_failed] Package
update failed` and `[not_found] Order not found.` stop at the message. A caller cannot tell a
transient read failure from a schema drift, or which of five package preconditions failed. Fix: give
`read_failed` and `packages_update_failed` a cause and a next step, as the transition errors already do.

**D9-F2 (P2) — `feed_preview_diff` is unusable (same root cause as D3-F6).**
The tool fails deterministically with `[read_failed] Could not read products` because the deployed
build passes the composite `itemGroupId` (`uuid:packageCode`) into `products.id`. HEAD already fixes
the split on the MCP side; the browser function is still broken (see D3-F6). Until the deploy lands,
the tool is dead for any packaged product.

## 3. Confirmed behaviours worth recording

- **Preview → confirm is enforced server-side**, not just advertised: `store_set_variants` refuses a
  confirm without a matching `diff_hash`, and the DB re-derives the hash from a fresh snapshot.
- **Idempotency keys are honoured** for the store write functions (`store_audit_log.idempotency_key`
  replay returns the original audit id). Note the one exception already raised as D3-F1: publish has
  no idempotency guard.
- **Destructive tools carry `destructiveHint`** and every write tool audited exactly one row per
  successful change (D3 §1/§4).
- **Rate limiting** is 60 calls/min per user per isolate (`src/lib/mcp/_telemetry.ts`), returning
  `error_code: "rate_limited"` rather than dropping the request.

## 4. OAuth — BLOCKED on owner approval

The D9 OAuth half requires the owner to approve registering one test client, then proving
`/oauth/authorize` accepts `offline_access`, adding `scopes_supported` if it does, and soaking
(call → idle 75 min → call again with no re-auth).

**Not started.** It needs a named approval to create the client, and the 75-minute soak cannot be
compressed. Recorded as an owner action, not a failure.

## 5. Findings raised by this lane

| ID | Sev | Summary |
| --- | --- | --- |
| D9-F1 | P3 | error hints are inconsistent; `read_failed` / `packages_update_failed` / `not_found` carry no next step |
| D9-F2 | P2 | `feed_preview_diff` always fails `read_failed` on packaged products (see D3-F6) |

## 6. Lane verdict

110 tools, one consistent machine-readable error contract, zero dropped connections across every
call this lane made, and the preview/confirm + idempotency + audit guarantees hold where they are
implemented. Two items remain: the generic error hints (cosmetic but real), and the feed-diff tool
that cannot read a packaged catalogue. The OAuth proof is blocked on an owner approval that has not
been given.
