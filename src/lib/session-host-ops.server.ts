/**
 * Spec 016 FR-016-12 / FR-016-20 — host session operations for the ILWIR MCP
 * connector (owner runs sessions from ChatGPT).
 *
 * `session-manage.functions.ts` holds the same operations as createServerFn
 * handlers behind `requireSupabaseAuth`, which an MCP tool cannot call. This
 * module re-runs the SAME guards and the SAME database operations those
 * handlers use (sessions update, session_chat_messages system card,
 * session_change_log rows with identical columns, enqueueMany notifications,
 * autoEmailSessionParticipants, payment_refund_events ledger on cancel) —
 * it does not invent a second notification or audit path.
 *
 * Authority: the caller must be the session host (sessions.host_id === caller,
 * exactly like `assertHost`) or an ILWIR admin (`requireAdmin`). The service
 * client is only touched after that check for writes.
 *
 * Deliberately absent: anything that marks attendance verified. A host alone
 * never validates attendance.
 */
import type { ToolContext } from "@lovable.dev/mcp-js";
import {
  errorResult,
  jsonResult,
  requireAdmin,
  supabaseForUser,
  supabaseServiceRole,
} from "@/lib/mcp/tools/_admin";
import { checkSessionPaymentPatch } from "@/lib/session-payment-rules";
import { LOCK_REASONS } from "@/lib/session-lock-copy";
import { getSessionCheckinCodeCore } from "@/lib/attendance/presence";
import { brandedUrl, shareUrl } from "@/lib/routes";

const HOST_SESSION_SELECT =
  "id, host_id, title, start_at, end_at, capacity, fee_cents, currency, venue_name, venue_address, description, joins_locked, status, slug, visibility";

/** Statuses that occupy a roster spot (capacity floor). */
const ROSTER_STATUSES = ["joined", "attended"] as const;
/** Recipient scope used by session-manage notifyParticipants. */
const NOTIFY_STATUSES = ["joined", "attended", "waitlist"] as const;

type Priority = "low" | "medium" | "high";
type Change = {
  field: string;
  prev: string | null;
  next: string | null;
  summary: string;
  priority: Priority;
};

const PRIORITY_NUMERIC: Record<Priority, number> = { low: 3, medium: 6, high: 9 };

export type HostOpError = { ok: false; code: string; message: string };
export type HostOpResult<T> = { ok: true; data: T } | HostOpError;

type HostSession = {
  id: string;
  host_id: string;
  title: string;
  start_at: string;
  end_at: string | null;
  capacity: number;
  fee_cents: number | null;
  currency: string;
  venue_name: string | null;
  venue_address: string | null;
  description: string | null;
  joins_locked: boolean;
  status: string;
  slug: string | null;
  visibility: string | null;
};

type HostGuard =
  | { ok: true; userId: string; asAdmin: boolean; session: HostSession; sb: any }
  | HostOpError;

/** Shape a host-op result as an MCP tool result (stable error codes). */
export function hostToolResult(
  r: { ok: true; data: unknown } | HostOpError,
  label: string,
) {
  // Accepts any success shape: each op returns several (dry-run preview,
  // applied result, idempotent no-op), which a single generic can't infer.
  if (!r.ok) return errorResult(r.message, r.code);
  return jsonResult(r.data as never, label);
}

function fail(code: string, message: string): HostOpError {
  return { ok: false, code, message };
}

function ok<T>(data: T): HostOpResult<T> {
  return { ok: true, data };
}

function fmtTime(iso: string | null | undefined) {
  if (!iso) return "—";
  try {
    return new Date(iso).toLocaleString(undefined, {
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
  return `${currency} ${(cents / 100).toFixed(2)}`;
}

/**
 * Host-or-admin guard. Mirrors session-manage `assertHost` (service read of
 * sessions.host_id compared to the caller) and additionally admits admins.
 */
export async function requireSessionHost(ctx: ToolContext, sessionId: string): Promise<HostGuard> {
  if (!ctx.isAuthenticated()) {
    return fail("unauthenticated", "Sign in to ILWIR to manage your sessions.");
  }
  const userId = ctx.getUserId() as string;
  const sb = supabaseServiceRole() as any;
  const { data, error } = await sb
    .from("sessions")
    .select(HOST_SESSION_SELECT)
    .eq("id", sessionId)
    .maybeSingle();
  if (error) return fail("read_failed", "Could not read the session.");
  if (!data) return fail("not_found", "This session is no longer available.");
  const session = data as HostSession;
  if (session.host_id === userId) return { ok: true, userId, asAdmin: false, session, sb };
  const admin = await requireAdmin(ctx);
  if (admin.ok) return { ok: true, userId, asAdmin: true, session, sb };
  if (admin.code === "role_check_failed") return fail(admin.code, admin.error);
  return fail("forbidden", "Only the session host (or an ILWIR admin) can do that.");
}

async function auditHostOp(
  sb: any,
  actor: string,
  tool: string,
  sessionId: string,
  after: Record<string, unknown>,
) {
  try {
    const { error } = await sb.from("store_audit_log").insert({
      actor,
      action: `mcp.${tool}`,
      entity: "sessions",
      entity_id: sessionId,
      after: { via: "mcp", ...after },
    });
    if (error) console.warn("[session-host-ops] audit write failed", error.message);
  } catch (e) {
    console.warn("[session-host-ops] audit write failed", e);
  }
}

async function postSystemMessage(sb: any, sessionId: string, userId: string, body: string) {
  await sb.from("session_chat_messages").insert({
    session_id: sessionId,
    user_id: userId,
    kind: "system",
    body,
  });
}

async function participantIds(sb: any, sessionId: string, excludeUserId: string) {
  const { data } = await sb
    .from("session_participants")
    .select("user_id, status")
    .eq("session_id", sessionId)
    .in("status", [...NOTIFY_STATUSES]);
  return ((data ?? []) as Array<{ user_id: string }>)
    .map((p) => p.user_id)
    .filter((u) => u && u !== excludeUserId);
}

/** Same payload shape as session-manage notifyParticipants. Never throws. */
async function notifyParticipants(
  sb: any,
  sessionId: string,
  excludeUserId: string,
  payload: { type: string; title: string; body: string; priority: number; dedupKey: string },
) {
  try {
    const ids = await participantIds(sb, sessionId, excludeUserId);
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
  } catch (e) {
    console.error("[session-host-ops] notify failed", e);
  }
}

async function rosterCount(sb: any, sessionId: string): Promise<number | null> {
  const { data, error } = await sb
    .from("session_participants")
    .select("user_id, status")
    .eq("session_id", sessionId)
    .in("status", [...ROSTER_STATUSES]);
  if (error) return null;
  return (data ?? []).length;
}

// ============================================================================
// 1. List my hosted sessions
// ============================================================================
export async function hostListMySessions(
  ctx: ToolContext,
  input: { recent_days?: number; limit?: number },
) {
  if (!ctx.isAuthenticated()) {
    return fail("unauthenticated", "Sign in to ILWIR to see the sessions you host.");
  }
  const userId = ctx.getUserId() as string;
  const sb = supabaseServiceRole() as any;
  const now = Date.now();
  const since = new Date(now - (input.recent_days ?? 14) * 86_400_000).toISOString();
  const { data, error } = await sb
    .from("sessions")
    .select("id, title, start_at, end_at, status, joins_locked, capacity, slug, visibility")
    .eq("host_id", userId)
    .gte("start_at", since)
    .order("start_at", { ascending: true })
    .limit(input.limit ?? 30);
  if (error) return fail("read_failed", "Could not read your hosted sessions.");
  const rows = (data ?? []) as Array<Record<string, any>>;
  const counts: Record<string, number> = {};
  let countsKnown = true;
  if (rows.length) {
    const { data: parts, error: partErr } = await sb
      .from("session_participants")
      .select("session_id, status")
      .in(
        "session_id",
        rows.map((r) => r.id),
      )
      .in("status", [...ROSTER_STATUSES]);
    if (partErr) countsKnown = false;
    for (const p of (parts ?? []) as Array<{ session_id: string }>) {
      counts[p.session_id] = (counts[p.session_id] ?? 0) + 1;
    }
  }
  const shaped = rows.map((r) => ({
    id: r.id,
    title: r.title,
    start_at: r.start_at,
    end_at: r.end_at ?? null,
    status: r.status,
    joins_locked: !!r.joins_locked,
    capacity: r.capacity,
    joined_count: countsKnown ? (counts[r.id] ?? 0) : null,
  }));
  return ok({
    upcoming: shaped.filter((s) => new Date(s.start_at).getTime() >= now),
    recent: shaped.filter((s) => new Date(s.start_at).getTime() < now).reverse(),
    joined_count_unavailable: !countsKnown,
  });
}

// ============================================================================
// 2. Roster — display name / handle / status only. Never phone or email.
// ============================================================================
export async function hostGetRoster(ctx: ToolContext, input: { session_id: string }) {
  const g = await requireSessionHost(ctx, input.session_id);
  if (!g.ok) return g;
  const { sb, session } = g;
  const { data: parts, error } = await sb
    .from("session_participants")
    .select("user_id, status, joined_at")
    .eq("session_id", input.session_id)
    .in("status", [...NOTIFY_STATUSES])
    .order("joined_at", { ascending: true });
  if (error) return fail("read_failed", "Could not read the roster.");
  const rows = (parts ?? []) as Array<{ user_id: string; status: string }>;
  const ids = rows.map((r) => r.user_id).filter(Boolean);
  const names: Record<string, { display_name: string | null; handle: string | null }> = {};
  if (ids.length) {
    const { data: profs } = await sb
      .from("profiles")
      .select("id, display_name, username")
      .in("id", ids);
    for (const p of (profs ?? []) as Array<Record<string, any>>) {
      names[p.id] = { display_name: p.display_name ?? null, handle: p.username ?? null };
    }
  }
  const players = rows.map((r) => ({
    display_name: names[r.user_id]?.display_name ?? null,
    handle: names[r.user_id]?.handle ?? null,
    status: r.status,
    is_host: r.user_id === session.host_id,
  }));
  // Spec 017 FR-017-24: say plainly when the host plays but is not seated.
  const { data: inc } = await sb.from("sessions").select("include_host, slug").eq("id", session.id).maybeSingle();
  const hostPlays = (inc as any)?.include_host !== false;
  const hostSeated = rows.some((r) => r.user_id === session.host_id);
  return ok({
    session_id: session.id,
    title: session.title,
    host_plays: hostPlays,
    host_on_roster: hostSeated,
    host_note:
      hostPlays && !hostSeated
        ? "The host is set to play but is not on the roster. Use host_seat_myself to take your spot."
        : null,
    share_link: (inc as any)?.slug ? `https://ilwirsports.app/join/${(inc as any).slug}` : `https://ilwirsports.app/sessions/${session.id}`,
    capacity: session.capacity,
    joined_count: rows.filter((r) => (ROSTER_STATUSES as readonly string[]).includes(r.status))
      .length,
    waitlist_count: rows.filter((r) => r.status === "waitlist").length,
    players,
  });
}

// ============================================================================
// 3. Edit — subset of updateSessionFields with the same rules + side effects.
// ============================================================================
export type HostEditPatch = {
  title?: string;
  description?: string | null;
  start_at?: string;
  end_at?: string | null;
  venue_name?: string | null;
  venue_address?: string | null;
  capacity?: number;
  fee_cents?: number;
  /** Spec 017 FR-017-70: rename the share link; old link stays as an alias. */
  slug?: string;
};

function buildChanges(current: HostSession, p: HostEditPatch): Change[] {
  const changes: Change[] = [];
  if (p.title !== undefined && p.title !== current.title) {
    changes.push({
      field: "title",
      prev: current.title,
      next: p.title,
      summary: `Session renamed to "${p.title}".`,
      priority: "low",
    });
  }
  if (p.description !== undefined && (p.description ?? "") !== (current.description ?? "")) {
    changes.push({
      field: "description",
      prev: current.description,
      next: p.description,
      summary: "Session description updated.",
      priority: "low",
    });
  }
  if (p.start_at !== undefined && p.start_at !== current.start_at) {
    const sameDay = new Date(current.start_at).toDateString() === new Date(p.start_at).toDateString();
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
  const nextName = (p.venue_name ?? current.venue_name ?? "").trim();
  const locationLabel = nextName || "the new venue";
  if (p.venue_name !== undefined && (p.venue_name ?? "") !== (current.venue_name ?? "")) {
    changes.push({
      field: "venue_name",
      prev: current.venue_name,
      next: p.venue_name,
      summary: p.venue_name ? `📍 Venue updated to ${locationLabel}.` : "Venue name removed.",
      priority: "low",
    });
  }
  if (p.venue_address !== undefined && (p.venue_address ?? "") !== (current.venue_address ?? "")) {
    changes.push({
      field: "venue_address",
      prev: current.venue_address,
      next: p.venue_address,
      summary: nextName ? `Address updated for ${locationLabel}.` : "Venue address updated.",
      priority: "low",
    });
  }
  if (p.capacity !== undefined && p.capacity !== current.capacity) {
    changes.push({
      field: "capacity",
      prev: String(current.capacity),
      next: String(p.capacity),
      summary:
        p.capacity > current.capacity
          ? `More spots opened — capacity now ${p.capacity}.`
          : `Capacity tightened to ${p.capacity}.`,
      priority: "medium",
    });
  }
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
  return changes;
}

const EDIT_DB_FIELDS = [
  "title",
  "description",
  "start_at",
  "end_at",
  "venue_name",
  "venue_address",
  "capacity",
  "fee_cents",
] as const;

export async function hostEditSession(
  ctx: ToolContext,
  input: { session_id: string; patch: HostEditPatch; dry_run?: boolean },
) {
  const g = await requireSessionHost(ctx, input.session_id);
  if (!g.ok) return g;
  const { sb, userId, session: current, asAdmin } = g;
  const p = input.patch ?? {};

  if (current.status === "cancelled") {
    return fail("session_cancelled", "This session has been cancelled and can't be edited.");
  }
  const started = current.start_at != null && new Date(current.start_at).getTime() <= Date.now();
  if (started || current.status === "ended" || current.status === "completed") {
    if (
      p.start_at !== undefined ||
      p.end_at !== undefined ||
      p.capacity !== undefined ||
      p.fee_cents !== undefined
    ) {
      return fail(
        "session_started",
        "This session has already started and its time, capacity, and fee are locked. Create a new session instead.",
      );
    }
  }
  if (p.start_at !== undefined && new Date(p.start_at).getTime() <= Date.now()) {
    return fail("start_in_past", "The new start time must be in the future.");
  }
  const nextStart = p.start_at ?? current.start_at;
  const nextEnd = p.end_at !== undefined ? p.end_at : current.end_at;
  if (nextEnd && new Date(nextEnd).getTime() <= new Date(nextStart).getTime()) {
    return fail("invalid_time_range", "The end time must be after the start time.");
  }
  // Spec 017 FR-017-70 — URL rename. Validate + collision-check up front so a
  // bad slug never half-applies the other edits.
  let nextSlug: string | null = null;
  if (p.slug !== undefined) {
    const { validateSlugStrict, slugErrorMessage, slugify } = await import("@/lib/slug");
    const clean = slugify(p.slug);
    const v = validateSlugStrict(clean);
    if (!v.ok) return fail("invalid_slug", slugErrorMessage(v.error));
    if (v.slug !== (current.slug ?? "")) {
      const { data: hit } = await sb.from("sessions").select("id").ilike("slug", v.slug).neq("id", input.session_id).maybeSingle();
      const { data: alias } = await sb
        .from("session_slug_aliases")
        .select("session_id")
        .eq("slug", v.slug)
        .maybeSingle();
      if (hit || (alias && (alias as any).session_id !== input.session_id)) {
        return fail("slug_taken", "That link is already used by another session. Try another name.");
      }
      nextSlug = v.slug;
    }
  }
  if (p.capacity !== undefined) {
    const joined = await rosterCount(sb, input.session_id);
    if (joined == null) return fail("read_failed", "Could not count the current roster.");
    if (p.capacity < joined) {
      return fail(
        "capacity_below_roster",
        `Capacity can't go below the ${joined} players already joined.`,
      );
    }
  }
  if (p.fee_cents !== undefined) {
    const { data: qrRow, error: qrErr } = await sb
      .from("sessions")
      .select("payment_qr_url")
      .eq("id", input.session_id)
      .maybeSingle();
    if (qrErr) return fail("read_failed", "Could not read the session payment setup.");
    const feeCheck = checkSessionPaymentPatch(
      { fee_cents: current.fee_cents ?? 0, payment_qr_url: qrRow?.payment_qr_url ?? null },
      { fee_cents: p.fee_cents },
    );
    if (!feeCheck.ok) return fail("payment_rule", feeCheck.reason ?? "This fee change is not allowed.");
  }

  const changes = buildChanges(current, p);
  if (nextSlug) {
    changes.push({
      field: "slug",
      prev: current.slug,
      next: nextSlug,
      summary: `Session link is now ilwirsports.app/join/${nextSlug} (the old link still works).`,
      priority: "low",
    });
  }
  const maxPriority: Priority = changes.some((c) => c.priority === "high")
    ? "high"
    : changes.some((c) => c.priority === "medium")
      ? "medium"
      : "low";
  const preview = changes.map((c) => ({ field: c.field, from: c.prev, to: c.next, summary: c.summary }));

  if (!changes.length) return ok({ session_id: input.session_id, changed: 0, changes: [] });
  if (input.dry_run) {
    return ok({
      dry_run: true,
      session_id: input.session_id,
      would_change: preview,
      would_notify_players: maxPriority !== "low",
    });
  }

  const dbPatch: Record<string, unknown> = {};
  for (const k of EDIT_DB_FIELDS) {
    if (changes.some((c) => c.field === k)) dbPatch[k] = (p as Record<string, unknown>)[k];
  }
  if (nextSlug) {
    // The DB trigger archives the previous slug into session_slug_aliases.
    dbPatch.slug = nextSlug;
    dbPatch.slug_updated_at = new Date().toISOString();
  }
  const { error: upErr } = await sb.from("sessions").update(dbPatch).eq("id", input.session_id);
  if (upErr) return fail("update_failed", "Could not save the session changes.");

  const heading =
    maxPriority === "high"
      ? "SESSION UPDATED"
      : maxPriority === "medium"
        ? "Session details updated"
        : "Note from host";
  await postSystemMessage(
    sb,
    input.session_id,
    userId,
    `${heading}\n${changes.map((c) => `• ${c.summary}`).join("\n")}`,
  );
  await sb.from("session_change_log").insert(
    changes.map((c) => ({
      session_id: input.session_id,
      actor_id: userId,
      field: c.field,
      prev_value: c.prev,
      new_value: c.next,
      summary: c.summary,
      priority: c.priority,
    })),
  );
  if (maxPriority !== "low") {
    await notifyParticipants(sb, input.session_id, userId, {
      type: maxPriority === "high" ? "session_rescheduled" : "session_updated",
      title: `${current.title} updated`,
      body: changes.find((c) => c.priority === maxPriority)?.summary ?? "Session details were updated.",
      priority: PRIORITY_NUMERIC[maxPriority],
      dedupKey: `session-update:${input.session_id}:${Date.now().toString(36)}`,
    });
  }
  // Material edits (time / venue) email participants — same engine and
  // templates as updateSessionFields. Never fails the edit.
  try {
    const timeChange = changes.find((c) => c.field === "start_at" || c.field === "end_at");
    const venueChange = changes.find((c) => c.field === "venue_name" || c.field === "venue_address");
    if (timeChange || venueChange) {
      const { autoEmailSessionParticipants } = await import("@/lib/email/session-auto-email.server");
      const minuteBucket = Math.floor(Date.now() / 60_000);
      if (timeChange) {
        await autoEmailSessionParticipants({
          sessionId: input.session_id,
          hostId: userId,
          templateName: "session-rescheduled",
          title: `${current.title} rescheduled`,
          body: `The kickoff moved from ${fmtTime(timeChange.prev ?? current.start_at)} to ${fmtTime(timeChange.next ?? current.start_at)}. Tap through for the updated details.`,
          url: `/sessions/${input.session_id}`,
          batchKey: `session:${input.session_id}:session-rescheduled:${minuteBucket}`,
          critical: true,
        });
      }
      if (venueChange) {
        const oldV = current.venue_name ?? current.venue_address ?? "previous venue";
        const newV =
          p.venue_name ?? current.venue_name ?? p.venue_address ?? current.venue_address ?? "the new venue";
        await autoEmailSessionParticipants({
          sessionId: input.session_id,
          hostId: userId,
          templateName: "venue-update",
          title: `${current.title} — venue updated`,
          body: `Venue changed from ${oldV} to ${newV}. Open the session for the live map.`,
          url: `/sessions/${input.session_id}`,
          batchKey: `session:${input.session_id}:venue-update:${minuteBucket}`,
          critical: false,
        });
      }
    }
  } catch (e) {
    console.error("[session-host-ops] auto-email dispatch failed", e);
  }
  await auditHostOp(sb, userId, "host_edit_session", input.session_id, {
    changes: preview,
    as_admin: asAdmin,
  });
  return ok({ session_id: input.session_id, changed: changes.length, priority: maxPriority, changes: preview });
}

// ============================================================================
// 4. Cancel — same writes as cancelSessionWithBroadcast (incl. refund ledger).
// ============================================================================
export type CancelReason = "host" | "weather" | "venue" | "other";

export async function hostCancelSession(
  ctx: ToolContext,
  input: { session_id: string; reason: CancelReason; note?: string; confirm?: boolean; dry_run?: boolean },
) {
  const g = await requireSessionHost(ctx, input.session_id);
  if (!g.ok) return g;
  const { sb, userId, session: current, asAdmin } = g;
  if (current.status === "cancelled") {
    return fail("session_cancelled", "This session has already been cancelled.");
  }
  const note = input.note?.trim();
  const reasonCopy =
    input.reason === "weather"
      ? "Weather conditions may affect safety tonight."
      : input.reason === "venue"
        ? "Venue is no longer available."
        : note
          ? note
          : "Thank you for your understanding.";
  const paid = (current.fee_cents ?? 0) > 0;
  const preview = {
    session_id: input.session_id,
    title: current.title,
    start_at: current.start_at,
    reason: input.reason,
    message_to_players: reasonCopy,
    paid_session: paid,
    refund_ledger: paid
      ? "Approved player payments will be recorded as refunds owed (settled through the admin refund funnel)."
      : null,
  };
  if (input.dry_run) return ok({ dry_run: true, would_cancel: preview });
  if (input.confirm !== true) {
    return ok({
      confirmation_required: true,
      would_cancel: preview,
      next_action:
        "Cancelling notifies every player and cannot be undone here. Confirm with the owner, then call again with confirm=true.",
    });
  }

  const { error } = await sb
    .from("sessions")
    .update({ status: "cancelled", chat_read_only: true, chat_locked_at: new Date().toISOString() })
    .eq("id", input.session_id);
  if (error) return fail("update_failed", "Could not cancel the session.");

  if (paid) {
    try {
      const { data: paidRows } = await sb
        .from("participant_payments")
        .select("id, amount_cents")
        .eq("session_id", input.session_id)
        .eq("status", "approved");
      const rows = (paidRows ?? []) as Array<{ id: string; amount_cents: number }>;
      if (rows.length) {
        const { data: existing } = await sb
          .from("payment_refund_events")
          .select("payment_id")
          .in(
            "payment_id",
            rows.map((r) => r.id),
          )
          .eq("action", "session_cancelled_refund");
        const done = new Set(((existing ?? []) as Array<{ payment_id: string }>).map((r) => r.payment_id));
        const fresh = rows.filter((r) => !done.has(r.id));
        if (fresh.length) {
          await sb.from("payment_refund_events").insert(
            fresh.map((r) => ({
              payment_id: r.id,
              action: "session_cancelled_refund",
              actor_id: userId,
              note: "Session cancelled by host; refund owed to participant.",
              amount_cents: r.amount_cents,
            })),
          );
        }
      }
    } catch (e) {
      console.error("[session-host-ops] refund ledger write failed", e);
    }
  }

  await postSystemMessage(
    sb,
    input.session_id,
    userId,
    `SESSION CANCELLED\n${current.title} has been cancelled by the host.\n${reasonCopy}`,
  );
  await sb.from("session_change_log").insert({
    session_id: input.session_id,
    actor_id: userId,
    field: "status",
    prev_value: current.status,
    new_value: "cancelled",
    summary: `Session cancelled (${input.reason}).`,
    priority: "high",
  });
  await notifyParticipants(sb, input.session_id, userId, {
    type: "session_cancelled",
    title: `${current.title} cancelled`,
    body: reasonCopy,
    priority: 9,
    dedupKey: `session-cancel:${input.session_id}`,
  });
  try {
    const { autoEmailSessionParticipants } = await import("@/lib/email/session-auto-email.server");
    await autoEmailSessionParticipants({
      sessionId: input.session_id,
      hostId: userId,
      templateName: "session-cancelled",
      title: `${current.title} cancelled`,
      body: `${current.title} on ${fmtTime(current.start_at)} has been cancelled. ${reasonCopy}`,
      url: `/sessions/${input.session_id}`,
      batchKey: `session:${input.session_id}:session-cancelled:${Math.floor(Date.now() / 60_000)}`,
      critical: true,
    });
  } catch (e) {
    console.error("[session-host-ops] cancel auto-email failed", e);
  }
  await auditHostOp(sb, userId, "host_cancel_session", input.session_id, {
    reason: input.reason,
    note: note ?? null,
    as_admin: asAdmin,
  });
  return ok({ session_id: input.session_id, cancelled: true, reason: input.reason });
}

// ============================================================================
// 5. Join lock — same writes as toggleSessionJoinLock.
// ============================================================================
export async function hostSetJoinLock(
  ctx: ToolContext,
  input: { session_id: string; locked: boolean; dry_run?: boolean },
) {
  const g = await requireSessionHost(ctx, input.session_id);
  if (!g.ok) return g;
  const { sb, userId, session: current, asAdmin } = g;
  if (!!current.joins_locked === input.locked) {
    return ok({ session_id: input.session_id, unchanged: true, locked: input.locked });
  }
  if (input.dry_run) {
    return ok({ dry_run: true, session_id: input.session_id, would_set_locked: input.locked });
  }
  const { error } = await sb
    .from("sessions")
    .update({ joins_locked: input.locked })
    .eq("id", input.session_id)
    .eq("host_id", current.host_id);
  if (error) return fail("update_failed", "Couldn't update joins. Please try again.");

  const summary = input.locked ? "Joins are now closed. Squad finalized." : "New spots just opened.";
  const heading = input.locked ? "SQUAD LOCKED" : "JOINS REOPENED";
  try {
    await postSystemMessage(sb, input.session_id, userId, `${heading}\n${summary}`);
    await sb.from("session_change_log").insert({
      session_id: input.session_id,
      actor_id: userId,
      field: "joins_locked",
      prev_value: String(current.joins_locked),
      new_value: String(input.locked),
      summary,
      priority: "medium",
    });
    await notifyParticipants(sb, input.session_id, userId, {
      type: input.locked ? "session_locked" : "session_reopened",
      title: `${current.title}`,
      body: summary,
      priority: 6,
      dedupKey: `session-lock:${input.session_id}:${input.locked ? "lock" : "open"}`,
    });
  } catch (e) {
    console.error("[session-host-ops] lock side effects failed", e);
  }
  await auditHostOp(sb, userId, "host_set_join_lock", input.session_id, {
    locked: input.locked,
    as_admin: asAdmin,
  });
  return ok({ session_id: input.session_id, locked: input.locked });
}

// ============================================================================
// 6. Message players — same path as sendSessionPlayerUpdate (idempotent).
// ============================================================================
export async function hostMessagePlayers(
  ctx: ToolContext,
  input: { session_id: string; message: string; client_request_id?: string; dry_run?: boolean },
) {
  const g = await requireSessionHost(ctx, input.session_id);
  if (!g.ok) return g;
  const { sb, userId, session: sess, asAdmin } = g;
  const message = (input.message ?? "").trim();
  if (!message || message.length > 500) {
    return fail("invalid_message", "The message must be 1–500 characters.");
  }
  if (sess.status === "cancelled") return fail("session_cancelled", LOCK_REASONS.cancelled.postNote);
  if (sess.joins_locked) return fail("session_locked", LOCK_REASONS.locked.postNote);

  if (input.dry_run) {
    const ids = await participantIds(sb, input.session_id, userId);
    return ok({ dry_run: true, session_id: input.session_id, message, would_notify: ids.length });
  }

  const requestId = input.client_request_id ?? globalThis.crypto.randomUUID();
  const { data: existing, error: existingErr } = await sb
    .from("session_change_log")
    .select("id")
    .eq("session_id", input.session_id)
    .eq("client_request_id", requestId)
    .maybeSingle();
  if (existingErr) return fail("read_failed", "Could not check for a duplicate update.");
  if (existing?.id) {
    return ok({ session_id: input.session_id, update_id: existing.id, idempotent: true });
  }

  const { data: inserted, error: insErr } = await sb
    .from("session_change_log")
    .insert({
      session_id: input.session_id,
      actor_id: userId,
      field: "player_note",
      prev_value: null,
      new_value: message,
      summary: message,
      priority: "medium",
      client_request_id: requestId,
    })
    .select("id")
    .single();
  if (insErr) return fail("write_failed", "Could not record the player update.");
  const { data: chat, error: chatErr } = await sb
    .from("session_chat_messages")
    .insert({ session_id: input.session_id, user_id: userId, kind: "system", body: message })
    .select("id")
    .single();
  if (chatErr) return fail("write_failed", "Could not post the update to the session chat.");

  let notified = 0;
  try {
    const ids = await participantIds(sb, input.session_id, userId);
    if (ids.length) {
      const { enqueueMany } = await import("@/lib/notify.server");
      await enqueueMany(ids, {
        category: "session_reminder",
        type: "session_updated",
        title: `${sess.title ?? "Session update"} — note from host`,
        body: message,
        link: `/sessions/${input.session_id}`,
        dedupKey: `session-note:${inserted.id}`,
        priority: 6,
        metadata: { session_id: input.session_id, update_id: inserted.id },
      });
      notified = ids.length;
    }
  } catch (e) {
    console.error("[session-host-ops] player update notify failed", e);
  }
  await auditHostOp(sb, userId, "host_message_players", input.session_id, {
    update_id: inserted.id,
    length: message.length,
    as_admin: asAdmin,
  });
  return ok({
    session_id: input.session_id,
    update_id: inserted.id,
    chat_message_id: chat?.id ?? null,
    idempotent: false,
    notified_players: notified,
  });
}

// ============================================================================
// 7. Rotating check-in code — same RPC as getSessionCheckinCode, as the user.
// ============================================================================
export async function hostGetCheckinCode(ctx: ToolContext, input: { session_id: string }) {
  const g = await requireSessionHost(ctx, input.session_id);
  if (!g.ok) return g;
  if (g.session.status === "cancelled") return fail("session_cancelled", "This session was cancelled.");
  try {
    // The RPC re-checks host/admin via auth.uid(), so it must run as the caller.
    const res = await getSessionCheckinCodeCore(supabaseForUser(ctx), { session_id: input.session_id });
    return ok({
      session_id: input.session_id,
      code: res.code,
      step_ends_at: res.step_ends_at,
      rotates_every_seconds: 15,
      host_scan_page_url: brandedUrl(`/sessions/${input.session_id}/scan`),
      note: "The code rotates every 15 seconds (the previous code is still accepted briefly). Players enter it on their check-in screen; it does not by itself verify attendance.",
    });
  } catch (e) {
    return fail("checkin_code_failed", e instanceof Error ? e.message : "Could not get the check-in code.");
  }
}

// ============================================================================
// 8. Share links
// ============================================================================
export async function hostGetShareLinks(ctx: ToolContext, input: { session_id: string }) {
  const g = await requireSessionHost(ctx, input.session_id);
  if (!g.ok) return g;
  const { session } = g;
  const slug = session.slug?.trim() || null;
  if (!slug) {
    return ok({
      session_id: session.id,
      slug: null,
      session_url: shareUrl.sessionById(session.id),
      join_url: null,
      note: "This session has no public slug yet, so only the id-based link is available.",
    });
  }
  const isPublic = (session.visibility ?? "public") === "public";
  return ok({
    session_id: session.id,
    slug,
    visibility: session.visibility ?? null,
    session_url: shareUrl.session(slug),
    join_url: isPublic ? shareUrl.join(slug) : null,
    note: isPublic
      ? null
      : "Private, club and unlisted sessions are shared with an invite code from the app, not a /join link.",
  });
}
