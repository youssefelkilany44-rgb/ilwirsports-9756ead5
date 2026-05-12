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
    (d: { session_id: string; receipt_url: string; receipt_path: string; notes?: string }) =>
      z
        .object({
          session_id: z.string().uuid(),
          receipt_url: z.string().url().max(1000),
          receipt_path: z.string().min(3).max(500),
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

/** Host approves / rejects a payment row. */
export const decidePayment = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { payment_id: string; decision: "approved" | "rejected" }) =>
    z
      .object({
        payment_id: z.string().uuid(),
        decision: z.enum(["approved", "rejected"]),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as any;
    // Verify host
    const { data: pay } = await supabase
      .from("participant_payments")
      .select("session_id, sessions:session_id(host_id)")
      .eq("id", data.payment_id)
      .single();
    if (!pay || (pay as any).sessions.host_id !== userId) throw new Error("Not the host");
    const { error } = await supabase
      .from("participant_payments")
      .update({
        status: data.decision,
        approved_by: userId,
        approved_at: new Date().toISOString(),
      })
      .eq("id", data.payment_id);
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
