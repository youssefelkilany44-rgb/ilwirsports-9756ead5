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
import { matchJoinRefusalCode } from "@/lib/sessions/join-refusal";
import { notifyUsers } from "@/lib/notify.server";
import { defaultLimits, formationsFor, type Formation } from "./formations";
import { canonicalLineupCapacity, MAX_SESSION_CAPACITY } from "./capacity";
import { tickFor, type TickPayment, type TickResult } from "./payment-tick";

export type {
  LineupTick,
  LineupTeam,
  LineupSpot,
  LineupView,
  LineupUnplacedPlayer,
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
  LineupUnplacedPlayer,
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
  const refusal = matchJoinRefusalCode(text);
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
async function readSessionStrict(client: any, sessionId: string): Promise<SessionRow | null> {
  const { data, error } = await client
    .from("sessions")
    .select("id,host_id,visibility,access,fee_cents,capacity,play_format,sport_id")
    .eq("id", sessionId)
    .maybeSingle();
  if (error) throw new Error("LINEUP_SESSION_READ_FAILED");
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
async function readSettingsStrict(client: any, sessionId: string): Promise<SettingsRow | null> {
  const { data, error } = await client
    .from("session_lineup_settings")
    .select("enabled,team_count,formation,position_limits,teams")
    .eq("session_id", sessionId)
    .maybeSingle();
  if (error) throw new Error("LINEUP_SETTINGS_READ_FAILED");
  return (data as SettingsRow | null) ?? null;
}

/** Host or admin, the same two roles host_set_lineup_settings and host_move_lineup_spot accept. */
async function actorCanEdit(
  client: any,
  session: SessionRow,
  actorId: string | null,
): Promise<{ allowed: boolean; error: boolean }> {
  if (!actorId) return { allowed: false, error: false };
  if (session.host_id === actorId) return { allowed: true, error: false };
  const { data, error } = await client.rpc("has_role", { _user_id: actorId, _role: "admin" });
  if (error) return { allowed: false, error: true };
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
): Promise<Map<string, PublicProfile>> {
  const profiles = new Map<string, PublicProfile>();
  if (userIds.length === 0) return profiles;
  const { data, error } = await client
    .from("profiles")
    .select("id,display_name,avatar_url,display_tier")
    .in("id", userIds);
  if (strict && error) throw new Error("TEAM_SHEET_PROFILES_READ_FAILED");
  for (const row of (data ?? []) as Row[]) {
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
): Promise<ParticipantState> {
  const statusByUser = new Map<string, string>();
  const paymentByUser = new Map<string, Row>();
  if (userIds.length === 0) return { statusByUser, paymentByUser };

  const participants = await client
    .from("session_participants")
    .select("user_id,status")
    .eq("session_id", sessionId)
    .in("user_id", userIds);
  for (const row of (participants.data ?? []) as Row[]) {
    statusByUser.set(String(row.user_id), String(row.status));
  }

  const payments = await client
    .from("participant_payments")
    .select(
      "user_id,status,receipt_path,receipt_url,receipt_ocr_status,receipt_flags,manual_review_status,created_at",
    )
    .eq("session_id", sessionId)
    .in("user_id", userIds);
  for (const row of (payments.data ?? []) as Row[]) {
    const id = String(row.user_id);
    const previous = paymentByUser.get(id);
    if (!previous || String(row.created_at ?? "") > String(previous.created_at ?? "")) {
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
async function readSpotRowsStrict(client: any, sessionId: string): Promise<SpotRow[]> {
  const { data, error } = await client
    .from("session_lineup_spots")
    .select("team_index,slot_key,user_id")
    .eq("session_id", sessionId);
  if (error) throw new Error("LINEUP_SPOTS_READ_FAILED");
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
): Promise<LineupView | null> {
  const session = await readSessionStrict(client, sessionId);
  if (!session) return null;

  const { allowed: canEdit } = await actorCanEdit(client, session, viewerId);
  const settings = await readSettingsStrict(client, sessionId);
  const teamCount = settings ? Number(settings.team_count) : 2;
  const sport = await readSportName(client, session);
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

  const spotRows = await readSpotRowsStrict(client, sessionId);
  const userIds = [...new Set(spotRows.map((row) => row.user_id))];
  const [profiles, state] = await Promise.all([
    profilePublic(client, userIds),
    participantState(
      isPublicSession(session) && publicStatusClient ? publicStatusClient : client,
      sessionId,
      userIds,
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

  // Host/admin only: active players who hold no spot, so the host can place them. The pitch and
  // the move list only render players with a spot row, so without this list a player who joined
  // before the team sheet existed (or never picked) is impossible for the host to place. The
  // backend already accepts them: _place_lineup_spot upserts a row for any active participant.
  let unplacedPlayers: LineupUnplacedPlayer[] | undefined;
  if (canEdit) {
    const placedIds = new Set(spotRows.map((row) => String(row.user_id)));
    const statusClient =
      isPublicSession(session) && publicStatusClient ? publicStatusClient : client;
    const { data: activeRows, error: activeError } = await statusClient
      .from("session_participants")
      .select("user_id,status")
      .eq("session_id", sessionId)
      .in("status", [...ACTIVE_STATUSES]);
    if (activeError) throw new Error("LINEUP_PARTICIPANTS_READ_FAILED");
    const unplacedIds = ((activeRows ?? []) as Row[])
      .map((row) => String(row.user_id))
      .filter((id) => !placedIds.has(id));
    if (unplacedIds.length > 0) {
      const [unplacedProfiles, unplacedState] = await Promise.all([
        profilePublic(client, unplacedIds),
        participantState(statusClient, sessionId, unplacedIds),
      ]);
      // The RPC refuses a player whose latest payment was rejected; listing them would be a dead tap.
      const placeableIds = unplacedIds.filter(
        (id) =>
          String((unplacedState.paymentByUser.get(id) as Row | undefined)?.status ?? "") !==
          "rejected",
      );
      unplacedPlayers = placeableIds.map((id) => {
        const profile = unplacedProfiles.get(id);
        return {
          userId: id,
          displayName: profile?.displayName ?? "Player",
          ...(profile?.avatarUrl ? { avatarUrl: profile.avatarUrl } : {}),
          ...(profile?.tier ? { tier: profile.tier } : {}),
          tick: tickFor({
            sessionIsFree,
            participantStatus: unplacedState.statusByUser.get(id) ?? null,
            isHost: id === session.host_id,
            payment: (unplacedState.paymentByUser.get(id) as TickPayment | undefined) ?? null,
          }),
        };
      });
    } else {
      unplacedPlayers = [];
    }
  }

  return {
    ...base,
    enabled: true,
    spots,
    mySpot: mine ? { teamIndex: mine.teamIndex, slot: mine.slot, userId: mine.userId } : null,
    ...(unplacedPlayers ? { unplacedPlayers } : {}),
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
  // A private or access-gated session returns nothing at all from the anonymous
  // endpoint. It used to return the team count, formation, team setup and the
  // filled-per-team counts with the names stripped, which still told anyone who
  // guessed a session id how many people were playing and how the teams were
  // set up. Counts of a private session are not public information; a viewer
  // who should see them signs in and goes through loadSessionLineup.
  if (!isPublic) return null;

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
async function readSportName(client: any, session: SessionRow): Promise<string | null> {
  if (!session.sport_id) return null;
  const { data } = await client
    .from("sports")
    .select("name")
    .eq("id", session.sport_id)
    .maybeSingle();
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
    if (
      !Number.isInteger(input.capacity) ||
      input.capacity < 2 ||
      input.capacity > MAX_SESSION_CAPACITY
    ) {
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
      const activeMember =
        partResult.data && ACTIVE_STATUSES.has(String((partResult.data as Row).status ?? ""));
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

  const candidateIds = [
    ...new Set(
      (teams.length ? members : spotRows)
        .map((row) => row.user_id)
        .filter((id): id is string => typeof id === "string" && Boolean(id)),
    ),
  ];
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
    const indices = [...new Set(activeSpots.map((s) => Number(s.team_index)))].sort(
      (a, b) => a - b,
    );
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

