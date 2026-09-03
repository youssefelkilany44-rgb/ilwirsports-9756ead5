import type { PaymentRow, RefundAdapterResult, RefundRailAdapter } from "../rail";

export interface ManualDuitnowOptions {
  operatorBankRef?: string;
}

/**
 * Manual DuitNow Refund Adapter (FR-045)
 * Peer adapter for operator-completed DuitNow bank transfers.
 * Performs NO database writes and NO notifications.
 */
export class ManualDuitnowRefundAdapter implements RefundRailAdapter {
  readonly railId = "manual-duitnow" as const;
  private defaultBankRef?: string;

  constructor(options?: ManualDuitnowOptions) {
    this.defaultBankRef = options?.operatorBankRef;
  }

  async refund(
    paymentRow: PaymentRow,
    amount: number,
    idempotencyKey: string,
    operatorBankRef?: string,
  ): Promise<RefundAdapterResult> {
    const ref = (operatorBankRef || this.defaultBankRef || paymentRow.payment_ref || "").trim();

    if (!ref) {
      throw new Error("Manual DuitNow refund requires a non-empty operator bank reference");
    }

    return {
      providerRef: ref,
      amount,
    };
  }
}
