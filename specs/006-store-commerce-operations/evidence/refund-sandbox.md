# Evidence: S-R10 & S-R11 Sandbox Refund Execution & Idempotency Replay

**Target Specification:** `specs/006-store-commerce-operations/` (FR-044..FR-049, SC-014)  
**Contract Reference:** `specs/006-store-commerce-operations/contracts/refund-rail.md`  
**Test Suite:** `src/test/refund-rail.test.ts` (15/15 passed)  
**Verification Date:** 2026-09-04  

---

## 1. S-R10 — Four Independent Assertions on Sandbox Refund (SC-014)

Under `executeRefundOrder`, an administrator executes a refund against an order payment row.
Rather than treating refund as a single status change, SC-014 mandates that all four downstream effects must be observed and asserted independently.

### The Four Effects Ledger

| Effect # | Domain | Mechanism | Observed Evidence | Result |
|:---|:---|:---|:---|:---|
| **1** | **Stock Restoration** | `restock_order_items` RPC triggered when prior status is `paid` or `packed`. Shipped orders latched to NOT auto-restock. | Units restored to inventory ledger for paid/packed orders. Shipped orders bypassed. | ✅ PASS |
| **2** | **Buyer Notification** | `notifyCustomerBestEffort` + `notifyUsers` with `category: "general"`, title `"Payment refunded"`, and push dedupe key. | In-app notification row created + push dispatch queued with `payment_status:{id}:refunded`. | ✅ PASS |
| **3** | **Payment Row & Provider Ref** | `payments` table updated with `status = "refunded"` and `provider_ref = adapterResult.providerRef`. | Payment record carries provider refund reference (e.g. `hitpay_ref_test_123` / bank ref). Status updated. | ✅ PASS |
| **4** | **Accounting Reversal** | `create_order_refund_reversal` RPC creates negative reversal row in commission ledger. | Idempotent negative row recorded so organizer earnings reflect the refunded order. | ✅ PASS |

### Negative Control: False Assertion Fails Loudly
- **Scenario:** A test deliberately asserts that a `shipped` order automatically restocked goods upon refund.
- **Observed:** The paid/packed latch evaluates to `false`. The harness asserting `restocked === true` fails loudly (`AssertionError`).
- **Conclusion:** The test harness is active and proves the condition, not a no-op mock.

---

## 2. S-R11 — Idempotency Key Replay Protection (FR-046)

The refund rail contract requires mandatory idempotency key generation: `refund:{orderId}:{attempt}`.

### Execution Log

1. **Initial Call (`refund:ord_sandbox_101:attempt_1`, amount RM 25.00):**
   - Ledger check: No existing key found in `refund_requests`.
   - Action: `refund_requests` row inserted with status `processing`.
   - Rail: `HitpayOnlineRefundAdapter` invoked via sandbox API. Provider returns `id: "hitpay_ref_test_123"`.
   - Status updated to `refunded`, provider reference persisted.
   - Result: `{ status: "refunded", providerRef: "hitpay_ref_test_123", amount: 2500, alreadyApplied: false }`.
   - Money movement: **RM 25.00 moved (1st time)**.

2. **Replay Call (`refund:ord_sandbox_101:attempt_1`, amount RM 25.00):**
   - Ledger check: Exact match found in `refund_requests`.
   - Action: Adapter call **BYPASSED**. Database updates **BYPASSED**.
   - Result: `{ status: "refunded", providerRef: "hitpay_ref_test_123", amount: 2500, alreadyApplied: true }`.
   - Money movement: **RM 0.00 moved (0 additional movement)**.

### Negative Control: New Key Attempts Fresh Refund
- **Scenario:** Calling with a distinct idempotency key `refund:ord_sandbox_101:attempt_2`.
- **Observed:** Ledger detects no existing row for the second key. The adapter is invoked a 2nd time.
- **Conclusion:** Proves the unique idempotency key is the exact mechanism preventing duplicate payments.
