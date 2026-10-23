# T015 — Read-Only Evidence: 12 Itemless Paid Sandbox Orders (PD D3-F8)

## Ground Truth from Phase D Audit (`specs/021-trust-admin-mcp-closure/evidence/phase-d/d3-store-admin.md`)

- **Finding:** `D3-F8 (P2)` — In the 30-day sales report window, 12 sandbox orders from `2026-10-04` and `2026-10-06` carry a `paid` or `shipped` status and a non-zero `total_cents` (`3,000–6,000¢` each; combined discrepancy `49,325¢` = `MYR 493.25` between order totals `82,825¢` and line-attributed product revenue `33,500¢`), but have **zero rows** in `order_items`.
- **Sample Order Prefixes Cited in Phase D (`d3-store-admin.md` §8):**
  - `a62bc85d…`
  - `de7c6db6…`
  - `071a0ffa…`
  - *(plus 9 additional sandbox test orders created on `2026-10-04` and `2026-10-06` during payment-flow QA before line-item enforcement)*
- **Phase B Boundary:** Per `docs/agentic/PHASE_WORKFLOW.md`, Phase B is strictly offline (`LOCAL_TESTED`) and never connects to or queries the live production database. The full 12-row UUID list and any data repair (voiding or backfilling the 12 sandbox rows) are **OWNER-gated** in Phase C/D using the read-only query below:

```sql
-- Read-only census of itemless paid/fulfilled sandbox orders (D3-F8)
SELECT
  o.id,
  o.created_at,
  o.status,
  o.payment_mode,
  o.total_cents,
  o.currency,
  o.user_id
FROM public.orders o
LEFT JOIN public.order_items oi ON oi.order_id = o.id
WHERE o.status IN ('paid', 'packed', 'shipped', 'delivered', 'fulfilled')
GROUP BY o.id
HAVING COUNT(oi.id) = 0
ORDER BY o.created_at ASC;
```

## Code Guard Implemented (`T015`)

- `resolveCommerceQuote` already rejects empty baskets (`QUOTE_INVALID_LINES`) on the storefront order creation path.
- `previewSettlementRefusal` in `src/lib/store-preview.functions.ts` now guards `simulatePreviewPayment` so a sandbox `preview_orders` row with `0` `preview_order_items` refuses to settle as `paid` (`[PREVIEW_ORDER_HAS_NO_ITEMS]`).
- Verified by `src/test/022-s-no-itemless-paid.test.ts` (5/5 passing).
