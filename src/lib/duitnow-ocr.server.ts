/**
 * Server-only request authentication, buyer access and DuitNow receipt OCR.
 * Browser code must call the server-function entrypoints instead.
 */
import { getRequest } from "@tanstack/react-start/server";
import { createClient } from "@supabase/supabase-js";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import type { Database } from "@/integrations/supabase/types";
type Confidence = "high_confidence" | "needs_review" | "mismatch";
type ReceiptStatus = "pending" | "analyzed" | "ocr_failed";

export interface DuitNowReceiptOcrFields {
  amount_cents: number | null;
  currency: string | null;
  receiver_name: string | null;
  receiver_account: string | null;
  txn_id: string | null;
  paid_at: string | null;
  bank_or_app: string | null;
  notes: string | null;
  expected_amount_cents: number;
  expected_currency: string;
}

function classify(input: {
  parsedAmount: number | null;
  expectedAmount: number;
  receiver: string | null;
  txnId: string | null;
  modelConfidence: number | null;
}): Confidence {
  if (input.parsedAmount == null || !input.receiver) return "needs_review";
  if (Math.abs(input.parsedAmount - input.expectedAmount) > 50) return "mismatch";
  if (!input.txnId) return "needs_review";
  return (input.modelConfidence ?? 0) >= 0.75 ? "high_confidence" : "needs_review";
}

export async function resolveOptionalRequestUserId(): Promise<string | null> {
  try {
    const req = getRequest();
    const authHeader = req?.headers?.get("authorization") ?? "";
    if (!authHeader.startsWith("Bearer ")) return null;
    const token = authHeader.slice(7).trim();
    if (!token) return null;
    const url = process.env.SUPABASE_URL;
    const pubKey = process.env.SUPABASE_PUBLISHABLE_KEY;
    if (!url || !pubKey) return null;
    const sb = createClient<Database>(url, pubKey, {
      global: { headers: { Authorization: `Bearer ${token}` } },
      auth: { storage: undefined, persistSession: false, autoRefreshToken: false },
    });
    const { data, error } = await sb.auth.getClaims(token);
    if (error || !data?.claims?.sub) return null;
    return String(data.claims.sub);
  } catch (err) {
    console.warn("[duitnow-ocr] optional auth resolution failed", (err as Error).message);
    return null;
  }
}

export async function assertOrderBuyerAccess(input: {
  orderId: string;
  callerUserId: string | null;
  guestToken?: string | null;
}): Promise<{
  id: string;
  user_id: string | null;
  total_cents: number;
  currency: string;
  status: string;
  guest_token?: string | null;
  guest_expires_at?: string | null;
}> {
  const { data: order, error } = await (supabaseAdmin as any)
    .from("orders")
    .select("id, user_id, total_cents, currency, status, guest_token, guest_expires_at")
    .eq("id", input.orderId)
    .maybeSingle();

  if (error || !order) {
    throw new Error("[order_not_found] Order could not be found — check your order link and try again");
  }

  const isOwner = Boolean(input.callerUserId && order.user_id && order.user_id === input.callerUserId);
  const trimmedGuest = (input.guestToken ?? "").trim();
  const isGuestMatch = Boolean(
    !order.user_id &&
      trimmedGuest &&
      order.guest_token &&
      String(order.guest_token) === trimmedGuest &&
      order.guest_expires_at && new Date(String(order.guest_expires_at)).getTime() > Date.now(),
  );

  if (!isOwner && !isGuestMatch) {
    throw new Error("[forbidden] You do not have permission to submit payment proof for this order — sign in or use your receipt link");
  }

  return {
    id: String(order.id),
    user_id: order.user_id ? String(order.user_id) : null,
    total_cents: Number(order.total_cents ?? 0),
    currency: String(order.currency ?? "MYR"),
    status: String(order.status ?? "pending"),
    guest_token: order.guest_token ? String(order.guest_token) : null,
    guest_expires_at: order.guest_expires_at ? String(order.guest_expires_at) : null,
  };
}

/**
 * Runs bounded 8s AI vision OCR on a `payments` row in the private `manual-payments` bucket.
 * Never approves or sets `paid`; if OCR times out or fails, sets `receipt_status = 'ocr_failed'`
 * so the payment stays reviewable in the manual review queue.
 */
export async function runDuitNowReceiptOcr(
  paymentId: string,
  actorId: string | null,
): Promise<{
  ok: boolean;
  receipt_status: ReceiptStatus;
  confidence: Confidence;
  ocr?: DuitNowReceiptOcrFields;
  reason?: string;
}> {
  const { data: payment, error: paymentError } = await supabaseAdmin
    .from("payments")
    .select("id, order_id, user_id, provider, provider_ref, amount_cents, currency, orders:order_id(total_cents, currency)")
    .eq("id", paymentId)
    .maybeSingle();

  if (paymentError || !payment) {
    throw new Error("[payment_not_found] Payment not found — refresh and retry");
  }
  if (payment.provider !== "duitnow" || !payment.provider_ref) {
    throw new Error("[invalid_receipt] This payment has no DuitNow receipt to scan — upload a receipt first");
  }

  const order = (payment as any).orders ?? {};
  const expectedAmount = Number(order.total_cents ?? payment.amount_cents ?? 0);
  const expectedCurrency = String(order.currency ?? payment.currency ?? "MYR");

  const markOcrFailed = async (reason: string) => {
    const { error: failUpdateErr } = await supabaseAdmin
      .from("payments")
      .update({
        receipt_confidence: "needs_review",
        receipt_analyzed_at: new Date().toISOString(),
        receipt_status: "ocr_failed",
      } as any)
      .eq("id", payment.id);
    if (failUpdateErr) {
      console.warn("[duitnow-ocr] could not persist ocr_failed state", failUpdateErr.message);
    }
    const { error: auditErr } = await supabaseAdmin.from("payment_audit_logs").insert({
      payment_id: payment.id,
      actor_id: actorId,
      action: "receipt_ocr_failed",
      new_status: "ocr_failed",
      reason: reason.slice(0, 240),
    } as any);
    if (auditErr) {
      console.warn("[duitnow-ocr] could not write ocr_failed audit", auditErr.message);
    }
    return {
      ok: false,
      receipt_status: "ocr_failed" as const,
      confidence: "needs_review" as const,
      reason,
    };
  };

  const { data: signed, error: signedError } = await supabaseAdmin.storage
    .from("manual-payments")
    .createSignedUrl(payment.provider_ref, 300);
  if (signedError || !signed?.signedUrl) {
    return markOcrFailed("receipt_image_unavailable");
  }

  const apiKey = process.env.LOVABLE_API_KEY;
  if (!apiKey) {
    const { error: noKeyErr } = await supabaseAdmin
      .from("payments")
      .update({
        receipt_confidence: "needs_review",
        receipt_analyzed_at: new Date().toISOString(),
        receipt_status: "ocr_failed",
      } as any)
      .eq("id", payment.id);
    if (noKeyErr) {
      console.warn("[duitnow-ocr] could not record unconfigured OCR state", noKeyErr.message);
    }
    return {
      ok: false,
      receipt_status: "ocr_failed",
      confidence: "needs_review",
      reason: "ocr_not_configured",
    };
  }

  const tool = {
    type: "function",
    function: {
      name: "report_receipt",
      description: "Report structured DuitNow receipt details.",
      parameters: {
        type: "object",
        properties: {
          amount_cents: { type: ["integer", "null"] },
          currency: { type: ["string", "null"] },
          receiver_name: { type: ["string", "null"] },
          receiver_account: { type: ["string", "null"] },
          txn_id: { type: ["string", "null"] },
          paid_at: { type: ["string", "null"] },
          bank_or_app: { type: ["string", "null"] },
          confidence: { type: "number" },
          notes: { type: "string" },
        },
        required: ["amount_cents", "receiver_name", "txn_id", "confidence"],
        additionalProperties: false,
      },
    },
  };

  let res: Response;
  try {
    res = await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: "google/gemini-3-flash-preview",
        max_tokens: 600,
        messages: [
          {
            role: "system",
            content: `You read a Malaysian DuitNow payment receipt. The expected amount is ${expectedCurrency} ${(expectedAmount / 100).toFixed(2)}. Report the exact amount, receiver, reference and confidence. If a field is unreadable, return null. Never invent a value.`,
          },
          {
            role: "user",
            content: [
              { type: "text", text: "Extract this receipt and report it." },
              { type: "image_url", image_url: { url: signed.signedUrl } },
            ],
          },
        ],
        tools: [tool],
        tool_choice: { type: "function", function: { name: "report_receipt" } },
      }),
      signal: AbortSignal.timeout(8_000),
    });
  } catch (fetchErr) {
    console.warn("[duitnow-ocr] OCR request timed out or failed", (fetchErr as Error).message);
    return markOcrFailed(`ocr_gateway_timeout:${(fetchErr as Error).message}`);
  }

  if (!res.ok) {
    return markOcrFailed(`ocr_http_${res.status}`);
  }

  let parsed: Record<string, any> = {};
  try {
    const json = await res.json();
    const call = json?.choices?.[0]?.message?.tool_calls?.[0];
    parsed = JSON.parse(call?.function?.arguments ?? "{}");
  } catch (parseErr) {
    console.warn("[duitnow-ocr] malformed OCR JSON response", (parseErr as Error).message);
    return markOcrFailed("ocr_malformed_json");
  }

  const parsedAmount = typeof parsed.amount_cents === "number" ? parsed.amount_cents : null;
  const confidence = classify({
    parsedAmount,
    expectedAmount,
    receiver: parsed.receiver_name ?? null,
    txnId: parsed.txn_id ?? null,
    modelConfidence: typeof parsed.confidence === "number" ? parsed.confidence : null,
  });

  const ocr = {
    amount_cents: parsedAmount,
    currency: parsed.currency ?? null,
    receiver_name: parsed.receiver_name ?? null,
    receiver_account: parsed.receiver_account ?? null,
    txn_id: parsed.txn_id ?? null,
    paid_at: parsed.paid_at ?? null,
    bank_or_app: parsed.bank_or_app ?? null,
    notes: parsed.notes ?? null,
    expected_amount_cents: expectedAmount,
    expected_currency: expectedCurrency,
  };

  const { error: updateError } = await supabaseAdmin
    .from("payments")
    .update({
      receipt_ocr: ocr,
      receipt_confidence: confidence,
      receipt_analyzed_at: new Date().toISOString(),
      receipt_status: "analyzed",
    } as any)
    .eq("id", payment.id);
  if (updateError) {
    console.warn("[duitnow-ocr] could not save OCR analysis", updateError.message);
    return markOcrFailed("ocr_persist_failed");
  }

  const { error: auditErr } = await supabaseAdmin.from("payment_audit_logs").insert({
    payment_id: payment.id,
    actor_id: actorId,
    action: "receipt_ocr_analyzed",
    new_status: confidence,
    reason: "duitnow receipt analyzed",
  } as any);
  if (auditErr) {
    console.warn("[duitnow-ocr] OCR audit insert failed", auditErr.message);
  }

  return { ok: true, receipt_status: "analyzed", confidence, ocr };
}
