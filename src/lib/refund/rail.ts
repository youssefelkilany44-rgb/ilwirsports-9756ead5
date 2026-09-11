/**
 * Refund Rail Adapter Interface
 * Spec: specs/006-store-commerce-operations/contracts/refund-rail.md (FR-045)
 *
 * Rules:
 *  - An adapter implements exactly: refund(paymentRow, amount, idempotencyKey) -> { providerRef, amount }
 *  - An adapter performs NO database writes and NO notifications.
 *  - Throws on failure.
 */

export interface PaymentRow {
  id: string;
  order_id: string;
  payment_method?: string | null;
  amount_cents: number;
  currency?: string | null;
  /** Live schema: `payments.provider` ("hitpay" | "duitnow" | "manual" | ...). */
  provider?: string | null;
  /** Live schema: `payments.provider_ref` holds the HitPay payment id. */
  provider_ref?: string | null;
  hitpay_payment_id?: string | null;
  payment_ref?: string | null;
  status: string;
  created_at?: string;
  [key: string]: unknown;
}

export interface RefundAdapterResult {
  providerRef: string;
  amount: number;
}

export type RefundRailId = "hitpay-online" | "manual-duitnow" | "hitpay-terminal";

export interface RefundRailAdapter {
  readonly railId: RefundRailId;
  refund(
    paymentRow: PaymentRow,
    amount: number,
    idempotencyKey: string,
  ): Promise<RefundAdapterResult>;
}
