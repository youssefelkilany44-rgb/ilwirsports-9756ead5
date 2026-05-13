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

    const [participantsRes, paymentsRes, xpRes, pollsRes, scansRes] = await Promise.all([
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
      supabase
        .from("xp_events")
        .select(
          "id, user_id, created_at, profiles:user_id(display_name, avatar_url, username)",
        )
        .eq("ref_type", "session")
        .eq("ref_id", data.session_id)
        .eq("reason", "session_attended")
        .order("created_at", { ascending: false })
        .limit(8),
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

    const attendedCount = grouped.attended.length;
    const expectedCount =
      grouped.joined.length + grouped.attended.length;
    const attendanceRate = expectedCount
      ? Math.round((attendedCount / expectedCount) * 100)
      : 0;
    const noShowCount = Math.max(
      0,
      grouped.joined.length, // joined never marked attended after start
    );

    return {
      session,
      grouped,
      paymentSummary,
      payments,
      attendanceRate,
      noShowCount,
      recentScans: (scansRes.data ?? []).map((r: any) => ({
        id: r.id,
        user_id: r.user_id,
        created_at: r.created_at,
        profile: r.profiles ?? null,
      })),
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

/** Detailed results for a single poll (host-or-participant view). */
export const getPollResults = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { poll_id: string }) =>
    z.object({ poll_id: z.string().uuid() }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase } = context as any;
    const { data: row, error } = await supabase
      .from("session_poll_results")
      .select("*")
      .eq("poll_id", data.poll_id)
      .single();
    if (error) throw new Error(error.message);
    const opts: string[] = (row.options as string[]) ?? [];
    const counts: { option_index: number; votes: number }[] = row.counts ?? [];
    const total: number = row.total_votes ?? 0;
    const breakdown = opts.map((label, i) => {
      const votes =
        counts.find((c) => c.option_index === i)?.votes ?? 0;
      return {
        index: i,
        label,
        votes,
        pct: total ? Math.round((votes / total) * 1000) / 10 : 0,
      };
    });
    const winnerVotes = Math.max(0, ...breakdown.map((b) => b.votes));
    return {
      poll_id: row.poll_id,
      session_id: row.session_id,
      question: row.question,
      closes_at: row.closes_at,
      closed_at: row.closed_at,
      total,
      breakdown: breakdown.map((b) => ({
        ...b,
        winner: total > 0 && b.votes === winnerVotes,
      })),
    };
  });

/** Host closes a poll (no further votes accepted). */
export const closePoll = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { poll_id: string }) =>
    z.object({ poll_id: z.string().uuid() }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase } = context as any;
    const { error } = await supabase.rpc("close_session_poll", {
      _poll_id: data.poll_id,
    });
    if (error) throw new Error(error.message);
    return { ok: true };
  });

/** Host export — CSV string of poll vote breakdown. */
export const exportPollSummary = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { poll_id: string }) =>
    z.object({ poll_id: z.string().uuid() }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as any;
    const { data: row, error } = await supabase
      .from("session_poll_results")
      .select("*, session_polls!inner(session_id)")
      .eq("poll_id", data.poll_id)
      .single();
    if (error) throw new Error(error.message);
    await assertHost(supabase, userId, row.session_id);
    const opts: string[] = (row.options as string[]) ?? [];
    const counts: { option_index: number; votes: number }[] = row.counts ?? [];
    const total: number = row.total_votes ?? 0;
    const lines = [
      ["Question", row.question].join(","),
      ["Total votes", String(total)].join(","),
      ["Closed at", row.closed_at ?? ""].join(","),
      "",
      ["Option", "Votes", "Percent"].join(","),
      ...opts.map((label, i) => {
        const votes = counts.find((c) => c.option_index === i)?.votes ?? 0;
        const pct = total ? ((votes / total) * 100).toFixed(1) : "0.0";
        return [
          `"${label.replace(/"/g, '""')}"`,
          String(votes),
          `${pct}%`,
        ].join(",");
      }),
    ];
    return { csv: lines.join("\n"), filename: `poll-${data.poll_id}.csv` };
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
