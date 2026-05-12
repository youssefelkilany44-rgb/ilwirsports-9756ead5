/**
 * Host operations — dashboard data + live polls.
 * All functions verify the caller is the session host.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

async function assertHost(supabase: any, userId: string, sessionId: string) {
  const { data, error } = await supabase
    .from("sessions")
    .select("id, host_id, title, start_at, capacity, fee_cents, currency")
    .eq("id", sessionId)
    .single();
  if (error || !data) throw new Error("Session not found");
  if (data.host_id !== userId) throw new Error("Not the host");
  return data;
}

/** Aggregated dashboard payload: participants, payments, recent XP, polls. */
export const getHostDashboard = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { session_id: string }) =>
    z.object({ session_id: z.string().uuid() }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as any;
    const session = await assertHost(supabase, userId, data.session_id);

    const [participantsRes, paymentsRes, xpRes, pollsRes] = await Promise.all([
      supabase
        .from("session_participants")
        .select(
          "id, user_id, status, joined_at, profiles:user_id(display_name, avatar_url, username)",
        )
        .eq("session_id", data.session_id)
        .order("joined_at", { ascending: true }),
      supabase
        .from("participant_payments")
        .select("id, user_id, status, method, amount_cents, created_at")
        .eq("session_id", data.session_id),
      supabase
        .from("xp_events")
        .select("id, user_id, amount, reason, created_at, metadata")
        .eq("ref_type", "session")
        .eq("ref_id", data.session_id)
        .order("created_at", { ascending: false })
        .limit(40),
      supabase
        .from("session_polls")
        .select(
          "id, question, options, closes_at, created_at, session_poll_votes(option_index, user_id)",
        )
        .eq("session_id", data.session_id)
        .order("created_at", { ascending: false }),
    ]);

    const participants = participantsRes.data ?? [];
    const payments = paymentsRes.data ?? [];
    const grouped = {
      joined: participants.filter((p: any) => p.status === "joined"),
      attended: participants.filter((p: any) => p.status === "attended"),
      waitlist: participants.filter((p: any) => p.status === "waitlist"),
      cancelled: participants.filter((p: any) => p.status === "cancelled"),
    };
    const paymentSummary = {
      pending: payments.filter((p: any) => p.status === "pending").length,
      approved: payments.filter((p: any) => p.status === "approved").length,
      rejected: payments.filter((p: any) => p.status === "rejected").length,
      totalCents: payments
        .filter((p: any) => p.status === "approved")
        .reduce((a: number, p: any) => a + (p.amount_cents ?? 0), 0),
    };

    return {
      session,
      grouped,
      paymentSummary,
      xpFeed: xpRes.data ?? [],
      polls: (pollsRes.data ?? []).map((p: any) => {
        const votes: any[] = p.session_poll_votes ?? [];
        const counts: number[] = (p.options as string[]).map(
          (_o, i) => votes.filter((v) => v.option_index === i).length,
        );
        return {
          id: p.id,
          question: p.question,
          options: p.options,
          closes_at: p.closes_at,
          created_at: p.created_at,
          counts,
          total: votes.length,
        };
      }),
    };
  });

/** Host creates a new live poll. */
export const createSessionPoll = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    (d: {
      session_id: string;
      question: string;
      options: string[];
      closes_in_min?: number;
    }) =>
      z
        .object({
          session_id: z.string().uuid(),
          question: z.string().trim().min(3).max(200),
          options: z.array(z.string().trim().min(1).max(80)).min(2).max(6),
          closes_in_min: z.number().int().min(1).max(240).optional(),
        })
        .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as any;
    await assertHost(supabase, userId, data.session_id);
    const closes_at = data.closes_in_min
      ? new Date(Date.now() + data.closes_in_min * 60_000).toISOString()
      : null;
    const { data: row, error } = await supabase
      .from("session_polls")
      .insert({
        session_id: data.session_id,
        created_by: userId,
        question: data.question,
        options: data.options,
        closes_at,
      })
      .select("id")
      .single();
    if (error) throw new Error(error.message);
    return row;
  });

/** Participant or host casts a vote. */
export const voteSessionPoll = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { poll_id: string; option_index: number }) =>
    z
      .object({
        poll_id: z.string().uuid(),
        option_index: z.number().int().min(0).max(5),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as any;
    const { error } = await supabase
      .from("session_poll_votes")
      .upsert(
        {
          poll_id: data.poll_id,
          user_id: userId,
          option_index: data.option_index,
        },
        { onConflict: "poll_id,user_id" },
      );
    if (error) throw new Error(error.message);
    return { ok: true };
  });
