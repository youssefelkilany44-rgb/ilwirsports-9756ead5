/**
 * Store DuitNow receipt analysis.
 *
 * This is the store-order counterpart to the session receipt analyser. It reads
 * the receipt already uploaded by submitDuitNowProof, extracts the amount and
 * reference, compares them to the real order, and stores a confidence verdict.
 * It never approves a payment: admin review remains the authority.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { supabaseAdmin } from "@/integrations/supabase/client.server";

type Confidence = "high_confidence" | "needs_review" | "mismatch";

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

export const analyzeDuitNowReceipt = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => z.object({ payment_id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const { userId } = context as { userId: string };

    const { data: payment, error: paymentError } = await supabaseAdmin
      .from("payments")
      .select("id, order_id, user_id, provider, provider_ref, amount_cents, currency, orders:order_id(total_cents, currency)")
      .eq("id", data.payment_id)
      .maybeSingle();
    if (paymentError || !payment) throw new Error("Payment not found");
    if (payment.user_id !== userId) throw new Error("Payment not found");
    if (payment.provider !== "duitnow" || !payment.provider_ref) {
      throw new Error("This payment has no DuitNow receipt to scan");
    }

    const order = (payment as any).orders ?? {};
    const expectedAmount = Number(order.total_cents ?? payment.amount_cents ?? 0);
    const expectedCurrency = String(order.currency ?? payment.currency ?? "MYR");

    const { data: signed, error: signedError } = await supabaseAdmin.storage
      .from("manual-payments")
      .createSignedUrl(payment.provider_ref, 300);
    if (signedError || !signed?.signedUrl) throw new Error("Receipt image unavailable");

    const apiKey = process.env.LOVABLE_API_KEY;
    if (!apiKey) {
      await supabaseAdmin
        .from("payments")
        .update({
          receipt_confidence: "needs_review",
          receipt_analyzed_at: new Date().toISOString(),
          receipt_status: "analyzed",
        } as any)
        .eq("id", payment.id);
      return { ok: true as const, confidence: "needs_review" as Confidence, reason: "ocr_not_configured" };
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

    const res = await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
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
      signal: AbortSignal.timeout(20_000),
    });
    if (!res.ok) throw new Error(`Receipt OCR failed with status ${res.status}`);
    const json = await res.json();
    const call = json?.choices?.[0]?.message?.tool_calls?.[0];
    let parsed: any = {};
    try {
      parsed = JSON.parse(call?.function?.arguments ?? "{}");
    } catch {
      parsed = {};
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
    if (updateError) throw new Error("Receipt analysis could not be saved");

    await supabaseAdmin.from("payment_audit_logs").insert({
      payment_id: payment.id,
      actor_id: userId,
      action: "receipt_ocr_analyzed",
      new_status: confidence,
      reason: "duitnow receipt analyzed",
    } as any);

    return { ok: true as const, confidence, ocr };
  });
