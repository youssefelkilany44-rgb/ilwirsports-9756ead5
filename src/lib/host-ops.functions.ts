/**
 * Host operations — dashboard data + live polls.
 * All functions verify the caller is the session host.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { fetchProfilesByIds, sortByProfileCompleteness } from "@/lib/profile-cache.server";
import { recordRefundLedgerRow } from "@/lib/payment-rpc";
import { splitHostFromRoster } from "@/lib/session-roster";
import { csvSpreadsheetCell } from "@/lib/csv-safe";

async function assertHost(_supabase: any, userId: string, sessionId: string) {
  // Authorization must not depend on RLS row visibility. Use the service-role
  // admin client so a transient auth.uid() gap or read-replica lag can never
  // masquerade as a 404. The host check runs in-code below.
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const admin = supabaseAdmin as any;
  const { data, error } = await admin
    .from("sessions")
    .select(
      "id, host_id, title, start_at, capacity, fee_cents, currency, include_host, sport_id, sports(name)",
    )
    .eq("id", sessionId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) throw new Error("Session not found");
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
    // PATCH-20: pay-as-you-play bookings. The roster query never read this table,
    // which is why the console could only ever say "no payment row". Empty for any
    // session that is not pay-as-you-play, so standard sessions pay nothing extra.
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const splitAdmin = supabaseAdmin as any;
    const [splitBookingsRes, splitConfigRes] = await Promise.all([
      splitAdmin
        .from("session_split_halves_bookings")
        .select("user_id, halves_selected, amount_cents_snapshot, selected_at")
        .eq("session_id", data.session_id),
      splitAdmin
        .from("session_split_halves")
        .select("halves_count")
        .eq("session_id", data.session_id)
        .maybeSingle(),
    ]);

    const [participantsRes, paymentsRes, xpRes, pollsRes, scansRes, hostProfRes, noShowAuditRes] =
      await Promise.all([
        supabase
          .from("session_participants")
          // attended_at is the canonical QR-backed evidence; the roster chip
          // must be able to tell verified check-ins from host-attested rows.
          .select("id, user_id, status, joined_at, attended_at")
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
          .select("id, user_id, created_at")
          .eq("ref_type", "session")
          .eq("ref_id", data.session_id)
          .eq("reason", "session_attended")
          .order("created_at", { ascending: false })
          .limit(8),
        supabase
          .from("profiles")
          .select("id, display_name, username, avatar_url, display_tier, is_verified")
          .eq("id", session.host_id)
          .maybeSingle(),
        supabase
          .from("attendance_audit_log")
          .select("participant_id, note, created_at")
          .eq("session_id", data.session_id)
          .eq("action", "no_show")
          .order("created_at", { ascending: false }),
      ]);

    const rawParticipants = participantsRes.data ?? [];
    // FR-010 / contract C1: the host is shown once, in the host slot, and never
    // counted again as a player — even when the host holds their own row.
    const { players: nonHostParticipants } = splitHostFromRoster(
      rawParticipants as Array<{ user_id?: string | null }>,
      session.host_id,
    );
    const rawScans = scansRes.data ?? [];
    // Hydrate profiles via cached helper instead of PostgREST FK embeds.
    const profileIds = Array.from(
      new Set(
        [
          ...nonHostParticipants.map((p: any) => p.user_id),
          ...rawScans.map((r: any) => r.user_id),
        ].filter((x): x is string => !!x),
      ),
    );
    const profById = profileIds.length
      ? await fetchProfilesByIds(supabase, profileIds)
      : new Map<string, any>();
    // Attach no-show marker per participant id from audit log.
    const noShowByPart = new Map<string, { note: string | null; at: string }>();
    for (const a of (noShowAuditRes.data ?? []) as any[]) {
      if (!noShowByPart.has(a.participant_id)) {
        noShowByPart.set(a.participant_id, { note: a.note, at: a.created_at });
      }
    }
    const participants = nonHostParticipants.map((p: any) => ({
      ...p,
      profiles: profById.get(p.user_id) ?? null,
      no_show: noShowByPart.has(p.id),
      no_show_note: noShowByPart.get(p.id)?.note ?? null,
    }));
    const payments = paymentsRes.data ?? [];
    // Sort each group so participants with complete profile data appear first.
    const grouped = {
      joined: sortByProfileCompleteness(
        participants.filter((p: any) => p.status === "joined" && !p.no_show),
      ),
      attended: sortByProfileCompleteness(participants.filter((p: any) => p.status === "attended")),
      waitlist: sortByProfileCompleteness(participants.filter((p: any) => p.status === "waitlist")),
      cancelled: sortByProfileCompleteness(
        participants.filter(
          (p: any) => p.status === "cancelled" || p.status === "left" || p.status === "kicked",
        ),
      ),
      noShow: sortByProfileCompleteness(
        participants.filter((p: any) => p.no_show && p.status !== "attended"),
      ),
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
    const expectedCount = grouped.joined.length + grouped.attended.length + grouped.noShow.length;
    const attendanceRate = expectedCount ? Math.round((attendedCount / expectedCount) * 100) : 0;
    const noShowCount = grouped.noShow.length;

    const hostProfile = (hostProfRes as any).data ?? null;
    return {
      session,
      hostProfile,
      grouped,
      paymentSummary,
      payments,
      splitBookings: splitBookingsRes.data ?? [],
      splitHalvesCount: Number(splitConfigRes.data?.halves_count ?? 0),
      attendanceRate,
      noShowCount,
      recentScans: rawScans.map((r: any) => ({
        id: r.id,
        user_id: r.user_id,
        created_at: r.created_at,
        profile: r.user_id ? (profById.get(r.user_id) ?? null) : null,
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
    (d: { session_id: string; question: string; options: string[]; closes_in_min?: number }) =>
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
  .inputValidator((d: { poll_id: string }) => z.object({ poll_id: z.string().uuid() }).parse(d))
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
      const votes = counts.find((c) => c.option_index === i)?.votes ?? 0;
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
  .inputValidator((d: { poll_id: string }) => z.object({ poll_id: z.string().uuid() }).parse(d))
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
  .inputValidator((d: { poll_id: string }) => z.object({ poll_id: z.string().uuid() }).parse(d))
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
      ["Question", row.question].map(csvSpreadsheetCell).join(","),
      ["Total votes", total].map(csvSpreadsheetCell).join(","),
      ["Closed at", row.closed_at ?? ""].map(csvSpreadsheetCell).join(","),
      "",
      ["Option", "Votes", "Percent"].join(","),
      ...opts.map((label, i) => {
        const votes = counts.find((c) => c.option_index === i)?.votes ?? 0;
        const pct = total ? ((votes / total) * 100).toFixed(1) : "0.0";
        return [label, votes, `${pct}%`].map(csvSpreadsheetCell).join(",");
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
    const { error } = await supabase.from("session_poll_votes").upsert(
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

/** Host export — CSV of attendance: participants + recent scans + audit log. */
export const exportAttendanceCsv = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { session_id: string }) =>
    z.object({ session_id: z.string().uuid() }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as any;
    const session = await assertHost(supabase, userId, data.session_id);

    const [partsRes, scansRes, auditRes] = await Promise.all([
      supabase
        .from("session_participants")
        .select("id, user_id, status, joined_at")
        .eq("session_id", data.session_id)
        .order("joined_at", { ascending: true }),
      supabase
        .from("xp_events")
        .select("user_id, created_at")
        .eq("ref_type", "session")
        .eq("ref_id", data.session_id)
        .eq("reason", "session_attended")
        .order("created_at", { ascending: false }),
      supabase
        .from("attendance_audit_log")
        .select("created_at, action, previous_status, new_status, note, actor_id, participant_id")
        .eq("session_id", data.session_id)
        .order("created_at", { ascending: false }),
    ]);

    // Hydrate profiles via cache for both participants and scans.
    const exportProfileIds = Array.from(
      new Set(
        [
          ...((partsRes.data ?? []) as any[]).map((p) => p.user_id),
          ...((scansRes.data ?? []) as any[]).map((s) => s.user_id),
        ].filter((x): x is string => !!x),
      ),
    );
    const exportProfById = exportProfileIds.length
      ? await fetchProfilesByIds(supabase, exportProfileIds)
      : new Map<string, any>();

    const escape = (v: any) => {
      let s = v == null ? "" : String(v);
      if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
      return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const sectionTitle = (t: string) => [`# ${t}`].join("");

    const lines: string[] = [];
    lines.push(sectionTitle(`Session: ${session.title}`));
    lines.push(`# Start: ${session.start_at ?? ""}`);
    lines.push(`# Exported: ${new Date().toISOString()}`);
    lines.push("");
    lines.push(sectionTitle("Participants"));
    lines.push(["Name", "Username", "Status", "Joined at"].join(","));
    for (const p of partsRes.data ?? []) {
      const prof = (exportProfById.get((p as any).user_id) ?? {}) as any;
      lines.push(
        [
          escape(prof.display_name ?? ""),
          escape(prof.username ?? ""),
          escape(p.status),
          escape(p.joined_at),
        ].join(","),
      );
    }
    lines.push("");
    lines.push(sectionTitle("Scans (attendance confirmations)"));
    lines.push(["Name", "Username", "Scanned at"].join(","));
    for (const s of scansRes.data ?? []) {
      const prof = (exportProfById.get((s as any).user_id) ?? {}) as any;
      lines.push(
        [escape(prof.display_name ?? ""), escape(prof.username ?? ""), escape(s.created_at)].join(
          ",",
        ),
      );
    }
    lines.push("");
    lines.push(sectionTitle("Manual reconciliation audit"));
    lines.push(["When", "Action", "Previous", "New", "Note", "Actor"].join(","));
    for (const a of auditRes.data ?? []) {
      lines.push(
        [
          escape(a.created_at),
          escape(a.action),
          escape(a.previous_status ?? ""),
          escape(a.new_status ?? ""),
          escape(a.note ?? ""),
          escape(a.actor_id),
        ].join(","),
      );
    }

    return {
      csv: lines.join("\n"),
      filename: `attendance-${data.session_id}.csv`,
    };
  });

/** Host audit log — recent reconciliation entries with actor + participant names. */
export const getAttendanceAuditLog = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { session_id: string; limit?: number }) =>
    z
      .object({
        session_id: z.string().uuid(),
        limit: z.number().int().min(1).max(100).optional(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as any;
    await assertHost(supabase, userId, data.session_id);

    const { data: rows, error } = await supabase
      .from("attendance_audit_log")
      .select(
        "id, created_at, action, previous_status, new_status, note, source, actor_id, participant_id",
      )
      .eq("session_id", data.session_id)
      .order("created_at", { ascending: false })
      .limit(data.limit ?? 30);
    if (error) throw new Error(error.message);

    const actorIds = Array.from(new Set((rows ?? []).map((r: any) => r.actor_id).filter(Boolean)));
    const partIds = Array.from(
      new Set((rows ?? []).map((r: any) => r.participant_id).filter(Boolean)),
    );

    const partsRes = partIds.length
      ? await supabase.from("session_participants").select("id, user_id").in("id", partIds)
      : { data: [] as any[] };

    const partMap = new Map((partsRes.data ?? []).map((p: any) => [p.id, p]));
    const partUserIds = (partsRes.data ?? [])
      .map((p: any) => p.user_id)
      .filter((x: any): x is string => !!x);

    const profileIds = Array.from(new Set([...actorIds, ...partUserIds] as string[]));
    const profById = profileIds.length
      ? await fetchProfilesByIds(supabase, profileIds)
      : new Map<string, any>();

    const entries = (rows ?? []).map((r: any) => {
      const part: any = partMap.get(r.participant_id);
      const actor: any = r.actor_id ? profById.get(r.actor_id) : null;
      const partProf: any = part?.user_id ? profById.get(part.user_id) : null;
      return {
        id: r.id,
        created_at: r.created_at,
        action: r.action,
        previous_status: r.previous_status,
        new_status: r.new_status,
        note: r.note,
        source: r.source,
        actor_name: actor?.display_name ?? actor?.username ?? "Host",
        participant_name: partProf?.display_name ?? partProf?.username ?? "Participant",
      };
    });

    return { entries };
  });

/** Host reconcile — bulk mark participants as attended (with audit). */
export const reconcileAttendance = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { session_id: string; participant_ids: string[]; note?: string }) =>
    z
      .object({
        session_id: z.string().uuid(),
        participant_ids: z.array(z.string().uuid()).min(1).max(100),
        note: z.string().trim().max(280).optional(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as any;
    await assertHost(supabase, userId, data.session_id);

    const { data: parts, error: pErr } = await supabase
      .from("session_participants")
      .select("id, user_id, status")
      .eq("session_id", data.session_id)
      .in("id", data.participant_ids);
    if (pErr) throw new Error(pErr.message);

    const updated: string[] = [];
    const skipped: { id: string; reason: string }[] = [];
    for (const p of parts ?? []) {
      if (p.status === "attended") {
        skipped.push({ id: p.id, reason: "already_attended" });
        continue;
      }
      const { data: unlocked } = await supabase.rpc("is_session_unlocked", {
        _session_id: data.session_id,
        _user_id: p.user_id,
      });
      if (!unlocked) {
        skipped.push({ id: p.id, reason: "not_unlocked" });
        continue;
      }
      const { error: uErr } = await supabase
        .from("session_participants")
        .update({ status: "attended" })
        .eq("id", p.id);
      if (uErr) {
        skipped.push({ id: p.id, reason: uErr.message });
        continue;
      }
      await supabase.from("attendance_audit_log").insert({
        session_id: data.session_id,
        participant_id: p.id,
        actor_id: userId,
        action: "manual_check_in",
        previous_status: p.status,
        new_status: "attended",
        note: data.note ?? null,
        source: "host_reconcile",
      });
      updated.push(p.id);
    }

    return { updated, skipped };
  });

/** Host marks a participant as a no-show. Writes an audit-log entry with
 *  action='no_show'. Leaves session_participants.status as 'joined' so the
 *  canonical reputation DIS axis (joined-minus-attended in the last 60d)
 *  keeps counting the row — no parallel signal. */
export const markNoShow = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { session_id: string; participant_id: string; note?: string }) =>
    z
      .object({
        session_id: z.string().uuid(),
        participant_id: z.string().uuid(),
        note: z.string().trim().max(280).optional(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as any;
    await assertHost(supabase, userId, data.session_id);
    const { data: p, error } = await supabase
      .from("session_participants")
      .select("id, status, user_id, session_id")
      .eq("id", data.participant_id)
      .eq("session_id", data.session_id)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!p) throw new Error("Participant not found");
    if (p.user_id === userId) throw new Error("Cannot no-show the host");
    if (p.status === "attended") {
      throw new Error("Already marked attended — cannot flip to no-show");
    }
    const { error: aErr } = await supabase.from("attendance_audit_log").insert({
      session_id: data.session_id,
      participant_id: p.id,
      actor_id: userId,
      action: "no_show",
      previous_status: p.status,
      new_status: p.status,
      note: data.note ?? null,
      source: "host_action",
    });
    if (aErr) throw new Error(aErr.message);
    return { ok: true };
  });

/**
 * Host manual attendance OVERRIDE — keyed by userId (not participant_id).
 * Purpose: the player showed up but QR/camera failed, so neither scan nor
 * self-check-in worked. Unlike reconcileAttendance, this deliberately does
 * NOT require is_session_unlocked — bypassing the unlock gate is the point.
 * Writes attendance_audit_log with source='host_override' so overrides are
 * distinguishable from scans and bulk reconciliation in audit review.
 */
export const markParticipantAttended = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { sessionId: string; userId: string; note?: string }) =>
    z
      .object({
        sessionId: z.string().uuid(),
        userId: z.string().uuid(),
        note: z.string().trim().max(280).optional(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as any;
    await assertHost(supabase, userId, data.sessionId);
    const { data: p, error } = await supabase
      .from("session_participants")
      .select("id, status, user_id")
      .eq("session_id", data.sessionId)
      .eq("user_id", data.userId)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!p) throw new Error("Participant not found");
    if ((p.status as string) === "attended") return { ok: true, alreadyAttended: true };

    const { error: uErr } = await supabase
      .from("session_participants")
      .update({ status: "attended" })
      .eq("id", p.id);
    if (uErr) throw new Error(uErr.message);

    await supabase.from("attendance_audit_log").insert({
      session_id: data.sessionId,
      participant_id: p.id,
      actor_id: userId,
      action: "manual_check_in",
      previous_status: p.status,
      new_status: "attended",
      note: data.note ?? null,
      source: "host_override",
    });
    return { ok: true };
  });

/**
 * Host no-show by userId. Discipline signal WITHOUT a parallel rating store:
 * the canonical reliability axis (reputation-compute DIS) derives penalties
 * from joined-minus-attended rows in session_participants — this fn only
 * stamps the audit trail (action='no_show') that the dashboard renders.
 * Attended rows can never be flipped (protects earned XP/check-in truth).
 */
export const markParticipantNoShow = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { sessionId: string; userId: string; note?: string }) =>
    z
      .object({
        sessionId: z.string().uuid(),
        userId: z.string().uuid(),
        note: z.string().trim().max(280).optional(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as any;
    await assertHost(supabase, userId, data.sessionId);
    const { data: p, error } = await supabase
      .from("session_participants")
      .select("id, status, user_id")
      .eq("session_id", data.sessionId)
      .eq("user_id", data.userId)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!p) throw new Error("Participant not found");
    if (p.user_id === userId) throw new Error("Cannot no-show the host");
    if ((p.status as string) === "attended") {
      throw new Error("Already marked attended — cannot flip to no-show");
    }
    // Contract C5: a second tap is a no-op. The audit trail is the record, so
    // it must not gain a duplicate row when the host double-taps.
    const { count: alreadyLogged } = await supabase
      .from("attendance_audit_log")
      .select("id", { count: "exact", head: true })
      .eq("session_id", data.sessionId)
      .eq("participant_id", p.id)
      .eq("action", "no_show");
    if ((alreadyLogged ?? 0) > 0) {
      return { ok: true, alreadyRecorded: true };
    }
    const { error: aErr } = await supabase.from("attendance_audit_log").insert({
      session_id: data.sessionId,
      participant_id: p.id,
      actor_id: userId,
      action: "no_show",
      previous_status: p.status,
      new_status: p.status,
      note: data.note ?? null,
      source: "host_action",
    });
    if (aErr) throw new Error(aErr.message);
    return { ok: true };
  });

/**
 * Host-initiated MANUAL REFUND LEDGER entry for a paid participant.
 *
 * Guarantees:
 *  - Host-gated; the target must hold an APPROVED participant_payments row.
 *  - Append-only `payment_refund_events` row (action='manual_host_refund')
 *    with the reason — the ledger of record for money owed.
 *  - Payment status moves to 'refund_requested' (+refund_reason) so the ADMIN
 *    refund funnel — the only settlement authority — picks it up. This fn
 *    NEVER moves money itself.
 *  - Idempotent at the ledger level: NOT EXISTS per (payment_id, action)
 *    means a double-tap cannot double-record an obligation.
 *  - Fires the ATOMIC promote_next_waitlist_player RPC afterwards: it
 *    row-locks the session and only promotes when a seat is genuinely free,
 *    so invoking it here is always safe. Graceful no-op when the migration
 *    isn't applied yet (preview envs).
 */
export const issueManualRefund = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { sessionId: string; userId: string; reason: string }) =>
    z
      .object({
        sessionId: z.string().uuid(),
        userId: z.string().uuid(),
        reason: z.string().trim().min(3).max(500),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as any;
    const session = await assertHost(supabase, userId, data.sessionId);

    const { data: pay, error: payErr } = await supabase
      .from("participant_payments")
      .select("id, status, amount_cents")
      .eq("session_id", data.sessionId)
      .eq("user_id", data.userId)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (payErr) throw new Error(payErr.message);
    if (!pay) throw new Error("No payment record for this participant");

    // Idempotency: skip if this payment already carries a manual refund entry.
    // This must run BEFORE the approved-status guard: the first tap moves the
    // payment to `refund_requested`, so a second tap would otherwise fail with
    // "only approved payments can be refunded" instead of being a no-op.
    const { count } = await supabase
      .from("payment_refund_events")
      .select("id", { count: "exact", head: true })
      .eq("payment_id", pay.id)
      .eq("action", "manual_host_refund");
    if ((count ?? 0) > 0) {
      return { ok: true, alreadyIssued: true };
    }

    if ((pay.status as string) !== "approved") {
      throw new Error(`Only approved payments can be refunded (current: ${pay.status})`);
    }

    // Ledger row first, through the host-gated RPC. The direct insert it replaces
    // was refused by RLS (no host INSERT policy), so this action failed at that
    // line before the migration. requireLedger keeps that: no ledger row, no
    // status change.
    await recordRefundLedgerRow(supabase, {
      payment_id: pay.id,
      action: "manual_host_refund",
      actor_id: userId,
      note: data.reason,
      amount_cents: pay.amount_cents ?? null,
    }, { requireLedger: true });

    // Route into the admin settlement funnel — do NOT self-settle.
    const { error: upErr } = await supabase
      .from("participant_payments")
      .update({ status: "refund_requested", refund_reason: data.reason })
      .eq("id", pay.id);
    if (upErr) throw new Error(upErr.message);

    {
      const { notifyAdminsOfRefundRequest } = await import("@/lib/refund-request-notify.server");
      await notifyAdminsOfRefundRequest("host_request", pay.id, data.reason);
    }

    // Free-seat promotion attempt: atomic + capacity-guarded inside the RPC.
    let promotedUserId: string | null = null;
    try {
      // service_role only: authenticated EXECUTE was revoked (any signed-in user
      // could trigger promotions). The host was authorised above.
      const { supabaseAdmin: promoAdmin } = await import("@/integrations/supabase/client.server");
      const { data: promotedId, error: promoErr } = await (promoAdmin as any).rpc(
        "promote_next_waitlist_player" as never,
        { p_session_id: data.sessionId } as never,
      );
      if (promoErr) {
        const code = (promoErr as { code?: string }).code ?? "";
        if (!["PGRST202", "42883", "42704"].includes(code)) {
          console.warn("[issueManualRefund] waitlist promotion failed:", promoErr.message);
        }
      } else if (typeof promotedId === "string") {
        promotedUserId = promotedId;
        try {
          const { enqueueNotification } = await import("@/lib/notify.server");
          await enqueueNotification({
            userId: promotedUserId,
            category: "session_reminder",
            type: "waitlist_promoted",
            title: "You're in!",
            body: `A spot opened up for ${session?.title ?? "the session"} — you've been promoted from the waitlist.`,
            link: `/sessions/${data.sessionId}`,
            dedupKey: `waitlist-promote:${data.sessionId}:${promotedUserId}`,
            priority: 8,
          });
        } catch {
          /* notification is best-effort */
        }
      }
    } catch (e) {
      console.warn("[issueManualRefund] promotion errored", (e as Error).message);
    }

    // Audit trail on the attendance log too, so the host dashboard timeline
    // shows the refund alongside attendance actions.
    try {
      const { data: p } = await supabase
        .from("session_participants")
        .select("id")
        .eq("session_id", data.sessionId)
        .eq("user_id", data.userId)
        .maybeSingle();
      if (p?.id) {
        await supabase.from("attendance_audit_log").insert({
          session_id: data.sessionId,
          participant_id: p.id,
          actor_id: userId,
          action: "manual_refund_issued",
          previous_status: "approved",
          new_status: "refund_requested",
          note: data.reason,
          source: "host_action",
        });
      }
    } catch (e) {
      console.warn("[issueManualRefund] audit append failed", (e as Error).message);
    }

    return { ok: true, promotedUserId };
  });

/** Host removes a participant. Sets status='kicked', writes an audit entry,
 *  and auto-promotes the oldest waitlist entry to 'joined' (also audited). */
export const removeParticipant = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { session_id: string; participant_id: string; note?: string }) =>
    z
      .object({
        session_id: z.string().uuid(),
        participant_id: z.string().uuid(),
        note: z.string().trim().max(280).optional(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as any;
    await assertHost(supabase, userId, data.session_id);
    const { data: p, error } = await supabase
      .from("session_participants")
      .select("id, status, user_id, session_id")
      .eq("id", data.participant_id)
      .eq("session_id", data.session_id)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!p) throw new Error("Participant not found");
    if (p.user_id === userId) throw new Error("Cannot remove the host");
    // Contract C5: the second tap is a no-op — no second audit row, and no
    // second promotion attempt for the same freed seat.
    if ((p.status as string) === "kicked") {
      return { ok: true, alreadyRemoved: true, promoted: null };
    }
    if ((p.status as string) === "attended") {
      throw new Error("This player has already checked in and cannot be removed.");
    }
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: transitionData, error: transitionErr } = await (supabaseAdmin as any).rpc(
      "release_session_participant_and_promote_waitlist",
      {
        p_session_id: data.session_id,
        p_user_id: p.user_id,
        p_rsvp_at: new Date().toISOString(),
        p_actor_id: userId,
        p_action: "host_kick",
      },
    );
    if (transitionErr) {
      if (transitionErr.code === "55P03") {
        throw new Error("[session_busy_retry] This session is being updated — retry the removal.");
      }
      throw new Error("Could not remove the player. Retry the action.");
    }
    const transition = transitionData as {
      updated?: boolean;
      status?: string | null;
      previous_status?: string | null;
      promoted_user_id?: unknown;
    } | null;
    if (!transition?.updated) {
      if (transition?.status === "kicked" || transition?.status === "left") {
        return { ok: true, alreadyRemoved: true, promoted: null };
      }
      throw new Error("The player's seat changed. Refresh the roster and retry.");
    }
    const prev = transition.previous_status ?? p.status;
    await supabase.from("attendance_audit_log").insert({
      session_id: data.session_id,
      participant_id: p.id,
      actor_id: userId,
      action: "remove",
      previous_status: prev,
      new_status: "kicked",
      note: data.note ?? null,
      source: "host_action",
    });
    // Auto-promote oldest waitlist.
    let promoted: { id: string; user_id: string } | null = null;
    const promotedId = transition.promoted_user_id;
    if (typeof promotedId === "string") {
      const { data: w } = await supabase
        .from("session_participants")
        .select("id, user_id")
        .eq("session_id", data.session_id)
        .eq("user_id", promotedId)
        .maybeSingle();
      if (w) {
        promoted = { id: w.id, user_id: w.user_id };
        await supabase.from("attendance_audit_log").insert({
          session_id: data.session_id,
          participant_id: w.id,
          actor_id: userId,
          action: "waitlist_promote",
          previous_status: "waitlist",
          new_status: "joined",
          note: "Auto-promoted after removal",
          source: "host_action",
        });
        // Notify the promoted player. Bell rows for another user go through the
        // service-role create_notification RPC; the previous direct insert was
        // refused by RLS and its `data` column does not exist.
        const { createBellNotification } = await import("@/lib/bell-notification.server");
        await createBellNotification({
          userId: w.user_id as string,
          type: "session_waitlist_promoted",
          title: "You're in!",
          body: "A spot opened up — you've been promoted from the waitlist.",
          link: `/sessions/${data.session_id}`,
          logTag: "removeParticipant.waitlistPromoted",
        });
      }
    }
    return { ok: true, promoted };
  });
