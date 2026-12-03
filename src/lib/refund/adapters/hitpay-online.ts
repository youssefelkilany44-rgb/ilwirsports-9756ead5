import { hitpayApiBase, resolveHitpayCredentials, type HitpayMode } from "@/lib/hitpay-mode";
import { formatHitpayPaymentAmount } from "@/lib/store-currencies";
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
    // Phase D v3 D-053: on Cloudflare Workers, calling a detached
    // `globalThis.fetch` as `this.fetch(...)` throws "Illegal invocation"
    // (wrong `this`), so the refund never reached HitPay. Always call fetch
    // through a wrapper so the receiver is never the adapter instance.
    const f = options?.fetchFn ?? globalThis.fetch;
    this.fetch = ((input: RequestInfo | URL, init?: RequestInit) => f.call(globalThis, input, init)) as typeof fetch;
  }

  async refund(
    paymentRow: PaymentRow,
    amount: number,
    idempotencyKey: string,
  ): Promise<RefundAdapterResult> {
    if (!this.apiKey) {
      throw new Error(
        `Cannot refund via hitpay-online: no ${this.mode} HitPay API key is configured. Refunds fail closed rather than using the other environment's credentials.`,
      );
    }

    // Spec 017 FR-017-01: POST /v1/refund needs the PAYMENT (charge) id —
    // docs.hitpayapp.com/apis/refund/refund "Payment ID for the successful
    // payment request". The live `payments.provider_ref` holds the PAYMENT
    // REQUEST id, so sending it straight through is refused by HitPay. Prefer
    // an explicit charge id when a row carries one; otherwise resolve it from
    // the payment request (GET /v1/payment-requests/{id} → payments[]).
    const explicitChargeId = paymentRow.hitpay_payment_id || paymentRow.payment_ref;
    const requestId = paymentRow.provider_ref;
    if (!explicitChargeId && !requestId) {
      throw new Error(
        "Cannot refund via hitpay-online: paymentRow is missing hitpay_payment_id, payment_ref or provider_ref",
      );
    }
    const paymentId = explicitChargeId || (await this.resolveChargeId(String(requestId)));

    const amountDecimal = formatHitpayPaymentAmount(amount, (paymentRow as { currency?: string | null }).currency || "MYR");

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

  /**
   * Payment request id → the id of its successful payment (charge). Fails
   * closed: no succeeded payment, or more than one, refuses the refund rather
   * than guessing which charge to reverse.
   */
  async resolveChargeId(paymentRequestId: string): Promise<string> {
    const base = this.baseUrl.replace(/\/v1\/refund$/, "");
    const res = await this.fetch(`${base}/v1/payment-requests/${encodeURIComponent(paymentRequestId)}`, {
      method: "GET",
      headers: { "X-BUSINESS-API-KEY": this.apiKey as string, "X-Requested-With": "XMLHttpRequest" },
    });
    if (!res.ok) {
      const t = await res.text().catch(() => res.statusText);
      throw new Error(`HITPAY_PAYMENT_LOOKUP_FAILED (${res.status}): ${t}`);
    }
    const body = (await res.json().catch(() => ({}))) as { payments?: Array<{ id?: string; status?: string }> };
    const ok = (body.payments ?? []).filter((p) => p?.id && String(p.status).toLowerCase() === "succeeded");
    if (ok.length !== 1) {
      throw new Error(
        `HITPAY_PAYMENT_LOOKUP_AMBIGUOUS: expected exactly one succeeded payment on request ${paymentRequestId}, found ${ok.length}.`,
      );
    }
    return String(ok[0].id);
  }
}
