import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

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
    const { data: sess } = await supabase
      .from("sessions")
      .select("host_id, fee_cents")
      .eq("id", data.session_id)
      .single();
    if (!sess || sess.host_id !== userId) throw new Error("Not the host");
    const method = data.method ?? "venue";
    const targetUser = data.participant_id ?? userId;
    const isUpload = method === "upload";
    const { data: row, error } = await supabase
      .from("participant_payments")
      .insert({
        session_id: data.session_id,
        user_id: targetUser,
        method,
        status: "pending",
        amount_cents: sess.fee_cents ?? 0,
        receipt_url: isUpload
          ? "https://placehold.co/600x800/png?text=Demo+Receipt"
          : null,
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
    const { data: sess } = await supabase
      .from("sessions")
      .select("host_id")
      .eq("id", data.session_id)
      .single();
    if (!sess || sess.host_id !== userId) throw new Error("Not the host");
    const { data: removed, error } = await supabase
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
    const { data: sess } = await supabase
      .from("sessions")
      .select("host_id")
      .eq("id", data.session_id)
      .single();
    if (!sess || sess.host_id !== userId) throw new Error("Not the host");
    const { data: rows, error } = await supabase
      .from("session_participants")
      .select("user_id, profiles:user_id(display_name, username, avatar_url)")
      .eq("session_id", data.session_id)
      .in("status", ["joined", "attended"]);
    if (error) throw new Error(error.message);
    return rows ?? [];
  });

/** Mark Pay-at-Venue. Creates pending row, no receipt. */
export const choosePayAtVenue = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { session_id: string }) =>
    z.object({ session_id: z.string().uuid() }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as any;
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
          receipt_url: z.string().url().max(1000),
          receipt_path: z.string().min(3).max(500),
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
    const { data: row, error } = await supabase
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
        },
        { onConflict: "session_id,user_id" },
      )
      .select("*")
      .single();
    if (error) throw new Error(error.message);
    return row;
  });

/** Host: list all payment rows for a hosted session. */
export const listSessionPayments = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { session_id: string }) =>
    z.object({ session_id: z.string().uuid() }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as any;
    const { data: sess } = await supabase
      .from("sessions")
      .select("host_id")
      .eq("id", data.session_id)
      .single();
    if (!sess || sess.host_id !== userId) throw new Error("Not the host");
    const { data: rows, error } = await supabase
      .from("participant_payments")
      .select(
        "*, profiles:user_id(display_name, avatar_url, username)",
      )
      .eq("session_id", data.session_id)
      .order("created_at", { ascending: false });
    if (error) throw new Error(error.message);
    return rows ?? [];
  });

/** Generate an AI-polished system message for a payment moderation event. */
async function aiSystemMessage(
  action: "approved" | "rejected" | "reupload_requested",
  reason?: string,
): Promise<string> {
  const fallback =
    action === "approved"
      ? "Your payment has been verified successfully. You're confirmed for the session."
      : action === "rejected"
        ? `Your payment proof could not be verified${reason ? ` — ${reason}.` : "."} Please contact the host if you believe this is an error.`
        : `Please upload a clearer payment screenshot${reason ? ` — ${reason}.` : "."}`;
  const apiKey = process.env.LOVABLE_API_KEY;
  if (!apiKey) return fallback;
  try {
    const prompt = `You are a luxury sports platform assistant writing a single short system message (max 220 chars, no emoji, warm but concise) to a participant whose payment was just ${action.replace("_", " ")}${reason ? ` for the reason: "${reason}"` : ""}. Address them in second person. No greeting, no signoff.`;
    const res = await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: "google/gemini-3-flash-preview",
        messages: [{ role: "user", content: prompt }],
      }),
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return fallback;
    const j = await res.json();
    const text = j?.choices?.[0]?.message?.content?.trim();
    return text && text.length > 4 ? text.slice(0, 280) : fallback;
  } catch {
    return fallback;
  }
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
        .refine(
          (v) => v.decision === "approved" || (v.reason && v.reason.length >= 3),
          { message: "A reason is required to reject or request a re-upload" },
        )
        .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as any;
    const { data: pay } = await supabase
      .from("participant_payments")
      .select("session_id, user_id, status, sessions:session_id(host_id, title)")
      .eq("id", data.payment_id)
      .single();
    if (!pay || (pay as any).sessions.host_id !== userId)
      throw new Error("Not the host");
    const previousStatus = pay.status as string;
    const patch: any = {
      status: data.decision,
      approved_by: userId,
      approved_at: new Date().toISOString(),
    };
    if (data.decision !== "approved")
      patch.rejection_reason = data.reason ?? null;
    const { error } = await supabase
      .from("participant_payments")
      .update(patch)
      .eq("id", data.payment_id);
    if (error) throw new Error(error.message);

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

    // Legacy refund-events row for backwards compat
    await supabase.from("payment_refund_events").insert({
      payment_id: data.payment_id,
      action: data.decision,
      actor_id: userId,
      note: data.reason ?? null,
    });

    // AI-polished system chat message
    const aiBody = await aiSystemMessage(data.decision, data.reason);
    await supabase.from("payment_messages").insert({
      session_id: pay.session_id,
      participant_id: pay.user_id,
      sender_id: userId,
      kind: "system",
      body: aiBody,
    });

    // Notification to participant
    const notifTitle =
      data.decision === "approved"
        ? "Payment approved"
        : data.decision === "rejected"
          ? "Payment rejected"
          : "Re-upload required";
    await supabase.from("notifications").insert({
      user_id: pay.user_id,
      type: `payment_${data.decision}`,
      title: notifTitle,
      body: aiBody,
      link: `/sessions/${pay.session_id}`,
    });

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
    const { data: sess } = await supabase
      .from("sessions")
      .select("host_id")
      .eq("id", data.session_id)
      .single();
    if (!sess || sess.host_id !== userId) throw new Error("Not the host");
    const { data: rows, error } = await supabase
      .from("payment_audit_logs")
      .select(
        "*, actor:actor_id(display_name, username), payment:payment_id(user_id, profiles:user_id(display_name, username))",
      )
      .eq("session_id", data.session_id)
      .order("created_at", { ascending: false })
      .limit(100);
    if (error) throw new Error(error.message);
    return rows ?? [];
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
    if (pay.status !== "approved")
      throw new Error("Only approved payments can request a refund");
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
    await supabase.from("payment_messages").insert({
      session_id: pay.session_id,
      participant_id: userId,
      sender_id: userId,
      kind: "system",
      body: `Refund requested: ${data.reason}`,
    });
    return { ok: true };
  });

/** Host marks a refund as processed (manual settlement outside the app). */
export const processRefund = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    (d: { payment_id: string; amount_cents: number; note?: string }) =>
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
    if (!pay || (pay as any).sessions.host_id !== userId)
      throw new Error("Not the host");
    const { error } = await supabase
      .from("participant_payments")
      .update({
        status: "refunded",
        refund_amount_cents: data.amount_cents,
        refunded_at: new Date().toISOString(),
      })
      .eq("id", data.payment_id);
    if (error) throw new Error(error.message);
    await supabase.from("payment_refund_events").insert({
      payment_id: data.payment_id,
      action: "refunded",
      actor_id: userId,
      note: data.note ?? null,
      amount_cents: data.amount_cents,
    });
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
    const { error } = await supabase
      .from("payment_message_reports")
      .upsert(
        {
          message_id: data.message_id,
          reporter_id: userId,
          reason: data.reason,
        },
        { onConflict: "message_id,reporter_id" },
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
