import { hitpayApiBase, resolveHitpayCredentials } from "@/lib/hitpay-mode";
import type { PaymentRow, RefundAdapterResult, RefundRailAdapter } from "../rail";

export interface HitpayOnlineAdapterOptions {
  apiKey?: string;
  baseUrl?: string;
  fetchFn?: typeof fetch;
}

/**
 * HitPay Online Refund Adapter (FR-045, FR-049)
 * Interacts with HitPay Refund API, SANDBOX ONLY.
 * Performs NO database writes and NO notifications.
 */
export class HitpayOnlineRefundAdapter implements RefundRailAdapter {
  readonly railId = "hitpay-online" as const;
  private apiKey: string | undefined;
  private baseUrl: string;
  private fetch: typeof fetch;

  constructor(options?: HitpayOnlineAdapterOptions) {
    // The base URL below is pinned to sandbox on purpose, so the key must be
    // the SANDBOX key — not the shared HITPAY_API_KEY, which becomes the live
    // key the moment the owner cuts over and would then be posted to the
    // sandbox refund endpoint. Pair the credential with the host it is sent to.
    this.apiKey = options?.apiKey ?? (resolveHitpayCredentials("sandbox").apiKey || undefined);
    this.baseUrl = options?.baseUrl ?? `${hitpayApiBase("sandbox")}/v1/refund`;
    this.fetch = options?.fetchFn ?? globalThis.fetch;
  }

  async refund(
    paymentRow: PaymentRow,
    amount: number,
    idempotencyKey: string,
  ): Promise<RefundAdapterResult> {
    const paymentId = paymentRow.hitpay_payment_id || paymentRow.payment_ref;
    if (!paymentId) {
      throw new Error("Cannot refund via hitpay-online: paymentRow is missing hitpay_payment_id or payment_ref");
    }

    if (!this.apiKey) {
      throw new Error("Cannot refund via hitpay-online: HITPAY_API_KEY is not configured");
    }

    const amountDecimal = (amount / 100).toFixed(2);

    const response = await this.fetch(this.baseUrl, {
      method: "POST",
      headers: {
        "X-BUSINESS-API-KEY": this.apiKey,
        "Content-Type": "application/json",
        "X-Idempotency-Key": idempotencyKey,
      },
      body: JSON.stringify({
        payment_id: paymentId,
        amount: amountDecimal,
      }),
    });

    if (!response.ok) {
      const errText = await response.text().catch(() => response.statusText);
      throw new Error(`HitPay refund API refused (${response.status}): ${errText}`);
    }

    const payload = (await response.json().catch(() => ({}))) as Record<string, any>;
    const providerRef = payload.id ? String(payload.id) : "";

    return {
      providerRef,
      amount,
    };
  }
}
