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
import { toMalaysiaIso } from "@/lib/format-datetime";
import { SESSION_SLUG_REGEX } from "@/lib/slug";
import { compareOrderReadPosition, isOrderReadTimestamp } from "@/lib/store/order-read-timestamp";
import {
  HOST_NOT_ON_ROSTER_NOTE,
  HOST_ROSTER_LIMIT,
  HOST_ROSTER_PROFILE_BATCH,
  HOST_ROSTER_NAME_LIMIT,
  HOST_ROSTER_TITLE_LIMIT,
  type HostRoster,
  type HostRosterPlayer,
} from "@/lib/session-host-roster";

const HOST_SESSION_SELECT =
  "id, host_id, title, start_at, end_at, capacity, fee_cents, currency, venue_name, venue_address, description, joins_locked, status, slug, visibility, include_host";
const HOST_RECORD_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const isHostRecordId = (value: unknown): value is string =>
  typeof value === "string" && HOST_RECORD_ID.test(value);
const isHostRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value);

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
  include_host: boolean;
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

/** Format an instant in Malaysia time (D-138 echo). */
function fmtTimeMyt(iso: string | null | undefined) {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleString("en-GB", {
    timeZone: "Asia/Kuala_Lumpur",
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  });
}

function fmtMoney(cents: number, currency: string) {
  return `${currency} ${(cents / 100).toFixed(2)}`;
}

/**
 * Host-or-admin guard. Mirrors session-manage `assertHost` (service read of
 * sessions.host_id compared to the caller) and additionally admits admins.
 */
export async function requireSessionHost(ctx: ToolContext, sessionId: string): Promise<HostGuard> {
  const unauthenticated = () =>
    fail("unauthenticated", "Sign in to ILWIR to manage your sessions.");
  let userId: string;
  try {
    if (ctx.isAuthenticated() !== true) return unauthenticated();
    const identity = ctx.getUserId();
    const token = ctx.getToken();
    if (!isHostRecordId(identity) || typeof token !== "string" || !token.trim())
      return unauthenticated();
    userId = identity.toLowerCase();
  } catch {
    // A malformed/throwing transport context must not reach a service-role
    // client or expose a token/provider exception in the tool result.
    return unauthenticated();
  }
  if (!isHostRecordId(sessionId))
    return fail("invalid_input", "A valid session identity is required.");

  let sb: ReturnType<typeof supabaseServiceRole>;
  let session: HostSession;
  try {
    sb = supabaseServiceRole();
    const { data, error } = await sb
      .from("sessions")
      .select(HOST_SESSION_SELECT)
      .eq("id", sessionId)
      .maybeSingle();
    if (error !== null) return fail("read_failed", "Could not read the session.");
    if (data === null) return fail("not_found", "This session is no longer available.");
    if (
      !isHostRecord(data) ||
      !isHostRecordId(data.id) ||
      !isHostRecordId(data.host_id) ||
      data.id.toLowerCase() !== sessionId.toLowerCase()
    ) {
      return fail("read_failed", "Could not verify session ownership.");
    }
    session = {
      ...data,
      id: data.id.toLowerCase(),
      host_id: data.host_id.toLowerCase(),
    } as HostSession;
  } catch {
    return fail("read_failed", "Could not read the session.");
  }
  if (session.host_id === userId) return { ok: true, userId, asAdmin: false, session, sb };
  try {
    const admin = await requireAdmin(ctx);
    if (admin?.ok === true) {
      if (!isHostRecordId(admin.userId) || admin.userId.toLowerCase() !== userId) {
        return fail("role_check_failed", "Could not verify admin role.");
      }
      return { ok: true, userId, asAdmin: true, session, sb };
    }
    if (admin?.ok !== false || admin.code === "role_check_failed") {
      return fail("role_check_failed", "Could not verify admin role.");
    }
    if (admin.code === "unauthenticated") return unauthenticated();
  } catch {
    return fail("role_check_failed", "Could not verify admin role.");
  }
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
export async function hostGetRoster(
  ctx: ToolContext,
  input: { session_id: string },
): Promise<HostOpResult<HostRoster>> {
  const g = await requireSessionHost(ctx, input.session_id);
  if (!g.ok) return g;
  const { sb, session } = g;
  const unavailable = () => fail("read_incomplete", "The complete roster could not be verified.");
  const evidenceRows = (value: unknown, maximum: number): HostOpResult<unknown[]> => {
    if (!isHostRecord(value)) return unavailable();
    if (value.error !== null) {
      return isHostRecord(value.error)
        ? fail("read_failed", "Could not read the roster.")
        : unavailable();
    }
    if (
      !Array.isArray(value.data) ||
      typeof value.count !== "number" ||
      !Number.isSafeInteger(value.count) ||
      value.count < 0 ||
      value.count > maximum ||
      value.count !== value.data.length
    )
      return unavailable();
    return ok(value.data);
  };
  try {
    // Validate roster-only fields here; other host operations keep their
    // existing guard contract. Missing include_host/visibility is not a default.
    if (
      typeof session.include_host !== "boolean" ||
      typeof session.title !== "string" ||
      !session.title.trim() ||
      session.title.length > HOST_ROSTER_TITLE_LIMIT ||
      !Number.isSafeInteger(session.capacity) ||
      session.capacity < 1 ||
      (session.slug !== null && typeof session.slug !== "string") ||
      !(
        session.visibility === null ||
        ["public", "private", "club", "unlisted"].includes(session.visibility)
      )
    )
      return unavailable();
    const slug = session.slug?.trim() || null;
    if (slug !== null && !SESSION_SLUG_REGEX.test(slug)) return unavailable();

    const participants = evidenceRows(
      await sb
        .from("session_participants")
        .select("session_id, user_id, status, joined_at", { count: "exact" })
        .eq("session_id", session.id)
        .in("status", [...NOTIFY_STATUSES])
        .order("joined_at", { ascending: true })
        .order("user_id", { ascending: true })
        .limit(HOST_ROSTER_LIMIT + 1),
      HOST_ROSTER_LIMIT,
    );
    if (!participants.ok) return participants;
    const rows: Array<{ user_id: string; status: HostRosterPlayer["status"]; joined_at: string }> =
      [];
    const identities = new Set<string>();
    for (const value of participants.data) {
      if (
        !isHostRecord(value) ||
        Object.keys(value).length !== 4 ||
        !Object.keys(value).every((key) =>
          ["session_id", "user_id", "status", "joined_at"].includes(key),
        ) ||
        !isHostRecordId(value.session_id) ||
        value.session_id.toLowerCase() !== session.id ||
        !isHostRecordId(value.user_id) ||
        (value.status !== "joined" && value.status !== "attended" && value.status !== "waitlist") ||
        !isOrderReadTimestamp(value.joined_at)
      )
        return unavailable();
      const userId = value.user_id.toLowerCase();
      if (identities.has(userId)) return unavailable();
      identities.add(userId);
      rows.push({ user_id: userId, status: value.status, joined_at: value.joined_at });
    }
    // Same oldest-first order, with exact timestamp precision and an identity
    // tie-break. No chronology is inferred from a truncated REST response.
    rows.sort((a, b) =>
      compareOrderReadPosition(
        { created_at: a.joined_at, id: a.user_id },
        { created_at: b.joined_at, id: b.user_id },
      ),
    );
    const ids = rows.map((row) => row.user_id);
    const names = new Map<string, { display_name: string | null; handle: string | null }>();
    for (let at = 0; at < ids.length; at += HOST_ROSTER_PROFILE_BATCH) {
      const batch = ids.slice(at, at + HOST_ROSTER_PROFILE_BATCH);
      const profiles = evidenceRows(
        await sb
          .from("profiles")
          .select("id, display_name, username", { count: "exact" })
          .in("id", batch)
          .order("id", { ascending: true })
          .limit(batch.length + 1),
        batch.length,
      );
      if (!profiles.ok) return profiles;
      if (profiles.data.length !== batch.length) return unavailable();
      const expected = new Set(batch);
      for (const value of profiles.data) {
        if (
          !isHostRecord(value) ||
          Object.keys(value).length !== 3 ||
          !Object.keys(value).every((key) => ["id", "display_name", "username"].includes(key)) ||
          !isHostRecordId(value.id) ||
          !(
            value.display_name === null ||
            (typeof value.display_name === "string" &&
              value.display_name.length <= HOST_ROSTER_NAME_LIMIT)
          ) ||
          !(
            value.username === null ||
            (typeof value.username === "string" && value.username.length <= HOST_ROSTER_NAME_LIMIT)
          )
        )
          return unavailable();
        const id = value.id.toLowerCase();
        if (!expected.has(id) || names.has(id)) return unavailable();
        names.set(id, { display_name: value.display_name, handle: value.username });
      }
    }
    if (names.size !== rows.length) return unavailable();
    const players: HostRosterPlayer[] = [];
    for (const row of rows) {
      const profile = names.get(row.user_id);
      if (!profile) return unavailable();
      players.push({
        display_name: profile.display_name,
        handle: profile.handle,
        status: row.status,
        is_host: row.user_id === session.host_id,
      });
    }
    const hostPlays = session.include_host;
    // Preserve the existing meaning: a waitlisted host is also on the roster.
    const hostOnRoster = players.some((player) => player.is_host);
    const isPublic = session.visibility === null || session.visibility === "public";
    const roster: HostRoster = {
      session_id: session.id,
      title: session.title,
      host_plays: hostPlays,
      host_on_roster: hostOnRoster,
      host_note: hostPlays && !hostOnRoster ? HOST_NOT_ON_ROSTER_NOTE : null,
      share_link: slug && isPublic ? shareUrl.join(slug) : shareUrl.sessionById(session.id),
      capacity: session.capacity,
      joined_count: players.filter(
        (player) => player.status === "joined" || player.status === "attended",
      ).length,
      waitlist_count: players.filter((player) => player.status === "waitlist").length,
      players,
    };
    return ok(roster);
  } catch {
    return fail("read_failed", "Could not read the roster.");
  }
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
  visibility?: "public" | "private" | "club_only";
  /** Spec 017 FR-017-70: rename the share link; old link stays as an alias. */
  slug?: string;
};

/** Same moment in time? Null/empty only equals null/empty; unparseable falls back to string equality. */
export function sameInstant(a: string | null | undefined, b: string | null | undefined): boolean {
  const aa = a ?? null;
  const bb = b ?? null;
  if (!aa || !bb) return !aa && !bb;
  const ta = new Date(aa).getTime();
  const tb = new Date(bb).getTime();
  if (Number.isNaN(ta) || Number.isNaN(tb)) return aa === bb;
  return ta === tb;
}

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
  // Compare instants, not strings: the DB returns "2026-10-10T10:00:00+00:00"
  // while the client sends "2026-10-10T10:00:00.000Z" for the same moment,
  // and a string compare fired a "time changed" notification on every save.
  if (p.start_at !== undefined && !sameInstant(p.start_at, current.start_at)) {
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
  if (p.end_at !== undefined && !sameInstant(p.end_at ?? null, current.end_at ?? null)) {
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
  if (p.visibility !== undefined && p.visibility !== (current.visibility ?? "public")) {
    changes.push({
      field: "visibility",
      prev: current.visibility ?? "public",
      next: p.visibility,
      summary: `Session visibility updated to ${p.visibility}.`,
      priority: "low",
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
  "visibility",
] as const;

export async function hostEditSession(
  ctx: ToolContext,
  input: { session_id: string; patch: HostEditPatch; dry_run?: boolean },
) {
  const g = await requireSessionHost(ctx, input.session_id);
  if (!g.ok) return g;
  const { sb, userId, session: current, asAdmin } = g;
  const p = input.patch ?? {};

  // Spec 018 FR-018-07 (D-138): a bare local ISO time has no offset and would
  // otherwise be read as the server's zone (UTC) → +8h shift. Normalise once,
  // up front, so every comparison and the DB write use the Malaysia instant.
  if (p.start_at !== undefined) p.start_at = toMalaysiaIso(p.start_at);
  if (p.end_at !== undefined && p.end_at !== null) p.end_at = toMalaysiaIso(p.end_at);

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
    const { validateSessionSlugStrict, slugErrorMessage, sessionSlugify } = await import("@/lib/slug");
    const clean = sessionSlugify(p.slug);
    const v = validateSessionSlugStrict(clean);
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
  const storedStart = p.start_at ?? current.start_at;
  const storedEnd = p.end_at !== undefined ? p.end_at : current.end_at;
  const storedTimes = {
    start_at: storedStart,
    end_at: storedEnd,
    start_at_myt: fmtTimeMyt(storedStart),
    end_at_myt: fmtTimeMyt(storedEnd),
    timezone: "Asia/Kuala_Lumpur",
  };
  if (input.dry_run) {
    return ok({
      dry_run: true,
      session_id: input.session_id,
      would_change: preview,
      would_notify_players: maxPriority !== "low",
      ...storedTimes,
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
  return ok({ session_id: input.session_id, changed: changes.length, priority: maxPriority, changes: preview, ...storedTimes });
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
  if (
    typeof input.locked !== "boolean" ||
    (input.dry_run !== undefined && typeof input.dry_run !== "boolean")
  ) {
    return fail("invalid_input", "Choose whether joins should be locked or reopened.");
  }
  if (typeof current.joins_locked !== "boolean") {
    return fail("read_failed", "Could not verify the current join setting.");
  }
  if (current.joins_locked === input.locked) {
    return ok({ session_id: input.session_id, unchanged: true, locked: input.locked });
  }
  if (input.dry_run) {
    return ok({ dry_run: true, session_id: input.session_id, would_set_locked: input.locked });
  }
  if (typeof current.title !== "string" || !current.title.trim() || current.title.length > 500) {
    return fail("read_failed", "Could not verify the session details.");
  }
  const unverified = () =>
    fail(
      "join_lock_unverified",
      "The join setting may have changed. Check the current session before repeating this action.",
    );
  try {
    // Returning one matching row is the mutation receipt. The prior state and
    // guarded host predicates prevent a stale request from recording effects
    // for a session it did not change. Never reconstruct a receipt from input.
    const { data, error } = await sb
      .from("sessions")
      .update({ joins_locked: input.locked })
      .eq("id", input.session_id)
      .eq("host_id", current.host_id)
      .eq("joins_locked", current.joins_locked)
      .select("id, host_id, joins_locked")
      .maybeSingle();
    if (error !== null) return unverified();
    if (data === null) {
      return fail(
        "conflict",
        "The session changed before this update. No join setting was changed by this request.",
      );
    }
    if (
      !isHostRecord(data) ||
      Object.keys(data).length !== 3 ||
      !isHostRecordId(data.id) ||
      !isHostRecordId(data.host_id) ||
      data.id.toLowerCase() !== current.id ||
      data.host_id.toLowerCase() !== current.host_id ||
      data.joins_locked !== input.locked
    ) {
      return unverified();
    }
  } catch {
    // A lost or malformed acknowledgement can follow a committed write.
    return unverified();
  }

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
  } catch {
    // The join setting is already verified. These best-effort helpers do not
    // provide a durable completion receipt; never roll back the public result
    // or claim that messages, history and delivery completed.
  }
  try {
    await auditHostOp(sb, userId, "host_set_join_lock", input.session_id, {
      locked: input.locked,
      as_admin: asAdmin,
    });
  } catch {
    // Preserve the verified mutation if a future audit implementation throws.
  }
  return ok({
    session_id: input.session_id,
    locked: input.locked,
    receipt_basis: "affected_session_row" as const,
    side_effects: "not_verified" as const,
  });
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
  } catch {
    return fail("checkin_code_failed", "Could not get the check-in code.");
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

// ============================================================================
// 9. Refund-owed ledger — same writes as host-ops issueManualRefund.
//    NEVER moves money: appends payment_refund_events and routes the payment
//    into the admin settlement funnel (status 'refund_requested').
// ============================================================================
type LedgerOutcome =
  | { ok: true; already_recorded: boolean; payment_id: string; amount_cents: number | null }
  | HostOpError;

async function latestPayment(sb: any, sessionId: string, userId: string) {
  return sb
    .from("participant_payments")
    .select("id, status, amount_cents")
    .eq("session_id", sessionId)
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
}

async function recordRefundOwed(
  sb: any,
  args: { sessionId: string; userId: string; actorId: string; reason: string; participantId?: string | null },
): Promise<LedgerOutcome> {
  const { data: pay, error: payErr } = await latestPayment(sb, args.sessionId, args.userId);
  if (payErr) return fail("read_failed", "Could not read the player's payment.");
  if (!pay) return fail("no_payment", "This player has no payment record for the session.");
  if (pay.status !== "approved") {
    return fail("payment_not_approved", `Only approved payments can be marked as refund owed (current: ${pay.status}).`);
  }
  // Idempotency: one manual_host_refund obligation per payment.
  const { count, error: cErr } = await sb
    .from("payment_refund_events")
    .select("id", { count: "exact", head: true })
    .eq("payment_id", pay.id)
    .eq("action", "manual_host_refund");
  if (cErr) return fail("read_failed", "Could not read the refund ledger.");
  if ((count ?? 0) > 0) {
    return { ok: true, already_recorded: true, payment_id: pay.id, amount_cents: pay.amount_cents ?? null };
  }
  const { error: evErr } = await sb.from("payment_refund_events").insert({
    payment_id: pay.id,
    action: "manual_host_refund",
    actor_id: args.actorId,
    note: args.reason,
    amount_cents: pay.amount_cents ?? null,
  });
  if (evErr) return fail("write_failed", "Could not record the refund owed.");
  const { error: upErr } = await sb
    .from("participant_payments")
    .update({ status: "refund_requested", refund_reason: args.reason })
    .eq("id", pay.id);
  if (upErr) return fail("write_failed", "The refund was recorded but the payment status could not be updated.");
  if (args.participantId) {
    await sb.from("attendance_audit_log").insert({
      session_id: args.sessionId,
      participant_id: args.participantId,
      actor_id: args.actorId,
      action: "manual_refund_issued",
      previous_status: "approved",
      new_status: "refund_requested",
      note: args.reason,
      source: "host_action",
    });
  }
  return { ok: true, already_recorded: false, payment_id: pay.id, amount_cents: pay.amount_cents ?? null };
}

async function participantRow(sb: any, sessionId: string, userId: string) {
  return sb
    .from("session_participants")
    .select("id, user_id, status")
    .eq("session_id", sessionId)
    .eq("user_id", userId)
    .maybeSingle();
}

export async function hostMarkRefund(
  ctx: ToolContext,
  input: { session_id: string; user_id: string; reason: string; dry_run?: boolean },
) {
  const g = await requireSessionHost(ctx, input.session_id);
  if (!g.ok) return g;
  const { sb, userId, asAdmin } = g;
  const reason = input.reason.trim();
  if (reason.length < 3) return fail("invalid_reason", "Give a short reason (3+ characters).");
  if (input.dry_run) {
    const { data: pay, error } = await latestPayment(sb, input.session_id, input.user_id);
    if (error) return fail("read_failed", "Could not read the player's payment.");
    return ok({
      dry_run: true,
      session_id: input.session_id,
      payment: pay ? { status: pay.status, amount_cents: pay.amount_cents ?? null } : null,
      would_record: pay?.status === "approved",
      note: "Records a refund OWED for the admin refund funnel. No money moves from this tool.",
    });
  }
  const { data: p } = await participantRow(sb, input.session_id, input.user_id);
  const r = await recordRefundOwed(sb, {
    sessionId: input.session_id,
    userId: input.user_id,
    actorId: userId,
    reason,
    participantId: p?.id ?? null,
  });
  if (!r.ok) return r;
  await auditHostOp(sb, userId, "host_mark_refund", input.session_id, {
    payment_id: r.payment_id,
    already_recorded: r.already_recorded,
    as_admin: asAdmin,
  });
  return ok({
    session_id: input.session_id,
    refund_owed_recorded: true,
    already_recorded: r.already_recorded,
    amount_cents: r.amount_cents,
    money_moved: false,
    note: "Settlement happens in the admin refund funnel.",
  });
}

// ============================================================================
// 10. Remove a player — port of host-ops removeParticipant (+ refund choice).
// ============================================================================
type HostRemovalTransition =
  | {
      updated: true;
      status: "kicked";
      previous_status: "joined" | "waitlist";
      promoted_user_id: string | null;
    }
  | { updated: false; status: string | null; promoted_user_id: null };

/** Validate the service-only RPC receipt before any follow-up side effect. */
function parseHostRemovalTransition(
  value: unknown,
  removedUserId: string,
): HostRemovalTransition | null {
  if (!isHostRecord(value) || typeof value.updated !== "boolean" || !isHostRecordId(removedUserId))
    return null;
  if (value.updated === false) {
    // The SQL returns no previous_status on a no-op and never promotes a
    // waiter in that branch. A false flag cannot accompany a promotion.
    const validStatus =
      value.status === null ||
      ["joined", "waitlist", "left", "kicked", "attended"].some(
        (status) => status === value.status,
      );
    if (!validStatus || value.promoted_user_id !== null || "previous_status" in value) return null;
    return { updated: false, status: value.status as string | null, promoted_user_id: null };
  }
  if (
    value.status !== "kicked" ||
    (value.previous_status !== "joined" && value.previous_status !== "waitlist")
  )
    return null;
  const promotedId = value.promoted_user_id;
  if (promotedId !== null && !isHostRecordId(promotedId)) return null;
  if (
    promotedId !== null &&
    (value.previous_status !== "joined" || promotedId.toLowerCase() === removedUserId.toLowerCase())
  )
    return null;
  return {
    updated: true,
    status: "kicked",
    previous_status: value.previous_status,
    promoted_user_id: promotedId === null ? null : promotedId.toLowerCase(),
  };
}

export async function hostRemovePlayer(
  ctx: ToolContext,
  input: {
    session_id: string;
    user_id?: string;
    participant_id?: string;
    reason: string;
    refund_owed?: boolean;
    dry_run?: boolean;
    confirm?: boolean;
  },
) {
  const g = await requireSessionHost(ctx, input.session_id);
  if (!g.ok) return g;
  const { sb, userId, session, asAdmin } = g;
  if (!input.user_id && !input.participant_id) {
    return fail("invalid_input", "Pass the player's user_id or participant_id (from host_get_roster).");
  }
  const reason = input.reason.trim();
  if (reason.length < 3) return fail("invalid_reason", "Give a short reason (3+ characters).");

  let q = sb
    .from("session_participants")
    .select("id, user_id, status, joined_at")
    .eq("session_id", input.session_id);
  q = input.participant_id ? q.eq("id", input.participant_id) : q.eq("user_id", input.user_id);
  const { data: p, error } = await q.maybeSingle();
  if (error) return fail("read_failed", "Could not read the roster.");
  if (!p) return fail("not_found", "That player is not on this session.");
  if (p.user_id === session.host_id) return fail("cannot_remove_host", "The host can't be removed from their own session.");
  if (p.status === "attended") {
    return fail("already_attended", "This player has already checked in (QR-backed attendance) and can't be removed.");
  }
  if (p.status === "kicked" || p.status === "left") {
    return ok({ session_id: input.session_id, unchanged: true, status: p.status });
  }

  const paid = (session.fee_cents ?? 0) > 0;
  let payment: { id: string; status: string; amount_cents: number | null } | null = null;
  if (paid) {
    const { data: pay, error: payErr } = await latestPayment(sb, input.session_id, p.user_id);
    if (payErr) return fail("read_failed", "Could not read the player's payment.");
    payment = pay ?? null;
  }
  const hasApprovedPayment = payment?.status === "approved";

  const { data: prof } = await sb.from("profiles").select("display_name, username").eq("id", p.user_id).maybeSingle();
  let nextWaitlist: { display_name: string | null } | null = null;
  let waitlistHead: { id: string; user_id: string } | null = null;
  if (p.status === "joined") {
    const { data: w } = await sb
      .from("session_participants")
      .select("id, user_id")
      .eq("session_id", input.session_id)
      .eq("status", "waitlist")
      .order("joined_at", { ascending: true })
      .limit(1)
      .maybeSingle();
    if (w?.user_id) {
      waitlistHead = { id: w.id, user_id: w.user_id };
      const { data: wp } = await sb.from("profiles").select("display_name").eq("id", w.user_id).maybeSingle();
      nextWaitlist = { display_name: wp?.display_name ?? null };
    }
  }
  const preview = {
    session_id: input.session_id,
    player: { display_name: prof?.display_name ?? null, handle: prof?.username ?? null, status: p.status },
    paid: hasApprovedPayment,
    payment_status: payment?.status ?? null,
    amount_cents: payment?.amount_cents ?? null,
    refund_owed: hasApprovedPayment ? (input.refund_owed ?? null) : null,
    waitlist_would_be_promoted: nextWaitlist,
  };
  if (input.dry_run) return ok({ dry_run: true, would_remove: preview });
  if (hasApprovedPayment && input.refund_owed === undefined) {
    return ok({
      confirmation_required: true,
      would_remove: preview,
      question: "This player has paid. Should ILWIR record a refund owed to them? Call again with refund_owed=true or refund_owed=false.",
    });
  }
  if (input.confirm !== true) {
    return ok({
      confirmation_required: true,
      would_remove: preview,
      next_action: "Removing a player notifies them. Confirm with the host, then call again with confirm=true.",
    });
  }

  let transitionData: unknown;
  try {
    const result = await sb.rpc("release_session_participant_and_promote_waitlist", {
      p_session_id: input.session_id,
      p_user_id: p.user_id,
      p_rsvp_at: new Date().toISOString(),
      p_actor_id: userId,
      p_action: "host_kick",
    });
    if (result.error) {
      if (result.error.code === "55P03") {
        return fail("session_busy_retry", "This session is being updated. Retry the removal.");
      }
      return fail("update_failed", "Could not remove the player.");
    }
    transitionData = result.data;
  } catch {
    return fail(
      "update_failed",
      "Could not verify the removal result. Refresh the roster before retrying.",
    );
  }
  const transition = parseHostRemovalTransition(transitionData, p.user_id);
  if (transition === null) {
    return fail(
      "update_failed",
      "The removal receipt could not be verified. Refresh the roster before retrying.",
    );
  }
  if (transition.updated === false) {
    if (transition.status === "left" || transition.status === "kicked") {
      return ok({ session_id: input.session_id, unchanged: true, status: transition.status });
    }
    return fail("update_failed", "The player's seat changed. Refresh the roster and retry.");
  }
  const prevStatus = transition.previous_status;
  await sb.from("attendance_audit_log").insert({
    session_id: input.session_id,
    participant_id: p.id,
    actor_id: userId,
    action: "remove",
    previous_status: prevStatus,
    new_status: "kicked",
    note: reason,
    source: "host_action",
  });

  let refund: LedgerOutcome | null = null;
  if (hasApprovedPayment && input.refund_owed === true) {
    refund = await recordRefundOwed(sb, {
      sessionId: input.session_id,
      userId: p.user_id,
      actorId: userId,
      reason,
      participantId: p.id,
    });
  }

  // The service-only transition RPC suppresses its release trigger and
  // returns the exact waiter it promoted, so this host action can notify the
  // right player without a second promotion attempt or a stale-head fallback.
  let promoted: { user_id: string; participant_id: string } | null = null;
  const promotedId = transition.promoted_user_id;
  if (typeof promotedId === "string") {
    let w: { id: string; user_id: string } | null = null;
    const { data } = await participantRow(sb, input.session_id, promotedId);
    if (data && data.status === "joined") w = { id: data.id, user_id: data.user_id };
    if (w) {
      promoted = { user_id: w.user_id, participant_id: w.id };
      await sb.from("attendance_audit_log").insert({
        session_id: input.session_id,
        participant_id: w.id,
        actor_id: userId,
        action: "waitlist_promote",
        previous_status: "waitlist",
        new_status: "joined",
        note: "Auto-promoted after removal",
        source: "host_action",
      });
      try {
        const { enqueueNotification } = await import("@/lib/notify.server");
        await enqueueNotification({
          userId: w.user_id,
          category: "session_reminder",
          type: "waitlist_promoted",
          title: "You're in!",
          body: `A spot opened up for ${session.title} — you've been promoted from the waitlist.`,
          link: `/sessions/${input.session_id}`,
          dedupKey: `waitlist-promote:${input.session_id}:${w.user_id}`,
          priority: 8,
        });
      } catch {
        /* best-effort */
      }
    }
  }

  try {
    const { enqueueNotification } = await import("@/lib/notify.server");
    await enqueueNotification({
      userId: p.user_id,
      category: "session_reminder",
      type: "session_removed",
      title: `Update on ${session.title}`,
      body:
        refund && refund.ok
          ? "The host has made a change to the line-up and your spot was released. A refund has been recorded for you."
          : "The host has made a change to the line-up and your spot was released. Thank you for understanding.",
      link: `/sessions/${input.session_id}`,
      dedupKey: `session-removed:${input.session_id}:${p.user_id}`,
      priority: 7,
      metadata: { session_id: input.session_id },
    });
  } catch {
    /* best-effort */
  }

  await auditHostOp(sb, userId, "host_remove_player", input.session_id, {
    participant_id: p.id,
    previous_status: prevStatus,
    refund_owed: hasApprovedPayment ? input.refund_owed === true : null,
    refund_recorded: refund?.ok ?? false,
    promoted_participant_id: promoted?.participant_id ?? null,
    as_admin: asAdmin,
  });
  return ok({
    session_id: input.session_id,
    removed: true,
    previous_status: prevStatus,
    refund: refund
      ? refund.ok
        ? { recorded: true, already_recorded: refund.already_recorded, money_moved: false }
        : { recorded: false, error: refund.message }
      : null,
    promoted_from_waitlist: promoted ? true : false,
  });
}

// ============================================================================
// 11. Delete a session — ONLY a never-used future session.
//
// Live FK audit (Lovable query_database, pg_constraint confrelid=sessions,
// 2026-10-08): every child table is ON DELETE CASCADE (session_participants,
// participant_payments, attendance_*, session_chat_messages,
// session_slug_aliases, session_change_log, session_co_hosts, invites, …)
// EXCEPT payments, flex_matches, league_fixtures, tournament_matches,
// mvp_audit_log and payment_scan_analytics, which are ON DELETE SET NULL.
// sessions.parent_session_id is CASCADE, so deleting a recurring parent would
// silently delete its children — refused below. Because the cascade covers
// the host's own participant row, slug aliases and chat, a single DELETE on
// sessions is correct once the history checks pass; nothing is deleted by hand.
// Co-hosts can never delete (CO_HOST_FORBIDDEN 'delete_session'):
// requireSessionHost admits only host_id or an admin.
// ============================================================================
async function countRows(sb: any, table: string, col: string, value: string, extra?: (q: any) => any) {
  let q = sb.from(table).select("id", { count: "exact", head: true }).eq(col, value);
  if (extra) q = extra(q);
  const { count, error } = await q;
  if (error) return null;
  return count ?? 0;
}

/**
 * Spec 018 FR-018-08 (D-075) — the ONE authority rule for deleting a session,
 * shared by the MCP `host_delete_session` tool and the app UI server fn.
 * `requireSessionHost` already enforces this for MCP; the UI re-checks with the
 * same predicate so both surfaces agree: the host, or an ILWIR admin.
 */
export function canDeleteSession(args: {
  callerUserId: string;
  hostId: string;
  isAdmin: boolean;
}): boolean {
  return args.isAdmin || args.callerUserId === args.hostId;
}

export type SessionDeleteCheck =
  | { ok: true; deletable: boolean; blockers: string[] }
  | { ok: false; code: "read_failed"; message: string };

/**
 * Spec 018 FR-018-08 (D-075) — shared eligibility for deleting a session:
 * ONLY a never-used, not-yet-started session. Extracted from hostDeleteSession
 * so the MCP tool and the UI apply ONE rule. Any child history (other
 * participants, payments, attendance, child sessions, fixture links) or a
 * start time in the past makes the session non-deletable — cancel it instead.
 */
export async function checkSessionDeletable(
  sb: any,
  session: { id: string; host_id: string; start_at: string },
): Promise<SessionDeleteCheck> {
  const { data: extra, error: exErr } = await sb
    .from("sessions")
    .select("flex_match_id")
    .eq("id", session.id)
    .maybeSingle();
  if (exErr) {
    return { ok: false, code: "read_failed", message: "Could not verify the session has no history, so it was not deleted." };
  }
  const sid = session.id;
  const checks = {
    other_participants: await countRows(sb, "session_participants", "session_id", sid, (q) =>
      q.neq("user_id", session.host_id),
    ),
    participant_payments: await countRows(sb, "participant_payments", "session_id", sid),
    payments: await countRows(sb, "payments", "session_id", sid),
    attendance_proofs: await countRows(sb, "attendance_proofs", "session_id", sid),
    attendance_presence: await countRows(sb, "attendance_presence", "session_id", sid),
    attendance_audit: await countRows(sb, "attendance_audit_log", "session_id", sid),
    child_sessions: await countRows(sb, "sessions", "parent_session_id", sid),
    flex_matches: await countRows(sb, "flex_matches", "session_id", sid),
    league_fixtures: await countRows(sb, "league_fixtures", "session_id", sid),
    tournament_matches: await countRows(sb, "tournament_matches", "session_id", sid),
  };
  if (Object.values(checks).some((v) => v === null)) {
    return { ok: false, code: "read_failed", message: "Could not verify the session has no history, so it was not deleted." };
  }
  const blockers = Object.entries(checks)
    .filter(([, v]) => (v as number) > 0)
    .map(([k]) => k);
  if ((extra as any)?.flex_match_id) blockers.push("flex_match_link");
  if (new Date(session.start_at).getTime() <= Date.now()) blockers.push("already_started");
  return { ok: true, deletable: blockers.length === 0, blockers };
}

/** The shared delete: one DELETE on sessions; child rows cascade. */
export async function deleteSessionRow(sb: any, sessionId: string, hostId: string) {
  return sb.from("sessions").delete().eq("id", sessionId).eq("host_id", hostId);
}

export async function hostDeleteSession(
  ctx: ToolContext,
  input: { session_id: string; dry_run?: boolean; confirm?: boolean },
) {
  const g = await requireSessionHost(ctx, input.session_id);
  if (!g.ok) return g;
  const { sb, userId, session, asAdmin } = g;

  const check = await checkSessionDeletable(sb, session);
  if (!check.ok) return fail(check.code, check.message);
  if (!check.deletable) {
    return {
      ok: false as const,
      code: "has_history",
      message: `This session can't be deleted (${check.blockers.join(", ")}). Use host_cancel_session — it notifies players and records refunds owed.`,
    };
  }
  const snapshot = {
    title: session.title,
    start_at: session.start_at,
    slug: session.slug,
    venue_name: session.venue_name,
    venue_address: session.venue_address,
    status: session.status,
    host_id: session.host_id,
  };
  if (input.dry_run) return ok({ dry_run: true, would_delete: snapshot, deletable: true });
  if (input.confirm !== true) {
    return ok({
      confirmation_required: true,
      would_delete: snapshot,
      next_action: "Deleting is permanent. Confirm with the host, then call again with confirm=true.",
    });
  }
  // Audit FIRST so the snapshot survives the delete.
  await auditHostOp(sb, userId, "host_delete_session", input.session_id, { snapshot, as_admin: asAdmin });
  const { error: delErr } = await deleteSessionRow(sb, input.session_id, session.host_id);
  if (delErr) return fail("delete_failed", "Could not delete the session.");
  return ok({ session_id: input.session_id, deleted: true, snapshot });
}
