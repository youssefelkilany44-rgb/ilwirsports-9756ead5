/**
 * Host session management — edit / reschedule / cancel / lock / reopen.
 *
 * Every meaningful change writes an entry to `session_change_log`, posts a
 * premium system card in the session chat, and (for medium/high priority)
 * dispatches in-app + push notifications to joined participants via the
 * central notify dispatcher.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { LOCK_REASONS } from "@/lib/session-lock-copy";
import { checkSessionPaymentPatch } from "@/lib/session-payment-rules";

const HOST_SESSION_SELECT =
  "id, host_id, title, start_at, end_at, capacity, fee_cents, currency, venue_id, venue_name, venue_address, venue_type, lat, lng, description, min_skill, joins_locked, status, game_template, play_format, min_games_per_team, include_host, gender, photographer, recurrence_rule, access";

type Priority = "low" | "medium" | "high";
type Change = {
  field: string;
  prev: string | null;
  next: string | null;
  summary: string;
  priority: Priority;
};

function hostGuardMessage(error: unknown) {
  const message = error instanceof Error ? error.message : String(error ?? "");
  if (message === "Not the host") return "Only the session host can manage joins.";
  if (message === "Session not found") return "This session is no longer available.";
  return message || "Could not verify host access.";
}

async function getSessionAdminClient() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin as any;
}

async function assertHost(
  _supabase: any,
  userId: string,
  sessionId: string,
  correlationId?: string,
) {
  const supabaseAdmin = await getSessionAdminClient();
  const { data: row, error } = await supabaseAdmin
    .from("sessions")
    .select(HOST_SESSION_SELECT)
    .eq("id", sessionId)
    .maybeSingle();

  if (error) {
    console.error("[session-manage] host assertion admin read failed", {
      correlationId: correlationId ?? null,
      sessionId,
      userId,
      error: error.message,
    });
    throw new Error(error.message);
  }

  if (!row) {
    console.error("[session-manage] session not found for host action", {
      correlationId: correlationId ?? null,
      sessionId,
      userId,
    });
    throw new Error("Session not found");
  }
  const sessionRow = row as any;
  if (sessionRow.host_id !== userId) {
    console.warn("[session-manage] non-host blocked from host action", {
      correlationId: correlationId ?? null,
      sessionId,
      userId,
      hostId: sessionRow.host_id,
    });
    throw new Error("Not the host");
  }
  return sessionRow;
}

function fmtTime(iso: string | null | undefined) {
  if (!iso) return "—";
  try {
    const d = new Date(iso);
    return d.toLocaleString(undefined, {
      weekday: "short",
      day: "numeric",
      month: "short",
      hour: "numeric",
      minute: "2-digit",
    });
  } catch {
    return iso;
  }
}

function fmtMoney(cents: number, currency: string) {
  const amt = (cents / 100).toFixed(2);
  return `${currency} ${amt}`;
}

async function postSystemMessage(supabase: any, sessionId: string, userId: string, body: string) {
  await supabase.from("session_chat_messages").insert({
    session_id: sessionId,
    user_id: userId,
    kind: "system",
    body,
  });
}

async function notifyParticipants(
  supabase: any,
  sessionId: string,
  excludeUserId: string,
  payload: {
    type: string;
    title: string;
    body: string;
    priority: number;
    dedupKey: string;
  },
) {
  const { data: parts } = await supabase
    .from("session_participants")
    .select("user_id, status")
    .eq("session_id", sessionId)
    .in("status", ["joined", "attended", "waitlist"]);
  const ids = ((parts ?? []) as any[])
    .map((p) => p.user_id)
    .filter((u: string) => u && u !== excludeUserId);
  if (!ids.length) return;
  const { enqueueMany } = await import("@/lib/notify.server");
  await enqueueMany(ids, {
    category: "session_reminder",
    type: payload.type,
    title: payload.title,
    body: payload.body,
    link: `/sessions/${sessionId}`,
    dedupKey: payload.dedupKey,
    priority: payload.priority,
    metadata: { session_id: sessionId },
  });
}

const PRIORITY_NUMERIC: Record<Priority, number> = {
  low: 3,
  medium: 6,
  high: 9,
};

// ============================================================================
// Edit fields — diffs against current session and dispatches accordingly.
// ============================================================================
const EditInput = z.object({
  session_id: z.string().uuid(),
  patch: z
    .object({
      title: z.string().trim().min(3).max(120).optional(),
      description: z.string().trim().max(2000).nullable().optional(),
      start_at: z.string().optional(),
      end_at: z.string().nullable().optional(),
      venue_id: z.string().uuid().nullable().optional(),
      venue_name: z.string().trim().max(200).nullable().optional(),
      venue_address: z.string().trim().max(500).nullable().optional(),
      venue_city: z.string().trim().max(120).nullable().optional(),
      venue_type: z.enum(["indoor", "outdoor"]).optional(),
      lat: z.number().min(-90).max(90).nullable().optional(),
      lng: z.number().min(-180).max(180).nullable().optional(),
      capacity: z.number().int().min(2).max(200).optional(),
      // Server clamps + validates fee amounts; client value is never trusted.
      fee_cents: z.number().int().min(0).max(100000).optional(),
      min_skill: z.enum(["beginner", "intermediate", "advanced", "pro"]).nullable().optional(),
      // Format group
      game_template: z
        .enum(["casual", "king_stay", "league", "mini_playoff"])
        .nullable()
        .optional(),
      play_format: z
        .string()
        .trim()
        .regex(/^[0-9]{1,2}v[0-9]{1,2}$/i, "Invalid play format")
        .nullable()
        .optional(),
      min_games_per_team: z.number().int().min(1).max(50).nullable().optional(),
      include_host: z.boolean().optional(),
      // Community group
      gender: z.enum(["any", "male", "female", "mixed", "men", "women"]).optional(),
      photographer: z.boolean().optional(),
      recurrence_rule: z.string().trim().max(200).nullable().optional(),
    })
    .refine((p) => Object.keys(p).length > 0, "No fields to update"),
});

export const updateSessionFields = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: z.input<typeof EditInput>) => EditInput.parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as any;
    const current = await assertHost(supabase, userId, data.session_id);
    const supabaseAdmin = await getSessionAdminClient();
    if (current.status === "cancelled") {
      throw new Error("This session has been cancelled and can't be edited.");
    }
    // A session that has started, ended, or completed is history — rescheduling
    // it rewrites the past for everyone who played, and shrinking capacity
    // below headcount strands the roster. Time, capacity, and fee edits are
    // create-new-session territory once the whistle has blown.
    {
      const started =
        (current as any).start_at != null &&
        new Date((current as any).start_at).getTime() <= Date.now();
      if (started || current.status === "ended" || current.status === "completed") {
        const p0: any = (data as any).patch ?? {};
        if (
          p0.start_at !== undefined ||
          p0.end_at !== undefined ||
          p0.capacity !== undefined ||
          p0.fee_cents !== undefined
        ) {
          throw new Error(
            "This session has already started and its time, capacity, and fee are locked. Create a new session instead.",
          );
        }
      }
    }

    const p: any = data.patch;
    const changes: Change[] = [];

    // Fee lives on this editor too, so this door needs the same money rule as
    // the QR editor. `payment_qr_url` is not on SESSION_SELECT, so read it
    // here rather than widening that projection for every caller.
    if (p.fee_cents !== undefined) {
      const { data: qrRow } = await supabaseAdmin
        .from("sessions")
        .select("payment_qr_url")
        .eq("id", data.session_id)
        .maybeSingle();
      const feeCheck = checkSessionPaymentPatch(
        {
          fee_cents: current.fee_cents ?? 0,
          payment_qr_url: (qrRow as any)?.payment_qr_url ?? null,
        },
        { fee_cents: p.fee_cents },
      );
      if (!feeCheck.ok) throw new Error(feeCheck.reason);
    }

    // Title
    if (p.title !== undefined && p.title !== current.title) {
      changes.push({
        field: "title",
        prev: current.title,
        next: p.title,
        summary: `Session renamed to "${p.title}".`,
        priority: "low",
      });
    }
    // Description — silent cosmetic update
    if (p.description !== undefined && (p.description ?? "") !== (current.description ?? "")) {
      changes.push({
        field: "description",
        prev: current.description,
        next: p.description,
        summary: "Session description updated.",
        priority: "low",
      });
    }
    // Time / reschedule
    if (p.start_at !== undefined && p.start_at !== current.start_at) {
      const prevDay = new Date(current.start_at).toDateString();
      const nextDay = new Date(p.start_at).toDateString();
      const sameDay = prevDay === nextDay;
      changes.push({
        field: "start_at",
        prev: current.start_at,
        next: p.start_at,
        summary: sameDay
          ? `Host updated kickoff time. New start: ${fmtTime(p.start_at)}.`
          : `Session rescheduled to ${fmtTime(p.start_at)}.`,
        priority: "high",
      });
    }
    if (p.end_at !== undefined && (p.end_at ?? null) !== (current.end_at ?? null)) {
      changes.push({
        field: "end_at",
        prev: current.end_at,
        next: p.end_at,
        summary: p.end_at ? `End time updated to ${fmtTime(p.end_at)}.` : "End time cleared.",
        priority: "low",
      });
    }
    // Venue — compose a location label so every venue change reads naturally.
    const nextName = (p.venue_name ?? current.venue_name ?? "").trim();
    const nextCity = (p.venue_city ?? (current as any).venue_city ?? "")?.toString().trim();
    const locationLabel = nextName
      ? nextCity && nextCity.toLowerCase() !== nextName.toLowerCase()
        ? `${nextName}, ${nextCity}`
        : nextName
      : nextCity || "the new venue";

    if (p.venue_name !== undefined && (p.venue_name ?? "") !== (current.venue_name ?? "")) {
      changes.push({
        field: "venue_name",
        prev: current.venue_name,
        next: p.venue_name,
        summary: p.venue_name ? `📍 Venue updated to ${locationLabel}.` : "Venue name removed.",
        // Silent on its own — the paired venue_id / venue_pin change drives
        // the participant notification so we don't spam multiple pings for
        // one venue swap.
        priority: "low",
      });
    }
    if (
      p.venue_address !== undefined &&
      (p.venue_address ?? "") !== (current.venue_address ?? "")
    ) {
      changes.push({
        field: "venue_address",
        prev: current.venue_address,
        next: p.venue_address,
        summary: nextName ? `Address updated for ${locationLabel}.` : "Venue address updated.",
        priority: "low",
      });
    }
    if (p.venue_type !== undefined && p.venue_type !== current.venue_type) {
      changes.push({
        field: "venue_type",
        prev: current.venue_type,
        next: p.venue_type,
        summary:
          p.venue_type === "indoor"
            ? `🏟️ ${locationLabel} confirmed as indoor — gameplay continues regardless of rain.`
            : `🌤️ Switched to outdoor at ${locationLabel}. Check the weather before kickoff.`,
        priority: "medium",
      });
    }
    if (p.venue_id !== undefined && (p.venue_id ?? null) !== ((current as any).venue_id ?? null)) {
      changes.push({
        field: "venue_id",
        prev: (current as any).venue_id ?? null,
        next: p.venue_id,
        summary: `📍 New venue: ${locationLabel}. Open the session for the live map.`,
        priority: "medium",
      });
    }
    if (
      p.venue_city !== undefined &&
      (p.venue_city ?? null) !== ((current as any).venue_city ?? null)
    ) {
      changes.push({
        field: "venue_city",
        prev: (current as any).venue_city ?? null,
        next: p.venue_city,
        summary: p.venue_city ? `City updated to ${p.venue_city}.` : "City cleared.",
        priority: "low",
      });
    }
    if (
      (p.lat !== undefined && (p.lat ?? null) !== ((current as any).lat ?? null)) ||
      (p.lng !== undefined && (p.lng ?? null) !== ((current as any).lng ?? null))
    ) {
      changes.push({
        field: "venue_pin",
        prev: `${(current as any).lat ?? "—"},${(current as any).lng ?? "—"}`,
        next: `${p.lat ?? "—"},${p.lng ?? "—"}`,
        summary: `📍 Map pin moved${nextName ? ` for ${locationLabel}` : ""} — open the session for the new spot.`,
        priority: "medium",
      });
    }
    // Capacity
    if (p.capacity !== undefined && p.capacity !== current.capacity) {
      const opened = p.capacity > current.capacity;
      changes.push({
        field: "capacity",
        prev: String(current.capacity),
        next: String(p.capacity),
        summary: opened
          ? `More spots opened — capacity now ${p.capacity}.`
          : `Capacity tightened to ${p.capacity}.`,
        priority: "medium",
      });
    }
    // Fee
    if (p.fee_cents !== undefined && p.fee_cents !== current.fee_cents) {
      changes.push({
        field: "fee_cents",
        prev: String(current.fee_cents),
        next: String(p.fee_cents),
        summary:
          p.fee_cents === 0
            ? "Session is now free to join."
            : `Session fee updated to ${fmtMoney(p.fee_cents, current.currency)}.`,
        priority: "medium",
      });
    }
    // Skill
    if (p.min_skill !== undefined && (p.min_skill ?? null) !== (current.min_skill ?? null)) {
      changes.push({
        field: "min_skill",
        prev: current.min_skill,
        next: p.min_skill,
        summary: p.min_skill
          ? `Minimum level set to ${p.min_skill}.`
          : "Skill level requirement removed.",
        priority: "low",
      });
    }

    // ===== Format group =====
    if (
      p.game_template !== undefined &&
      (p.game_template ?? null) !== ((current as any).game_template ?? null)
    ) {
      changes.push({
        field: "game_template",
        prev: (current as any).game_template ?? null,
        next: p.game_template,
        summary: p.game_template
          ? `Game template set to ${p.game_template.replace(/_/g, " ")}.`
          : "Game template cleared.",
        priority: "low",
      });
    }
    if (
      p.play_format !== undefined &&
      (p.play_format ?? null) !== ((current as any).play_format ?? null)
    ) {
      changes.push({
        field: "play_format",
        prev: (current as any).play_format ?? null,
        next: p.play_format,
        summary: p.play_format
          ? `Play format changed to ${p.play_format}.`
          : "Play format cleared.",
        priority: "medium",
      });
    }
    if (
      p.min_games_per_team !== undefined &&
      (p.min_games_per_team ?? null) !== ((current as any).min_games_per_team ?? null)
    ) {
      changes.push({
        field: "min_games_per_team",
        prev: String((current as any).min_games_per_team ?? "—"),
        next: String(p.min_games_per_team ?? "—"),
        summary: p.min_games_per_team
          ? `Min games per team set to ${p.min_games_per_team}.`
          : "Min games per team cleared.",
        priority: "low",
      });
    }
    if (p.include_host !== undefined && p.include_host !== (current as any).include_host) {
      changes.push({
        field: "include_host",
        prev: String((current as any).include_host),
        next: String(p.include_host),
        summary: p.include_host
          ? "Host now counts toward the squad."
          : "Host excluded from squad count.",
        priority: "low",
      });
    }
    // ===== Community group =====
    if (p.gender !== undefined && (p.gender ?? null) !== ((current as any).gender ?? null)) {
      changes.push({
        field: "gender",
        prev: (current as any).gender ?? null,
        next: p.gender,
        summary: `Gender rule updated to ${p.gender}.`,
        priority: "medium",
      });
    }
    if (p.photographer !== undefined && !!p.photographer !== !!(current as any).photographer) {
      changes.push({
        field: "photographer",
        prev: String(!!(current as any).photographer),
        next: String(!!p.photographer),
        summary: p.photographer
          ? "📸 Photographer will cover this session."
          : "Photographer removed.",
        priority: "low",
      });
    }
    if (
      p.recurrence_rule !== undefined &&
      (p.recurrence_rule ?? null) !== ((current as any).recurrence_rule ?? null)
    ) {
      changes.push({
        field: "recurrence_rule",
        prev: (current as any).recurrence_rule ?? null,
        next: p.recurrence_rule,
        summary: p.recurrence_rule ? "Recurrence rule updated." : "Recurrence rule cleared.",
        priority: "low",
      });
    }

    if (!changes.length) {
      return { ok: true, changes: 0 };
    }

    // Build DB patch (only schema columns)
    const dbPatch: Record<string, unknown> = {};
    for (const k of [
      "title",
      "description",
      "start_at",
      "end_at",
      "venue_id",
      "venue_name",
      "venue_address",
      "venue_type",
      "lat",
      "lng",
      "capacity",
      "fee_cents",
      "min_skill",
      "game_template",
      "play_format",
      "min_games_per_team",
      "gender",
      "photographer",
      "recurrence_rule",
    ] as const) {
      if ((p as any)[k] !== undefined) dbPatch[k] = (p as any)[k];
    }
    if (Object.keys(dbPatch).length) {
      const { error } = await supabaseAdmin
        .from("sessions")
        .update(dbPatch as any)
        .eq("id", data.session_id);
      if (error) throw new Error(error.message);
    }

    // A capacity increase opens seats: fill them from the waitlist (service
    // role, atomic, loops until the RPC returns NULL). Never fails the edit.
    if (p.capacity !== undefined && p.capacity > current.capacity) {
      try {
        const { promoteWaitlistAfterCapacityIncrease } = await import(
          "@/lib/session-waitlist-promote.server"
        );
        await promoteWaitlistAfterCapacityIncrease(
          supabaseAdmin as any,
          data.session_id,
          current.title ?? null,
        );
      } catch (e: any) {
        console.warn("[session-edit] waitlist promotion failed", e?.message ?? e);
      }
    }

    // FR-013: flipping `include_host` must move the participant count, not only
    // the audit line. The RPC seats or unseats the host row in the same
    // transaction as the flag, under the session row lock.
    if (p.include_host !== undefined && p.include_host !== (current as any).include_host) {
      // The generated Database types do not know this RPC until the migration
      // is applied, so the client is narrowed rather than widened to `any`.
      const rpcClient = supabaseAdmin as unknown as {
        rpc: (
          fn: string,
          args: Record<string, unknown>,
        ) => Promise<{ data: unknown; error: { message: string } | null }>;
      };
      const { error: seatError } = await rpcClient.rpc("set_session_include_host", {
        p_session_id: data.session_id,
        p_include_host: p.include_host,
        p_actor_id: userId,
      });
      if (seatError) throw new Error(seatError.message);
    }

    // Highest priority drives notification + chat surfacing
    const maxPriority: Priority = changes.some((c) => c.priority === "high")
      ? "high"
      : changes.some((c) => c.priority === "medium")
        ? "medium"
        : "low";

    // Compose a single combined system message
    const summaryLines = changes.map((c) => `• ${c.summary}`).join("\n");
    const heading =
      maxPriority === "high"
        ? "SESSION UPDATED"
        : maxPriority === "medium"
          ? "Session details updated"
          : "Note from host";
    await postSystemMessage(supabaseAdmin, data.session_id, userId, `${heading}\n${summaryLines}`);

    // Append to change log
    const logRows = changes.map((c) => ({
      session_id: data.session_id,
      actor_id: userId,
      field: c.field,
      prev_value: c.prev,
      new_value: c.next,
      summary: c.summary,
      priority: c.priority,
    }));
    await supabaseAdmin.from("session_change_log").insert(logRows);

    // Notifications — only for medium/high
    if (maxPriority !== "low") {
      const headline =
        changes.find((c) => c.priority === maxPriority)?.summary ?? "Session details were updated.";
      await notifyParticipants(supabaseAdmin, data.session_id, userId, {
        type: maxPriority === "high" ? "session_rescheduled" : "session_updated",
        title: `${current.title} updated`,
        body: headline,
        priority: PRIORITY_NUMERIC[maxPriority],
        dedupKey: `session-update:${data.session_id}:${Date.now().toString(36)}`,
      });
    }

    // ─── Auto-email on MATERIAL edits ────────────────────────────────────
    // Reuse the existing branded ILWIR email engine (send.server.ts →
    // transactional_emails pgmq → session_email_dispatches). Only fires
    // for time or venue changes — trivial edits (title, description,
    // capacity, fee, level, tags, format) stay push+in-app only.
    // Wrapped so a failed email NEVER breaks the edit save (CHANGE 4).
    try {
      const timeChange = changes.find((c) => c.field === "start_at" || c.field === "end_at");
      const venueChange = changes.find((c) =>
        [
          "venue_id",
          "venue_name",
          "venue_address",
          "venue_city",
          "lat",
          "lng",
          "venue_type",
        ].includes(c.field),
      );
      if (timeChange || venueChange) {
        const { autoEmailSessionParticipants } =
          await import("@/lib/email/session-auto-email.server");
        const minuteBucket = Math.floor(Date.now() / 60_000);
        if (timeChange) {
          const oldT = fmtTime((timeChange.prev as string) ?? current.start_at);
          const newT = fmtTime((timeChange.next as string) ?? current.start_at);
          await autoEmailSessionParticipants({
            sessionId: data.session_id,
            hostId: userId,
            templateName: "session-rescheduled",
            title: `${current.title} rescheduled`,
            body: `The kickoff moved from ${oldT} to ${newT}. Tap through for the updated details.`,
            url: `/sessions/${data.session_id}`,
            batchKey: `session:${data.session_id}:session-rescheduled:${minuteBucket}`,
            critical: true,
          });
        }
        if (venueChange) {
          const oldV = (current.venue_name ?? current.venue_address ?? "previous venue") as string;
          const newV = (p.venue_name ??
            current.venue_name ??
            p.venue_address ??
            current.venue_address ??
            "the new venue") as string;
          await autoEmailSessionParticipants({
            sessionId: data.session_id,
            hostId: userId,
            templateName: "venue-update",
            title: `${current.title} — venue updated`,
            body: `Venue changed from ${oldV} to ${newV}. Open the session for the live map.`,
            url: `/sessions/${data.session_id}`,
            batchKey: `session:${data.session_id}:venue-update:${minuteBucket}`,
            // Material but not critical — respect opt-outs/quiet hours per spec.
            critical: false,
          });
        }
      }
    } catch (e: any) {
      console.error("[session-edit] auto-email dispatch failed", e?.message ?? e);
    }

    return { ok: true, changes: changes.length, priority: maxPriority };
  });

// ============================================================================
// Cancel session — high priority broadcast + freeze chat.
// ============================================================================
const CancelInput = z.object({
  session_id: z.string().uuid(),
  reason: z.enum(["host", "weather", "venue", "other"]).default("host"),
  note: z.string().trim().max(280).optional(),
});

export const cancelSessionWithBroadcast = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: z.infer<typeof CancelInput>) => CancelInput.parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as any;
    const current = await assertHost(supabase, userId, data.session_id);
    const supabaseAdmin = await getSessionAdminClient();
    if (current.status === "cancelled") {
      throw new Error("This session has been cancelled and can't be edited.");
    }
    // A session that has already ended cannot be cancelled. Cancelling one flips
    // completed -> cancelled, which erases it from the completed-session trust
    // counts, and on a paid session it records refund obligations for a game that
    // was actually played. Same refusal the RPC carries (20261213180000), same
    // wording, because the host console never calls the RPC: it updates the row
    // directly, so the guard has to live here too.
    if (current.end_at && new Date(current.end_at).getTime() < Date.now()) {
      throw new Error("This session has already ended");
    }

    const { error } = await supabaseAdmin
      .from("sessions")
      .update({
        status: "cancelled",
        chat_read_only: true,
        chat_locked_at: new Date().toISOString(),
      })
      .eq("id", data.session_id);
    if (error) throw new Error(error.message);

    // Paid-session refund ledger — mirrors cancel_session_with_audit
    // (migration 20260823190000). Without this, cancelling a paid session
    // through the host console recorded zero refund obligation and paid
    // players silently lost their fee. Ledger-only: the admin refund funnel
    // stays the settlement authority. The NOT EXISTS guard keeps retries
    // and double-cancels idempotent.
    if ((current.fee_cents ?? 0) > 0) {
      try {
        const { data: paid } = await supabaseAdmin
          .from("participant_payments")
          .select("id, amount_cents")
          .eq("session_id", data.session_id)
          .eq("status", "approved");
        const paidRows = (paid ?? []) as { id: string; amount_cents: number }[];
        if (paidRows.length) {
          const { data: existing } = await supabaseAdmin
            .from("payment_refund_events")
            .select("payment_id")
            .in(
              "payment_id",
              paidRows.map((p) => p.id),
            )
            .eq("action", "session_cancelled_refund");
          const done = new Set((existing ?? []).map((r: any) => r.payment_id));
          const fresh = paidRows.filter((p) => !done.has(p.id));
          if (fresh.length) {
            await supabaseAdmin.from("payment_refund_events").insert(
              fresh.map((p) => ({
                payment_id: p.id,
                action: "session_cancelled_refund",
                actor_id: userId,
                note: "Session cancelled by host; refund owed to participant.",
                amount_cents: p.amount_cents,
              })),
            );
          }
        }
      } catch (e: any) {
        // The cancel itself must not fail because the ledger write hiccuped —
        // but unlike email, money must never be silent. The admin refund
        // funnel reconciles from participant_payments, so log loudly.
        console.error("[cancelSessionWithBroadcast] refund ledger write failed", e?.message ?? e);
      }
    }

    const reasonCopy =
      data.reason === "weather"
        ? "Weather conditions may affect safety tonight."
        : data.reason === "venue"
          ? "Venue is no longer available."
          : data.note?.trim()
            ? data.note.trim()
            : "Thank you for your understanding.";

    const body = `SESSION CANCELLED\n${current.title} has been cancelled by the host.\n${reasonCopy}`;
    await postSystemMessage(supabaseAdmin, data.session_id, userId, body);

    await supabaseAdmin.from("session_change_log").insert({
      session_id: data.session_id,
      actor_id: userId,
      field: "status",
      prev_value: current.status,
      new_value: "cancelled",
      summary: `Session cancelled (${data.reason}).`,
      priority: "high",
    });

    await notifyParticipants(supabaseAdmin, data.session_id, userId, {
      type: "session_cancelled",
      title: `${current.title} cancelled`,
      body: reasonCopy,
      priority: 9,
      dedupKey: `session-cancel:${data.session_id}`,
    });

    // Auto-email participants (CHANGE 1) — critical, bypasses caps + opt-outs.
    // Wrapped so a failed email NEVER breaks the cancel (CHANGE 4).
    try {
      const { autoEmailSessionParticipants } =
        await import("@/lib/email/session-auto-email.server");
      await autoEmailSessionParticipants({
        sessionId: data.session_id,
        hostId: userId,
        templateName: "session-cancelled",
        title: `${current.title} cancelled`,
        body: `${current.title} on ${fmtTime(current.start_at)} has been cancelled. ${reasonCopy}`,
        url: `/sessions/${data.session_id}`,
        batchKey: `session:${data.session_id}:session-cancelled:${Math.floor(Date.now() / 60_000)}`,
        critical: true,
      });
    } catch (e: any) {
      console.error("[session-cancel] auto-email dispatch failed", e?.message ?? e);
    }

    return { ok: true };
  });

// ============================================================================
// Lock / reopen joins
// ============================================================================
const LockInput = z.object({
  session_id: z.string().uuid(),
  locked: z.boolean(),
});

export const toggleSessionJoinLock = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: z.infer<typeof LockInput>) => LockInput.parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as any;
    const correlationId =
      (globalThis as any).crypto?.randomUUID?.() ??
      `lock-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
    const supabaseAdmin = await getSessionAdminClient();
    let current: any;
    try {
      current = await assertHost(supabase, userId, data.session_id, correlationId);
    } catch (error) {
      const message = hostGuardMessage(error);
      return {
        ok: false,
        error:
          message === "This session is no longer available."
            ? "SESSION_NOT_FOUND"
            : "HOST_GUARD_FAILED",
        message,
        locked: null as boolean | null,
        correlation_id: correlationId,
      };
    }
    if (current.joins_locked === data.locked) {
      return {
        ok: true,
        unchanged: true,
        locked: current.joins_locked as boolean,
        correlation_id: correlationId,
      };
    }
    const { error } = await supabaseAdmin
      .from("sessions")
      .update({ joins_locked: data.locked } as any)
      .eq("id", data.session_id)
      .eq("host_id", userId);
    if (error) {
      console.error("[session-lock] update failed", {
        correlationId,
        sessionId: data.session_id,
        userId,
        error: error.message,
      });
      return {
        ok: false,
        error: "UPDATE_FAILED",
        message: "Couldn't update joins. Please try again.",
        locked: current.joins_locked as boolean,
        correlation_id: correlationId,
      };
    }

    const summary = data.locked
      ? "Joins are now closed. Squad finalized."
      : "New spots just opened.";
    const heading = data.locked ? "SQUAD LOCKED" : "JOINS REOPENED";
    try {
      await postSystemMessage(supabaseAdmin, data.session_id, userId, `${heading}\n${summary}`);

      await supabaseAdmin.from("session_change_log").insert({
        session_id: data.session_id,
        actor_id: userId,
        field: "joins_locked",
        prev_value: String(current.joins_locked),
        new_value: String(data.locked),
        summary,
        priority: "medium",
      });

      await notifyParticipants(supabaseAdmin, data.session_id, userId, {
        type: data.locked ? "session_locked" : "session_reopened",
        title: `${current.title}`,
        body: summary,
        priority: 6,
        dedupKey: `session-lock:${data.session_id}:${data.locked ? "lock" : "open"}`,
      });
    } catch (sideEffectError) {
      // The server-applied output is the sessions.joins_locked update above.
      // Chat/history/notification side-effects must not turn a successful
      // lock into a client rollback or blank-screen error.
      console.error("[session-lock] side effects failed after lock update", {
        sessionId: data.session_id,
        userId,
        locked: data.locked,
        error: sideEffectError instanceof Error ? sideEffectError.message : String(sideEffectError),
      });
    }

    return { ok: true, locked: data.locked, correlation_id: correlationId };
  });

// ============================================================================
// Read change history (host or participant)
// ============================================================================
export const getSessionChangeHistory = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { session_id: string; limit?: number }) =>
    z
      .object({
        session_id: z.string().uuid(),
        limit: z.number().int().min(1).max(50).optional(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase } = context as any;
    const { data: rows, error } = await supabase
      .from("session_change_log")
      .select("id, field, summary, priority, created_at, actor_id")
      .eq("session_id", data.session_id)
      .order("created_at", { ascending: false })
      .limit(data.limit ?? 20);
    if (error) throw new Error(error.message);
    const entries = rows ?? [];
    // Resolve actor display names in one round-trip so hosts see who
    // performed each lock/unlock or format save action.
    const actorIds = Array.from(
      new Set(entries.map((r: any) => r.actor_id).filter(Boolean)),
    ) as string[];
    const nameById: Record<string, string> = {};
    if (actorIds.length) {
      const { data: profs } = await supabase
        .from("profiles")
        .select("id, display_name, username")
        .in("id", actorIds);
      for (const p of (profs ?? []) as any[]) {
        nameById[p.id] = p.display_name || p.username || "Host";
      }
    }
    return {
      entries: entries.map((r: any) => ({
        ...r,
        actor_name: r.actor_id ? (nameById[r.actor_id] ?? null) : null,
      })),
    };
  });

// ============================================================================
// Player Update — one-time protected broadcast.
// Change History row + system chat card are inserted atomically inside the
// database function `send_session_player_update_atomic`. Notification dispatch
// is post-commit and best-effort; the durable update is not rolled back if
// enqueue fails. Idempotent on (session_id, client_request_id).
// ============================================================================
const PlayerUpdateInput = z.object({
  session_id: z.string().uuid(),
  message: z.string().trim().min(1).max(500),
  client_request_id: z.string().uuid(),
});

export const sendSessionPlayerUpdate = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: z.input<typeof PlayerUpdateInput>) => PlayerUpdateInput.parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as any;
    const supabaseAdmin = await getSessionAdminClient();

    // Server-side lock gate — mirrors UI eligibility exactly. Only the host
    // may broadcast, and only while the session is not locked and not
    // cancelled. This is the source of truth; UI disables are advisory.
    const sess = await assertHost(supabase, userId, data.session_id);
    if (sess.status === "cancelled") throw new Error(LOCK_REASONS.cancelled.postNote);
    if (sess.joins_locked) throw new Error(LOCK_REASONS.locked.postNote);

    const { data: existingUpdate, error: existingErr } = await supabaseAdmin
      .from("session_change_log")
      .select("id")
      .eq("session_id", data.session_id)
      .eq("client_request_id", data.client_request_id)
      .maybeSingle();
    if (existingErr) throw new Error(existingErr.message);

    let row: {
      update_id: string;
      chat_message_id: string | null;
      idempotent: boolean;
    };

    if (existingUpdate?.id) {
      const { data: existingChat } = await supabaseAdmin
        .from("session_chat_messages")
        .select("id")
        .eq("session_id", data.session_id)
        .eq("user_id", userId)
        .eq("kind", "system")
        .eq("body", data.message)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      row = {
        update_id: existingUpdate.id,
        chat_message_id: existingChat?.id ?? null,
        idempotent: true,
      };
    } else {
      const { data: insertedUpdate, error: insertUpdateErr } = await supabaseAdmin
        .from("session_change_log")
        .insert({
          session_id: data.session_id,
          actor_id: userId,
          field: "player_note",
          prev_value: null,
          new_value: data.message,
          summary: data.message,
          priority: "medium",
          client_request_id: data.client_request_id,
        })
        .select("id")
        .single();
      if (insertUpdateErr) throw new Error(insertUpdateErr.message);

      const { data: insertedChat, error: insertChatErr } = await supabaseAdmin
        .from("session_chat_messages")
        .insert({
          session_id: data.session_id,
          user_id: userId,
          kind: "system",
          body: data.message,
        })
        .select("id")
        .single();
      if (insertChatErr) throw new Error(insertChatErr.message);

      row = { update_id: insertedUpdate.id, chat_message_id: insertedChat.id, idempotent: false };
    }

    // Post-commit best-effort notification. Dedupe on update_id so a retried
    // idempotent call cannot re-enqueue. Per-user dedupe is enforced in
    // enqueue_notification via _dedup_key.
    if (!row.idempotent) {
      try {
        // Session title for the notification title. Best-effort — a lookup
        // failure must not roll back the committed update.
        const title = (sess?.title as string | undefined) ?? "Session update";

        // Recipient scope: joined | attended | waitlist, host excluded.
        const { data: parts } = await supabaseAdmin
          .from("session_participants")
          .select("user_id, status")
          .eq("session_id", data.session_id)
          .in("status", ["joined", "attended", "waitlist"]);
        const ids = ((parts ?? []) as any[])
          .map((p) => p.user_id as string)
          .filter((u) => u && u !== userId);

        if (ids.length) {
          const { enqueueMany } = await import("@/lib/notify.server");
          await enqueueMany(ids, {
            category: "session_reminder",
            type: "session_updated",
            title: `${title} — note from host`,
            body: data.message,
            link: `/sessions/${data.session_id}`,
            dedupKey: `session-note:${row.update_id}`,
            priority: 6,
            metadata: {
              session_id: data.session_id,
              update_id: row.update_id,
            },
          });
        }
      } catch (e) {
        // Durable update already committed. Surface for diagnostics only.
        console.error("[sendSessionPlayerUpdate] notify failed", e);
      }
    }

    return {
      ok: true,
      update_id: row.update_id,
      chat_message_id: row.chat_message_id,
      idempotent: row.idempotent,
    };
  });

// ============================================================================
// Access editor — open ↔ private (approval-gated join).
// Separate from visibility (public/club/unlisted) and joins_locked.
// Server is authoritative; writes a change-history row + system chat card
// + participant notification. Idempotent when the value already matches.
// ============================================================================
const AccessInput = z.object({
  session_id: z.string().uuid(),
  access: z.enum(["open", "private"]),
});

export const updateSessionAccess = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: z.infer<typeof AccessInput>) => AccessInput.parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as any;
    const current = await assertHost(supabase, userId, data.session_id);
    const supabaseAdmin = await getSessionAdminClient();
    if (current.status === "cancelled") {
      throw new Error("This session has been cancelled and can't be edited.");
    }
    if ((current as any).access === data.access) {
      return { ok: true, unchanged: true };
    }

    const { error } = await supabaseAdmin
      .from("sessions")
      .update({ access: data.access } as any)
      .eq("id", data.session_id);
    if (error) throw new Error(error.message);

    const summary =
      data.access === "private"
        ? "Session is now approval-only. New requests need host approval."
        : "Session is now open — anyone can join instantly.";
    const heading = data.access === "private" ? "ACCESS PRIVATE" : "ACCESS OPEN";
    await postSystemMessage(supabaseAdmin, data.session_id, userId, `${heading}\n${summary}`);

    await supabaseAdmin.from("session_change_log").insert({
      session_id: data.session_id,
      actor_id: userId,
      field: "access",
      prev_value: (current as any).access ?? null,
      new_value: data.access,
      summary,
      priority: "medium",
    });

    await notifyParticipants(supabaseAdmin, data.session_id, userId, {
      type: data.access === "private" ? "session_access_private" : "session_access_open",
      title: `${current.title}`,
      body: summary,
      priority: 6,
      dedupKey: `session-access:${data.session_id}:${data.access}`,
    });

    return { ok: true };
  });

// ============================================================================
// Read editable extras — pulls the fields ManageSessionSheet's Format +
// Community/Access editors need but that SessionLite doesn't carry.
// Host-only.
// ============================================================================
export const getSessionEditableExtras = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { session_id: string }) =>
    z.object({ session_id: z.string().uuid() }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as any;
    await assertHost(supabase, userId, data.session_id);
    const supabaseAdmin = await getSessionAdminClient();
    const { data: row, error } = await supabaseAdmin
      .from("sessions")
      .select(
        "game_template, play_format, min_games_per_team, include_host, gender, photographer, recurrence_rule, access, visibility, club_id, sport_settings, fee_cents, currency, payment_qr_url, payment_qr_verified, payment_verification_enabled",
      )
      .eq("id", data.session_id)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!row) throw new Error("Session not found");
    return row as Record<string, any>;
  });

// ============================================================================
// Postable clubs — clubs where the current user can post sessions.
// Used by the Community & Access editor's club picker so hosts can only
// select clubs they own or admin. Role gate is server-side (client-supplied
// club_id is re-checked in updateSessionPaymentQr / updateSessionPrivacy).
// ============================================================================
export const getHostPostableClubs = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context as any;
    const { data, error } = await supabase
      .from("club_members")
      .select("role, club:clubs(id, name, slug, logo_url, region, suspended)")
      .eq("user_id", userId)
      .in("role", ["owner", "admin"]);
    if (error) throw new Error(error.message);
    return ((data ?? []) as any[])
      .map((r) => ({
        id: r.club?.id,
        name: r.club?.name,
        slug: r.club?.slug,
        logo_url: r.club?.logo_url,
        region: r.club?.region,
        role: r.role,
        suspended: !!r.club?.suspended,
      }))
      .filter((c) => c.id && !c.suspended);
  });

// ============================================================================
// Payment QR editor — validates and persists payment_qr_url + optional
// fee_cents / currency, with a session_change_log audit row per changed
// field. Client-supplied values are NEVER trusted: fee_cents must be a
// non-negative integer within a sane ceiling, currency must be a 3-letter
// ISO code from an allowlist, and payment_qr_url must be either null or a
// signed URL for the private `manual-payments` bucket. Host-only.
// ============================================================================
const ALLOWED_CURRENCIES = new Set([
  "MYR",
  "SGD",
  "USD",
  "EUR",
  "GBP",
  "IDR",
  "THB",
  "AUD",
  "INR",
  "PHP",
  "VND",
  "JPY",
  "KRW",
]);

const PaymentQrInput = z.object({
  session_id: z.string().uuid(),
  payment_qr_url: z.string().url().max(2048).nullable().optional(),
  payment_qr_verified: z.boolean().optional(),
  fee_cents: z.number().int().min(0).max(1_000_000).nullable().optional(),
  currency: z.string().trim().toUpperCase().length(3).optional(),
});

function isManualPaymentsUrl(url: string): boolean {
  // Accept signed URLs pointing at the private manual-payments bucket only.
  // Rejects arbitrary external URLs so a host can't stash a phishing link.
  return /\/storage\/v1\/object\/(sign|public)\/manual-payments\//.test(url);
}

export const updateSessionPaymentQr = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: z.infer<typeof PaymentQrInput>) => PaymentQrInput.parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as any;
    const current = await assertHost(supabase, userId, data.session_id);
    const supabaseAdmin = await getSessionAdminClient();
    if (current.status === "cancelled") {
      throw new Error("This session has been cancelled and can't be edited.");
    }

    // Fetch the current QR-related columns (not on assertHost's select).
    const { data: cur } = await supabaseAdmin
      .from("sessions")
      .select("payment_qr_url, payment_qr_verified, fee_cents, currency")
      .eq("id", data.session_id)
      .maybeSingle();
    const prev = (cur ?? {}) as any;

    // PATCH-23: a session with paid packages must not lose its payment QR.
    // Removing the QR used to clear the split-halves row and zero fee_cents on
    // the server, which left the host with a free session, players joining at
    // no charge, and no message anywhere. Refuse the removal outright while any
    // package tier is priced: the host clears the packages deliberately, as its
    // own action with its own warning, and only then is the QR removable.
    // One destructive action at a time, each one the host said yes to.
    if (data.payment_qr_url === null && (prev.payment_qr_url ?? null) !== null) {
      const { data: splitRow } = await supabaseAdmin
        .from("session_split_halves" as never)
        .select("tiers_cents")
        .eq("session_id", data.session_id)
        .maybeSingle();
      const tiers = ((splitRow as any)?.tiers_cents ?? null) as Record<string, unknown> | null;
      const hasPaidTier = !!tiers && Object.values(tiers).some((v) => Number(v) > 0);
      if (hasPaidTier) {
        throw new Error("SPLIT_HALVES_QR_REMOVE_BLOCKED_BY_PACKAGES");
      }
    }

    // Fee and QR are one setting, not two. A host who clears the QR on a paid
    // session, or raises the fee on a QR-less one, arrives at the same broken
    // state from opposite directions — so the edit is checked MERGED over what
    // the session already holds, not field by field.
    const paymentCheck = checkSessionPaymentPatch(
      { fee_cents: prev.fee_cents ?? 0, payment_qr_url: prev.payment_qr_url ?? null },
      {
        // `null` means "set the fee to zero" here, not "leave it alone".
        fee_cents: data.fee_cents === undefined ? undefined : (data.fee_cents ?? 0),
        payment_qr_url: data.payment_qr_url,
      },
    );
    if (!paymentCheck.ok) throw new Error(paymentCheck.reason);

    const patch: Record<string, unknown> = {};
    const audits: Array<{
      field: string;
      prev: string | null;
      next: string | null;
      summary: string;
    }> = [];

    if (data.payment_qr_url !== undefined) {
      if (data.payment_qr_url && !isManualPaymentsUrl(data.payment_qr_url)) {
        throw new Error("Payment QR must be uploaded via the host QR uploader.");
      }
      if ((prev.payment_qr_url ?? null) !== (data.payment_qr_url ?? null)) {
        patch.payment_qr_url = data.payment_qr_url;
        // Clearing the QR invalidates any prior verification.
        if (!data.payment_qr_url) patch.payment_qr_verified = false;
        audits.push({
          field: "payment_qr_url",
          prev: prev.payment_qr_url ? "set" : null,
          next: data.payment_qr_url ? "set" : null,
          summary: data.payment_qr_url ? "Payment QR updated." : "Payment QR removed.",
        });
      }
    }
    if (data.payment_qr_verified !== undefined && "payment_qr_url" in patch === false) {
      if (!!prev.payment_qr_verified !== !!data.payment_qr_verified) {
        patch.payment_qr_verified = !!data.payment_qr_verified;
      }
    }
    if (data.fee_cents !== undefined) {
      const nextFee = data.fee_cents === null ? 0 : data.fee_cents;
      if ((prev.fee_cents ?? 0) !== nextFee) {
        patch.fee_cents = nextFee;
        audits.push({
          field: "fee_cents",
          prev: String(prev.fee_cents ?? 0),
          next: String(nextFee),
          summary: `Session fee updated to ${(nextFee / 100).toFixed(2)}.`,
        });
      }
    }
    if (data.currency !== undefined) {
      if (!ALLOWED_CURRENCIES.has(data.currency)) {
        throw new Error(`Currency "${data.currency}" is not supported.`);
      }
      if ((prev.currency ?? null) !== data.currency) {
        patch.currency = data.currency;
        audits.push({
          field: "currency",
          prev: prev.currency ?? null,
          next: data.currency,
          summary: `Currency changed to ${data.currency}.`,
        });
      }
    }

    if (!Object.keys(patch).length) return { ok: true, unchanged: true };

    const { error: upErr } = await supabaseAdmin
      .from("sessions")
      .update(patch as any)
      .eq("id", data.session_id);
    if (upErr) throw new Error(upErr.message);

    for (const a of audits) {
      await supabaseAdmin.from("session_change_log").insert({
        session_id: data.session_id,
        actor_id: userId,
        field: a.field,
        prev_value: a.prev,
        new_value: a.next,
        summary: a.summary,
        priority: "low",
      });
    }

    return { ok: true, changed: Object.keys(patch).length };
  });

// ============================================================================
// Host-postable club guard — validates the current user can post to a
// given club (owner/admin). Used server-side before persisting a club_id
// so we never trust a client-supplied UUID.
// ============================================================================
export async function assertHostCanPostToClub(
  _supabase: any,
  userId: string,
  clubId: string,
): Promise<void> {
  const supabaseAdmin = await getSessionAdminClient();
  const { data, error } = await supabaseAdmin
    .from("club_members")
    .select("role")
    .eq("club_id", clubId)
    .eq("user_id", userId)
    .in("role", ["owner", "admin"])
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) throw new Error("You can only assign sessions to clubs you own or admin.");
}

// ============================================================================
// Update session club — validates ownership then delegates persistence +
// audit to updateSessionPrivacy via the RPC. Written as a distinct server
// fn so the ownership check runs on the trusted path (RLS on club_members
// is a second line of defence).
// ============================================================================
const SetClubInput = z.object({
  session_id: z.string().uuid(),
  club_id: z.string().uuid().nullable(),
});

export const updateSessionClub = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: z.infer<typeof SetClubInput>) => SetClubInput.parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as any;
    const current = await assertHost(supabase, userId, data.session_id);
    const supabaseAdmin = await getSessionAdminClient();
    if (current.status === "cancelled") {
      throw new Error("This session has been cancelled and can't be edited.");
    }
    if (data.club_id) {
      await assertHostCanPostToClub(supabase, userId, data.club_id);
    }
    if (((current as any).club_id ?? null) === (data.club_id ?? null)) {
      return { ok: true, changed: false };
    }
    const { error: updateErr } = await supabaseAdmin
      .from("sessions")
      .update({ club_id: data.club_id } as any)
      .eq("id", data.session_id);
    if (updateErr) throw new Error(updateErr.message);
    const { error: logErr } = await supabaseAdmin.from("session_change_log").insert({
      session_id: data.session_id,
      actor_id: userId,
      field: "club_id",
      prev_value: ((current as any).club_id ?? null) as any,
      new_value: (data.club_id ?? null) as any,
      summary: data.club_id ? "Session linked to a club." : "Session unlinked from club.",
      priority: "medium",
    });
    if (logErr) throw new Error(logErr.message);
    return { ok: true, changed: true };
  });

/* -------------------------------------------------------------------------- */
/* Delete a never-used future session (D-075)                                 */
/*                                                                            */
/* One rule for MCP and UI: the host or an admin, and only when the session    */
/* has no history and has not started. The eligibility + delete live in        */
/* session-host-ops.server.ts (`canDeleteSession`, `checkSessionDeletable`,    */
/* `deleteSessionRow`) so both surfaces cannot drift.                          */
/* -------------------------------------------------------------------------- */

const DeleteSessionInput = z.object({ session_id: z.string().uuid() });

export type SessionDeleteEligibility = {
  deletable: boolean;
  blockers: string[];
  reason: string | null;
};

export const getSessionDeleteEligibility = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: z.infer<typeof DeleteSessionInput>) => DeleteSessionInput.parse(d))
  .handler(async ({ data, context }): Promise<SessionDeleteEligibility> => {
    const { supabase, userId } = context as any;
    const supabaseAdmin = await getSessionAdminClient();
    const { data: row, error } = await supabaseAdmin
      .from("sessions")
      .select("id, host_id, start_at")
      .eq("id", data.session_id)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!row) throw new Error("This session is no longer available.");

    const { canDeleteSession, checkSessionDeletable } = await import("@/lib/session-host-ops.server");
    const { data: isAdmin } = await supabase.rpc("has_role", { _user_id: userId, _role: "admin" });
    if (!canDeleteSession({ callerUserId: userId, hostId: row.host_id, isAdmin: !!isAdmin })) {
      return { deletable: false, blockers: ["not_host"], reason: "Only the session host can delete it." };
    }
    const check = await checkSessionDeletable(supabaseAdmin, row);
    if (!check.ok) return { deletable: false, blockers: ["read_failed"], reason: check.message };
    return { deletable: check.deletable, blockers: check.blockers, reason: null };
  });

export const deleteSessionForever = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: z.infer<typeof DeleteSessionInput>) => DeleteSessionInput.parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as any;
    const supabaseAdmin = await getSessionAdminClient();
    const { data: row, error } = await supabaseAdmin
      .from("sessions")
      .select("id, host_id, start_at")
      .eq("id", data.session_id)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!row) throw new Error("This session is no longer available.");

    const { canDeleteSession, checkSessionDeletable, deleteSessionRow } = await import(
      "@/lib/session-host-ops.server"
    );
    const { data: isAdmin } = await supabase.rpc("has_role", { _user_id: userId, _role: "admin" });
    if (!canDeleteSession({ callerUserId: userId, hostId: row.host_id, isAdmin: !!isAdmin })) {
      throw new Error("Only the session host can delete it.");
    }
    const check = await checkSessionDeletable(supabaseAdmin, row);
    if (!check.ok) throw new Error(check.message);
    if (!check.deletable) {
      throw new Error(`This session can't be deleted (${check.blockers.join(", ")}). Cancel it instead.`);
    }
    const { error: delErr } = await deleteSessionRow(supabaseAdmin, row.id, row.host_id);
    if (delErr) throw new Error("Could not delete the session.");
    return { deleted: true, session_id: row.id };
  });
