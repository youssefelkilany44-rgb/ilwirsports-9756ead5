import { hitpayApiBase, resolveHitpayCredentials, type HitpayMode } from "@/lib/hitpay-mode";
import type { PaymentRow, RefundAdapterResult, RefundRailAdapter } from "../rail";

export interface HitpayOnlineAdapterOptions {
  /**
   * The environment this refund belongs to. REQUIRED in practice: it is
   * resolved from the ORDER (orders.payment_mode), never from ambient config,
   * so a live payment id can never be posted to the sandbox host and a sandbox
   * payment id can never be posted with live credentials.
   */
  mode?: HitpayMode;
  apiKey?: string;
  baseUrl?: string;
  fetchFn?: typeof fetch;
}

/**
 * HitPay Online Refund Adapter (FR-045, FR-049)
 *
 * Mode-bound: the host AND the credential come from the same resolved mode.
 * The previous version pinned the host to sandbox forever, which meant the
 * first live refund would either be impossible or — worse, once someone
 * "fixed" the key — send a production payment id to the sandbox API.
 * Performs NO database writes and NO notifications.
 */
export class HitpayOnlineRefundAdapter implements RefundRailAdapter {
  readonly railId = "hitpay-online" as const;
  readonly mode: HitpayMode;
  private apiKey: string | undefined;
  private baseUrl: string;
  private fetch: typeof fetch;

  constructor(options?: HitpayOnlineAdapterOptions) {
    this.mode = options?.mode ?? "sandbox";
    // Credential and host are chosen together from this adapter's mode.
    this.apiKey = options?.apiKey ?? (resolveHitpayCredentials(this.mode).apiKey || undefined);
    this.baseUrl = options?.baseUrl ?? `${hitpayApiBase(this.mode)}/v1/refund`;
    this.fetch = options?.fetchFn ?? globalThis.fetch;
  }

  async refund(
    paymentRow: PaymentRow,
    amount: number,
    idempotencyKey: string,
  ): Promise<RefundAdapterResult> {
    // The live `payments` table stores the provider payment id in
    // `provider_ref`; older/test rows use hitpay_payment_id / payment_ref.
    const paymentId =
      paymentRow.hitpay_payment_id || paymentRow.payment_ref || paymentRow.provider_ref;
    if (!paymentId) {
      throw new Error(
        "Cannot refund via hitpay-online: paymentRow is missing hitpay_payment_id, payment_ref or provider_ref",
      );
    }

    if (!this.apiKey) {
      throw new Error(
        `Cannot refund via hitpay-online: no ${this.mode} HitPay API key is configured. Refunds fail closed rather than using the other environment's credentials.`,
      );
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
