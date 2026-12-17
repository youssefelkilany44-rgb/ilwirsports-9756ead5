import { createServerFn } from "@tanstack/react-start";
import { SPLIT_HALVES_RELEASE_ENABLED } from "@/lib/sessions/split-halves";
import { resolveSessionPaymentExpectedCents } from "@/lib/sessions/split-halves-payment.server";
import { z } from "zod";
import { receiptAiAnalysisEnabled } from "@/lib/ai-flag.server";
import {
  DEFAULT_REJECTION_REASON,
  rejectionCustomerSentence,
} from "@/lib/store/payment-rejection-reasons";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { fetchProfilesByIds, sortByProfileCompleteness } from "@/lib/profile-cache.server";
import { postPaymentNotice } from "@/lib/payments-notice.server";
import { hasAdminAuthority } from "@/lib/require-admin.server";
import { createBellNotification } from "@/lib/bell-notification.server";
import {
  decidePaymentAtomic,
  isMissingRpc,
  recordLegacyLedgerRow,
  refundPaymentAtomic,
} from "@/lib/payment-rpc";

/**
 * Re-check the caller is an admin against `user_roles` before any service-role
 * read. Mirrors `assertAdmin` in the admin-* modules: the role is verified
 * server-side rather than trusted from the client session.
 */
async function assertVerificationAdmin(userId: string): Promise<void> {
  const { data, error } = await supabaseAdmin
    .from("user_roles")
    .select("role")
    .eq("user_id", userId);
  if (error) throw new Error(error.message);
  if (!hasAdminAuthority((data ?? []).map((r: any) => r.role))) {
    throw new Error("Admin access required");
  }
}

/**
 * Phase C (20261019130000) — payer writes go through narrow SECURITY DEFINER
 * RPCs on the caller's own client: resubmit_my_payment_receipt (first
 * submission, re-upload after "Re-upload required"/"Rejected", switch to pay at
 * venue) and request_my_refund. The payment guard trusts them only for those
 * exact transitions. Until the migration is applied the RPC is missing and the
 * caller falls back to the previous direct write, unchanged.
 */
const PAYER_RPC_MESSAGES: Record<string, string> = {
  PAYMENT_SETTLED: "This payment is already settled. Message the host if something looks wrong.",
  RECEIPT_REQUIRED: "Attach your receipt screenshot first.",
  INVALID_RECEIPT: "That receipt couldn't be read. Upload a PNG or JPG screenshot.",
  SESSION_NOT_FOUND: "This session no longer exists.",
  NOT_YOUR_PAYMENT: "Not your payment",
  REFUND_NOT_ALLOWED: "Only approved payments can request a refund",
  INVALID_REASON: "Give a short reason (at least 3 characters).",
  UNAUTHORIZED: "Please sign in again.",
};

function isMissingPayerRpc(error: { code?: string | null; message?: string | null } | null): boolean {
  if (!error) return false;
  return (
    ["PGRST202", "42883"].includes(error.code ?? "") ||
    /could not find the function|function public\.(resubmit_my_payment_receipt|request_my_refund)/i.test(error.message ?? "")
  );
}

function payerRpcError(error: { message?: string | null }): Error {
  const text = error.message ?? "";
  const code = Object.keys(PAYER_RPC_MESSAGES).find((c) => text.includes(c));
  return new Error(code ? PAYER_RPC_MESSAGES[code] : "Couldn't save your payment. Please try again.");
}

/** Keep a durable, non-financial audit event when a player changes methods.
 * The prior receipt is never silently represented as a new approved payment. */
async function auditPayerMethodChange(
  supabase: any,
  sessionId: string,
  paymentId: string | undefined,
  before: { method?: string | null; receipt_path?: string | null } | null,
  nextMethod: "venue" | "upload",
) {
  if (!paymentId || !before?.method || before.method === nextMethod) return;
  try {
    const { error } = await supabase.rpc("log_verification_event", {
      _session_id: sessionId,
      _payment_id: paymentId,
      _kind: "payer_method_changed",
      _severity: "info",
      _message: "Player changed the pending payment method.",
      // The previous proof path stays in the restricted audit for a host to
      // reconcile; never send a signed receipt URL or personal identifiers.
      _metadata: { from: before.method, to: nextMethod, previous_receipt_path: before.receipt_path ?? null },
    });
    if (error) console.warn("[payment-choice] audit could not be recorded", error.code ?? "unknown");
  } catch {
    console.warn("[payment-choice] audit unavailable");
  }
}

/** Returns the current user's payment row for a session (or null). */
export const getMyPayment = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { session_id: string }) =>
    z.object({ session_id: z.string().uuid() }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as any;
    const { data: row } = await supabase
      .from("participant_payments")
      .select("*")
      .eq("session_id", data.session_id)
      .eq("user_id", userId)
      .maybeSingle();
    return row ?? null;
  });

/** Host-only: insert a fake pending payment for demo / QA.
 * Optional `method` ("venue" | "upload") and `participant_id` to attribute
 * the demo row to a specific joined participant instead of the host. */
export const createSamplePayment = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    (d: { session_id: string; method?: "venue" | "upload"; participant_id?: string }) =>
      z
        .object({
          session_id: z.string().uuid(),
          method: z.enum(["venue", "upload"]).optional(),
          participant_id: z.string().uuid().optional(),
        })
        .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as any;
    const { data: sess, error: sessErr } = await (supabaseAdmin as any)
      .from("sessions")
      .select("host_id, fee_cents")
      .eq("id", data.session_id)
      .maybeSingle();
    if (sessErr) throw new Error(sessErr.message);
    if (!sess) throw new Error("Session not found");
    if (sess.host_id !== userId) throw new Error("Not the host");
    const method = data.method ?? "venue";
    const targetUser = data.participant_id ?? userId;
    // A demo row may only be attributed to someone actually on this session.
    // participant_id accepted any user id in the app, so a host could create a
    // payment row in another person's name for a session they never joined.
    if (targetUser !== userId) {
      const { data: onSession, error: onSessionErr } = await (supabaseAdmin as any)
        .from("session_participants")
        .select("user_id")
        .eq("session_id", data.session_id)
        .eq("user_id", targetUser)
        .in("status", ["joined", "attended"])
        .maybeSingle();
      if (onSessionErr) throw new Error(onSessionErr.message);
      if (!onSession) throw new Error("participant_not_in_session");
    }
    const isUpload = method === "upload";
    const { data: row, error } = await supabaseAdmin
      .from("participant_payments")
      .insert({
        session_id: data.session_id,
        user_id: targetUser,
        method,
        status: "pending",
        amount_cents: sess.fee_cents ?? 0,
        receipt_url: isUpload ? "https://placehold.co/600x800/png?text=Demo+Receipt" : null,
        receipt_path: isUpload ? `demo/${data.session_id}/${targetUser}.png` : null,
        notes: `Demo ${isUpload ? "receipt" : "pay-at-venue"} — created from Payments Console`,
      })
      .select("*")
      .single();
    if (error) throw new Error(error.message);
    return row;
  });

/** Host-only: remove all demo payment rows (notes starting with "Demo"). */
export const clearDemoPayments = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { session_id: string }) =>
    z.object({ session_id: z.string().uuid() }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as any;
    const { data: sess, error: sessErr } = await (supabaseAdmin as any)
      .from("sessions")
      .select("host_id")
      .eq("id", data.session_id)
      .maybeSingle();
    if (sessErr) throw new Error(sessErr.message);
    if (!sess) throw new Error("Session not found");
    if (sess.host_id !== userId) throw new Error("Not the host");
    const { data: removed, error } = await supabaseAdmin
      .from("participant_payments")
      .delete()
      .eq("session_id", data.session_id)
      .ilike("notes", "Demo%")
      .select("id");
    if (error) throw new Error(error.message);
    return { removed: removed?.length ?? 0 };
  });

/** Host-only: list joined participants for the demo participant selector. */
export const listJoinedParticipants = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { session_id: string }) =>
    z.object({ session_id: z.string().uuid() }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as any;
    const { data: sess, error: sessErr } = await (supabaseAdmin as any)
      .from("sessions")
      .select("host_id")
      .eq("id", data.session_id)
      .maybeSingle();
    if (sessErr) throw new Error(sessErr.message);
    if (!sess) throw new Error("Session not found");
    if (sess.host_id !== userId) throw new Error("Not the host");
    const { data: rows, error } = await supabase
      .from("session_participants")
      .select("user_id")
      .eq("session_id", data.session_id)
      .in("status", ["joined", "attended"]);
    if (error) throw new Error(error.message);
    const userIds = (rows ?? []).map((r: any) => r.user_id).filter(Boolean);
    if (userIds.length === 0) return [];
    // PATCH-22: the console has to answer "what does this player owe" for players
    // who have submitted nothing, and those rows carry no payment record at all.
    // Read the pay-as-you-play booking snapshot here so the awaiting-payment row
    // can show the package and the amount the player was quoted.
    const [bookingsRes, cfgRes] = await Promise.all([
      (supabaseAdmin as any)
        .from("session_split_halves_bookings")
        .select("user_id, halves_selected, amount_cents_snapshot")
        .eq("session_id", data.session_id),
      (supabaseAdmin as any)
        .from("session_split_halves")
        .select("halves_count")
        .eq("session_id", data.session_id)
        .maybeSingle(),
    ]);
    const halvesCount = Number((cfgRes as any)?.data?.halves_count ?? 0);
    const bookingByUser = new Map<string, { halves: number; cents: number }>();
    for (const b of (((bookingsRes as any)?.data ?? []) as any[])) {
      bookingByUser.set(String(b.user_id), {
        halves: Number(b.halves_selected ?? 0),
        cents: Number(b.amount_cents_snapshot ?? 0),
      });
    }
    const byId = await fetchProfilesByIds(supabase, userIds);
    const merged = userIds.map((uid: string) => {
      const booking = bookingByUser.get(uid);
      return {
        user_id: uid,
        profiles: byId.get(uid) ?? null,
        halves_selected: booking?.halves ?? null,
        amount_cents_snapshot: booking?.cents ?? null,
        halves_count: halvesCount || null,
      };
    });
    return sortByProfileCompleteness(merged);
  });

/** Mark Pay-at-Venue. Creates pending row, no receipt. */
export const choosePayAtVenue = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { session_id: string }) =>
    z.object({ session_id: z.string().uuid() }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as any;
    const { data: previous } = await supabase.from("participant_payments")
      .select("id, method, status, receipt_path")
      .eq("session_id", data.session_id).eq("user_id", userId).maybeSingle();
    const { data: claimed, error: rpcError } = await supabase.rpc("resubmit_my_payment_receipt", {
      _session_id: data.session_id,
      _method: "venue",
    });
    if (!rpcError) {
      await auditPayerMethodChange(supabase, data.session_id, (claimed as any)?.id, previous, "venue");
      return claimed;
    }
    if (!isMissingPayerRpc(rpcError)) throw payerRpcError(rpcError);
    // Legacy path until 20261019130000 is applied.
    const { data: row, error } = await supabase
      .from("participant_payments")
      .upsert(
        {
          session_id: data.session_id,
          user_id: userId,
          method: "venue",
          status: "pending",
          receipt_url: null,
          receipt_path: null,
        },
        { onConflict: "session_id,user_id" },
      )
      .select("*")
      .single();
    if (error) throw new Error(error.message);
    return row;
  });

/** Submit uploaded receipt. Receipt already in storage. */
export const submitReceipt = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    (d: {
      session_id: string;
      receipt_url: string;
      receipt_path: string;
      receipt_hash?: string;
      notes?: string;
    }) =>
      z
        .object({
          session_id: z.string().uuid(),
          // Only allow PNG/JPG/JPEG image URLs — reject PDFs and any other
          // non-image extension even if the client tries to bypass the picker.
          receipt_url: z
            .string()
            .url()
            .max(1000)
            .refine(
              (u) => /\.(png|jpe?g|heic|heif)(\?|#|$)/i.test(u),
              "receipt_url must be a PNG, JPG, or HEIC image",
            ),
          receipt_path: z
            .string()
            .min(3)
            .max(500)
            .refine(
              (p) => /\.(png|jpe?g|heic|heif)$/i.test(p),
              "receipt_path must be a PNG, JPG, or HEIC image",
            ),
          // SHA-256 hex digest (64 chars) of the uploaded image bytes.
          receipt_hash: z
            .string()
            .regex(/^[a-f0-9]{64}$/i, "invalid hash")
            .optional(),
          notes: z.string().max(500).optional(),
        })
        .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as any;

    // Read per-session verification flag (Stage 2 controlled rollout).
    const { data: sess } = await supabase
      .from("sessions")
      .select("payment_verification_enabled")
      .eq("id", data.session_id)
      .single();
    const verifyOn = !!sess?.payment_verification_enabled;

    // Duplicate-hash detection — fire a monitoring event when matched.
    if (data.receipt_hash) {
      const { data: dupes } = await supabase
        .from("participant_payments")
        .select("id, user_id")
        .eq("session_id", data.session_id)
        .eq("receipt_hash", data.receipt_hash)
        .neq("user_id", userId)
        .limit(3);
      if (dupes && dupes.length > 0) {
        await supabase.rpc("log_verification_event", {
          _session_id: data.session_id,
          _payment_id: null,
          _kind: "duplicate_hash",
          _severity: "warn",
          _message: `Receipt hash matches ${dupes.length} other submission(s)`,
          _metadata: { hash: data.receipt_hash, matches: dupes.length },
        });
      }
    }

    // The RPC resets prior analysis itself and reads verification from the
    // session, so a re-upload after "Re-upload required" is accepted.
    const { data: previousPayment } = await supabase.from("participant_payments")
      .select("id, method, status, receipt_path")
      .eq("session_id", data.session_id).eq("user_id", userId).maybeSingle();
    let row: any;
    const { data: claimed, error: rpcError } = await supabase.rpc("resubmit_my_payment_receipt", {
      _session_id: data.session_id,
      _method: "upload",
      _receipt_url: data.receipt_url,
      _receipt_path: data.receipt_path,
      _receipt_hash: data.receipt_hash ?? null,
      _notes: data.notes ?? null,
    });
    if (!rpcError) {
      row = claimed;
    } else if (!isMissingPayerRpc(rpcError)) {
      throw payerRpcError(rpcError);
    } else {
      // Legacy path until 20261019130000 is applied.
      const { data: legacy, error } = await supabase
        .from("participant_payments")
        .upsert(
          {
            session_id: data.session_id,
            user_id: userId,
            method: "upload",
            status: "pending",
            receipt_url: data.receipt_url,
            receipt_path: data.receipt_path,
            receipt_hash: data.receipt_hash ?? null,
            notes: data.notes ?? null,
            // Reset prior analysis so the new screenshot gets re-scanned.
            receipt_ocr: null,
            receipt_flags: null,
            receipt_analyzed_at: null,
            receipt_ocr_status: verifyOn ? "queued" : "idle",
            receipt_ocr_error: null,
            manual_review_status: "none",
            manual_reviewed_at: null,
            manual_reviewed_by: null,
          },
          { onConflict: "session_id,user_id" },
        )
        .select("*")
        .single();
      if (error) throw new Error(error.message);
      row = legacy;
    }

    await auditPayerMethodChange(supabase, data.session_id, row?.id, previousPayment, "upload");

    // Auto-open the private payment thread with a structured AI notice
    // addressed to the host. Best-effort — never block submission on this.
    try {
      await postPaymentNotice(supabase, row.id, userId);
    } catch (e) {
      console.error("[submitReceipt] notice failed:", (e as Error).message);
    }

    // Notify host that a receipt arrived (push + email fallback). Mutually
    // exclusive per recipient — never both push and email.
    try {
      const { data: sessHost } = await supabase
        .from("sessions")
        .select("host_id, title")
        .eq("id", data.session_id)
        .single();
      if (sessHost?.host_id && sessHost.host_id !== userId) {
        const { notifyUsers } = await import("@/lib/notify.server");
        await notifyUsers({
          userIds: [sessHost.host_id as string],
          category: "general",
          title: "💸 New payment receipt",
          body: `A player uploaded a receipt for ${sessHost.title ?? "your session"}.`,
          url: `/sessions/${data.session_id}`,
          source: "payments.submitReceipt",
          event: "payment_received",
          dedupeKey: `payment_received:${row.id}`,
        });
      }
    } catch (e) {
      console.warn("[submitReceipt] host notify failed", (e as Error).message);
    }

    if (!verifyOn) return row;

    // Fire AI receipt analysis inline (best-effort, ~3-8s).
    try {
      await analyzeReceiptInternal(supabase, row.id);
      const { data: refreshed } = await supabase
        .from("participant_payments")
        .select("*")
        .eq("id", row.id)
        .single();
      return refreshed ?? row;
    } catch (e) {
      console.error("[submitReceipt] analyze failed:", (e as Error).message);
      return row;
    }
  });

// `postPaymentNotice` lives in `payments-notice.server.ts` and is imported
// at the top of this module so integration tests can import it without
// dragging the admin client through the Vite splitter.

/**
 * Internal: AI vision analysis of an uploaded receipt.
 * Extracts amount/receiver/txn-id and computes heuristic fraud flags.
 * Stores results in receipt_ocr, receipt_flags, receipt_analyzed_at.
 */
/** One OCR run's claim: the started_at token the database stored, or null on the legacy path. */
type OcrClaim = { claimedAt: string | null };

type OcrOutcome =
  | { status: "done"; ocr: unknown; flags: unknown; needsReview: boolean }
  | { status: "failed"; error: string };

/**
 * Claims a receipt for analysis. The payer may claim their own receipt (and the
 * host may claim any), through claim_my_receipt_ocr. Returns null when this
 * caller did not get the claim. Before 20261019140000 is applied, the previous
 * claim_receipt_ocr runs unchanged and the token is null.
 */
async function claimReceiptOcr(supabase: any, paymentId: string): Promise<OcrClaim | null> {
  const { data, error } = await supabase.rpc("claim_my_receipt_ocr", { _payment_id: paymentId });
  if (!error) return typeof data === "string" ? { claimedAt: data } : null;
  if (!isMissingRpc(error, "claim_my_receipt_ocr")) {
    console.error("[analyzeReceipt] claim error", error.message);
    return null;
  }
  const { data: claimed, error: legacyErr } = await supabase.rpc("claim_receipt_ocr", {
    _payment_id: paymentId,
  });
  if (legacyErr) {
    console.error("[analyzeReceipt] claim error", legacyErr.message);
    return null;
  }
  return claimed ? { claimedAt: null } : null;
}

/**
 * Writes the scan outcome. With a claim token it goes through
 * record_receipt_ocr_result, which ignores a stale token and reports it. Without
 * one (legacy path) it is the previous direct update, unchanged.
 */
async function writeOcrOutcome(
  supabase: any,
  paymentId: string,
  claim: OcrClaim,
  outcome: OcrOutcome,
): Promise<void> {
  if (claim.claimedAt) {
    const { data, error } = await supabase.rpc("record_receipt_ocr_result", {
      _payment_id: paymentId,
      _claimed_at: claim.claimedAt,
      _status: outcome.status,
      _ocr: outcome.status === "done" ? outcome.ocr : null,
      _flags: outcome.status === "done" ? outcome.flags : null,
      _error: outcome.status === "failed" ? outcome.error : null,
      _needs_review: outcome.status === "done" && outcome.needsReview,
    });
    if (!error) {
      if (data !== true) console.warn("[analyzeReceipt] stale OCR result ignored", paymentId);
      return;
    }
    if (!isMissingRpc(error, "record_receipt_ocr_result")) throw new Error(error.message);
    console.warn("[analyzeReceipt] record_receipt_ocr_result not applied yet; legacy direct write");
  }
  const patch =
    outcome.status === "done"
      ? {
          receipt_ocr: outcome.ocr,
          receipt_flags: outcome.flags,
          receipt_analyzed_at: new Date().toISOString(),
          receipt_ocr_status: "done",
          receipt_ocr_error: null,
          ...(outcome.needsReview ? { manual_review_status: "needs_review" } : {}),
        }
      : { receipt_ocr_status: "failed", receipt_ocr_error: outcome.error };
  const { error } = await supabase.from("participant_payments").update(patch).eq("id", paymentId);
  if (error) throw new Error(error.message);
}

async function analyzeReceiptInternal(supabase: any, paymentId: string) {
  const claim = await claimReceiptOcr(supabase, paymentId);
  if (!claim) return;

  // Look up session for monitoring metadata.
  const { data: payMeta } = await supabase
    .from("participant_payments")
    .select("session_id")
    .eq("id", paymentId)
    .single();
  const sessionId = payMeta?.session_id ?? null;

  await supabase.rpc("log_verification_event", {
    _session_id: sessionId,
    _payment_id: paymentId,
    _kind: "ocr_started",
    _severity: "info",
    _message: null,
    _metadata: {},
  });

  try {
    await runAnalysis(supabase, paymentId, claim);
  } catch (e) {
    const msg = (e as Error).message ?? "Unknown error";
    console.error("[analyzeReceipt] failed:", msg);
    try {
      await writeOcrOutcome(supabase, paymentId, claim, { status: "failed", error: msg.slice(0, 280) });
    } catch (writeErr) {
      console.error("[analyzeReceipt] could not record the failure:", (writeErr as Error).message);
    }
    await supabase.rpc("log_verification_event", {
      _session_id: sessionId,
      _payment_id: paymentId,
      _kind: "ocr_failed",
      _severity: "error",
      _message: msg.slice(0, 400),
      _metadata: {},
    });
  }
}

async function runAnalysis(supabase: any, paymentId: string, claim: OcrClaim) {
  const { data: pay } = await supabase
    .from("participant_payments")
    .select("id, session_id, user_id, receipt_path, receipt_url, sessions:session_id(fee_cents, currency)")
    .eq("id", paymentId)
    .single();
  if (!pay || !pay.receipt_path) {
    await writeOcrOutcome(supabase, paymentId, claim, {
      status: "failed",
      error: "No receipt image to scan",
    });
    return;
  }
  const sess = (pay as any).sessions ?? {};
  // Owner rule: never spend Lovable AI credits. This path fires by itself on
  // every receipt upload, so it needs an explicit opt-in rather than "the key
  // happens to be set". Off means the same outcome as a missing key: the host
  // reads the receipt by hand.
  if (!receiptAiAnalysisEnabled()) throw new Error("AI receipt analysis is disabled");
  const apiKey = process.env.LOVABLE_API_KEY;
  if (!apiKey) throw new Error("AI gateway not configured");

  // Sign a short-lived URL the model can fetch.
  const { data: signed } = await supabase.storage
    .from("manual-payments")
    .createSignedUrl(pay.receipt_path, 300);
  const imageUrl = signed?.signedUrl ?? pay.receipt_url;
  if (!imageUrl) throw new Error("Receipt image unavailable");

  // A102 opt-in: compare OCR against the joined player's immutable tier fee,
  // never against the full-match default for a 1H/2H booking.
  const expectedFeeCents = await resolveSessionPaymentExpectedCents(supabase, {
    sessionId: pay.session_id,
    userId: (pay as any).user_id,
    legacyFeeCents: sess.fee_cents ?? null,
    splitModeEnabled: SPLIT_HALVES_RELEASE_ENABLED,
  });
  const expectedAmount = expectedFeeCents != null ? (expectedFeeCents / 100).toFixed(2) : "(unknown)";
  const expectedCurrency = sess.currency ?? "MYR";

  const tools = [
    {
      type: "function",
      function: {
        name: "report_receipt",
        description: "Report structured payment-receipt details and forensic flags.",
        parameters: {
          type: "object",
          properties: {
            amount_cents: {
              type: ["integer", "null"],
              description: "Total amount paid, in minor units (cents). Null if unreadable.",
            },
            currency: {
              type: ["string", "null"],
              description: "ISO 4217 currency code (e.g. MYR, SGD, USD).",
            },
            receiver_name: {
              type: ["string", "null"],
              description: "Recipient / payee name shown on the receipt.",
            },
            receiver_account: {
              type: ["string", "null"],
              description: "Recipient account, phone, DuitNow ID or reference shown.",
            },
            txn_id: {
              type: ["string", "null"],
              description: "Transaction / reference / receipt number.",
            },
            paid_at: {
              type: ["string", "null"],
              description: "ISO 8601 datetime of payment if shown.",
            },
            bank_or_app: {
              type: ["string", "null"],
              description:
                "Bank, e-wallet or app the screenshot is from (Maybank, CIMB, TnG, DuitNow, etc).",
            },
            looks_ai_generated: {
              type: "boolean",
              description:
                "True if the image shows hallmarks of AI-generated content (warped fonts, inconsistent kerning, melted UI chrome, impossible alignment).",
            },
            tamper_suspected: {
              type: "boolean",
              description:
                "True if there are visible signs of editing: mismatched fonts, pixel artifacts around text, inconsistent backgrounds, copy-paste seams.",
            },
            confidence: {
              type: "number",
              description:
                "Overall confidence (0-1) that the extracted amount AND receiver are correct and the screenshot is a real payment confirmation. Lower than 0.5 means the host should review manually.",
            },
            forensic_notes: {
              type: "string",
              description: "One short sentence (max 140 chars) explaining the forensic verdict.",
            },
          },
          required: [
            "amount_cents",
            "currency",
            "receiver_name",
            "txn_id",
            "looks_ai_generated",
            "tamper_suspected",
            "confidence",
            "forensic_notes",
          ],
          additionalProperties: false,
        },
      },
    },
  ];

  const systemPrompt = `You are a forensic payment-receipt analyst for a Malaysian sports platform.
You receive a screenshot a player uploaded as proof of payment for a session.
The expected amount is ${expectedCurrency} ${expectedAmount}.
Always call the report_receipt tool. If something is unreadable, return null for that field.
Be conservative on tamper_suspected and looks_ai_generated — only flag true with clear visual evidence.`;

  const res = await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: "google/gemini-3-flash-preview",
      // Cost guard: short JSON payment-flow analysis. Every AI call in the app shipped
      // unbounded, so a runaway generation billed for tokens
      // nobody reads.
      max_tokens: 800,
      messages: [
        { role: "system", content: systemPrompt },
        {
          role: "user",
          content: [
            {
              type: "text",
              text: "Extract the receipt details and report any forensic concerns.",
            },
            { type: "image_url", image_url: { url: imageUrl } },
          ],
        },
      ],
      tools,
      tool_choice: { type: "function", function: { name: "report_receipt" } },
    }),
    signal: AbortSignal.timeout(20_000),
  });
  if (!res.ok) {
    throw new Error(`AI gateway error ${res.status}`);
  }
  const j = await res.json();
  const call = j?.choices?.[0]?.message?.tool_calls?.[0];
  if (!call) throw new Error("AI returned no structured result");
  let parsed: any = {};
  try {
    parsed = JSON.parse(call.function?.arguments ?? "{}");
  } catch {
    throw new Error("AI returned malformed JSON");
  }

  // Compute flags vs the session's expected amount/currency.
  const reasons: string[] = [];
  let amount_mismatch = false;
  if (
    expectedFeeCents != null &&
    typeof parsed.amount_cents === "number" &&
    Math.abs(parsed.amount_cents - expectedFeeCents) > 50 // >50 cents tolerance
  ) {
    amount_mismatch = true;
    reasons.push(
      `Amount ${parsed.amount_cents / 100} ≠ expected ${(expectedFeeCents! / 100).toFixed(2)}`,
    );
  }
  if (parsed.looks_ai_generated) reasons.push("Possible AI-generated image");
  if (parsed.tamper_suspected) reasons.push("Possible tampering");

  // Confidence threshold: anything under 0.5, OR any critical OCR field
  // (amount, receiver, txn id) coming back null means the model could not
  // reliably read the screenshot — route to manual review with a clear note.
  const rawConfidence = typeof parsed.confidence === "number" ? parsed.confidence : null;
  const missing_fields: string[] = [];
  if (parsed.amount_cents == null) missing_fields.push("amount");
  if (!parsed.receiver_name) missing_fields.push("receiver");
  if (!parsed.txn_id) missing_fields.push("txn_id");
  const missingCritical = missing_fields.length > 0;
  const low_confidence = (rawConfidence != null && rawConfidence < 0.5) || missingCritical;
  if (low_confidence) {
    reasons.push(
      missingCritical
        ? "Key fields (amount / receiver / txn ID) unreadable"
        : `Low OCR confidence (${(rawConfidence ?? 0).toFixed(2)})`,
    );
  }

  const flags = {
    amount_mismatch,
    looks_ai_generated: !!parsed.looks_ai_generated,
    tamper_suspected: !!parsed.tamper_suspected,
    low_confidence,
    confidence: rawConfidence,
    missing_fields,
    suspicious:
      amount_mismatch || parsed.looks_ai_generated || parsed.tamper_suspected || low_confidence,
    reasons,
    notes: parsed.forensic_notes ?? null,
  };

  const ocr = {
    amount_cents: parsed.amount_cents ?? null,
    currency: parsed.currency ?? null,
    receiver_name: parsed.receiver_name ?? null,
    receiver_account: parsed.receiver_account ?? null,
    txn_id: parsed.txn_id ?? null,
    paid_at: parsed.paid_at ?? null,
    bank_or_app: parsed.bank_or_app ?? null,
  };

  // If anything tripped, the verdict also flags the payment for manual review.
  await writeOcrOutcome(supabase, paymentId, claim, {
    status: "done",
    ocr,
    flags,
    needsReview: flags.suspicious,
  });

  // Monitoring: emit one event per anomaly + a final ocr_done.
  const sessionId = (pay as any).session_id ?? null;
  if (flags.amount_mismatch) {
    await supabase.rpc("log_verification_event", {
      _session_id: sessionId,
      _payment_id: paymentId,
      _kind: "amount_mismatch",
      _severity: "warn",
      _message: flags.reasons.find((r: string) => r.startsWith("Amount")) ?? null,
      _metadata: { extracted: ocr.amount_cents, expected: expectedFeeCents },
    });
  }
  if (flags.looks_ai_generated) {
    await supabase.rpc("log_verification_event", {
      _session_id: sessionId,
      _payment_id: paymentId,
      _kind: "ai_flag",
      _severity: "warn",
      _message: flags.notes ?? null,
      _metadata: {},
    });
  }
  if (flags.tamper_suspected) {
    await supabase.rpc("log_verification_event", {
      _session_id: sessionId,
      _payment_id: paymentId,
      _kind: "tamper_flag",
      _severity: "warn",
      _message: flags.notes ?? null,
      _metadata: { confidence: rawConfidence },
    });
  }
  if (low_confidence) {
    await supabase.rpc("log_verification_event", {
      _session_id: sessionId,
      _payment_id: paymentId,
      _kind: "low_confidence",
      _severity: "warn",
      _message: missingCritical
        ? "Key fields (amount / receiver / txn ID) unreadable"
        : `Low OCR confidence (${(rawConfidence ?? 0).toFixed(2)})`,
      _metadata: {
        confidence: rawConfidence,
        missing_critical: missingCritical,
        missing_fields,
        threshold: 0.5,
      },
    });
  }
  await supabase.rpc("log_verification_event", {
    _session_id: sessionId,
    _payment_id: paymentId,
    _kind: "ocr_done",
    _severity: "info",
    _message: `OCR complete · confidence ${(rawConfidence ?? 0).toFixed(2)}`,
    _metadata: {
      suspicious: flags.suspicious,
      confidence: rawConfidence,
      fields_extracted: Object.keys(ocr).filter((k) => (ocr as any)[k] != null),
      reasons: flags.reasons,
    },
  });
}

/** Host: re-run AI analysis on a receipt. */
export const analyzeReceipt = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { payment_id: string }) =>
    z.object({ payment_id: z.string().uuid() }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as any;
    const { data: pay } = await supabase
      .from("participant_payments")
      .select("user_id, sessions:session_id(host_id)")
      .eq("id", data.payment_id)
      .single();
    if (!pay) throw new Error("Payment not found");
    const isHost = (pay as any).sessions?.host_id === userId;
    const isOwner = pay.user_id === userId;
    if (!isHost && !isOwner) throw new Error("Not allowed");
    await analyzeReceiptInternal(supabase, data.payment_id);
    const { data: refreshed } = await supabase
      .from("participant_payments")
      .select("*")
      .eq("id", data.payment_id)
      .single();
    return refreshed;
  });

/** Host: list all payment rows for a hosted session. */
export const listSessionPayments = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { session_id: string }) =>
    z.object({ session_id: z.string().uuid() }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as any;
    const { data: sess, error: sessErr } = await (supabaseAdmin as any)
      .from("sessions")
      .select("host_id")
      .eq("id", data.session_id)
      .maybeSingle();
    if (sessErr) throw new Error(sessErr.message);
    if (!sess) throw new Error("Session not found");
    if (sess.host_id !== userId) throw new Error("Not the host");
    const { data: rows, error } = await supabase
      .from("participant_payments")
      .select("*")
      .eq("session_id", data.session_id)
      .order("created_at", { ascending: false });
    if (error) throw new Error(error.message);
    const userIds: string[] = Array.from(
      new Set((rows ?? []).map((r: any) => r.user_id).filter(Boolean) as string[]),
    );
    const byId = userIds.length
      ? await fetchProfilesByIds(supabase, userIds)
      : new Map<string, any>();
    // Keep created_at desc as primary order; lift rows with complete profiles
    // within "ties" so the host sees actionable, identifiable rows first.
    // Merge per-user moderation_status from session_participants so the
    // console can render block / remove badges and disable QR actions.
    // Read through the host-scoped view (T041 / D10-F5): moderation_reason is
    // revoked from authenticated on the base table, and this console is a
    // host-only surface — the reason is what the host acted on.
    const { data: parts, error: partsError } = await supabase
      .from("session_participants_host")
      .select("user_id, status, moderation_status, moderation_reason, moderated_at")
      .eq("session_id", data.session_id);
    // The host queue must never call a departed payer "pending review" merely
    // because an old payment row survives for reconciliation. If membership
    // cannot be read, fail the entire query instead of guessing it is active.
    if (partsError) throw new Error("Could not verify joined players for the payment console");
    const modByUser = new Map<string, any>((parts ?? []).map((p: any) => [p.user_id, p]));
    // New opt-in matches only: resolve each person's immutable package snapshot
    // so the host never mistakes a 2H payment for a full-match underpayment.
    const splitBookingsByUser = new Map<string, any>();
    let splitHalvesCount: number | null = null;
    if (SPLIT_HALVES_RELEASE_ENABLED) {
      const { data: config, error: configError } = await supabase
        .from("session_split_halves" as never)
        .select("halves_count")
        .eq("session_id", data.session_id)
        .maybeSingle();
      if (configError) throw new Error("Could not load split-halves payment configuration");
      if (config) {
        splitHalvesCount = Number((config as any).halves_count);
        const { data: selected, error: selectedError } = await supabase
          .from("session_split_halves_bookings" as never)
          .select("user_id, halves_selected, amount_cents_snapshot")
          .eq("session_id", data.session_id);
        if (selectedError) throw new Error("Could not load split-halves payment selections");
        for (const choice of (selected ?? []) as any[]) splitBookingsByUser.set(choice.user_id, choice);
      }
    }
    const merged = (rows ?? []).map((r: any) => {
      const m = modByUser.get(r.user_id);
      const packageChoice = splitBookingsByUser.get(r.user_id);
      if (splitHalvesCount !== null && !packageChoice &&
          (m?.status === "joined" || m?.status === "attended")) {
        throw new Error("A joined paid player is missing their Split-Halves package. Do not approve this receipt.");
      }
      return {
        ...r,
        halves_selected: packageChoice?.halves_selected ?? null,
        halves_count: splitHalvesCount,
        expected_amount_cents: packageChoice?.amount_cents_snapshot ?? null,
        profiles: byId.get(r.user_id) ?? null,
        participant_status: m?.status ?? null,
        moderation_status: m?.moderation_status ?? "active",
        moderation_reason: m?.moderation_reason ?? null,
        moderated_at: m?.moderated_at ?? null,
      };
    });
    return merged;
  });

/**
 * The system chat message a participant sees after a payment moderation event.
 *
 * Built locally on purpose. This used to POST the decision and the host's
 * reason to the Lovable AI gateway whenever `LOVABLE_API_KEY` happened to be
 * set, so a payment rejection could spend AI credits at runtime and the wording
 * the participant read depended on an environment variable. The owner's rule is
 * that this app never spends AI credits; a path that only costs money when a
 * key is present is a path nobody notices costing money. Keep it pure.
 */
export function paymentModerationMessage(
  action: "approved" | "rejected" | "reupload_requested",
  reason?: string,
): string {
  if (action === "approved") {
    return "Your payment has been verified successfully. You're confirmed for the session.";
  }
  if (action === "rejected") {
    return `Your payment proof could not be verified${reason ? ` — ${reason}.` : "."} Please contact the host if you believe this is an error.`;
  }
  return `Please upload a clearer payment screenshot${reason ? ` — ${reason}.` : "."}`;
}

/** Host approves / rejects / requests-reupload on a payment row. */
export const decidePayment = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    (d: {
      payment_id: string;
      decision: "approved" | "rejected" | "reupload_requested";
      reason?: string;
    }) =>
      z
        .object({
          payment_id: z.string().uuid(),
          decision: z.enum(["approved", "rejected", "reupload_requested"]),
          reason: z.string().trim().max(500).optional(),
        })
        .refine((v) => v.decision === "approved" || (v.reason && v.reason.length >= 3), {
          message: "A reason is required to reject or request a re-upload",
        })
        .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as any;
    const { data: pay } = await supabase
      .from("participant_payments")
      .select("session_id, user_id, status, sessions:session_id(host_id, title)")
      .eq("id", data.payment_id)
      .single();
    if (!pay || (pay as any).sessions.host_id !== userId) throw new Error("Not the host");
    const previousStatus = pay.status as string;
    // A payment record is an audit artifact, not proof of a current roster
    // seat. Prevent host payment decisions on players who left or were
    // removed; this protects deep links and API callers as well as the UI.
    const { data: participant, error: participantError } = await supabase
      .from("session_participants_host")
      .select("status, moderation_status")
      .eq("session_id", pay.session_id)
      .eq("user_id", pay.user_id)
      .maybeSingle();
    if (participantError || !participant ||
      !["joined", "attended"].includes(participant.status) ||
      participant.moderation_status === "removed" || participant.moderation_status === "blocked") {
      throw new Error("The player is no longer an active participant. Their payment remains in history.");
    }
    // DEF-03 retry idempotency: a host double-tap or a retried request for the
    // SAME decision must not rewrite state, append a second audit row, or fan
    // a duplicate bell row. The notifyUsers leg dedupes via its dedupe key,
    // but the direct in-app insert has no ledger — so a repeat of the current
    // state is a no-op across ALL legs. A changed decision still flows fully.
    if (previousStatus === data.decision) {
      return { ok: true as const, deduped: true as const };
    }
    // One RPC writes the status and the ledger row in one transaction: if the status
    // update fails, the ledger row rolls back with it. A repeat of the current
    // decision is a no-op. Before 20261019170000 the RPC is missing (null), and the
    // previous two-step write runs: ledger row first, then the status update.
    const atomic = await decidePaymentAtomic(supabase, {
      payment_id: data.payment_id,
      decision: data.decision,
      reason: data.reason ?? null,
    });
    if (atomic && !atomic.applied) return { ok: true as const, deduped: true as const };
    if (atomic === null) {
      await recordLegacyLedgerRow(supabase, {
        payment_id: data.payment_id,
        action: data.decision,
        actor_id: userId,
        note: data.reason ?? null,
      });
      const patch: any = {
        status: data.decision,
        approved_by: userId,
        approved_at: new Date().toISOString(),
      };
      if (data.decision !== "approved") patch.rejection_reason = data.reason ?? null;
      const { error } = await supabase
        .from("participant_payments")
        .update(patch)
        .eq("id", data.payment_id);
      if (error) throw new Error(error.message);
    }

    // On approval: stamp confirmed_at + last_payment_id on the participant
    // row so the UI can render the unlock state without re-querying payments.
    if (data.decision === "approved") {
      await supabaseAdmin
        .from("session_participants")
        .update({
          confirmed_at: new Date().toISOString(),
          last_payment_id: data.payment_id,
        })
        .eq("session_id", pay.session_id)
        .eq("user_id", pay.user_id);
    }

    // Audit log
    await supabase.from("payment_audit_logs").insert({
      payment_id: data.payment_id,
      session_id: pay.session_id,
      actor_id: userId,
      action: data.decision,
      previous_status: previousStatus,
      new_status: data.decision,
      reason: data.reason ?? null,
    });

    // Fixed local copy — no AI call, no credits, same wording for every host.
    const systemBody = paymentModerationMessage(data.decision, data.reason);
    await supabase.from("payment_messages").insert({
      session_id: pay.session_id,
      participant_id: pay.user_id,
      sender_id: userId,
      kind: "system",
      body: systemBody,
    });

    // Notification to participant
    const notifTitle =
      data.decision === "approved"
        ? "Payment approved"
        : data.decision === "rejected"
          ? "Payment rejected"
          : "Re-upload required";
    await createBellNotification({
      userId: pay.user_id as string,
      type: `payment_${data.decision}`,
      title: notifTitle,
      body: systemBody,
      link: `/sessions/${pay.session_id}`,
      logTag: "decidePayment.participant",
    });
    try {
      const { notifyUsers } = await import("@/lib/notify.server");
      await notifyUsers({
        userIds: [pay.user_id as string],
        category: "general",
        title: notifTitle,
        body: systemBody,
        url: `/sessions/${pay.session_id}`,
        source: "payments.decideParticipantPayment",
        event: "payment_receipt_decided",
        dedupeKey: `participant_payment:${data.payment_id}:${data.decision}`,
      });
    } catch (e) {
      console.warn("[decideParticipantPayment] notify failed", (e as Error).message);
    }

    return { ok: true };
  });

/** Host: list audit log entries for a session (newest first). */
export const listPaymentAuditLogs = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { session_id: string }) =>
    z.object({ session_id: z.string().uuid() }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as any;
    const { data: sess, error: sessErr } = await (supabaseAdmin as any)
      .from("sessions")
      .select("host_id")
      .eq("id", data.session_id)
      .maybeSingle();
    if (sessErr) throw new Error(sessErr.message);
    if (!sess) throw new Error("Session not found");
    if (sess.host_id !== userId) throw new Error("Not the host");
    const { data: rows, error } = await supabase
      .from("payment_audit_logs")
      .select("*")
      .eq("session_id", data.session_id)
      .order("created_at", { ascending: false })
      .limit(100);
    if (error) throw new Error(error.message);
    const auditRows = rows ?? [];
    if (auditRows.length === 0) return [];

    // Hydrate actor profiles + payment owner profiles via the cache helper
    // so we never depend on PostgREST FK relationships.
    const actorIds = auditRows.map((r: any) => r.actor_id).filter((x: any): x is string => !!x);
    const paymentIds = auditRows.map((r: any) => r.payment_id).filter((x: any): x is string => !!x);

    let paymentsById = new Map<string, any>();
    if (paymentIds.length > 0) {
      const { data: pays } = await supabase
        .from("participant_payments")
        .select("id, user_id")
        .in("id", paymentIds);
      paymentsById = new Map((pays ?? []).map((p: any) => [p.id, p]));
    }
    const ownerIds = Array.from(paymentsById.values()).map((p: any) => p.user_id);
    const profileIds = Array.from(new Set([...actorIds, ...ownerIds]));
    const profById = profileIds.length
      ? await fetchProfilesByIds(supabase, profileIds)
      : new Map<string, any>();

    return auditRows.map((r: any) => {
      const pay = r.payment_id ? paymentsById.get(r.payment_id) : null;
      const ownerProfile = pay?.user_id ? (profById.get(pay.user_id) ?? null) : null;
      return {
        ...r,
        actor: r.actor_id ? (profById.get(r.actor_id) ?? null) : null,
        payment: pay ? { user_id: pay.user_id, profiles: ownerProfile } : null,
      };
    });
  });

/** Participant requests a refund on an approved payment. */
export const requestRefund = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { payment_id: string; reason: string }) =>
    z
      .object({
        payment_id: z.string().uuid(),
        reason: z.string().trim().min(3).max(500),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as any;
    const { data: pay } = await supabase
      .from("participant_payments")
      .select("user_id, status, session_id")
      .eq("id", data.payment_id)
      .single();
    if (!pay || pay.user_id !== userId) throw new Error("Not your payment");
    // A retry after success is already done — no second ledger row or message.
    if (pay.status === "refund_requested") return { ok: true };
    if (pay.status !== "approved") throw new Error("Only approved payments can request a refund");
    // The RPC changes the status and writes the refund ledger row in one
    // transaction (payment_refund_events has no client INSERT policy).
    const { error: rpcError } = await supabase.rpc("request_my_refund", {
      _payment_id: data.payment_id,
      _reason: data.reason,
    });
    if (rpcError && !isMissingPayerRpc(rpcError)) throw payerRpcError(rpcError);
    if (rpcError) {
      // Legacy path until 20261019130000 is applied.
      const { error } = await supabase
        .from("participant_payments")
        .update({ status: "refund_requested", refund_reason: data.reason })
        .eq("id", data.payment_id);
      if (error) throw new Error(error.message);
      await supabase.from("payment_refund_events").insert({
        payment_id: data.payment_id,
        action: "refund_requested",
        actor_id: userId,
        note: data.reason,
      });
    }
    await supabase.from("payment_messages").insert({
      session_id: pay.session_id,
      participant_id: userId,
      sender_id: userId,
      kind: "system",
      body: `Refund requested: ${data.reason}`,
    });
    const { notifyAdminsOfRefundRequest } = await import("@/lib/refund-request-notify.server");
    await notifyAdminsOfRefundRequest("session_payment", data.payment_id, data.reason);
    return { ok: true };
  });

/** Host marks a refund as processed (manual settlement outside the app). */
export const processRefund = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { payment_id: string; amount_cents: number; note?: string }) =>
    z
      .object({
        payment_id: z.string().uuid(),
        amount_cents: z.number().int().min(0).max(10_000_00),
        note: z.string().trim().max(500).optional(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as any;
    const { data: pay } = await supabase
      .from("participant_payments")
      .select("session_id, user_id, sessions:session_id(host_id)")
      .eq("id", data.payment_id)
      .single();
    if (!pay || (pay as any).sessions.host_id !== userId) throw new Error("Not the host");
    // One RPC settles the refund and writes its ledger row in one transaction: a
    // failed status update rolls the row back too. Before 20261019170000 the RPC is
    // missing (null), and the previous two-step write runs: ledger row first, then
    // the status update.
    const atomic = await refundPaymentAtomic(supabase, {
      payment_id: data.payment_id,
      amount_cents: data.amount_cents,
      note: data.note ?? null,
    });
    if (atomic === null) {
      await recordLegacyLedgerRow(supabase, {
        payment_id: data.payment_id,
        action: "refunded",
        actor_id: userId,
        note: data.note ?? null,
        amount_cents: data.amount_cents,
      });
      const { error } = await supabase
        .from("participant_payments")
        .update({
          status: "refunded",
          refund_amount_cents: data.amount_cents,
          refunded_at: new Date().toISOString(),
        })
        .eq("id", data.payment_id);
      if (error) throw new Error(error.message);
    }
    await supabase.from("payment_messages").insert({
      session_id: pay.session_id,
      participant_id: pay.user_id,
      sender_id: userId,
      kind: "system",
      body: `Refund processed: ${(data.amount_cents / 100).toFixed(2)}${
        data.note ? ` — ${data.note}` : ""
      }`,
    });
    return { ok: true };
  });

/** Host hides a payment-thread message (soft moderation). */
export const hidePaymentMessage = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { message_id: string; reason?: string }) =>
    z
      .object({
        message_id: z.string().uuid(),
        reason: z.string().trim().max(200).optional(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as any;
    const { error } = await supabase
      .from("payment_messages")
      .update({
        hidden_at: new Date().toISOString(),
        hidden_by: userId,
        hidden_reason: data.reason ?? "Removed by host",
      })
      .eq("id", data.message_id);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

/** Host removes the media attachment but keeps the message stub. */
export const deletePaymentMedia = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { message_id: string }) =>
    z.object({ message_id: z.string().uuid() }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase } = context as any;
    const { data: msg } = await supabase
      .from("payment_messages")
      .select("id, media_url")
      .eq("id", data.message_id)
      .single();
    // Best-effort storage cleanup — derive path from URL when possible.
    if (msg?.media_url) {
      const m = msg.media_url.match(/chat-media\/([^?]+)/);
      if (m?.[1]) {
        await supabase.storage.from("chat-media").remove([decodeURIComponent(m[1])]);
      }
    }
    const { error } = await supabase
      .from("payment_messages")
      .update({ media_url: null })
      .eq("id", data.message_id);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

/** Participant reports a message for moderator review. */
export const reportPaymentMessage = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { message_id: string; reason: string }) =>
    z
      .object({
        message_id: z.string().uuid(),
        reason: z.string().trim().min(3).max(300),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as any;
    // A second report of the same message by the same reporter is a no-op. Without
    // ignoreDuplicates the upsert takes the UPDATE path, and the table has no
    // UPDATE policy for reporters, so the duplicate failed.
    const { error } = await supabase.from("payment_message_reports").upsert(
      {
        message_id: data.message_id,
        reporter_id: userId,
        reason: data.reason,
      },
      { onConflict: "message_id,reporter_id", ignoreDuplicates: true },
    );
    if (error) throw new Error(error.message);
    return { ok: true };
  });

/** Send a message in the host<->participant payment thread.
 * Supports text + image media + reply threading. */
export const sendPaymentMessage = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    (d: {
      session_id: string;
      participant_id: string;
      body?: string;
      media_url?: string;
      kind?: "text" | "image" | "system";
      reply_to?: string;
    }) =>
      z
        .object({
          session_id: z.string().uuid(),
          participant_id: z.string().uuid(),
          body: z.string().trim().max(2000).optional(),
          media_url: z.string().url().max(1000).optional(),
          kind: z.enum(["text", "image", "system"]).optional(),
          reply_to: z.string().uuid().optional(),
        })
        .refine((v) => !!(v.body && v.body.length) || !!v.media_url, {
          message: "Message body or media is required",
        })
        .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as any;
    // The thread is a payment, and a payment belongs to one session. The row
    // policy checks the payment but not the session id sent beside it, so a
    // caller could pair their own payment with any session and have the message
    // notify that unrelated session's host.
    const { data: threadPay } = await supabaseAdmin
      .from("participant_payments")
      .select("session_id")
      .eq("id", data.participant_id)
      .maybeSingle();
    if ((threadPay as { session_id?: string } | null)?.session_id !== data.session_id) {
      throw new Error("payment_thread_session_mismatch");
    }
    const { data: row, error } = await supabase
      .from("payment_messages")
      .insert({
        session_id: data.session_id,
        participant_id: data.participant_id,
        sender_id: userId,
        body: data.body ?? null,
        media_url: data.media_url ?? null,
        kind: data.kind ?? (data.media_url ? "image" : "text"),
        reply_to: data.reply_to ?? null,
      })
      .select("*")
      .single();
    if (error) throw new Error(error.message);

    // Notify recipient (mirror decidePayment): host→participant or participant→host.
    try {
      const { data: sess } = await supabase
        .from("sessions")
        .select("host_id, title")
        .eq("id", data.session_id)
        .maybeSingle();
      const hostId = (sess as any)?.host_id as string | undefined;
      const isHostSender = !!hostId && hostId === userId;
      const recipientId = isHostSender ? data.participant_id : hostId;
      if (recipientId && recipientId !== userId) {
        const { data: senderProfile } = await supabase
          .from("profiles")
          .select("display_name, username")
          .eq("id", userId)
          .maybeSingle();
        const senderName =
          (senderProfile as any)?.display_name ||
          (senderProfile as any)?.username ||
          (isHostSender ? "Host" : "Player");
        const sessionTitle = (sess as any)?.title ?? "your session";
        const title = isHostSender
          ? `Message from host · ${sessionTitle}`
          : `Payment message · ${sessionTitle}`;
        const preview =
          data.body?.trim()?.slice(0, 200) || (data.media_url ? "📎 Sent an image" : "New message");
        const url = `/sessions/${data.session_id}`;
        await createBellNotification({
          userId: recipientId as string,
          type: "payment_message",
          title,
          body: `${senderName}: ${preview}`,
          link: url,
          logTag: "sendPaymentMessage.recipient",
        });
        const { notifyUsers } = await import("@/lib/notify.server");
        await notifyUsers({
          userIds: [recipientId],
          category: "messages",
          title,
          body: `${senderName}: ${preview}`,
          url,
          source: "payments.sendPaymentMessage",
          event: "payment_message",
          dedupeKey: `payment_message:${(row as any)?.id ?? data.session_id}`,
        });
      }
    } catch (e) {
      console.warn("[sendPaymentMessage] notify failed", (e as Error).message);
    }

    return row;
  });

/** List payment thread messages. */
export const listPaymentMessages = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { session_id: string; participant_id: string }) =>
    z
      .object({
        session_id: z.string().uuid(),
        participant_id: z.string().uuid(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase } = context as any;
    const { data: rows, error } = await supabase
      .from("payment_messages")
      .select("*")
      .eq("session_id", data.session_id)
      .eq("participant_id", data.participant_id)
      .order("created_at", { ascending: true })
      .limit(200);
    if (error) throw new Error(error.message);
    return rows ?? [];
  });

/** Host: toggle Stage 2 AI receipt verification for a session. */
export const setSessionPaymentVerification = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { session_id: string; enabled: boolean }) =>
    z.object({ session_id: z.string().uuid(), enabled: z.boolean() }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as any;
    const { data: sess, error: sessErr } = await (supabaseAdmin as any)
      .from("sessions")
      .select("host_id")
      .eq("id", data.session_id)
      .maybeSingle();
    if (sessErr) throw new Error(sessErr.message);
    if (!sess) throw new Error("Session not found");
    if (sess.host_id !== userId) throw new Error("Not the host");
    const { error } = await supabase
      .from("sessions")
      .update({ payment_verification_enabled: data.enabled })
      .eq("id", data.session_id);
    if (error) throw new Error(error.message);
    await supabase.rpc("log_verification_event", {
      _session_id: data.session_id,
      _payment_id: null,
      _kind: data.enabled ? "verification_enabled" : "verification_disabled",
      _severity: "info",
      _message: null,
      _metadata: {},
    });
    return { ok: true };
  });

/** Host: clear the manual-review flag on a payment after a human glance. */
export const markPaymentReviewed = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { payment_id: string }) =>
    z.object({ payment_id: z.string().uuid() }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as any;
    const { data: pay } = await supabase
      .from("participant_payments")
      .select("session_id, sessions:session_id(host_id)")
      .eq("id", data.payment_id)
      .single();
    if (!pay || (pay as any).sessions?.host_id !== userId) throw new Error("Not the host");
    const { error } = await supabase
      .from("participant_payments")
      .update({
        manual_review_status: "reviewed",
        manual_reviewed_at: new Date().toISOString(),
        manual_reviewed_by: userId,
      })
      .eq("id", data.payment_id);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

/**
 * Admin: aggregated verification stats for the monitoring dashboard.
 *
 * `verification_stats` is a SECURITY DEFINER function whose EXECUTE grant was
 * revoked from `authenticated` in migration 20260704045941 (it moved into the
 * service-role-only list). This handler kept calling it with the caller's own
 * client, so the admin Payments Health page died with
 * "permission denied for function verification_stats" for every admin.
 *
 * It runs through `supabaseAdmin` now, which means the admin check that was
 * never here has to exist: without it, service-role reads would hand
 * verification_events — payment ids, session ids, fraud flags — to any signed-in
 * user. Gate first, then elevate.
 */
export const getVerificationStats = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { hours?: number }) =>
    z.object({ hours: z.number().int().min(1).max(720).optional() }).parse(d),
  )
  .handler(async ({ data, context }) => {
    await assertVerificationAdmin((context as any).userId);
    const hours = data.hours ?? 24;
    const since = new Date(Date.now() - hours * 3600_000).toISOString();
    const { data: rows, error } = await supabaseAdmin.rpc("verification_stats", {
      _since: since,
    });
    if (error) throw new Error(error.message);
    const { data: recent } = await supabaseAdmin
      .from("verification_events")
      .select("id, kind, severity, message, created_at, session_id, payment_id")
      .gte("created_at", since)
      .order("created_at", { ascending: false })
      .limit(50);
    return { since, hours, stats: rows ?? [], recent: recent ?? [] };
  });

/** Host-only: block / remove / reinstate a participant.
 * Cascades: invalidates QR nonces, rejects pending+approved payments on
 * block, sends notification, and logs to verification_events. */
export const moderateParticipant = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    (d: {
      session_id: string;
      user_id: string;
      action: "block" | "remove" | "reinstate";
      reason?: string;
    }) =>
      z
        .object({
          session_id: z.string().uuid(),
          user_id: z.string().uuid(),
          action: z.enum(["block", "remove", "reinstate"]),
          reason: z.string().trim().max(500).optional(),
        })
        .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase } = context as any;
    const { data: row, error } = await supabase.rpc("host_moderate_participant", {
      _session_id: data.session_id,
      _user_id: data.user_id,
      _action: data.action,
      _reason: data.reason ?? null,
    });
    if (error) throw new Error(error.message);
    return row;
  });

/** Host-only: invalidate all outstanding QR nonces for one participant. */
export const revokeParticipantQr = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { session_id: string; user_id: string }) =>
    z.object({ session_id: z.string().uuid(), user_id: z.string().uuid() }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase } = context as any;
    const { data: row, error } = await supabase.rpc("host_revoke_qr", {
      _session_id: data.session_id,
      _user_id: data.user_id,
    });
    if (error) throw new Error(error.message);
    return row;
  });

/** Host-only: confirm a pending pay-at-venue payment, unlocking the QR. */
export const confirmVenuePayment = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { session_id: string; user_id: string }) =>
    z.object({ session_id: z.string().uuid(), user_id: z.string().uuid() }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase } = context as any;
    const { data: participant, error: participantError } = await supabase
      .from("session_participants_host")
      .select("status, moderation_status")
      .eq("session_id", data.session_id)
      .eq("user_id", data.user_id)
      .maybeSingle();
    if (participantError || !participant ||
      !["joined", "attended"].includes(participant.status) ||
      participant.moderation_status === "removed" || participant.moderation_status === "blocked") {
      throw new Error("Cannot confirm venue payment for someone who is not actively joined.");
    }
    const { data: row, error } = await supabase.rpc("host_confirm_venue_payment", {
      _session_id: data.session_id,
      _user_id: data.user_id,
    });
    if (error) throw new Error(error.message);
    return row;
  });

/**
 * Log a client-side QR validation attempt (host QR upload, receipt QR scan)
 * to the verification_events audit trail. Visible to host + payment owner via
 * `getPaymentAttemptAudit`.
 */
export const logQrValidation = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    (d: {
      session_id: string;
      payment_id?: string | null;
      ok: boolean;
      kind?: string | null;
      code?: string | null;
      reason?: string | null;
      label?: string | null;
      role?: "host_qr" | "participant_qr";
    }) =>
      z
        .object({
          session_id: z.string().uuid(),
          payment_id: z.string().uuid().nullish(),
          ok: z.boolean(),
          kind: z.string().max(64).nullish(),
          code: z.string().max(64).nullish(),
          reason: z.string().max(400).nullish(),
          label: z.string().max(120).nullish(),
          role: z.enum(["host_qr", "participant_qr"]).optional(),
        })
        .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as any;
    // Same rule as logScanAnalytics: the host, or someone on that session. The
    // event lands in the audit trail a host and the payer read, so a stranger
    // must not be able to write into it, and a payment id must belong to the
    // session it is logged against.
    const { data: qrSess } = await supabaseAdmin
      .from("sessions")
      .select("host_id")
      .eq("id", data.session_id)
      .maybeSingle();
    if (!qrSess) return { ok: false as const, error: "session_not_found" };
    if ((qrSess as { host_id?: string }).host_id !== userId) {
      const { data: onSession } = await supabaseAdmin
        .from("session_participants")
        .select("user_id")
        .eq("session_id", data.session_id)
        .eq("user_id", userId)
        .maybeSingle();
      if (!onSession) return { ok: false as const, error: "not_a_session_member" };
    }
    if (data.payment_id) {
      const { data: qrPay } = await supabaseAdmin
        .from("participant_payments")
        .select("session_id")
        .eq("id", data.payment_id)
        .maybeSingle();
      if ((qrPay as { session_id?: string } | null)?.session_id !== data.session_id) {
        return { ok: false as const, error: "payment_not_in_session" };
      }
    }
    const { error } = await supabase.rpc("log_verification_event", {
      _session_id: data.session_id,
      _payment_id: data.payment_id ?? null,
      _kind: data.ok ? "qr_decoded" : "qr_rejected",
      _severity: data.ok ? "info" : "warn",
      _message: data.ok
        ? `QR decoded · ${data.label ?? data.kind ?? "payment QR"}`
        : (data.reason ?? "QR rejected"),
      _metadata: {
        role: data.role ?? "host_qr",
        kind: data.kind ?? null,
        code: data.code ?? null,
        label: data.label ?? null,
      },
    });
    if (error) throw new Error(error.message);
    return { ok: true };
  });

/**
 * Unified audit timeline for a single payment-proof attempt, visible to the
 * host of the session AND the participant who owns the payment row. Merges
 * `verification_events` (QR decode steps, OCR start/finish, confidence, AI /
 * tamper / duplicate flags) with `payment_audit_logs` (host approve / reject /
 * re-upload decisions and reasons).
 */
export const getPaymentAttemptAudit = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { payment_id: string }) =>
    z.object({ payment_id: z.string().uuid() }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as any;
    const { data: pay, error: payErr } = await supabase
      .from("participant_payments")
      .select(
        "id, session_id, user_id, status, rejection_reason, receipt_ocr, receipt_flags, receipt_ocr_status, receipt_ocr_error, sessions:session_id(host_id)",
      )
      .eq("id", data.payment_id)
      .single();
    if (payErr || !pay) throw new Error("Payment not found");
    const hostId = (pay as any).sessions?.host_id ?? null;
    const isHost = hostId === userId;
    const isOwner = pay.user_id === userId;
    if (!isHost && !isOwner) throw new Error("Not allowed");

    const [{ data: events }, { data: decisions }] = await Promise.all([
      supabase
        .from("verification_events")
        .select("id, kind, severity, message, metadata, created_at, user_id")
        .eq("payment_id", data.payment_id)
        .order("created_at", { ascending: true })
        .limit(200),
      supabase
        .from("payment_audit_logs")
        .select("id, action, previous_status, new_status, reason, actor_id, created_at")
        .eq("payment_id", data.payment_id)
        .order("created_at", { ascending: true })
        .limit(100),
    ]);

    return {
      role: isHost ? "host" : "owner",
      payment: {
        id: pay.id,
        status: pay.status,
        rejection_reason: pay.rejection_reason,
        ocr: pay.receipt_ocr,
        flags: pay.receipt_flags,
        ocr_status: pay.receipt_ocr_status,
        ocr_error: pay.receipt_ocr_error,
      },
      events: events ?? [],
      decisions: decisions ?? [],
    };
  });

/**
 * Privacy-safe scan analytics. Records ONLY confidence + error code +
 * device/source class. NEVER images, OCR text, account numbers, names, or
 * raw user-agent strings. Used to measure scan success rates by device and
 * image source for product-quality monitoring.
 */
export const logScanAnalytics = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    (d: {
      session_id?: string | null;
      payment_id?: string | null;
      scan_kind: "receipt_ocr" | "host_qr" | "participant_qr";
      outcome: "success" | "low_confidence" | "rejected" | "failed" | "unreadable";
      error_code?: string | null;
      confidence?: number | null;
      missing_fields?: string[] | null;
      device_type?: "mobile" | "tablet" | "desktop" | "unknown";
      os_family?: "ios" | "android" | "macos" | "windows" | "linux" | "other" | "unknown";
      image_source?: "camera" | "gallery" | "screenshot" | "file" | "unknown";
    }) =>
      z
        .object({
          session_id: z.string().uuid().nullish(),
          payment_id: z.string().uuid().nullish(),
          scan_kind: z.enum(["receipt_ocr", "host_qr", "participant_qr"]),
          outcome: z.enum(["success", "low_confidence", "rejected", "failed", "unreadable"]),
          error_code: z.string().max(64).nullish(),
          confidence: z.number().min(0).max(1).nullish(),
          missing_fields: z.array(z.string().max(32)).max(10).nullish(),
          device_type: z.enum(["mobile", "tablet", "desktop", "unknown"]).optional(),
          os_family: z
            .enum(["ios", "android", "macos", "windows", "linux", "other", "unknown"])
            .optional(),
          image_source: z.enum(["camera", "gallery", "screenshot", "file", "unknown"]).optional(),
        })
        .parse(d),
  )
  .handler(async ({ data, context }) => {
    // Scan analytics carry a session id and a payment id from the caller, and
    // were written for any session with no check at all: anyone signed in could
    // plant rows that a host's own scan-quality report then shows as real.
    // Same rule as the rest of the console: host, or someone on that session.
    const { userId } = context as any;
    let sessionId = data.session_id ?? null;
    if (!sessionId && data.payment_id) {
      const { data: pay } = await supabaseAdmin
        .from("participant_payments")
        .select("session_id")
        .eq("id", data.payment_id)
        .maybeSingle();
      sessionId = (pay as { session_id?: string } | null)?.session_id ?? null;
    }
    if (!sessionId) return { ok: false as const, error: "session_required" };
    const { data: sess } = await supabaseAdmin
      .from("sessions")
      .select("host_id")
      .eq("id", sessionId)
      .maybeSingle();
    if (!sess) return { ok: false as const, error: "session_not_found" };
    if ((sess as { host_id?: string }).host_id !== userId) {
      const { data: onSession } = await supabaseAdmin
        .from("session_participants")
        .select("user_id")
        .eq("session_id", sessionId)
        .eq("user_id", userId)
        .maybeSingle();
      if (!onSession) return { ok: false as const, error: "not_a_session_member" };
    }
    const { error } = await supabaseAdmin.from("payment_scan_analytics").insert({
      session_id: data.session_id ?? null,
      payment_id: data.payment_id ?? null,
      scan_kind: data.scan_kind,
      outcome: data.outcome,
      error_code: data.error_code ?? null,
      confidence: data.confidence ?? null,
      missing_fields: data.missing_fields ?? null,
      device_type: data.device_type ?? "unknown",
      os_family: data.os_family ?? "unknown",
      image_source: data.image_source ?? "unknown",
    });
    if (error) {
      // Don't throw — analytics failure must never break payment flow.
      return { ok: false as const, error: error.message };
    }
    return { ok: true as const };
  });

/**
 * Aggregate scan-success metrics for a host's session. Groups by device_type
 * and image_source. Host-only via RLS.
 */
export const getScanAnalyticsSummary = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { session_id: string }) =>
    z.object({ session_id: z.string().uuid() }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase } = context as any;
    const { data: rows, error } = await supabase
      .from("payment_scan_analytics")
      .select("scan_kind, outcome, confidence, device_type, image_source, error_code, created_at")
      .eq("session_id", data.session_id)
      .order("created_at", { ascending: false })
      .limit(500);
    if (error) throw new Error(error.message);
    return { rows: rows ?? [] };
  });

// ============================================================================
// Spec 028 T015 + T113 — Store & League Manual Payment Review Queue + CAS Approval
// ============================================================================

function manualQueueTierRank(tierSnapshot: unknown): number {
  const tier = String(tierSnapshot ?? "")
    .trim()
    .toLowerCase();
  if (tier === "elite") return 0;
  if (tier === "pro") return 1;
  return 2;
}

function buildManualPaymentFingerprintPayload(payment: {
  id: string;
  status: string;
  order_id: string | null;
  amount_cents: number | null;
  provider: string | null;
  provider_ref: string | null;
}) {
  return {
    id: payment.id,
    status: payment.status,
    order_id: payment.order_id,
    amount_cents: payment.amount_cents,
    provider: payment.provider,
    provider_ref: payment.provider_ref,
  };
}

export const listManualReviewQueue = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { userId } = context as { userId: string };
    const { data: roleRows, error: roleErr } = await supabaseAdmin
      .from("user_roles")
      .select("role")
      .eq("user_id", userId);
    if (roleErr) throw new Error(`[auth_check_failed] ${roleErr.message} — reload and retry`);
    const roles = (roleRows ?? []).map((r: any) => String(r.role));
    const isAdmin = hasAdminAuthority(roles);
    if (!isAdmin && !roles.includes("moderator")) {
      throw new Error("[forbidden] Admin or moderator access required — sign in with a staff account");
    }

    const { data: payments, error } = await (supabaseAdmin as any)
      .from("payments")
      .select(
        "id, order_id, user_id, provider, amount_cents, currency, provider_ref, status, created_at, receipt_ocr, receipt_confidence, receipt_analyzed_at, receipt_status, orders:order_id(id, status, payment_mode, member_tier_snapshot, shipping_name, shipping_phone, shipping_address, shipping_city, shipping_postcode, shipping_country, total_cents, currency, notes, created_at, order_items(id, quantity, product_title, variant_label, unit_price_cents))",
      )
      .in("provider", ["duitnow", "whatsapp"])
      .eq("status", "pending_review")
      .order("created_at", { ascending: true });
    if (error) {
      throw new Error(`[queue_load_failed] ${error.message} — refresh the page`);
    }

    // Sandbox/test orders are not real money waiting on a human. One sat in
    // this queue since Nov 3 and read as a live approval. Hidden here; the
    // payment and order rows themselves are untouched.
    const rawRows = ((payments ?? []) as Array<Record<string, any>>).filter(
      (p) => p.orders?.payment_mode !== "sandbox",
    );
    const orderIds = Array.from(
      new Set(rawRows.map((p) => (p.order_id ? String(p.order_id) : "")).filter(Boolean)),
    );
    const bindingByOrder = new Map<string, { kind: string; target_id: string; division_code: string | null }>();
    if (orderIds.length > 0) {
      const { data: bindings } = await (supabaseAdmin as any)
        .from("order_entitlements")
        .select("order_id, kind, target_id, division_code")
        .in("order_id", orderIds);
      for (const b of (bindings ?? []) as Array<Record<string, any>>) {
        if (b.order_id) {
          bindingByOrder.set(String(b.order_id), {
            kind: String(b.kind ?? ""),
            target_id: String(b.target_id ?? ""),
            division_code: b.division_code ? String(b.division_code) : null,
          });
        }
      }
    }

    rawRows.sort((a, b) => {
      const rankA = manualQueueTierRank(a.orders?.member_tier_snapshot);
      const rankB = manualQueueTierRank(b.orders?.member_tier_snapshot);
      if (rankA !== rankB) return rankA - rankB;
      return new Date(String(a.created_at ?? 0)).getTime() - new Date(String(b.created_at ?? 0)).getTime();
    });

    const { fingerprintConfirmState, issueConfirmToken } = await import("@/lib/mcp/tools/_confirm-token");

    const enriched = await Promise.all(
      rawRows.map(async (p) => {
        let receipt_url: string | null = null;
        if (p.provider === "duitnow" && p.provider_ref && !String(p.provider_ref).startsWith("whatsapp:")) {
          const { data: signed } = await supabaseAdmin.storage
            .from("manual-payments")
            .createSignedUrl(String(p.provider_ref), 60 * 30);
          receipt_url = signed?.signedUrl ?? null;
        }
        const fp = fingerprintConfirmState(
          buildManualPaymentFingerprintPayload({
            id: String(p.id),
            status: String(p.status ?? "pending_review"),
            order_id: p.order_id ? String(p.order_id) : null,
            amount_cents: typeof p.amount_cents === "number" ? p.amount_cents : null,
            provider: p.provider ? String(p.provider) : null,
            provider_ref: p.provider_ref ? String(p.provider_ref) : null,
          }),
        );
        const approve_confirm_token = isAdmin
          ? issueConfirmToken({
              actorId: userId,
              tool: "approveManualPayment",
              target: String(p.id),
              fingerprint: fp,
            })
          : null;
        const reject_confirm_token = isAdmin
          ? issueConfirmToken({
              actorId: userId,
              tool: "rejectManualPayment",
              target: String(p.id),
              fingerprint: fp,
            })
          : null;

        const competition_binding = p.order_id ? bindingByOrder.get(String(p.order_id)) ?? null : null;

        return {
          ...p,
          receipt_url,
          member_tier: String(p.orders?.member_tier_snapshot ?? "standard").toLowerCase(),
          competition_binding,
          approve_confirm_token,
          reject_confirm_token,
        };
      }),
    );

    return enriched;
  });

const RetryOrderCompetitionFulfilmentInput = z.object({
  order_id: z.string().uuid(),
  reason: z.string().trim().min(8).max(500),
  confirm_token: z.string().trim().min(16).max(512).optional(),
}).strict();

export const retryOrderCompetitionFulfilment = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: z.input<typeof RetryOrderCompetitionFulfilmentInput>) => RetryOrderCompetitionFulfilmentInput.parse(input))
  .handler(async ({ data, context }) => {
    const { retryCompetitionFulfilmentForAdmin } = await import("@/lib/order-recovery.server");
    return retryCompetitionFulfilmentForAdmin(data, context.userId);
  });

const ApproveManualPaymentSchema = z
  .object({
    payment_id: z.string().uuid(),
    confirm_token: z.string().trim().min(16).max(512),
  })
  .strict();

export const approveManualPayment = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: z.input<typeof ApproveManualPaymentSchema>) => {
    const parsed = ApproveManualPaymentSchema.safeParse(input);
    if (!parsed.success) {
      throw new Error(`[invalid_input] ${parsed.error.issues[0]?.message ?? "Invalid approval payload"} — reload the review queue and try again`);
    }
    return parsed.data;
  })
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as { supabase: any; userId: string };
    await assertVerificationAdmin(userId);

    const { data: payment, error: payErr } = await supabaseAdmin
      .from("payments")
      .select("id, status, provider, provider_ref, order_id, user_id, amount_cents, currency")
      .eq("id", data.payment_id)
      .maybeSingle();
    if (payErr || !payment) {
      throw new Error("[payment_not_found] Payment could not be found — refresh the review queue");
    }
    if (!payment.order_id) {
      throw new Error("[missing_order] Payment is not linked to an order — inspect payment record");
    }

    const { data: existingOrder, error: ordReadErr } = await supabaseAdmin
      .from("orders")
      .select("*")
      .eq("id", payment.order_id)
      .maybeSingle();
    if (ordReadErr || !existingOrder) {
      throw new Error("[order_not_found] Linked order could not be found — refresh the review queue");
    }

    // Resume an already-authorised manual approval after a partial failure.
    // updatePaymentStatusCore revalidates the manual payment and order before
    // the canonical fulfilment RPC; it never creates another charge.
    if (payment.status === "succeeded") {
      const { updatePaymentStatusCore } = await import("@/lib/admin-payment-status.server");
      await updatePaymentStatusCore({ id: payment.id, status: "succeeded" }, { userId, supabase });
      const { data: reloaded, error: reloadError } = await supabaseAdmin
        .from("orders").select("*").eq("id", payment.order_id).single();
      if (reloadError || !reloaded) throw new Error("[order_reload_failed] Check this order before retrying");
      return reloaded;
    }
    if (existingOrder.status === "paid") {
      throw new Error("[payment_state_conflict] Paid order has no matching succeeded manual payment — reconcile the payment");
    }

    const { fingerprintConfirmState, redeemConfirmTokens } = await import("@/lib/mcp/tools/_confirm-token");
    const fingerprint = fingerprintConfirmState(
      buildManualPaymentFingerprintPayload({
        id: payment.id,
        status: payment.status,
        order_id: payment.order_id,
        amount_cents: payment.amount_cents,
        provider: payment.provider,
        provider_ref: payment.provider_ref,
      }),
    );

    const tokenRes = await redeemConfirmTokens(supabaseAdmin as any, {
      actorId: userId,
      tool: "approveManualPayment",
      entries: [{ token: data.confirm_token, target: payment.id, fingerprint }],
    });
    if (!tokenRes.ok) {
      throw new Error(`[${tokenRes.code}] Approval confirmation token expired, stale, or already used — reload the review queue for a fresh token`);
    }

    const { updatePaymentStatusCore } = await import("@/lib/admin-payment-status.server");
    await updatePaymentStatusCore(
      { id: payment.id, status: "succeeded" },
      { userId, supabase },
    );

    const { error: auditErr } = await (supabaseAdmin as any).from("admin_audit_log").insert({
      actor_id: userId,
      action: "payment.manual_approved",
      resource_type: "payments",
      resource_id: payment.id,
      metadata: {
        order_id: payment.order_id,
        provider: payment.provider,
        amount_cents: payment.amount_cents,
        currency: payment.currency,
      },
    });
    if (auditErr) {
      console.warn("[approveManualPayment] admin_audit_log insert warning", auditErr.message);
    }

    const { data: updatedOrder, error: finalErr } = await supabaseAdmin
      .from("orders")
      .select("*")
      .eq("id", payment.order_id)
      .single();
    if (finalErr || !updatedOrder) {
      throw new Error(`[order_reload_failed] ${finalErr?.message ?? "Could not reload approved order"} — refresh the orders list`);
    }
    return updatedOrder;
  });

const RejectManualPaymentSchema = z
  .object({
    payment_id: z.string().uuid(),
    note: z.string().trim().min(5, "Rejection note must be at least 5 characters").max(500),
    confirm_token: z.string().trim().min(16).max(512),
    /**
     * Customer-safe half of the rejection. Optional so every existing caller
     * (the MCP action included) keeps working; an absent code becomes "other".
     * The internal `note` above never reaches the customer.
     */
    reason_code: z
      .enum(["receipt_unreadable", "amount_mismatch", "invalid_receipt", "other"])
      .optional(),
    customer_note: z.string().trim().max(280).optional(),
  })
  .strict();

export const rejectManualPayment = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: z.input<typeof RejectManualPaymentSchema>) => {
    const parsed = RejectManualPaymentSchema.safeParse(input);
    if (!parsed.success) {
      throw new Error(`[invalid_input] ${parsed.error.issues[0]?.message ?? "Invalid rejection payload"} — provide a note of at least 5 characters`);
    }
    return parsed.data;
  })
  .handler(async ({ data, context }) => {
    const { userId } = context as { userId: string };
    await assertVerificationAdmin(userId);

    const { data: payment, error: payErr } = await supabaseAdmin
      .from("payments")
      .select("id, status, provider, provider_ref, order_id, user_id, amount_cents, currency")
      .eq("id", data.payment_id)
      .maybeSingle();
    if (payErr || !payment || !payment.order_id) {
      throw new Error("[payment_not_found] Payment could not be found — refresh the review queue");
    }

    const { data: existingOrder, error: ordErr } = await supabaseAdmin
      .from("orders")
      .select("*")
      .eq("id", payment.order_id)
      .maybeSingle();
    if (ordErr || !existingOrder) {
      throw new Error("[order_not_found] Linked order could not be found — refresh the review queue");
    }
    if (payment.status === "succeeded" || existingOrder.status === "paid") {
      throw new Error("[already_paid] Payment is already approved and paid — use the verified refund flow instead");
    }
    if (payment.status !== "pending_review") {
      throw new Error(`[payment_state_conflict] Payment is currently ${payment.status} — refresh the review queue`);
    }

    const { fingerprintConfirmState, redeemConfirmTokens } = await import("@/lib/mcp/tools/_confirm-token");
    const fingerprint = fingerprintConfirmState(
      buildManualPaymentFingerprintPayload({
        id: payment.id,
        status: payment.status,
        order_id: payment.order_id,
        amount_cents: payment.amount_cents,
        provider: payment.provider,
        provider_ref: payment.provider_ref,
      }),
    );

    const tokenRes = await redeemConfirmTokens(supabaseAdmin as any, {
      actorId: userId,
      tool: "rejectManualPayment",
      entries: [{ token: data.confirm_token, target: payment.id, fingerprint }],
    });
    if (!tokenRes.ok) {
      throw new Error(`[${tokenRes.code}] Rejection confirmation token expired, stale, or already used — reload the review queue`);
    }

    const rejectionReasonCode = data.reason_code ?? DEFAULT_REJECTION_REASON;
    const rejectionCustomerNote = data.customer_note?.trim() ? data.customer_note.trim() : null;

    const { data: rejectedPay, error: payUpdErr } = await supabaseAdmin
      .from("payments")
      .update({
        status: "failed",
        rejection_reason_code: rejectionReasonCode,
        rejection_customer_note: rejectionCustomerNote,
      } as any)
      .eq("id", payment.id)
      .eq("status", "pending_review")
      .select("id")
      .maybeSingle();
    if (payUpdErr || !rejectedPay) {
      throw new Error("[payment_state_conflict] Payment state changed concurrently — refresh the review queue");
    }

    const { error: ordUpdErr } = await supabaseAdmin
      .from("orders")
      .update({ status: "pending" })
      .eq("id", payment.order_id)
      .eq("status", "pending_review");
    if (ordUpdErr) {
      throw new Error(`[order_update_failed] ${ordUpdErr.message} — inspect order ${payment.order_id}`);
    }

    const { error: pAuditErr } = await supabaseAdmin.from("payment_audit_logs").insert({
      payment_id: payment.id,
      actor_id: userId,
      action: "manual_payment_rejected",
      previous_status: "pending_review",
      new_status: "failed",
      reason: data.note,
    } as any);
    if (pAuditErr) {
      console.warn("[rejectManualPayment] payment_audit_logs warning", pAuditErr.message);
    }

    const { error: aAuditErr } = await (supabaseAdmin as any).from("admin_audit_log").insert({
      actor_id: userId,
      action: "payment.manual_rejected",
      resource_type: "payments",
      resource_id: payment.id,
      metadata: {
        order_id: payment.order_id,
        provider: payment.provider,
        note: data.note,
      },
    });
    if (aAuditErr) {
      console.warn("[rejectManualPayment] admin_audit_log warning", aAuditErr.message);
    }

    if (payment.user_id && existingOrder.payment_mode!=="sandbox") {
      // The customer reads the fixed sentence plus the host's customer-facing
      // line — never the internal note, which is written for staff.
      const customerReason = rejectionCustomerSentence(
        rejectionReasonCode,
        rejectionCustomerNote,
      );
      const rejectBody = `${customerReason ?? "Your payment proof could not be verified."} Your order remains open so you can upload a new receipt.`;
      const { error: bellErr } = await supabaseAdmin.rpc("create_notification", {
        _user_id: payment.user_id,
        _type: "payment_rejected",
        _title: "Payment needs another look",
        _body: rejectBody,
        _link: "/orders",
      });
      if (bellErr) {
        console.warn("[rejectManualPayment] create_notification warning", bellErr.message);
      }
      try {
        const { notifyUsers } = await import("@/lib/notify.server");
        await notifyUsers({
          userIds: [payment.user_id],
          category: "general",
          title: "Payment needs another look",
          body: rejectBody,
          url: "/orders",
          source: "payments-flow.rejectManualPayment",
          dedupeKey: `payment_status:${payment.id}:rejected`,
        });
      } catch (notifyErr) {
        console.warn("[rejectManualPayment] notifyUsers warning", (notifyErr as Error).message);
      }
    }

    const { data: updatedOrder } = await supabaseAdmin
      .from("orders")
      .select("*")
      .eq("id", payment.order_id)
      .single();
    return updatedOrder ?? { ...existingOrder, status: "pending" };
  });


