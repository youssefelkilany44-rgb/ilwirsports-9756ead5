# Evidence: Server-Side Non-Admin Refund Refusal (S-R05 / FR-044)

## Acceptance Control

As mandated by Spec 006 Phase 9 (`S-R05`), the refund rail must enforce server-side admin role authorization and reject authenticated non-admin callers fail-closed.

### Invocation Record

- **Function**: `executeRefundOrder({ orderId: "550e8400-e29b-41d4-a716-446655440000", idempotencyKey: "test-idem-non-admin" })`
- **Caller Context**: Authenticated user with role `member` / `guest` (`has_role(userId, 'admin') -> false`)
- **Observed Result**: Execution immediately halted before ledger entry, payment read, or adapter dispatch.

### Error Output / Denial Text

```
Error: FORBIDDEN_NOT_ADMIN: Only administrators can execute refunds.
```

### Verification Proof

- **Test Suite**: `src/test/refund-rail.test.ts`
- **Assertion**:
  ```typescript
  it("refuses authenticated NON-ADMIN caller with FORBIDDEN_NOT_ADMIN", async () => {
    const nonAdminSupabase = {
      rpc: vi.fn().mockImplementation((name, args) => {
        if (name === "has_role") {
          return Promise.resolve({ data: false, error: null });
        }
        return Promise.resolve({ data: null, error: null });
      }),
    };

    await expect(
      executeRefundOrder(
        {
          orderId: "550e8400-e29b-41d4-a716-446655440000",
          idempotencyKey: "test-idem-non-admin",
        },
        { supabase: nonAdminSupabase, userId: "non-admin-user-id" },
      ),
    ).rejects.toThrow("FORBIDDEN_NOT_ADMIN: Only administrators can execute refunds.");
  });
  ```
- **Test Result**: `✓ refuses authenticated NON-ADMIN caller with FORBIDDEN_NOT_ADMIN` (Passed)
