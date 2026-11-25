/**
 * 023 T12: the lineup server path (FR-008, FR-009, FR-013, FR-014, FR-016, FR-017).
 *
 * One code path for the browser server functions (lineup.functions.ts) and the future MCP tools.
 * Every function takes a Supabase client (the caller's own, or the service-role client where the
 * contract says so) and returns data or a short, human failure. Raw Postgres text never reaches a
 * user, and phone, email and payment references are never selected or returned.
 *
 * Authority: the database RPCs are the final check (they re-check host or admin under lock). The
 * host or staff check here runs FIRST so a non-host is refused before any write RPC is called.
 */
import { canonicalWhatsAppGroupInvite } from "@/lib/whatsapp-group-invite";
import { writeAdminAudit } from "@/lib/admin-audit.server";
import { JOIN_REFUSAL_CODES } from "@/lib/sessions/join-refusal";
import { notifyUsers } from "@/lib/notify.server";
import { defaultLimits, formationsFor, type Formation } from "./formations";
import { canonicalLineupCapacity, MAX_SESSION_CAPACITY } from "./capacity";
import { tickFor, type TickPayment, type TickResult } from "./payment-tick";

export type {
  LineupTick,
  LineupTeam,
  LineupSpot,
  LineupView,
  PublicLineupSpot,
  PublicLineupView,
  LineupFailure,
  LineupOutcome,
  ServerTeamSheetPlayer,
  ServerTeamSheetTeam,
} from "./lineup-types";
import type {
  LineupTick,
  LineupTeam,
  LineupSpot,
  LineupView,
  PublicLineupSpot,
  PublicLineupView,
  LineupFailure,
  ServerTeamSheetPlayer,
  ServerTeamSheetTeam,
  LineupOutcome,
} from "./lineup-types";

const DEFAULT_TEAMS: LineupTeam[] = [
  { index: 0, name: "Team Green", color: "green" },
  { index: 1, name: "Team Gold", color: "gold" },
  { index: 2, name: "Team White", color: "white" },
  { index: 3, name: "Team Graphite", color: "graphite" },
];

/** The only team colour keys the UI knows. Defaults follow the index order above. */
const TEAM_COLORS = new Set(["green", "gold", "white", "graphite"]);

const ACTIVE_STATUSES = new Set(["joined", "attended"]);
const NON_PUBLIC_ACCESS = new Set([
  "invite_only",
  "invite-only",
  "private",
  "members_only",
  "closed",
]);
const SLOT_KEY = /^[A-Z][A-Z0-9]{0,7}$/;
/** FR-011: a team name is at most 24 characters after trimming. */
export const TEAM_NAME_MAX = 24;

const FALLBACK_MESSAGE = "Something went wrong. Nothing changed.";

/** Every code the database can raise for the lineup RPCs, mapped to a short message. */
const MESSAGES: Record<string, string> = {
  SLOT_TAKEN: "Just taken — pick another",
  SUB_CAP_FULL: "The bench is full — pick another spot",
  TEAM_OUT_OF_RANGE: "That team is not in this lineup",
  SLOT_UNKNOWN: "That position is not on this pitch",
  JOINS_LOCKED: "Joins are locked for this session",
  SESSION_ENDED: "This session has ended",
  SESSION_NOT_FOUND: "Session not found",
  NOT_PARTICIPANT: "Join the session first, then pick a spot",
  PAYMENT_REJECTED: "This payment was not approved, so the spot is not held",
  LINEUP_DISABLED: "Spot picking is off for this session",
  NO_FREE_SPOT: "No place is free right now",
  NOT_HOST: "Only the host can change the lineup",
  UNAUTHENTICATED: "Sign in to continue",
  INVALID_TEAM_COUNT: "Choose 2 to 4 teams",
  INVALID_FORMATION: "That formation does not fit this sport and format",
  INVALID_BENCH: "Choose 0 to 99 bench players per team",
  INVALID_CAPACITY: "Choose a capacity between 2 and 200",
  CAPACITY_MANAGED_BY_LINEUP: "Change capacity using the lineup controls.",
  CAPACITY_BELOW_OCCUPIED: "Capacity cannot drop below the players already in. Free a seat first",
  INVALID_LIMITS: "Those position limits are not valid",
  INVALID_TEAMS: "Check the team names and try again",
  TEAM_IN_USE: "Players are on a team you are removing. Move them first",
  SERVICE_ROLE_ONLY: "This action is not allowed here",
  INVALID_LINK: "Enter a valid WhatsApp group invite link",
};

/** Longest codes first, so a shorter code never matches inside a longer one. */
const KNOWN_CODES = Object.keys(MESSAGES).sort((a, b) => b.length - a.length);

type Row = Record<string, any>;

/** Optional MCP integrity checks; existing browser callers keep their read behavior. */
export type LineupReadOptions = { integrity: "mcp"; expectedHostId?: string };
const MCP_PAYMENT_READ_LIMIT = 1_000;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PARTICIPANT_STATES = new Set(["joined", "attended", "waitlist", "left", "kicked"]);
const PAYMENT_STATES = new Set([
  "pending",
  "approved",
  "rejected",
  "refund_requested",
  "refunded",
  "reupload_requested",
]);
const OCR_STATES = new Set(["idle", "queued", "running", "done", "failed"]);
const REVIEW_STATES = new Set(["none", "needs_review", "reviewed"]);
const RECEIPT_BOOLEAN_FLAGS = [
  "suspicious",
  "amount_mismatch",
  "looks_ai_generated",
  "tamper_suspected",
  "low_confidence",
];

function incompleteLineupRead(): never {
  throw new Error("LINEUP_READ_INCOMPLETE");
}

function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function recordId(value: unknown): value is string {
  return typeof value === "string" && UUID_PATTERN.test(value);
}

function nullableText(value: unknown): value is string | null {
  return value === null || typeof value === "string";
}

/** A successful bounded read proves that a REST row cap did not hide evidence. */
function completeRows(
  result: { data: unknown; error: unknown; count?: unknown },
  maximum: number,
): Array<Record<string, unknown>> {
  if (
    result.error !== null ||
    !Array.isArray(result.data) ||
    !result.data.every(record) ||
    result.data.length > maximum ||
    !Number.isSafeInteger(result.count) ||
    result.count !== result.data.length
  ) {
    return incompleteLineupRead();
  }
  return result.data;
}

/** Exact microsecond ordering for the strict branch, including zoned timestamps. */
function paymentTimestamp(value: unknown): bigint | null {
  if (typeof value !== "string") return null;
  const match =
    /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,6}))?(Z|[+-]\d{2}:\d{2})$/.exec(
      value,
    );
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  const zone = match[8];
  if (
    year < 1 ||
    month < 1 ||
    month > 12 ||
    day < 1 ||
    day > days[month - 1] ||
    Number(match[4]) > 23 ||
    Number(match[5]) > 59 ||
    Number(match[6]) > 59 ||
    (zone !== "Z" && (Number(zone.slice(1, 3)) > 23 || Number(zone.slice(4, 6)) > 59))
  )
    return null;
  const milliseconds = Date.parse(value);
  if (!Number.isFinite(milliseconds)) return null;
  return BigInt(milliseconds) * 1_000n + BigInt((match[7] ?? "").padEnd(6, "0").slice(3));
}

function completeProfileRows(
  result: Parameters<typeof completeRows>[0],
  userIds: string[],
): Array<Record<string, unknown>> {
  const wanted = new Set(userIds.map((id) => id.toLowerCase()));
  const seen = new Set<string>();
  const rows = completeRows(result, MAX_SESSION_CAPACITY).map((row) => {
    if (
      !recordId(row.id) ||
      !wanted.has(row.id.toLowerCase()) ||
      seen.has(row.id.toLowerCase()) ||
      !nullableText(row.display_name) ||
      !nullableText(row.avatar_url) ||
      !nullableText(row.display_tier)
    ) {
      return incompleteLineupRead();
    }
    seen.add(row.id.toLowerCase());
    return { ...row, id: row.id.toLowerCase() };
  });
  if (seen.size !== wanted.size) return incompleteLineupRead();
  return rows;
}

function completeParticipantRows(
  result: Parameters<typeof completeRows>[0],
  sessionId: string,
  userIds: string[],
): Array<Record<string, unknown>> {
  const wanted = new Set(userIds.map((id) => id.toLowerCase()));
  const seen = new Set<string>();
  const rows = completeRows(result, MAX_SESSION_CAPACITY).map((row) => {
    if (
      !recordId(row.session_id) ||
      row.session_id.toLowerCase() !== sessionId.toLowerCase() ||
      !recordId(row.user_id) ||
      !wanted.has(row.user_id.toLowerCase()) ||
      seen.has(row.user_id.toLowerCase()) ||
      typeof row.status !== "string" ||
      !PARTICIPANT_STATES.has(row.status)
    )
      return incompleteLineupRead();
    seen.add(row.user_id.toLowerCase());
    return { ...row, user_id: row.user_id.toLowerCase() };
  });
  if (seen.size !== wanted.size) return incompleteLineupRead();
  return rows;
}

function completePaymentRows(
  result: Parameters<typeof completeRows>[0],
  sessionId: string,
  userIds: string[],
): Array<Record<string, unknown>> {
  const wanted = new Set(userIds.map((id) => id.toLowerCase()));
  const seen = new Set<string>();
  const instants = new Set<string>();
  return completeRows(result, MCP_PAYMENT_READ_LIMIT).map((row) => {
    const instant = paymentTimestamp(row.created_at);
    if (
      !recordId(row.id) ||
      seen.has(row.id.toLowerCase()) ||
      !recordId(row.session_id) ||
      row.session_id.toLowerCase() !== sessionId.toLowerCase() ||
      !recordId(row.user_id) ||
      !wanted.has(row.user_id.toLowerCase()) ||
      typeof row.status !== "string" ||
      !PAYMENT_STATES.has(row.status) ||
      !nullableText(row.receipt_path) ||
      !nullableText(row.receipt_url) ||
      typeof row.receipt_ocr_status !== "string" ||
      !OCR_STATES.has(row.receipt_ocr_status) ||
      typeof row.manual_review_status !== "string" ||
      !REVIEW_STATES.has(row.manual_review_status) ||
      !(row.receipt_flags === null || record(row.receipt_flags)) ||
      instant === null
    )
      return incompleteLineupRead();
    const flags = row.receipt_flags;
    if (
      record(flags) &&
      RECEIPT_BOOLEAN_FLAGS.some((key) => key in flags && typeof flags[key] !== "boolean")
    ) {
      return incompleteLineupRead();
    }
    const userId = row.user_id.toLowerCase();
    const key = `${userId}:${instant}`;
    if (instants.has(key)) return incompleteLineupRead();
    instants.add(key);
    seen.add(row.id.toLowerCase());
    return { ...row, user_id: userId };
  });
}

function fail(code: string, message?: string): LineupFailure {
  return { ok: false, code, message: message ?? MESSAGES[code] ?? FALLBACK_MESSAGE };
}

/** Turns an RPC error into a short message. The raw text is only searched for a known code, never shown. */
function fromRpcError(error: { message?: string } | null | undefined): LineupFailure {
  const text = String(error?.message ?? "");
  const code = KNOWN_CODES.find((known) => text.includes(known));
  if (code) return fail(code);
  // Join refusals from join_session pass through by code so the page can open
  // its own phone / category sheets (the raw text is still never shown).
  const refusal = JOIN_REFUSAL_CODES.find((known) => text.includes(known));
  return refusal ? fail(refusal) : fail("UNKNOWN");
}

type SessionRow = {
  id: string;
  host_id: string;
  visibility: string | null;
  access: string | null;
  fee_cents: number | null;
  capacity: number | null;
  play_format: string | null;
  sport_id: string | null;
};

async function readSession(client: any, sessionId: string): Promise<SessionRow | null> {
  const { data, error } = await client
    .from("sessions")
    .select("id,host_id,visibility,access,fee_cents,capacity,play_format,sport_id")
    .eq("id", sessionId)
    .maybeSingle();
  if (error) return null;
  return (data as SessionRow | null) ?? null;
}

/**
 * Read paths must not turn a failed read into "this session has no lineup".
 * A missing row still returns null; a read error throws so the query surfaces
 * its error state instead of a false empty lineup.
 */
async function readSessionStrict(
  client: any,
  sessionId: string,
  complete = false,
): Promise<SessionRow | null> {
  const { data, error } = await client
    .from("sessions")
    .select("id,host_id,visibility,access,fee_cents,capacity,play_format,sport_id")
    .eq("id", sessionId)
    .maybeSingle();
  if (error || (complete && error !== null)) throw new Error("LINEUP_SESSION_READ_FAILED");
  if (complete && data !== null) {
    if (
      !record(data) ||
      !recordId(data.id) ||
      data.id.toLowerCase() !== sessionId.toLowerCase() ||
      !recordId(data.host_id) ||
      !nullableText(data.visibility) ||
      !nullableText(data.access) ||
      !nullableText(data.play_format) ||
      !(data.sport_id === null || recordId(data.sport_id)) ||
      !(
        data.capacity === null ||
        (Number.isSafeInteger(data.capacity) &&
          Number(data.capacity) >= 2 &&
          Number(data.capacity) <= MAX_SESSION_CAPACITY)
      ) ||
      !(
        data.fee_cents === null ||
        (Number.isSafeInteger(data.fee_cents) && Number(data.fee_cents) >= 0)
      )
    )
      return incompleteLineupRead();
    return {
      ...data,
      id: data.id.toLowerCase(),
      host_id: data.host_id.toLowerCase(),
    } as SessionRow;
  }
  return (data as SessionRow | null) ?? null;
}

function isPublicSession(session: SessionRow): boolean {
  return (
    session.visibility === "public" &&
    !NON_PUBLIC_ACCESS.has(String(session.access ?? "").toLowerCase())
  );
}

type SettingsRow = {
  enabled: boolean;
  team_count: number;
  formation: string;
  position_limits: Record<string, unknown>;
  teams: unknown;
};

async function readSettings(client: any, sessionId: string): Promise<SettingsRow | null> {
  const { data, error } = await client
    .from("session_lineup_settings")
    .select("enabled,team_count,formation,position_limits,teams")
    .eq("session_id", sessionId)
    .maybeSingle();
  if (error) return null;
  return (data as SettingsRow | null) ?? null;
}

/** Read-path variant: a missing row is still null, a read error is not. */
async function readSettingsStrict(
  client: any,
  sessionId: string,
  complete = false,
): Promise<SettingsRow | null> {
  const { data, error } = await client
    .from("session_lineup_settings")
    .select(
      complete
        ? "session_id,enabled,team_count,formation,position_limits,teams"
        : "enabled,team_count,formation,position_limits,teams",
    )
    .eq("session_id", sessionId)
    .maybeSingle();
  if (error || (complete && error !== null)) throw new Error("LINEUP_SETTINGS_READ_FAILED");
  if (complete && data !== null) {
    if (
      !record(data) ||
      !recordId(data.session_id) ||
      data.session_id.toLowerCase() !== sessionId.toLowerCase() ||
      typeof data.enabled !== "boolean" ||
      !Number.isSafeInteger(data.team_count) ||
      Number(data.team_count) < 2 ||
      Number(data.team_count) > 4 ||
      typeof data.formation !== "string" ||
      !data.formation ||
      data.formation.length > 20 ||
      !record(data.position_limits) ||
      !Array.isArray(data.teams) ||
      data.teams.length > 4
    )
      return incompleteLineupRead();
    if (
      Object.entries(data.position_limits).some(
        ([key, value]) =>
          !SLOT_KEY.test(key) ||
          !Number.isSafeInteger(value) ||
          Number(value) < 0 ||
          Number(value) > MAX_SESSION_CAPACITY,
      )
    )
      return incompleteLineupRead();
    const indexes = new Set<number>();
    for (const team of data.teams) {
      if (
        !record(team) ||
        !Number.isInteger(team.index) ||
        Number(team.index) < 0 ||
        Number(team.index) >= Number(data.team_count) ||
        typeof team.name !== "string" ||
        !team.name.trim() ||
        team.name.trim().length > TEAM_NAME_MAX ||
        (team.color !== undefined &&
          (typeof team.color !== "string" || !TEAM_COLORS.has(team.color))) ||
        indexes.has(Number(team.index))
      ) {
        return incompleteLineupRead();
      }
      indexes.add(Number(team.index));
    }
  }
  return (data as SettingsRow | null) ?? null;
}

/** Host or admin, the same two roles host_set_lineup_settings and host_move_lineup_spot accept. */
async function actorCanEdit(
  client: any,
  session: SessionRow,
  actorId: string | null,
  complete = false,
): Promise<{ allowed: boolean; error: boolean }> {
  if (!actorId) return { allowed: false, error: false };
  if (session.host_id === actorId) return { allowed: true, error: false };
  const { data, error } = await client.rpc("has_role", { _user_id: actorId, _role: "admin" });
  if (error || (complete && (error !== null || typeof data !== "boolean")))
    return { allowed: false, error: true };
  return { allowed: data === true, error: false };
}

/** Returns a failure when the actor may not change this session's lineup, or null when they may. */
async function requireHostOrAdmin(
  client: any,
  session: SessionRow,
  actorId: string | null,
): Promise<LineupFailure | null> {
  if (!actorId) return fail("UNAUTHENTICATED");
  const check = await actorCanEdit(client, session, actorId);
  if (check.error)
    return fail("ROLE_CHECK_FAILED", "Could not check host access. Nothing changed.");
  if (!check.allowed) return fail("NOT_HOST");
  return null;
}

async function currentUserId(client: any): Promise<string | null> {
  try {
    const { data } = await client.auth.getUser();
    return data?.user?.id ?? null;
  } catch {
    return null;
  }
}

type PublicProfile = { displayName: string; avatarUrl?: string; tier?: string };

/**
 * Public profile fields only: display name, photo and membership tier (the same columns the roster
 * reads). Never phone, email or private profile fields. A missing photo or tier stays absent.
 */
async function profilePublic(
  client: any,
  userIds: string[],
  strict = false,
  complete = false,
): Promise<Map<string, PublicProfile>> {
  const profiles = new Map<string, PublicProfile>();
  if (userIds.length === 0) return profiles;
  let query = client
    .from("profiles")
    .select("id,display_name,avatar_url,display_tier", complete ? { count: "exact" } : undefined)
    .in("id", userIds);
  if (complete) query = query.limit(MAX_SESSION_CAPACITY + 1);
  const result = await query;
  const { data, error } = result;
  if (strict && error) throw new Error("TEAM_SHEET_PROFILES_READ_FAILED");
  const rows = complete ? completeProfileRows(result, userIds) : ((data ?? []) as Row[]);
  for (const row of rows) {
    const name = String(row.display_name ?? "").trim();
    const avatar =
      typeof row.avatar_url === "string" && row.avatar_url ? row.avatar_url : undefined;
    const tier =
      typeof row.display_tier === "string" && row.display_tier ? row.display_tier : undefined;
    profiles.set(String(row.id), {
      displayName: name || "Player",
      ...(avatar ? { avatarUrl: avatar } : {}),
      ...(tier ? { tier } : {}),
    });
  }
  return profiles;
}

type ParticipantState = {
  statusByUser: Map<string, string>;
  paymentByUser: Map<string, Row>;
};

/** Participant status and the latest payment row per user. Feeds tickFor. */
async function participantState(
  client: any,
  sessionId: string,
  userIds: string[],
  complete = false,
): Promise<ParticipantState> {
  const statusByUser = new Map<string, string>();
  const paymentByUser = new Map<string, Row>();
  if (userIds.length === 0) return { statusByUser, paymentByUser };

  let participantQuery = client
    .from("session_participants")
    .select(
      complete ? "session_id,user_id,status" : "user_id,status",
      complete ? { count: "exact" } : undefined,
    )
    .eq("session_id", sessionId)
    .in("user_id", userIds);
  if (complete) participantQuery = participantQuery.limit(MAX_SESSION_CAPACITY + 1);
  const participants = await participantQuery;
  const participantRows = complete
    ? completeParticipantRows(participants, sessionId, userIds)
    : ((participants.data ?? []) as Row[]);
  for (const row of participantRows) {
    statusByUser.set(String(row.user_id), String(row.status));
  }

  let paymentQuery = client
    .from("participant_payments")
    .select(
      `${complete ? "id,session_id," : ""}user_id,status,receipt_path,receipt_url,receipt_ocr_status,receipt_flags,manual_review_status,created_at`,
      complete ? { count: "exact" } : undefined,
    )
    .eq("session_id", sessionId)
    .in("user_id", userIds);
  if (complete) paymentQuery = paymentQuery.limit(MCP_PAYMENT_READ_LIMIT + 1);
  const payments = await paymentQuery;
  const paymentRows = complete
    ? completePaymentRows(payments, sessionId, userIds)
    : ((payments.data ?? []) as Row[]);
  for (const row of paymentRows) {
    const id = String(row.user_id);
    const previous = paymentByUser.get(id);
    const newer =
      previous &&
      (complete
        ? paymentTimestamp(row.created_at)! > paymentTimestamp(previous.created_at)!
        : String(row.created_at ?? "") > String(previous.created_at ?? ""));
    if (!previous || newer) {
      paymentByUser.set(id, row);
    }
  }
  return { statusByUser, paymentByUser };
}

function normalizeTeams(raw: unknown, teamCount: number): LineupTeam[] {
  const list = Array.isArray(raw) ? (raw as Row[]) : [];
  return Array.from({ length: teamCount }, (_, index) => {
    const saved = list.find((team) => team && Number(team.index) === index);
    const base = DEFAULT_TEAMS[index];
    const name =
      typeof saved?.name === "string" && saved.name.trim() ? saved.name.trim() : base.name;
    // Colour is always one of the fixed keys; anything else falls back to the index default.
    const color =
      typeof saved?.color === "string" && TEAM_COLORS.has(saved.color) ? saved.color : base.color;
    return { index, name, color };
  });
}

function asLimits(raw: unknown): Record<string, number> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  return Object.fromEntries(Object.entries(raw as Row).map(([key, value]) => [key, Number(value)]));
}

type SpotRow = { team_index: number; slot_key: string; user_id: string };

async function readSpotRows(client: any, sessionId: string): Promise<SpotRow[]> {
  const { data } = await client
    .from("session_lineup_spots")
    .select("team_index,slot_key,user_id")
    .eq("session_id", sessionId);
  return (data ?? []) as SpotRow[];
}

/** Read-path variant: an empty result is real, a read error is not. */
async function readSpotRowsStrict(
  client: any,
  sessionId: string,
  complete = false,
): Promise<SpotRow[]> {
  let query = client
    .from("session_lineup_spots")
    .select(
      complete ? "session_id,team_index,slot_key,user_id" : "team_index,slot_key,user_id",
      complete ? { count: "exact" } : undefined,
    )
    .eq("session_id", sessionId);
  if (complete) query = query.limit(MAX_SESSION_CAPACITY + 1);
  const result = await query;
  const { data, error } = result;
  if (error) throw new Error("LINEUP_SPOTS_READ_FAILED");
  if (complete) {
    const users = new Set<string>();
    const slots = new Set<string>();
    return completeRows(result, MAX_SESSION_CAPACITY).map((row) => {
      if (
        !recordId(row.session_id) ||
        row.session_id.toLowerCase() !== sessionId.toLowerCase() ||
        !recordId(row.user_id) ||
        users.has(row.user_id.toLowerCase()) ||
        !Number.isInteger(row.team_index) ||
        Number(row.team_index) < 0 ||
        Number(row.team_index) > 3 ||
        typeof row.slot_key !== "string" ||
        !SLOT_KEY.test(row.slot_key)
      )
        return incompleteLineupRead();
      const slot = `${row.team_index}:${row.slot_key}`;
      if (row.slot_key !== "SUB" && slots.has(slot)) return incompleteLineupRead();
      users.add(row.user_id.toLowerCase());
      slots.add(slot);
      return {
        team_index: Number(row.team_index),
        slot_key: row.slot_key,
        user_id: row.user_id.toLowerCase(),
      };
    });
  }
  return (data ?? []) as SpotRow[];
}

/**
 * The lineup for one session, as this viewer may see it. Returns null when the session cannot be read.
 * A missing or disabled settings row returns enabled:false, which keeps today's join flow unchanged.
 * Spots come through the caller's RLS (active players only), so a non-player sees what RLS allows.
 */
export async function loadSessionLineup(
  client: any,
  sessionId: string,
  viewerId: string | null,
  /** Trusted service client: for PUBLIC session commitment summaries only; never for private sessions. */
  publicStatusClient?: any,
  options?: LineupReadOptions,
): Promise<LineupView | null> {
  const complete = options?.integrity === "mcp";
  const session = await readSessionStrict(client, sessionId, complete);
  if (!session) return null;
  if (
    complete &&
    options?.expectedHostId !== undefined &&
    (!recordId(options.expectedHostId) || session.host_id !== options.expectedHostId.toLowerCase())
  )
    return incompleteLineupRead();

  const { allowed: canEdit, error: roleReadFailed } = await actorCanEdit(
    client,
    session,
    viewerId,
    complete,
  );
  if (complete && roleReadFailed) return incompleteLineupRead();
  const settings = await readSettingsStrict(client, sessionId, complete);
  const teamCount = settings ? Number(settings.team_count) : 2;
  const sport = await readSportName(client, session, complete);
  const base = {
    sessionId,
    sport,
    format: session.play_format ?? null,
    teamCount,
    formation: settings?.formation ?? "",
    capacity: session.capacity === null ? null : Number(session.capacity),
    teams: normalizeTeams(settings?.teams, teamCount),
    positionLimits: asLimits(settings?.position_limits),
    canEdit,
  };
  if (!settings || settings.enabled !== true) {
    return { ...base, enabled: false, spots: [], mySpot: null };
  }

  const spotRows = await readSpotRowsStrict(client, sessionId, complete);
  if (complete) {
    const formation = formationsFor(sport, session.play_format).find(
      (candidate) => candidate.name.toLowerCase() === settings.formation.trim().toLowerCase(),
    );
    const slotKeys = new Set(formation?.slots.map((slot) => slot.key) ?? []);
    if (
      spotRows.some(
        (row) =>
          row.team_index >= teamCount || (row.slot_key !== "SUB" && !slotKeys.has(row.slot_key)),
      )
    )
      return incompleteLineupRead();
  }
  const userIds = [...new Set(spotRows.map((row) => row.user_id))];
  const [profiles, state] = await Promise.all([
    profilePublic(client, userIds, complete, complete),
    participantState(
      !complete && isPublicSession(session) && publicStatusClient ? publicStatusClient : client,
      sessionId,
      userIds,
      complete,
    ),
  ]);
  const sessionIsFree = Number(session.fee_cents ?? 0) <= 0;

  const spots: LineupSpot[] = spotRows.map((row) => {
    const profile = profiles.get(row.user_id);
    return {
      teamIndex: Number(row.team_index),
      slot: row.slot_key,
      userId: row.user_id,
      displayName: profile?.displayName ?? "Player",
      ...(profile?.avatarUrl ? { avatarUrl: profile.avatarUrl } : {}),
      ...(profile?.tier ? { tier: profile.tier } : {}),
      tick: tickFor({
        sessionIsFree,
        participantStatus: state.statusByUser.get(row.user_id) ?? null,
        isHost: row.user_id === session.host_id,
        payment: (state.paymentByUser.get(row.user_id) as TickPayment | undefined) ?? null,
      }),
    };
  });

  const mine = viewerId ? spots.find((spot) => spot.userId === viewerId) : undefined;
  return {
    ...base,
    enabled: true,
    spots,
    mySpot: mine ? { teamIndex: mine.teamIndex, slot: mine.slot, userId: mine.userId } : null,
  };
}

/**
 * Anonymous view for the public session page. The caller passes the service-role client, because
 * the spots table is not granted to anon. Names are shown only for a public session; a private
 * session returns counts per team and no names, ids or ticks. Stale spots (inactive players) never count.
 */
export async function loadPublicSessionLineup(
  admin: any,
  sessionId: string,
): Promise<PublicLineupView | null> {
  const session = await readSessionStrict(admin, sessionId);
  if (!session) return null;

  const isPublic = isPublicSession(session);
  const settings = await readSettingsStrict(admin, sessionId);
  const teamCount = settings ? Number(settings.team_count) : 2;
  const enabled = settings?.enabled === true;

  const spotRows = enabled ? await readSpotRowsStrict(admin, sessionId) : [];
  const userIds = [...new Set(spotRows.map((row) => row.user_id))];
  const state = await participantState(admin, sessionId, userIds);
  const active = spotRows.filter((row) =>
    ACTIVE_STATUSES.has(state.statusByUser.get(row.user_id) ?? ""),
  );

  const base = {
    sessionId,
    enabled,
    teamCount,
    formation: settings?.formation ?? "",
    teams: normalizeTeams(settings?.teams, teamCount),
    positionLimits: asLimits(settings?.position_limits),
    isPublic,
    filledByTeam: Array.from(
      { length: teamCount },
      (_, index) => active.filter((row) => Number(row.team_index) === index).length,
    ),
  };
  if (!isPublic) return { ...base, spots: null };

  const profiles = await profilePublic(admin, [...new Set(active.map((row) => row.user_id))]);
  return {
    ...base,
    spots: active.map((row) => {
      const profile = profiles.get(row.user_id);
      return {
        teamIndex: Number(row.team_index),
        slot: row.slot_key,
        displayName: profile?.displayName ?? "Player",
        ...(profile?.avatarUrl ? { avatarUrl: profile.avatarUrl } : {}),
        ...(profile?.tier ? { tier: profile.tier } : {}),
        // Publicly reveal only the same safe commitment marker the host sees.
        // No raw payment status, receipt URL, amount, user ID or email leaves this endpoint.
        tick: tickFor({
          sessionIsFree: Number(session.fee_cents ?? 0) <= 0,
          participantStatus: state.statusByUser.get(row.user_id) ?? null,
          isHost: row.user_id === session.host_id,
          payment: (state.paymentByUser.get(row.user_id) as TickPayment | undefined) ?? null,
        }),
      };
    }),
  };
}

/** Player: take a free spot on a team. The RPC re-checks every rule under lock. */
export async function claimSpot(
  client: any,
  input: { sessionId: string; teamIndex: number; slot: string },
): Promise<LineupOutcome<{ teamIndex: number; slot: string }>> {
  const { error } = await client.rpc("claim_lineup_spot", {
    p_session_id: input.sessionId,
    p_team_index: input.teamIndex,
    p_slot_key: input.slot,
  });
  if (error) return fromRpcError(error);
  return { ok: true, teamIndex: input.teamIndex, slot: input.slot };
}

/**
 * Player: give back my own spot. Only my row is removed; I stay joined to the session. The RPC
 * re-checks that the session is still open. Moving is a claim of another slot, not a release.
 */
export async function releaseSpot(
  client: any,
  input: { sessionId: string },
): Promise<LineupOutcome<{ released: boolean }>> {
  const { data, error } = await client.rpc("release_my_lineup_spot", {
    p_session_id: input.sessionId,
  });
  if (error) return fromRpcError(error);
  return { ok: true, released: (data as Row | null)?.released === true };
}

/** Free or paid join with the spot in one transaction. A failed claim rolls the join back. */
export async function joinAndClaimSpot(
  client: any,
  input: { sessionId: string; teamIndex: number; slot: string },
): Promise<LineupOutcome<{ status: string; teamIndex: number; slot: string }>> {
  const { data, error } = await client.rpc("join_and_claim_lineup_spot", {
    p_session_id: input.sessionId,
    p_team_index: input.teamIndex,
    p_slot_key: input.slot,
  });
  if (error) return fromRpcError(error);
  return {
    ok: true,
    status: String((data as Row | null)?.status ?? ""),
    teamIndex: input.teamIndex,
    slot: input.slot,
  };
}

/**
 * Team names are optional. A name sent as blank falls back to the default for that team. When the
 * caller sends no `teams` at all, the names already saved for each team are kept (so a formation or
 * team-count change never resets them).
 */
function buildTeams(
  input: Array<{ name: string }> | undefined,
  teamCount: number,
  saved: LineupTeam[] | null,
): LineupTeam[] | null {
  if (input && input.length > teamCount) return null;
  const teams: LineupTeam[] = [];
  for (let index = 0; index < teamCount; index += 1) {
    const name = input
      ? (input[index]?.name ?? "").trim() || DEFAULT_TEAMS[index].name
      : (saved?.[index]?.name ?? DEFAULT_TEAMS[index].name);
    if (name.length > TEAM_NAME_MAX) return null;
    teams.push({ index, name, color: DEFAULT_TEAMS[index].color });
  }
  return teams;
}

/** The session's sport name (for example "Football"), or null when the session has no sport. */
async function readSportName(
  client: any,
  session: SessionRow,
  complete = false,
): Promise<string | null> {
  if (!session.sport_id) return null;
  const { data, error } = await client
    .from("sports")
    .select(complete ? "id,name" : "name")
    .eq("id", session.sport_id)
    .maybeSingle();
  if (
    complete &&
    (error !== null ||
      !record(data) ||
      !recordId(data.id) ||
      data.id.toLowerCase() !== session.sport_id.toLowerCase() ||
      typeof data.name !== "string" ||
      !data.name.trim())
  )
    return incompleteLineupRead();
  return data?.name ? String(data.name) : null;
}

async function resolveFormation(
  client: any,
  session: SessionRow,
  name: string,
): Promise<Formation | null> {
  if (!session.play_format) return null;
  const sport = await readSportName(client, session);
  if (!sport) return null;
  return (
    formationsFor(sport, session.play_format).find((formation) => formation.name === name) ?? null
  );
}

function movedFrom(data: unknown): Array<{ userId: string; teamIndex: number }> {
  const list = (data as { moved?: unknown } | null)?.moved;
  if (!Array.isArray(list)) return [];
  return (list as Row[])
    .map((row) => ({ userId: String(row.user_id ?? ""), teamIndex: Number(row.team_index) }))
    .filter((row) => row.userId.length > 0);
}

/** Tells players the host moved them. Best-effort: a notify failure never fails the host's action. */
async function notifyMoved(sessionId: string, userIds: string[]): Promise<void> {
  if (userIds.length === 0) return;
  try {
    await notifyUsers({
      userIds,
      category: "sessions",
      title: "Your host moved you",
      body: "Your spot on the lineup changed. Open the session to see it.",
      url: `/sessions/${sessionId}`,
      source: "lineup.moved",
    });
  } catch {
    // Notifications never block the lineup change.
  }
}

/**
 * Host or admin: change the lineup settings. Limits come from the formation and the capacity
 * (formations.ts is the only source). Players whose slot vanishes move to SUB of their own team,
 * and each of them is told.
 */
export async function saveLineupSettings(
  client: any,
  actorId: string,
  input: {
    sessionId: string;
    teamCount: number;
    formation: string;
    teams?: Array<{ name: string }>;
    /** Optional. Omitted keeps the lineup's current on/off state. */
    enabled?: boolean;
    /**
     * Optional host-chosen bench size per team, 0..99. Omitted keeps the
     * capacity-derived SUB cap.
     */
    benchPerTeam?: number;
    /**
     * Optional booking capacity after the change. When present, the lineup
     * settings and sessions.capacity are written by one RPC in one transaction;
     * the RPC refuses a capacity below the occupied seats.
     */
    capacity?: number;
  },
): Promise<
  LineupOutcome<{
    teamCount: number;
    formation: string;
    moved: Array<{ userId: string; teamIndex: number }>;
    capacity: number;
  }>
> {
  const session = await readSession(client, input.sessionId);
  if (!session) return fail("SESSION_NOT_FOUND");
  const guard = await requireHostOrAdmin(client, session, actorId);
  if (guard) return guard;

  if (!Number.isInteger(input.teamCount) || input.teamCount < 2 || input.teamCount > 4) {
    return fail("INVALID_TEAM_COUNT");
  }
  const formation = await resolveFormation(client, session, input.formation);
  if (!formation) return fail("INVALID_FORMATION");
  const current = await readSettings(client, input.sessionId);
  const effectiveCapacity = input.capacity ?? Number(session.capacity ?? 0);
  const limits = defaultLimits(formation, effectiveCapacity, input.teamCount);
  if (!limits) return fail("INVALID_FORMATION");

  if (input.benchPerTeam !== undefined) {
    if (
      !Number.isInteger(input.benchPerTeam) ||
      input.benchPerTeam < 0 ||
      input.benchPerTeam > 99
    ) {
      return fail("INVALID_BENCH");
    }
  }
  if (input.capacity !== undefined) {
    if (!Number.isInteger(input.capacity) || input.capacity < 2 || input.capacity > MAX_SESSION_CAPACITY) {
      return fail("INVALID_CAPACITY");
    }
  }
  // An omitted bench keeps the documented contract: the server derives the
  // SUB cap from the booking capacity and the team count. A stored value never
  // silently overrides it, so the lineup and the join limit cannot drift apart.
  const benchPerTeam = input.benchPerTeam ?? limits.subCap;
  const saved = current ? normalizeTeams(current.teams, 4) : null;
  const teams = buildTeams(input.teams, input.teamCount, saved);
  if (!teams) return fail("INVALID_TEAMS");

  // Omitted: keep the current state (a new row defaults to on). The RPC stores exactly this value.
  const enabled =
    typeof input.enabled === "boolean" ? input.enabled : current ? current.enabled === true : true;

  // The formation is the source of truth for the position limits. Rebuilding
  // them on every save keeps a legacy or drifted row consistent with the shape
  // the host is looking at, and the SUB cap always matches the booking capacity.
  const positionLimits: Record<string, number> = {
    ...Object.fromEntries(formation.slots.map((slot) => [slot.key, 1])),
    SUB: benchPerTeam,
  };

  const canonicalCapacity = canonicalLineupCapacity(formation, input.teamCount, benchPerTeam);
  if (enabled && canonicalCapacity === null) return fail("INVALID_CAPACITY");
  if (input.capacity !== undefined && enabled && input.capacity !== canonicalCapacity) {
    return fail("CAPACITY_MANAGED_BY_LINEUP");
  }
  const sessionCapacity = Number(session.capacity ?? 0);
  // Write the booking capacity only when the lineup actually moves it, so an
  // unrelated save (names, link, or turning the lineup back on with an already
  // matching limit) stays on the plain settings RPC.
  // A save that leaves the shape unchanged (same formation, team count and
  // on/off state, no explicit bench) preserves a legacy capacity mismatch,
  // matching host_set_lineup_settings' contract.
  const shapeChanged =
    !current ||
    current.enabled !== true ||
    Number(current.team_count) !== input.teamCount ||
    current.formation !== formation.name ||
    input.benchPerTeam !== undefined;
  const capacityToWrite =
    input.capacity ??
    (shapeChanged && enabled && canonicalCapacity !== null && canonicalCapacity !== sessionCapacity
      ? canonicalCapacity
      : undefined);
  const savedCapacity = capacityToWrite ?? sessionCapacity;

  const rpcName =
    capacityToWrite === undefined
      ? "host_set_lineup_settings"
      : "host_set_lineup_settings_with_capacity";
  const rpcParams: Record<string, unknown> = {
    p_session_id: input.sessionId,
    p_enabled: enabled,
    p_team_count: input.teamCount,
    p_formation: formation.name,
    p_position_limits: positionLimits,
    p_teams: teams,
  };
  if (capacityToWrite !== undefined) rpcParams.p_capacity = capacityToWrite;
  const { data, error } = await client.rpc(rpcName, rpcParams);
  if (error) return fromRpcError(error);

  const moved = movedFrom(data);
  await writeAdminAudit({
    actorUserId: actorId,
    action: "lineup.settings.update",
    targetTable: "session_lineup_settings",
    targetId: input.sessionId,
    after: {
      enabled,
      team_count: input.teamCount,
      formation: formation.name,
      position_limits: positionLimits,
      bench_per_team: benchPerTeam,
      // Only record a capacity when this save actually changed it.
      ...(capacityToWrite === undefined ? {} : { capacity: capacityToWrite }),
    },
    metadata: { moved_count: moved.length },
  });
  await notifyMoved(
    input.sessionId,
    moved.map((row) => row.userId),
  );

  return {
    ok: true,
    teamCount: input.teamCount,
    formation: formation.name,
    moved: moved.map((row) => ({ userId: row.userId, teamIndex: row.teamIndex })),
    capacity: savedCapacity,
  };
}

/**
 * Host or admin: move one player to a team and slot. The host check runs here first. The write uses
 * the service-role RPC host_move_lineup_spot, which re-checks the actor and accepts a move while joins
 * are locked.
 */
export async function hostMoveSpot(
  client: any,
  actorId: string,
  input: { sessionId: string; userId: string; teamIndex: number; slot: string },
): Promise<LineupOutcome<{ userId: string; teamIndex: number; slot: string }>> {
  const session = await readSession(client, input.sessionId);
  if (!session) return fail("SESSION_NOT_FOUND");
  const guard = await requireHostOrAdmin(client, session, actorId);
  if (guard) return guard;

  if (!Number.isInteger(input.teamIndex) || input.teamIndex < 0 || input.teamIndex > 3) {
    return fail("TEAM_OUT_OF_RANGE");
  }
  if (!SLOT_KEY.test(input.slot)) return fail("SLOT_UNKNOWN");

  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { error } = await (supabaseAdmin as any).rpc("host_move_lineup_spot", {
    p_session_id: input.sessionId,
    p_user_id: input.userId,
    p_team_index: input.teamIndex,
    p_slot_key: input.slot,
    p_actor: actorId,
  });
  if (error) return fromRpcError(error);

  await writeAdminAudit({
    actorUserId: actorId,
    action: "lineup.spot.host_move",
    targetTable: "session_lineup_spots",
    targetId: input.sessionId,
    after: { team_index: input.teamIndex, slot_key: input.slot },
    metadata: { user_id: input.userId },
  });
  if (input.userId !== actorId) await notifyMoved(input.sessionId, [input.userId]);

  return { ok: true, userId: input.userId, teamIndex: input.teamIndex, slot: input.slot };
}

/** The WhatsApp group invite. Readable by host, staff and active players through RLS. */
export async function getPrivateLinks(
  client: any,
  sessionId: string,
): Promise<LineupOutcome<{ whatsappUrl: string | null }>> {
  const { data, error } = await client
    .from("session_private_links")
    .select("whatsapp_group_url")
    .eq("session_id", sessionId)
    .maybeSingle();
  if (error) return fail("LOAD_FAILED", "Could not load the group link. Try again.");
  return { ok: true, whatsappUrl: (data?.whatsapp_group_url as string | undefined) ?? null };
}

/**
 * Host or admin: save or clear (blank) the WhatsApp group invite. The URL is never written to the
 * audit row, only whether it was saved.
 */
export async function setWhatsappLink(
  client: any,
  input: { sessionId: string; url: string | null },
): Promise<LineupOutcome<{ saved: boolean }>> {
  const actorId = await currentUserId(client);
  if (!actorId) return fail("UNAUTHENTICATED");
  const session = await readSession(client, input.sessionId);
  if (!session) return fail("SESSION_NOT_FOUND");
  const guard = await requireHostOrAdmin(client, session, actorId);
  if (guard) return guard;

  const rawUrl = (input.url ?? "").trim();
  const url = canonicalWhatsAppGroupInvite(rawUrl);
  if (rawUrl && !url) return fail("INVALID_LINK");

  const { data, error } = await client.rpc("host_set_session_whatsapp_link", {
    p_session_id: input.sessionId,
    p_url: url || null,
  });
  if (error) return fromRpcError(error);

  const saved = (data as Row | null)?.saved === true;
  await writeAdminAudit({
    actorUserId: actorId,
    action: "lineup.whatsapp_link.set",
    targetTable: "session_private_links",
    targetId: input.sessionId,
    after: { saved },
    metadata: { saved },
  });
  return { ok: true, saved };
}

/**
 * Spec 028 T066: Load the latest published fixture's team sheets, or active lineup spots
 * when no published teams exist. Resolve public `profiles` fields only
 * (`display_name`, `avatar_url`, `display_tier`). For anonymous callers (`allowPrivate = false`),
 * private sessions return `[]` so private rosters never leak.
 */
export async function loadSessionTeamSheets(
  admin: any,
  sessionId: string,
  options: { viewerId?: string | null; allowPrivate?: boolean } = {},
): Promise<ServerTeamSheetTeam[]> {
  const session = await readSessionStrict(admin, sessionId);
  if (!session) return [];

  const isPublic = isPublicSession(session);
  if (!isPublic) {
    const viewerId = options.viewerId ?? null;
    if (!options.allowPrivate || !viewerId) return [];
    if (session.host_id !== viewerId) {
      const [partResult, roleResult] = await Promise.all([
        admin
          .from("session_participants")
          .select("status")
          .eq("session_id", sessionId)
          .eq("user_id", viewerId)
          .maybeSingle(),
        admin.rpc("has_role", { _user_id: viewerId, _role: "admin" }),
      ]);
      const activeMember = partResult.data &&
        ACTIVE_STATUSES.has(String((partResult.data as Row).status ?? ""));
      if (!activeMember && roleResult.data !== true) {
        if (partResult.error || roleResult.error) throw new Error("TEAM_SHEET_ACCESS_READ_FAILED");
        return [];
      }
    }
  }

  const fixtureResult = await admin
    .from("session_fixtures")
    .select("id")
    .eq("session_id", sessionId)
    .not("published_at", "is", null)
    .order("version", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (fixtureResult.error) throw new Error("TEAM_SHEET_FIXTURE_READ_FAILED");
  const fixtureId = fixtureResult.data?.id as string | undefined;
  let teams: Row[] = [];
  let members: Row[] = [];
  if (fixtureId) {
    const [teamsRes, membersRes] = await Promise.all([
      admin
        .from("session_teams")
        .select("id, session_id, team_index, team_name, team_color, captain_user_id")
        .eq("session_id", sessionId)
        .eq("fixture_id", fixtureId)
        .order("team_index", { ascending: true }),
      admin
        .from("session_team_members")
        .select("user_id, team_id, is_bench")
        .eq("session_id", sessionId)
        .eq("fixture_id", fixtureId),
    ]);
    if (teamsRes.error || membersRes.error) throw new Error("TEAM_SHEET_ROSTER_READ_FAILED");
    teams = (teamsRes.data ?? []) as Row[];
    members = (membersRes.data ?? []) as Row[];
  }

  let spotRows: Row[] = [];
  let settings: SettingsRow | null = null;
  if (teams.length === 0) {
    const [spotsRes, lineupSettings] = await Promise.all([
      admin
        .from("session_lineup_spots")
        .select("user_id, team_index, slot_key")
        .eq("session_id", sessionId),
      readSettingsStrict(admin, sessionId),
    ]);
    if (spotsRes.error) throw new Error("TEAM_SHEET_SPOTS_READ_FAILED");
    spotRows = (spotsRes.data ?? []) as Row[];
    settings = lineupSettings;
  }

  const candidateIds = [...new Set(
    (teams.length ? members : spotRows)
      .map((row) => row.user_id)
      .filter((id): id is string => typeof id === "string" && Boolean(id)),
  )];
  const activeUserIds = new Set<string>();
  if (candidateIds.length) {
    const participants = await admin
      .from("session_participants")
      .select("user_id,status")
      .eq("session_id", sessionId)
      .in("user_id", candidateIds);
    if (participants.error) throw new Error("TEAM_SHEET_PARTICIPANTS_READ_FAILED");
    for (const row of (participants.data ?? []) as Row[]) {
      if (ACTIVE_STATUSES.has(String(row.status ?? ""))) activeUserIds.add(String(row.user_id));
    }
  }
  const profiles = await profilePublic(admin, [...activeUserIds], true);

  if (teams.length === 0) {
    const activeSpots = spotRows.filter((spot) => activeUserIds.has(String(spot.user_id)));
    if (activeSpots.length === 0) return [];
    const teamCount = settings ? Number(settings.team_count) : 2;
    const savedTeams = normalizeTeams(settings?.teams, Math.max(2, teamCount));
    const indices = [...new Set(activeSpots.map((s) => Number(s.team_index)))].sort((a, b) => a - b);
    return indices.map((idx) => {
      const meta = savedTeams.find((t) => t.index === idx);
      const colorHex =
        meta?.color === "gold"
          ? "#f59e0b"
          : meta?.color === "white"
            ? "#f8fafc"
            : meta?.color === "graphite"
              ? "#94a3b8"
              : "#10b981";
      const spotsForTeam = activeSpots.filter((s) => Number(s.team_index) === idx);
      return {
        id: `lineup-team-${idx}`,
        teamIndex: idx,
        name: meta?.name ?? `Team ${idx + 1}`,
        color: colorHex,
        captainUserId: null,
        players: spotsForTeam.map((s) => {
          const uid = String(s.user_id);
          const p = profiles.get(uid);
          const slotKey = String(s.slot_key ?? "");
          return {
            userId: isPublic && !options.viewerId ? `slot-${idx}-${slotKey}` : uid,
            displayName: p?.displayName ?? "Player",
            avatarUrl: p?.avatarUrl ?? null,
            tier: p?.tier ?? null,
            isCaptain: false,
            isBench: slotKey === "SUB",
            slotKey,
          };
        }),
      };
    });
  }

  return teams
    .sort((a, b) => Number(a.team_index) - Number(b.team_index))
    .map((t) => {
      const tid = String(t.id);
      const idx = Number(t.team_index);
      const teamMembers = members.filter(
        (m) => String(m.team_id) === tid && activeUserIds.has(String(m.user_id)),
      );
      const captainId =
        typeof t.captain_user_id === "string" &&
        teamMembers.some((member) => member.user_id === t.captain_user_id)
          ? t.captain_user_id
          : null;

      const playerMap = new Map<string, ServerTeamSheetPlayer>();
      let seq = 0;

      for (const m of teamMembers) {
        const uid = String(m.user_id);
        const p = profiles.get(uid);
        playerMap.set(uid, {
          userId: isPublic && !options.viewerId ? `member-${idx}-${seq++}` : uid,
          displayName: p?.displayName ?? "Player",
          avatarUrl: p?.avatarUrl ?? null,
          tier: p?.tier ?? null,
          isCaptain: captainId === uid,
          isBench: Boolean(m.is_bench),
        });
      }

      return {
        id: tid,
        teamIndex: idx,
        name: String(t.team_name ?? "").trim() || `Team ${idx + 1}`,
        color: String(t.team_color ?? "").trim() || "#10b981",
        captainUserId: isPublic && !options.viewerId ? null : captainId,
        players: [...playerMap.values()],
      };
    });
}
