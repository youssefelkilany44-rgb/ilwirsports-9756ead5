/**
 * Flex Individual League server functions (Step 19v2 Batch 2).
 *
 * Every fn is `requireSupabaseAuth` + Zod-validated. Standings & Glicko are
 * recomputed by Batch-1 DB triggers — these fns only orchestrate state
 * transitions and notifications.
 */
import { createServerFn } from "@tanstack/react-start";
import { hitpayExpiryDateFromNow, hitpayPaymentRequestsUrl } from "@/lib/hitpay-mode";
import { resolveHitpayRuntime } from "@/lib/hitpay-runtime.server";
import { getRequestHeader, getRequestIP } from "@tanstack/react-start/server";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { COMPETITION_ROLES } from "@/lib/competition-roles";
import {
  flexMatchPath,
  flexLeaguePath,
  flexLeagueConsolePath,
  seasonFinalsPath,
} from "@/lib/flex-links";
import { validateReportedWinner, type SetScore } from "@/lib/flex-set-score";
import {
  evaluateSeasonCloseGate,
  seasonCloseOverrideSchema,
  type SeasonCloseOverride,
} from "@/lib/leagues/season-close-gate";
import { assertSeasonCloseOverrideStaff, writeSeasonCloseOverrideAudit } from "@/lib/leagues/season-close-override.server";
import { readSeasonPlayoffTopN } from "@/lib/leagues/playoff-size";
import { computeSeasonCloseReadiness } from "@/lib/season-close-readiness.functions";
import { resolveActiveMembershipTier } from "@/lib/membership.functions";
import { applyLeagueMemberDiscount, leagueMemberDiscount } from "@/lib/competition-pricing";
import {
  conductHashMatches,
  conductRequiredMessage,
  expectedConductHash,
} from "@/lib/league-conduct";
import {
  assertMayCreateLeague,
  assertMayCreateSeason,
  createLeagueWithLifecycleAudit,
  createSeasonWithLifecycleAudit,
} from "@/lib/leagues/lifecycle-create.server";

// ─── Defaults ────────────────────────────────────────────────────────────────
/**
 * Spec 017 FR-017-03 (D-042): division codes are per league and live in
 * `league_divisions.code` — tennis uses E/A/B/C/V, padel PREMIER/CHALLENGER,
 * badminton TIER1–3, pickleball OPEN/NOVICE. The old z.enum over a hardcoded
 * list refused every non-tennis code before the DB lookup ran, so padel
 * doubles was unjoinable. Accept any well-formed code; the `league_divisions`
 * lookup by (league_id, code) right after is the real authority and fails
 * closed with division_not_found.
 */
const DIVISION_CODE_INPUT = z.union([
  z.literal("smart_placement"),
  z.string().trim().regex(/^[A-Za-z0-9_-]{1,24}$/, "invalid division code"),
]);

/**
 * One set as reported by the match HUD. `sets` is a jsonb column, so the
 * tiebreak points (ta/tb) and the deciding super tie-break flag are additive and
 * need no migration — but zod strips undeclared keys, so every path that accepts
 * a score MUST use this schema or the tiebreak numbers are silently lost.
 * Shared by report / dispute-counter / organizer-resolve so a 7-6 (7-5) survives
 * the whole dispute chain.
 */
const SET_SCORE_SCHEMA = z.object({
  a: z.number().int().min(0),
  b: z.number().int().min(0),
  ta: z.number().int().min(0).optional(),
  tb: z.number().int().min(0).optional(),
  superTb: z.boolean().optional(),
});

// ─── Helpers ─────────────────────────────────────────────────────────────────
function sortedPair(a: string, b: string): [string, string] {
  return a < b ? [a, b] : [b, a];
}

/**
 * FR-042: how many times one flex match may be moved.
 *
 * A cap, not a warning. Without it a match can be rescheduled forever by two
 * players who never quite meet, and the season's fixture list stops meaning
 * anything. Two is enough to absorb weather, injury and a booking clash.
 */
export const FLEX_MAX_RESCHEDULES = 2;

/** Result format marker for a walkover (no sets were played). */
export const FLEX_WALKOVER_FORMAT = "walkover";

/**
 * FR-042: how long the absent side has to dispute a walkover.
 *
 * The walkover is reported by the side that WAS present, so it is a one-sided
 * claim until the window closes. 48 h matches the ordinary confirm window
 * (`runAutoConfirmStaleFlexResults`), so one clock governs both: an undisputed
 * walkover settles on the same runner that settles an unconfirmed score.
 */
export const FLEX_WALKOVER_DISPUTE_WINDOW_MS = 48 * 60 * 60 * 1000;

/** Audit actions for the reschedule ledger (see `readFlexRescheduleLedger`). */
const RESCHEDULE_PROPOSED_ACTION = "league.flex_match_reschedule_proposed";
const RESCHEDULE_APPLIED_ACTION = "league.flex_match_rescheduled";
const RESCHEDULE_RESOURCE_TYPE = "flex_match";

/**
 * How deep the honours podium goes: 1st, 2nd and 3rd, per division.
 *
 * Three, not one. The old close celebrated `standings[0]` — the top player
 * across EVERY division — so a season with two divisions produced one
 * celebrated champion and two divisions of silent runners-up.
 */
export const FLEX_PODIUM_DEPTH = 3;

/**
 * Which side of a match a user is on, or null when they are not on it.
 * Doubles partners count as their side: either partner may act for the side.
 */
function flexSideOf(match: any, userId: string): "a" | "b" | null {
  if (userId === match.side_a?.user_id || userId === match.partner_a?.user_id) return "a";
  if (userId === match.side_b?.user_id || userId === match.partner_b?.user_id) return "b";
  return null;
}

/**
 * FR-042: a completed season's standings are frozen.
 *
 * `closeFlexSeason` seeds the Finals draw from the standings and writes the
 * honours podium. If a result could still be reported or confirmed afterwards,
 * the standings trigger would re-tally a table the draw was already seeded
 * from — the podium would name one set of winners and the division page would
 * show another. The season state is the freeze, and it is checked on every
 * result-lifecycle path, not only on the UI that hides the buttons.
 */
async function assertFlexSeasonOpen(supabase: any, seasonId: string): Promise<void> {
  const { data, error } = await supabase
    .from("league_seasons")
    .select("status")
    .eq("id", seasonId)
    .maybeSingle();
  if (error || !data) throw new Error("season_not_found");
  if ((data as any).status === "completed") throw new Error("season_closed");
}

/**
 * The subset of `matchIds` whose season is completed, read in two batched queries. The same rule as
 * assertFlexSeasonOpen, applied to a batch: used by the auto-confirm runner, which must not settle a
 * frozen season's results.
 */
async function completedSeasonMatchIds(supabaseAdmin: any, matchIds: string[]): Promise<Set<string>> {
  const ids = [...new Set(matchIds.filter(Boolean))];
  if (ids.length === 0) return new Set();
  const { data: matches, error: matchErr } = await supabaseAdmin
    .from("flex_matches")
    .select("id, season_id")
    .in("id", ids);
  if (matchErr) throw new Error(matchErr.message);
  const seasonIds = [...new Set(((matches ?? []) as any[]).map((m) => m.season_id as string))];
  if (seasonIds.length === 0) return new Set();
  const { data: seasons, error: seasonErr } = await supabaseAdmin
    .from("league_seasons")
    .select("id, status")
    .in("id", seasonIds);
  if (seasonErr) throw new Error(seasonErr.message);
  const closed = new Set(((seasons ?? []) as any[]).filter((s) => s.status === "completed").map((s) => s.id as string));
  return new Set(((matches ?? []) as any[]).filter((m) => closed.has(m.season_id)).map((m) => m.id as string));
}

type FlexRescheduleLedgerRow = {
  action: string;
  actor_id: string;
  metadata: Record<string, unknown> | null;
};

/**
 * The reschedule history for one match, newest first.
 *
 * History lives in `admin_audit_log` because that is the one append-only,
 * service-writable, indexed table this repo has (`target_table`/`target_id` +
 * `created_at DESC`), and because the task demands the reschedule be audited
 * anyway. Storing it there means an applied move keeps the previous time in
 * `before` rather than overwriting it: the cap and the pending proposal are
 * both derived from rows, so a double-tap or a lost response cannot invent a
 * reschedule that never happened.
 */
async function readFlexRescheduleLedger(
  supabaseAdmin: any,
  matchId: string,
): Promise<FlexRescheduleLedgerRow[]> {
  const { data, error } = await supabaseAdmin
    .from("admin_audit_log")
    .select("action, actor_id, metadata")
    .eq("resource_type", RESCHEDULE_RESOURCE_TYPE)
    .eq("resource_id", matchId)
    .in("action", [RESCHEDULE_PROPOSED_ACTION, RESCHEDULE_APPLIED_ACTION])
    .order("created_at", { ascending: false })
    .limit(25);
  if (error) throw new Error(`reschedule_history_unavailable: ${error.message}`);
  return (data ?? []) as FlexRescheduleLedgerRow[];
}

/**
 * The applied-reschedule count for one match, counted over EVERY applied row.
 *
 * W4: the cap is not read from the 25-row proposal window above. Proposals are cheap to submit, so a
 * player who spammed proposals could push the applied rows out of that window and move a match again
 * without limit. The applied count is its own unbounded head count.
 */
async function countAppliedReschedules(supabaseAdmin: any, matchId: string): Promise<number> {
  const { count, error } = await supabaseAdmin
    .from("admin_audit_log")
    .select("id", { count: "exact", head: true })
    .eq("resource_type", RESCHEDULE_RESOURCE_TYPE)
    .eq("resource_id", matchId)
    .eq("action", RESCHEDULE_APPLIED_ACTION);
  if (error) throw new Error(`reschedule_history_unavailable: ${error.message}`);
  return count ?? 0;
}

/**
 * Writes one reschedule ledger row and REPORTS whether it landed.
 *
 * `writeAdminAudit` swallows insert errors. A move that landed with no row would never be counted against
 * the cap, so the caller must know. A caller that gets `ok: false` undoes its schedule write and refuses.
 * The resource_type is RESCHEDULE_RESOURCE_TYPE, the value the reader filters on. (writeAdminAudit's
 * `targetTable` value, "flex_matches", never matched that reader, so the cap never counted anything.)
 */
async function insertRescheduleAudit(
  supabaseAdmin: any,
  row: {
    matchId: string;
    actorId: string;
    action: string;
    before: unknown;
    after: unknown;
    metadata?: Record<string, unknown>;
  },
): Promise<boolean> {
  try {
    const { error } = await supabaseAdmin.from("admin_audit_log").insert({
      actor_id: row.actorId,
      actor_email: null,
      action: row.action,
      resource_type: RESCHEDULE_RESOURCE_TYPE,
      resource_id: row.matchId,
      target_table: "flex_matches",
      target_id: row.matchId,
      before: row.before,
      after: row.after,
      metadata: row.metadata ?? {},
    });
    if (error) console.warn("[flex] reschedule audit insert failed", error.message);
    return !error;
  } catch (e) {
    console.warn("[flex] reschedule audit insert threw", e);
    return false;
  }
}

/** The live pending proposal (if any) for one match. `applied` is the unbounded count, not the window. */
function flexRescheduleState(rows: FlexRescheduleLedgerRow[], applied: number): {
  applied: number;
  pending: (FlexRescheduleLedgerRow & { proposedAt: number; index: number }) | null;
} {
  // The live proposal is the one whose index is the NEXT reschedule: anything
  // older has either been applied or replaced by a counter-proposal.
  const raw = rows.find((r) => {
    if (r.action !== RESCHEDULE_PROPOSED_ACTION) return false;
    return Number((r.metadata ?? {}).reschedule_index) === applied + 1;
  });
  if (!raw) return { applied, pending: null };
  return {
    applied,
    pending: {
      ...raw,
      index: Number((raw.metadata ?? {}).reschedule_index),
      proposedAt: new Date(String((raw.metadata ?? {}).proposed_scheduled_at ?? "")).getTime(),
    },
  };
}

async function notifySafe(args: {
  userIds: string[];
  category: "messages" | "sessions" | "general";
  title: string;
  body: string;
  url: string;
  event: string;
  dedupeKey?: string;
}): Promise<void> {
  try {
    const { notifyUsers } = await import("@/lib/notify.server");
    await notifyUsers({
      userIds: args.userIds,
      category: args.category,
      title: args.title,
      body: args.body,
      url: args.url,
      event: args.event,
      dedupeKey: args.dedupeKey ?? null,
      source: "flex-leagues",
    });
  } catch {
    /* best-effort */
  }
}

// ═══════════════════════════════════════════════════════════════════════════
// 1) createFlexLeague
// ═══════════════════════════════════════════════════════════════════════════
export const createFlexLeague = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        name: z.string().trim().min(2).max(120),
        slug: z
          .string()
          .trim()
          .min(2)
          .max(80)
          .regex(/^[a-z0-9-]+$/),
        sport: z.string().trim().min(2).max(40),
        city: z.string().trim().max(80).optional().nullable(),
        region: z.string().trim().max(80).optional().nullable(),
        description: z.string().trim().max(2000).optional().nullable(),
        format: z.enum(["flex_singles", "flex_doubles"]),
        club_id: z.string().uuid().optional().nullable(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as { supabase: any; userId: string };
    // Same gate as createLeague: staff, or a club while the switch is ON (saved pending_review).
    const grant = await assertMayCreateLeague(supabase, userId);
    const league = await createLeagueWithLifecycleAudit({
      name: data.name,
      slug: data.slug,
      sport: data.sport,
      format: data.format,
      city: data.city,
      region: data.region,
      description: data.description,
      clubId: data.club_id,
      actorId: userId,
      grant,
    });
    return { leagueId: league.id };
  });

// ═══════════════════════════════════════════════════════════════════════════
// 2) createFlexSeason
// ═══════════════════════════════════════════════════════════════════════════
export const createFlexSeason = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        league_id: z.string().uuid(),
        name: z.string().trim().min(2).max(120),
        starts_at: z.string().datetime().optional().nullable(),
        ends_at: z.string().datetime().optional().nullable(),
        entry_fee_cents: z.number().int().min(0).default(0),
        max_teams: z.number().int().min(2).max(256).default(32),
        code_of_conduct_md: z.string().max(8000).optional().nullable(),
        status: z.enum(["draft", "open"]).default("open"),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as { supabase: any; userId: string };
    await assertMayCreateSeason(supabase, userId, data.league_id);
    const season = await createSeasonWithLifecycleAudit({
      leagueId: data.league_id,
      name: data.name,
      startsAt: data.starts_at,
      endsAt: data.ends_at,
      entryFeeCents: data.entry_fee_cents,
      currency: "MYR",
      maxTeams: data.max_teams,
      codeOfConductMd: data.code_of_conduct_md,
      status: data.status,
      actorId: userId,
    });
    return { seasonId: season.id };
  });

// ═══════════════════════════════════════════════════════════════════════════
// 3) joinFlexDivision
// ═══════════════════════════════════════════════════════════════════════════
async function pickSmartDivision(
  supabase: any,
  leagueId: string,
  userId: string,
): Promise<string | null> {
  // Look at user's level: prefer profiles_private.level when present, else XP heuristic.
  // profiles_private no longer stores a numeric level column; skill selection
  // falls back to the XP-neutral middle division. Callers can refine by
  // reading flex_standings or league_seasons when a signal exists.
  const level = 0;
  void supabase;
  void userId;

  const code = level >= 12 ? "A" : level >= 6 ? "B" : "C";
  const { data: div } = await supabase
    .from("league_divisions")
    .select("id")
    .eq("league_id", leagueId)
    .eq("code", code)
    .maybeSingle();
  if (div?.id) return div.id as string;
  // Spec 017 FR-017-03: A/B/C exist only in tennis. Padel (PREMIER/CHALLENGER),
  // badminton (TIER1–3) and pickleball (OPEN/NOVICE) fell through to null →
  // division_not_found. Same fallback the paid webhook already uses: the entry
  // division (highest `sort` = lowest tier).
  const { data: entryDiv } = await supabase
    .from("league_divisions")
    .select("id, sort")
    .eq("league_id", leagueId)
    .order("sort", { ascending: false })
    .limit(1)
    .maybeSingle();
  return (entryDiv?.id as string) ?? null;
}

export const FLEX_CLUB_NOT_MEMBER_MESSAGE =
  "You can only represent a club you are a member of. Join the club first, or enter as an independent player.";

/**
 * The clubs this player may put their name to in a Flex season.
 *
 * Membership is the whole rule — a player cannot claim a club that has not
 * accepted them. Returns an empty list for someone in no clubs, and the join
 * sheet reads that as "Independent only", not as an error.
 */
export const listRepresentableClubs = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(() => ({}))
  .handler(async ({ context }) => {
    const { supabase, userId } = context as { supabase: any; userId: string };
    const { data } = await supabase
      .from("club_members")
      .select("club_id, clubs:clubs(id, name, slug, logo_url, listing_kind)")
      .eq("user_id", userId);
    const clubs = ((data ?? []) as any[])
      .map((r) => r.clubs)
      .filter(Boolean)
      // A directory hub is nobody's club — the same rule joinClub and the
      // club-limit count already apply. You cannot represent a seeded page.
      .filter((c: any) => (c.listing_kind ?? "directory") === "community")
      .map((c: any) => ({
        id: c.id as string,
        name: (c.name ?? "Club") as string,
        slug: (c.slug ?? null) as string | null,
        logo_url: (c.logo_url ?? null) as string | null,
      }));
    return { clubs };
  });

const FLEX_HITPAY_USE_CHECKOUT_MESSAGE =
  "Card payment starts through the Flex checkout — this join does not charge cards.";

export const joinFlexDivision = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        season_id: z.string().uuid(),
        division_code: DIVISION_CODE_INPUT,
        payment_method: z.enum(["free", "hitpay", "duitnow_receipt"]).optional(),
        payment_ref: z.string().trim().min(1).max(500).optional(),
        // FR-040 (T031): sha256 of the conduct text the player actually read.
        // Optional on purpose — a missing hash must reach the handler so the
        // player gets `[conduct_required]` and a link, not a zod parse error.
        conduct_version_hash: z.string().trim().max(128).optional(),
        // Who the player represents. Omitted or null = Independent, which is
        // the normal case and not a missing answer.
        club_id: z.string().uuid().nullable().optional(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as { supabase: any; userId: string };

    const { data: season, error: sErr } = await supabase
      .from("league_seasons")
      .select("id, league_id, entry_fee_cents, status, registration_open, max_teams, code_of_conduct_md")
      .eq("id", data.season_id)
      .maybeSingle();
    if (sErr || !season) throw new Error("season_not_found");
    // Fail closed on season state: only open/active seasons accept joins.
    // (createFlexSeason defaults to 'open'; draft/completed never did here.)
    if ((season.status !== "open" && season.status !== "active") || season.registration_open !== true) {
      throw new Error(`season_not_open: registration is ${season.status ?? "unknown"}`);
    }

    // FR-040 conduct gate (T031). The SERVER decides which text is in force —
    // the client only sends a hash of what it showed. A skipped modal, a stale
    // tab left open across a text change, and a hand-made request all land here
    // and get the same sentence.
    const conductHash = await expectedConductHash(season.code_of_conduct_md);
    if (!(await conductHashMatches(data.conduct_version_hash, season.code_of_conduct_md))) {
      throw new Error(conductRequiredMessage());
    }
    // The ledger row. Idempotent inside the RPC, so a retried join (a flaky
    // network, a double tap) never writes a second acceptance.
    const { error: conductErr } = await (supabase as any).rpc("accept_league_conduct", {
      p_season_id: data.season_id,
      p_version_hash: conductHash,
    });
    if (conductErr) throw new Error(conductErr.message);
    // Capacity BEFORE any fee or row: reserve-then-pay starts with a slot.
    // The UNIQUE(season_id, user_id) index below is the race backstop — this
    // check turns a full season into a sentence instead of a raw exception,
    // and the already_joined check further down stays the duplicate backstop.
    const { count: joinedCount } = await supabase
      .from("flex_players")
      .select("id", { count: "exact", head: true })
      .eq("season_id", data.season_id);
    // max_teams is NOT NULL DEFAULT 8, but a degenerate 0/negative must not
    // brick every join — it means "no cap", not "no seats".
    const maxTeams = Number(season.max_teams ?? 8);
    if (maxTeams > 0 && (joinedCount ?? 0) >= maxTeams) throw new Error("season_full");

    const entry = Number(season.entry_fee_cents ?? 0);
    const isPaid = entry > 0;
    const method = data.payment_method ?? (isPaid ? "duitnow_receipt" : "free");
    // Card payment never flows through this insert: the join sheet routes
    // hitpay through startFlexEntryCheckout (order FIRST = the reservation,
    // webhook settles the player row). Inserting an ACTIVE flex_players row
    // here would be entry without payment — fail closed with directions.
    if (method === "hitpay") throw new Error(FLEX_HITPAY_USE_CHECKOUT_MESSAGE);
    if (isPaid && method === "free") throw new Error("payment_required");
    if (
      isPaid &&
      method === "duitnow_receipt" &&
      !(data.payment_ref && data.payment_ref.length >= 4)
    ) {
      throw new Error("payment_ref_required");
    }

    let divisionId: string | null = null;
    if (data.division_code === "smart_placement") {
      divisionId = await pickSmartDivision(supabase, season.league_id, userId);
    } else {
      const { data: d } = await supabase
        .from("league_divisions")
        .select("id")
        .eq("league_id", season.league_id)
        .eq("code", data.division_code)
        .maybeSingle();
      divisionId = (d?.id as string) ?? null;
    }
    if (!divisionId) throw new Error("division_not_found");

    const { data: existing } = await supabase
      .from("flex_players")
      .select("id")
      .eq("season_id", data.season_id)
      .eq("user_id", userId)
      .maybeSingle();
    if (existing?.id) throw new Error("already_joined");

    // Verified here as well as by the trigger. The trigger is the boundary —
    // this exists only so the player gets a sentence instead of a raw
    // Postgres exception surfacing through the join sheet.
    if (data.club_id) {
      const { data: membership } = await supabase
        .from("club_members")
        .select("club_id")
        .eq("club_id", data.club_id)
        .eq("user_id", userId)
        .maybeSingle();
      if (!membership) throw new Error(FLEX_CLUB_NOT_MEMBER_MESSAGE);
    }

    const { data: row, error } = await supabase
      .from("flex_players")
      .insert({
        season_id: data.season_id,
        user_id: userId,
        division_id: divisionId,
        rating: 1500,
        rating_deviation: 350,
        club_id: data.club_id ?? null,
      })
      .select("*")
      .single();
    if (error || !row) throw new Error(error?.message ?? "join_failed");

    if (isPaid) {
      try {
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        await supabaseAdmin.from("payment_audit_logs").insert({
          actor_id: userId,
          action: "flex_join_payment",
          // Only the manual receipt rail reaches this insert: card payment
          // refuses above with directions to startFlexEntryCheckout.
          new_status: "pending_receipt",
          reason: `season:${data.season_id} method:${method}${data.payment_ref ? ` ref:${data.payment_ref}` : ""}`,
        } as any);
      } catch {
        // non-fatal
      }
    }
    return row;
  });

// ──────────────────────────────────────────────────────────────────────────
// 3a) withdrawFlexEntry — the legitimate player exit (Spec-owned).
// A player may retire THEMSELVES from an open/active season: their row flips
// to withdrawn, and their still-open matches (proposed/accepted) void so
// opponents are not stranded. Played or disputed matches are history and
// stay untouched; ratings from completed matches stand. Paid entry fees are
// forfeited (no flex refund rail exists — stated honestly, never implied).
// Organizer/admin removal stays a separate path (RLS delete); this fn
// refuses to touch any other player. Idempotent: already-withdrawn returns
// ok without further writes.
// ──────────────────────────────────────────────────────────────────────────
export const withdrawFlexEntry = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        season_id: z.string().uuid(),
        reason: z.string().trim().max(280).optional(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as { supabase: any; userId: string };
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { data: player, error: pErr } = await supabaseAdmin
      .from("flex_players")
      .select("id, status")
      .eq("season_id", data.season_id)
      .eq("user_id", userId)
      .maybeSingle();
    if (pErr) throw new Error(pErr.message);
    if (!player) throw new Error("not_entered");
    if ((player as any).status === "withdrawn") return { ok: true, already: true };
    if ((player as any).status !== "active") throw new Error("invalid_status");

    const { data: season } = await supabaseAdmin
      .from("league_seasons")
      .select("id, status")
      .eq("id", data.season_id)
      .maybeSingle();
    if ((season as any)?.status === "completed") {
      throw new Error("season_closed");
    }

    // Flip self only. The eq(user_id) + eq(status active) makes this safe
    // under races: a concurrent withdraw converges, and nobody else's row
    // can match.
    const { data: flipped, error: fErr } = await supabaseAdmin
      .from("flex_players")
      .update({ status: "withdrawn" })
      .eq("id", (player as any).id)
      .eq("user_id", userId)
      .eq("status", "active")
      .select("id")
      .maybeSingle();
    if (fErr) throw new Error(fErr.message);
    if (!flipped) return { ok: true, already: true };

    // Void still-open matches (proposed/accepted) on either side so
    // opponents are released deterministically. Played/disputed/void stay.
    await supabaseAdmin
      .from("flex_matches")
      .update({ status: "void" })
      .eq("season_id", data.season_id)
      .in("status", ["proposed", "accepted"])
      .or(
        `side_a_player_id.eq.${(player as any).id},side_b_player_id.eq.${(player as any).id}`,
      );

    try {
      await supabaseAdmin.from("payment_audit_logs").insert({
        actor_id: userId,
        action: "flex_entry_withdraw",
        new_status: "withdrawn",
        reason: `season:${data.season_id}${data.reason ? ` note:${data.reason}` : ""}`,
      } as any);
    } catch {
      // audit is best-effort; the state flip above is authoritative
    }
    try {
      const { data: sRow } = await supabaseAdmin
        .from("league_seasons")
        .select("league_id, leagues!inner(organizer_id)")
        .eq("id", data.season_id)
        .maybeSingle();
      const orgId = (sRow as any)?.leagues?.organizer_id as string | undefined;
      if (orgId && orgId !== userId) {
        const { notifyUsers } = await import("@/lib/notify.server");
        await notifyUsers({
          userIds: [orgId],
          category: "sessions",
          title: "Player withdrew from flex season",
          body: "An open match may have been voided — check the fixtures.",
          // 2026-09-19: was a hand-built `/leagues` literal (flex-links invariant).
          // The league is resolved right above, so link the organizer there.
          url: flexLeaguePath((sRow as any)?.league_id ?? null),
          source: "flex-leagues.withdraw",
          event: "flex_player_withdrew",
          dedupeKey: `flex_withdraw:${data.season_id}:${userId}`,
        });
      }
    } catch (e) {
      console.warn("[withdrawFlexEntry] notify failed", (e as Error).message);
    }
    return { ok: true };
  });

// ═══════════════════════════════════════════════════════════════════════════
// 3b) startFlexEntryCheckout — REAL HitPay for flex-league season entry.
// Creates an `orders` row + HitPay payment-request; webhook activates
// flex_players on succeeded. Use for paid seasons only.
// ═══════════════════════════════════════════════════════════════════════════
export const startFlexEntryCheckout = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        season_id: z.string().uuid(),
        division_code: DIVISION_CODE_INPUT,
        // FR-040 (T031): the paid rail creates the reservation and the webhook
        // later writes the flex_players row, so THIS is where the entry
        // decision is made. Same gate, same sentence, as the free join.
        conduct_version_hash: z.string().trim().max(128).optional(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId, claims } = context;

    const { data: season } = await supabase
      .from("league_seasons")
      .select("id, league_id, entry_fee_cents, currency, name, code_of_conduct_md, leagues:league_id(name)")
      .eq("id", data.season_id)
      .maybeSingle();
    if (!season) throw new Error("season_not_found");
    // FR-040 conduct gate (T031) — before the order exists, not after.
    if (!(await conductHashMatches(data.conduct_version_hash, season.code_of_conduct_md))) {
      throw new Error(conductRequiredMessage());
    }
    const { error: conductErr } = await (supabase as any).rpc("accept_league_conduct", {
      p_season_id: data.season_id,
      p_version_hash: await expectedConductHash(season.code_of_conduct_md),
    });
    if (conductErr) throw new Error(conductErr.message);
    const baseEntry = Number(season.entry_fee_cents ?? 0);
    if (baseEntry <= 0) throw new Error("season_is_free");

    // MEM-04: member discount is resolved and applied SERVER-side, fail closed,
    // with the same league perk table as Team League (leagues.functions
    // registerLeagueTeam): Pro 10% / Elite 25%. The discounted amount is what
    // the order, the fulfilment binding, the payments row and HitPay all carry,
    // so the webhook's binding==order and order==provider amount checks compare
    // against this snapshot. Displayed number == charged number.
    const tierResult = await resolveActiveMembershipTier(supabase as any, userId);
    if (!tierResult.ok) {
      throw new Error(
        `MEMBERSHIP_RESOLUTION_FAILED: flex entry pricing refused until membership is verified (${tierResult.reason})`,
      );
    }
    const { pct: discount_pct, sourceTier: discount_source_tier } = leagueMemberDiscount(
      tierResult.tier,
    );
    const entry = applyLeagueMemberDiscount(baseEntry, discount_pct);
    if (entry <= 0) throw new Error("season_is_free");

    // Refuse if already an active flex_players row.
    const { data: existing } = await supabase
      .from("flex_players")
      .select("id")
      .eq("season_id", data.season_id)
      .eq("user_id", userId)
      .maybeSingle();
    if (existing?.id) throw new Error("already_joined");

    const { assertCheckoutRailAllowed } = await import("@/lib/payment-rails.server");
    await assertCheckoutRailAllowed({ domain: "flex_league", rail: "hitpay", items: [] });

    // Both credentials must be resolved the same way the URL is: one resolver
    // returns the mode and its key/salt pair together (C2-05).
    const { mode, apiKey } = await resolveHitpayRuntime();

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const customerEmail =
      (claims?.email as string | undefined) ??
      (await supabaseAdmin.auth.admin.getUserById(userId)).data.user?.email ??
      "";
    if (!customerEmail) throw new Error("Email required to start payment");

    const currency = (season.currency ?? "MYR").toUpperCase();
    const notesTag = `flex_entry:${data.season_id}:${data.division_code}`;

    // Create the order (no items — service charge).
    const { data: order, error: oErr } = await supabaseAdmin
      .from("orders")
      .insert({
        user_id: userId,
        status: "pending",
        subtotal_cents: entry,
        shipping_cents: 0,
        total_cents: entry,
        currency,
        notes: notesTag,
        shipping_name: (season.leagues as any)?.name ?? "Flex League Entry",
        // FR-019-14: stamp the environment in the INSERT, not a follow-up
        // update that can be lost.
        payment_mode: mode,
      })
      .select("id")
      .single();
    if (oErr || !order) throw new Error(oErr?.message ?? "order_create_failed");

    // P1-1: server-owned fulfilment binding. The webhook consumes ONLY this
    // row — never orders.notes. The tag stays in `notes` as display text for
    // operators and receipts, but it is not authority anymore.
    const flexParts = notesTag.split(":");
    const flexKind = flexParts[0] === "flex_entry" ? "flex_entry" : null;
    if (!flexKind || !flexParts[1]) throw new Error("entry_tag_invalid");
    const { error: flexBindErr } = await supabaseAdmin
      .from("order_entitlements")
      .insert({
        order_id: order.id as string,
        kind: flexKind,
        target_id: flexParts[1],
        division_code: flexParts[2] ?? null,
        user_id: userId,
        amount_cents: entry,
        currency,
        state: "pending",
        // Discount snapshot (columns added in 20260925120000), mirroring
        // league_teams.discount_pct / discount_source_tier for Team League.
        discount_pct,
        discount_source_tier,
      } as any);
    if (flexBindErr) throw new Error(flexBindErr?.message ?? "entitlement_binding_failed");

    // Record the payment environment — now carried in the INSERT above
    // (FR-019-14). Without it the row keeps the column default of 'sandbox',
    // so under live keys a real flex entry reads as TEST ORDER in the admin.

    // App origin (mirror startHitpayCheckout's resolver loosely).
    const origin =
      (process.env.PUBLIC_APP_ORIGIN ?? "").replace(/\/$/, "") || "https://ilwirsports.app";

    const base = hitpayPaymentRequestsUrl(mode);

    const body = new URLSearchParams({
      amount: (entry / 100).toFixed(2),
      currency,
      reference_number: order.id,
      redirect_url: `${origin}/leagues/${season.league_id}?flex_paid=${order.id}`,
      // No `webhook` key (T190): HitPay deprecated it, and delivery is the dashboard endpoint only.
      name: `Flex Entry · ${(season.leagues as any)?.name ?? "League"}`,
      email: customerEmail.trim().toLowerCase(),
      // FR-019-14: the page must not outlive the entry it was opened for.
      expiry_date: hitpayExpiryDateFromNow(60),
    });
    // Let HitPay surface whatever methods the merchant account has enabled.
    // Forcing payment_methods[] here previously caused 422 in sandbox accounts
    // where paynow_online / duitnow_online_banking weren't provisioned.

    const res = await fetch(base, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        "X-BUSINESS-API-KEY": apiKey,
        "X-Requested-With": "XMLHttpRequest",
      },
      body,
    });
    const rawText = await res.text();
    let json: any = {};
    try {
      json = JSON.parse(rawText);
    } catch {
      json = { raw: rawText };
    }
    if (!res.ok) {
      console.error(
        `[flex] HitPay create failed status=${res.status} body=${rawText.slice(0, 500).replace(/\s+/g, " ")}`,
      );
      throw new Error(json?.message || `Failed to start payment (${res.status})`);
    }
    await supabaseAdmin.from("payments").insert({
      user_id: userId,
      order_id: order.id,
      provider: "hitpay",
      amount_cents: entry,
      currency,
      status: "pending",
      provider_ref: json.id,
    });
    await supabaseAdmin.from("payment_audit_logs").insert({
      actor_id: userId,
      action: "flex_entry_checkout_started",
      new_status: "pending_hitpay",
      reason: `order:${order.id} ${notesTag} base=${baseEntry} discount_pct=${discount_pct} tier=${discount_source_tier ?? "none"} charged=${entry}`,
    } as any);

    return {
      url: json.url as string,
      order_id: order.id as string,
      payment_request_id: json.id as string,
      mode,
      amount_cents: entry,
      base_amount_cents: baseEntry,
      discount_pct,
    };
  });

const FlexManualEntrySchema = z
  .object({
    season_id: z.string().uuid(),
    division_code: z.enum(["A", "B", "C", "smart_placement"]),
    rail: z.enum(["duitnow", "whatsapp"]),
    conduct_version_hash: z.string().trim().max(128).optional(),
  })
  .strict();

/**
 * Spec 028 T113 (Amendment A2 · FR-028-110, D14):
 * Starts a manual Flex League entry (`duitnow` QR+OCR or `whatsapp`), holding the
 * spot for 24 h without inserting `flex_players` until admin paid-CAS approval.
 */
export const startFlexManualEntry = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => {
    const parsed = FlexManualEntrySchema.safeParse(d);
    if (!parsed.success) {
      throw new Error(
        `[invalid_input] ${parsed.error.issues[0]?.message ?? "Invalid flex manual entry input"} — check season_id, division_code, and rail`,
      );
    }
    return parsed.data;
  })
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { data: season } = await supabase
      .from("league_seasons")
      .select("id, league_id, entry_fee_cents, currency, name, status, registration_open, max_teams, code_of_conduct_md, leagues:league_id(name)")
      .eq("id", data.season_id)
      .maybeSingle();
    if (!season) throw new Error("[season_not_found] Season was not found — refresh the league page");
    if ((season.status !== "open" && season.status !== "active") || season.registration_open !== true) {
      throw new Error(`[season_not_open] Registration is ${season.status ?? "closed"} — contact the league organizer`);
    }
    if (!(await conductHashMatches(data.conduct_version_hash, season.code_of_conduct_md))) {
      throw new Error(conductRequiredMessage());
    }
    const { error: conductErr } = await (supabase as any).rpc("accept_league_conduct", {
      p_season_id: data.season_id,
      p_version_hash: await expectedConductHash(season.code_of_conduct_md),
    });
    if (conductErr) throw new Error(conductErr.message);

    const baseEntry = Number(season.entry_fee_cents ?? 0);
    if (baseEntry <= 0) throw new Error("[season_is_free] Season is free — join directly without payment");

    const tierResult = await resolveActiveMembershipTier(supabase as any, userId);
    if (!tierResult.ok) {
      throw new Error(
        `[membership_resolution_failed] Flex entry pricing refused until membership is verified (${tierResult.reason}) — retry in a moment`,
      );
    }
    const { pct: discount_pct, sourceTier: discount_source_tier } = leagueMemberDiscount(tierResult.tier);
    const entry = applyLeagueMemberDiscount(baseEntry, discount_pct);
    if (entry <= 0) throw new Error("[season_is_free] Entry fee after tier discount is 0 — join directly");

    const { data: existing } = await supabase
      .from("flex_players")
      .select("id")
      .eq("season_id", data.season_id)
      .eq("user_id", userId)
      .maybeSingle();
    if (existing?.id) throw new Error("[already_joined] You have already joined this Flex League season");

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { startManualEntryCheckout } = await import("@/lib/entry-checkout.server");
    const currency = (season.currency ?? "MYR").toUpperCase();
    const leagueName = (season.leagues as any)?.name ?? "Flex League";
    const res = await startManualEntryCheckout(supabaseAdmin, {
      userId,
      domain: "flex_league",
      rail: data.rail,
      amountCents: entry,
      currency,
      kind: "flex_entry",
      targetId: data.season_id,
      divisionCode: data.division_code,
      discountPct: discount_pct,
      discountSourceTier: discount_source_tier,
      notesTag: `flex_entry:${data.season_id}:${data.division_code}`,
      name: `Flex Entry · ${leagueName}`,
      auditAction: "flex_entry_manual_started",
    });

    return {
      ...res,
      base_amount_cents: baseEntry,
      discount_pct,
    };
  });

// ═══════════════════════════════════════════════════════════════════════════
// 4) proposeFlexMatch
// ═══════════════════════════════════════════════════════════════════════════
async function ensureDmThread(supabaseAdmin: any, u1: string, u2: string): Promise<string | null> {
  const [a, b] = sortedPair(u1, u2);
  const { data: existing } = await supabaseAdmin
    .from("dm_threads")
    .select("id")
    .eq("user_a", a)
    .eq("user_b", b)
    .maybeSingle();
  if (existing?.id) return existing.id as string;
  const { data: row } = await supabaseAdmin
    .from("dm_threads")
    .insert({ user_a: a, user_b: b })
    .select("id")
    .single();
  return (row?.id as string) ?? null;
}

export const proposeFlexMatch = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        season_id: z.string().uuid(),
        opponent_user_id: z.string().uuid(),
        partner_user_id: z.string().uuid().optional().nullable(),
        partner_opponent_user_id: z.string().uuid().optional().nullable(),
        scheduled_at: z.string().datetime().optional().nullable(),
        deuce_format: z.enum(["itf", "three_point", "sudden_death"]).default("itf"),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as { supabase: any; userId: string };
    if (data.opponent_user_id === userId) throw new Error("cannot_play_self");

    const userIds = [userId, data.opponent_user_id];
    if (data.partner_user_id) userIds.push(data.partner_user_id);
    if (data.partner_opponent_user_id) userIds.push(data.partner_opponent_user_id);

    const { data: players, error: pErr } = await supabase
      .from("flex_players")
      .select("id, user_id, division_id")
      .eq("season_id", data.season_id)
      .in("user_id", userIds);
    if (pErr) throw new Error(pErr.message);
    if (!players || players.length < 2) throw new Error("players_not_in_season");

    const byUser = new Map<string, { id: string; division_id: string | null }>(
      players.map((p: any) => [p.user_id, { id: p.id, division_id: p.division_id }]),
    );
    const a = byUser.get(userId);
    const b = byUser.get(data.opponent_user_id);
    if (!a || !b) throw new Error("players_not_in_season");
    // Phase C (doubles): a named partner must be a real, distinct season player.
    // Before, an unknown partner id was silently dropped and the match was
    // created as singles. Doubles needs BOTH partners or neither.
    if (!!data.partner_user_id !== !!data.partner_opponent_user_id) {
      throw new Error("doubles_needs_both_partners");
    }
    if (data.partner_user_id) {
      const four = [userId, data.opponent_user_id, data.partner_user_id, data.partner_opponent_user_id];
      if (new Set(four).size !== 4) throw new Error("doubles_players_must_differ");
    }
    const pa = data.partner_user_id ? byUser.get(data.partner_user_id) : null;
    const pb = data.partner_opponent_user_id ? byUser.get(data.partner_opponent_user_id) : null;
    if ((data.partner_user_id && !pa) || (data.partner_opponent_user_id && !pb)) {
      throw new Error("players_not_in_season");
    }
    const crossDivision = a.division_id !== b.division_id;

    const { data: match, error: mErr } = await supabase
      .from("flex_matches")
      .insert({
        season_id: data.season_id,
        division_id: a.division_id,
        side_a_player_id: a.id,
        side_b_player_id: b.id,
        partner_a_id: pa?.id ?? null,
        partner_b_id: pb?.id ?? null,
        scheduled_at: data.scheduled_at ?? null,
        deuce_format: data.deuce_format,
        cross_division: crossDivision,
        status: "proposed",
      })
      .select("id")
      .single();
    if (mErr || !match) {
      if (mErr?.message?.includes("anti-grinding")) {
        throw new Error("anti_grinding_cap_reached");
      }
      throw new Error(mErr?.message ?? "match_create_failed");
    }

    // DM thread for the proposer↔opponent pair (singles canonical thread).
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const threadId = await ensureDmThread(supabaseAdmin, userId, data.opponent_user_id);

    const leagueId = await leagueIdForSeason(supabase, data.season_id);
    // Doubles: both partners hear about the match too (the opponent still
    // accepts or declines for their side).
    if (data.partner_user_id && data.partner_opponent_user_id) {
      await notifySafe({
        userIds: [data.partner_user_id, data.partner_opponent_user_id],
        category: "sessions",
        title: "You're in a doubles match",
        body: "You've been named as a partner in a flex doubles match. Open the match card for details.",
        url: flexMatchPath(leagueId, match.id as string),
        event: "flex_match_proposed",
        dedupeKey: `flex_match_proposed_partner:${match.id}`,
      });
    }
    await notifySafe({
      userIds: [data.opponent_user_id],
      category: "sessions",
      title: "New flex match proposed",
      body: "Open the match card to accept or decline.",
      url: flexMatchPath(leagueId, match.id as string),
      event: "flex_match_proposed",
      dedupeKey: `flex_match_proposed:${match.id}`,
    });

    return { matchId: match.id as string, threadId };
  });

// ═══════════════════════════════════════════════════════════════════════════
// 5) acceptFlexMatch / declineFlexMatch
// ═══════════════════════════════════════════════════════════════════════════
/**
 * The league a flex season belongs to. Notifications deep-link by league —
 * `/flexmatch/$leagueId/$matchId` and `/leagues/$leagueId` — but a flex match
 * only carries `season_id`, which is why the old links were built from a
 * season and pointed at nothing. One indexed lookup per notification.
 */
async function leagueIdForSeason(
  supabase: any,
  seasonId: string | null | undefined,
): Promise<string | null> {
  if (!seasonId) return null;
  const { data } = await supabase
    .from("league_seasons")
    .select("league_id")
    .eq("id", seasonId)
    .maybeSingle();
  return ((data as any)?.league_id as string | undefined) ?? null;
}

/**
 * Platform-admin check mirroring assertStaff (admin.functions.ts): wherever
 * `admin` is allowed, `super_admin` is allowed. Used for flex staff surfaces
 * only — organizer checks, participant checks and financial permissions are
 * intentionally NOT widened by this helper.
 */
async function isPlatformAdmin(supabase: any, userId: string): Promise<boolean> {
  const [{ data: admin }, { data: superAdmin }] = await Promise.all([
    supabase.rpc("has_role", { _user_id: userId, _role: "admin" }),
    supabase.rpc("has_role", { _user_id: userId, _role: "super_admin" }),
  ]);
  return admin === true || superAdmin === true;
}

async function loadMatchAndAssertOpponent(supabase: any, matchId: string, userId: string) {
  const { data: m, error } = await supabase
    .from("flex_matches")
    .select(
      "id, status, season_id, scheduled_at, side_a_scanned_at, side_b_scanned_at, " +
        "side_a_player_id, side_b_player_id, partner_a_id, partner_b_id, " +
        "side_a:flex_players!flex_matches_side_a_player_id_fkey(user_id), " +
        "side_b:flex_players!flex_matches_side_b_player_id_fkey(user_id), " +
        "partner_a:flex_players!flex_matches_partner_a_id_fkey(user_id), " +
        "partner_b:flex_players!flex_matches_partner_b_id_fkey(user_id)",
    )
    .eq("id", matchId)
    .maybeSingle();
  if (error || !m) throw new Error("match_not_found");
  const aUser = m.side_a?.user_id as string | undefined;
  const bUser = m.side_b?.user_id as string | undefined;
  const paUser = m.partner_a?.user_id as string | undefined;
  const pbUser = m.partner_b?.user_id as string | undefined;
  const isOpponent = userId === bUser || userId === pbUser;
  return { match: m, aUser, bUser, paUser, pbUser, isOpponent };
}

/**
 * The ONE authority that finalises a flex match result (D-236).
 *
 * Both the organizer's dispute resolution and the staff force-confirm go
 * through here, so a force-confirm is no longer a half-resolution: it moves
 * `flex_match_results` into `confirmed` (which fires the standings + Glicko-2
 * trigger and awards Honours XP), keeps the `flex_matches` lifecycle row in
 * step, and notifies every participant — exactly what the working path does.
 *
 * Idempotent: the standings trigger fires on the transition INTO
 * confirmed/auto_confirmed, so a result the trigger has already applied is a
 * no-op success rather than being tallied a second time.
 *
 * The caller must have established its own authority (organizer, or staff
 * permission) before calling — this helper assumes the actor is allowed.
 */
export async function finalizeFlexMatchResult(
  supabase: any,
  opts: {
    matchId: string;
    actorUserId: string;
    /**
     * The organizer supplies the final score. A staff force-confirm omits it
     * and accepts whatever the reporter already submitted.
     */
    winnerSide?: "a" | "b" | null;
    sets?: unknown[] | null;
    notification: { title: string; body: string; event: string; dedupeKey: string };
  },
): Promise<{ ok: true; alreadyConfirmed: boolean }> {
  const { matchId, actorUserId } = opts;
  const { match, aUser, bUser, paUser, pbUser } = await loadMatchAndAssertOpponent(
    supabase,
    matchId,
    actorUserId,
  );
  // W4: the same freeze as every other result path. A completed season's standings are already the
  // podium's source, so no result is finalised into it, not even a re-confirm.
  await assertFlexSeasonOpen(supabase, match.season_id);

  const { data: result, error: resultErr } = await supabase
    .from("flex_match_results")
    .select("id, status, winner_side, sets, match_format")
    .eq("match_id", matchId)
    .maybeSingle();
  if (resultErr) throw new Error(resultErr.message);
  if (!result) throw new Error("result_not_found");

  // Already final: never re-apply. Keep the lifecycle row final and succeed so
  // confirming an already-confirmed match is a no-op.
  if (result.status === "confirmed" || result.status === "auto_confirmed") {
    await supabase.from("flex_matches").update({ status: "confirmed" }).eq("id", matchId);
    return { ok: true, alreadyConfirmed: true };
  }
  // Refuse a status this authority does not own (the app-level half of the
  // guard the standings trigger cannot provide).
  if (result.status !== "pending_confirm" && result.status !== "disputed") {
    throw new Error(`result_not_resolvable: this result is already ${result.status}`);
  }

  const winnerSide = (opts.winnerSide ?? (result as any).winner_side) as "a" | "b" | null;
  if (winnerSide !== "a" && winnerSide !== "b") throw new Error("result_winner_missing");
  const sets = (opts.sets ?? (result as any).sets ?? []) as SetScore[];
  // FR-042: a walkover has no sets, and `validateReportedWinner` rejects an
  // empty set list ("Add at least one set") — correct for a played match, wrong
  // for one that was never played. The walkover format bypasses the set check
  // and is additionally refused any sets at all, so this cannot become a hole
  // through which an unscored match is confirmed as a played one.
  if ((result as any).match_format === FLEX_WALKOVER_FORMAT) {
    if (sets.length > 0) throw new Error("walkover_has_no_sets");
  } else {
    // The score drives standings directly, so it must be internally consistent —
    // the same rule reportFlexResult enforces.
    const setProblem = validateReportedWinner(sets, winnerSide);
    if (setProblem) throw new Error(setProblem);
  }

  // The status flip fires trg_flex_on_confirm_update → flex_apply_confirmed_result
  // (standings + Glicko-2) in the same transaction.
  const { error } = await supabase
    .from("flex_match_results")
    .update({
      status: "confirmed",
      winner_side: winnerSide,
      sets,
      confirmed_by: actorUserId,
      confirmed_at: new Date().toISOString(),
      dispute_note: null,
    })
    .eq("id", result.id);
  if (error) throw new Error(error.message);
  // The lifecycle row is a separate record; keep it final with the result.
  await supabase.from("flex_matches").update({ status: "confirmed" }).eq("id", matchId);

  const participants = [aUser, bUser, paUser, pbUser].filter(Boolean) as string[];
  const leagueId = await leagueIdForSeason(supabase, match.season_id);
  await notifySafe({
    userIds: participants,
    category: "sessions",
    title: opts.notification.title,
    body: opts.notification.body,
    url: flexLeaguePath(leagueId),
    event: opts.notification.event,
    dedupeKey: opts.notification.dedupeKey,
  });
  return { ok: true, alreadyConfirmed: false };
}

export const acceptFlexMatch = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ match_id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as { supabase: any; userId: string };
    const { match, aUser, isOpponent } = await loadMatchAndAssertOpponent(
      supabase,
      data.match_id,
      userId,
    );
    if (!isOpponent) throw new Error("not_opponent");
    if (match.status !== "proposed") throw new Error("not_proposable");
    const { error } = await supabase
      .from("flex_matches")
      .update({ status: "accepted" })
      .eq("id", data.match_id);
    if (error) throw new Error(error.message);
    const qrToken = crypto.randomUUID();
    const qrExpiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
    await supabase
      .from("flex_matches")
      .update({ qr_token: qrToken, qr_token_expires_at: qrExpiresAt })
      .eq("id", data.match_id);
    const leagueId = await leagueIdForSeason(supabase, match.season_id);
    if (aUser) {
      await notifySafe({
        userIds: [aUser],
        category: "sessions",
        title: "Match accepted",
        body: "Your opponent is in. Schedule the venue and play.",
        url: flexMatchPath(leagueId, data.match_id),
        event: "flex_match_accepted",
        dedupeKey: `flex_match_accepted:${data.match_id}`,
      });
    }
    return { ok: true };
  });

export const declineFlexMatch = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ match_id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as { supabase: any; userId: string };
    const { match, aUser, isOpponent } = await loadMatchAndAssertOpponent(
      supabase,
      data.match_id,
      userId,
    );
    if (!isOpponent) throw new Error("not_opponent");
    if (match.status !== "proposed") throw new Error("not_proposable");
    const { error } = await supabase
      .from("flex_matches")
      .update({ status: "void" })
      .eq("id", data.match_id);
    if (error) throw new Error(error.message);
    const leagueId = await leagueIdForSeason(supabase, match.season_id);
    if (aUser) {
      await notifySafe({
        userIds: [aUser],
        category: "sessions",
        title: "Match declined",
        body: "Your opponent declined. Try a different player.",
        url: flexLeaguePath(leagueId),
        event: "flex_match_declined",
        dedupeKey: `flex_match_declined:${data.match_id}`,
      });
    }
    return { ok: true };
  });

/**
 * Competition staff (server-verified role) may propose a new time for any flex match. Staff skip only
 * the participant check: the move still needs a participant to agree, and the compare-and-set and the
 * ledger rows are unchanged. Any other caller gets a refusal, and an unexpected guard failure fails closed.
 */
async function isCompetitionStaffCaller(supabase: any, userId: string): Promise<boolean> {
  const { assertStaffRole } = await import("@/lib/staff-guard.server");
  try {
    await assertStaffRole(supabase, userId, COMPETITION_ROLES);
    return true;
  } catch (error: any) {
    if (error?.message === "Forbidden") return false;
    throw new Error("Could not verify competition staff access. Nothing changed.");
  }
}

// ═══════════════════════════════════════════════════════════════════════════
// 5b) rescheduleFlexMatch — FR-042
// ═══════════════════════════════════════════════════════════════════════════
/**
 * Move a match both players agreed to move.
 *
 * "Both players agree" is enforced, not assumed: a reschedule takes TWO
 * submissions of the same new instant. The first submission (from either side)
 * records a pending proposal and tells the other side; the second — from the
 * OTHER side, carrying the SAME time — applies it. A caller can never agree to
 * their own proposal, and submitting a different time replaces the pending
 * proposal (a counter-proposal) instead of overriding the opponent.
 *
 * The write goes through the service client on purpose. `guard_flex_match_update`
 * lists `scheduled_at` among the protected fields, so a client UPDATE that
 * changes it raises `flex_match_protected_fields` — the DB contract is that a
 * match's time is immutable once created. This function is the ONE authority
 * that may move it, and it has already established participant + lifecycle +
 * window + cap before it writes; that is strictly stronger than the guard it
 * bypasses, and it is the same documented service-role bypass the cron and
 * staff-recovery paths use.
 */
export const rescheduleFlexMatch = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        match_id: z.string().uuid(),
        scheduled_at: z.string().datetime(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as { supabase: any; userId: string };
    const { match, aUser, bUser, paUser, pbUser } = await loadMatchAndAssertOpponent(
      supabase,
      data.match_id,
      userId,
    );
    const participants = [aUser, bUser, paUser, pbUser].filter(Boolean) as string[];
    const isParticipant = participants.includes(userId);
    const isStaff = !isParticipant && (await isCompetitionStaffCaller(supabase, userId));
    if (!isParticipant && !isStaff) {
      throw new Error("not_participant");
    }
    // Once a side has turned up, or a score exists, the time is history.
    if (match.status !== "proposed" && match.status !== "accepted") {
      throw new Error("match_locked");
    }
    const when = new Date(data.scheduled_at).getTime();
    if (!Number.isFinite(when)) throw new Error("invalid_scheduled_at");
    if (when <= Date.now()) throw new Error("scheduled_at_must_be_future");

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    // The cap counts applied ledger rows, and a move only counts when its row was written (see below).
    const applied = await countAppliedReschedules(supabaseAdmin, data.match_id);
    if (applied >= FLEX_MAX_RESCHEDULES) throw new Error("reschedule_cap_reached");
    const ledger = await readFlexRescheduleLedger(supabaseAdmin, data.match_id);
    const { pending } = flexRescheduleState(ledger, applied);

    const leagueId = await leagueIdForSeason(supabase, match.season_id);
    const others = participants.filter((u) => u !== userId);
    const index = applied + 1;
    const nextIso = new Date(when).toISOString();
    const previousScheduledAt = (match as any).scheduled_at ?? null;

    // The other side submitting the same instant IS the agreement.
    // Staff may propose a time, but they are never the participant who agrees
    // to it. Only a player can apply another actor's proposal.
    if (!isStaff && pending && pending.actor_id !== userId && pending.proposedAt === when) {
      // Compare-and-set: the move applies only if the row still has the status and time this
      // call read. Two agreements racing on the same proposal cannot both apply.
      let move = supabaseAdmin
        .from("flex_matches")
        .update({ scheduled_at: nextIso })
        .eq("id", data.match_id)
        .eq("status", match.status);
      move = previousScheduledAt === null
        ? move.is("scheduled_at", null)
        : move.eq("scheduled_at", previousScheduledAt);
      const { data: moved, error } = await move.select("id");
      if (error) throw new Error(error.message);
      if (!moved?.length) throw new Error("match_changed_retry");

      const recorded = await insertRescheduleAudit(supabaseAdmin, {
        matchId: data.match_id,
        actorId: userId,
        action: RESCHEDULE_APPLIED_ACTION,
        before: { scheduled_at: previousScheduledAt },
        after: {
          scheduled_at: nextIso,
          reschedule_index: index,
          agreed_by: [pending.actor_id, userId],
        },
        metadata: { reschedule_index: index, agreed_by: [pending.actor_id, userId] },
      });
      if (!recorded) {
        // No ledger row means no counted move. Put the previous time back and refuse.
        const { error: restoreError } = await supabaseAdmin
          .from("flex_matches")
          .update({ scheduled_at: previousScheduledAt })
          .eq("id", data.match_id)
          .eq("scheduled_at", nextIso);
        if (restoreError) console.warn("[flex] reschedule restore failed", restoreError.message);
        throw new Error("reschedule_not_recorded");
      }
      await notifySafe({
        userIds: others,
        category: "sessions",
        title: "Match moved",
        body: `New time: ${new Date(when).toLocaleString()}.`,
        url: flexMatchPath(leagueId, data.match_id),
        event: "flex_match_rescheduled",
        dedupeKey: `flex_match_rescheduled:${data.match_id}:${index}`,
      });
      return { ok: true, applied: true as const, scheduled_at: nextIso, reschedulesUsed: index };
    }

    // First submission (or a counter-proposal): nothing has moved yet. The proposal row IS the
    // second side's only way to agree, so a proposal that was not recorded is refused, not dropped.
    const proposed = await insertRescheduleAudit(supabaseAdmin, {
      matchId: data.match_id,
      actorId: userId,
      action: RESCHEDULE_PROPOSED_ACTION,
      before: { scheduled_at: previousScheduledAt },
      after: { proposed_scheduled_at: nextIso, reschedule_index: index },
      metadata: {
        state: "pending",
        reschedule_index: index,
        proposed_scheduled_at: nextIso,
        proposed_by: userId,
        replaces: pending ? pending.actor_id : null,
      },
    });
    if (!proposed) throw new Error("reschedule_not_recorded");
    await notifySafe({
      userIds: others,
      category: "sessions",
      title: "Reschedule proposed",
      body: "Your opponent wants to move this match. Open the match card and submit the same new time to confirm it.",
      url: flexMatchPath(leagueId, data.match_id),
      event: "flex_match_reschedule_proposed",
      dedupeKey: `flex_match_reschedule_proposed:${data.match_id}:${index}`,
    });
    return { ok: true, applied: false as const, pending: true as const, reschedulesUsed: applied };
  });

export const rotateFlexMatchQR = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ match_id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as { supabase: any; userId: string };
    const { match, isOpponent } = await loadMatchAndAssertOpponent(
      supabase,
      data.match_id,
      userId,
    );
    // Token issuance belongs to the opponent side (mirrors acceptFlexMatch).
    if (!isOpponent) throw new Error("not_opponent");
    if (match.status !== "accepted") throw new Error("match_not_accepted");
    // The token column is revoked for clients, so reach it only through the
    // participant-checked RPC (reviewed into the privilege baseline), and read
    // the non-secret expiry through the ordinary RLS client — the expiry is
    // already in the public column grant. No raw qr_token SELECT anywhere.
    // Fail closed: an RPC error must never read as "no token, safe to rotate".
    const { data: existingToken, error: tokenRpcError } = await supabase.rpc(
      "get_flex_match_qr_token" as never,
      { _match_id: data.match_id } as never,
    );
    if (tokenRpcError) throw new Error(`qr_token_lookup_failed: ${tokenRpcError.message}`);
    const { data: tokenState, error: tokenStateError } = await supabase
      .from("flex_matches")
      .select("qr_token_expires_at")
      .eq("id", data.match_id)
      .maybeSingle();
    if (tokenStateError || !tokenState) throw new Error("match_not_found");
    const expiresMs = (tokenState as any).qr_token_expires_at
      ? new Date((tokenState as any).qr_token_expires_at).getTime()
      : null;
    // Rotation is a recovery path for a missing/expired token, not a way to
    // churn a live token mid-ceremony.
    if ((existingToken as unknown as string | null) && expiresMs !== null && expiresMs >= Date.now()) {
      throw new Error("qr_token_still_valid");
    }
    const qrToken = crypto.randomUUID();
    const qrExpiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
    const { error } = await supabase
      .from("flex_matches")
      .update({ qr_token: qrToken, qr_token_expires_at: qrExpiresAt })
      .eq("id", data.match_id);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

// ═══════════════════════════════════════════════════════════════════════════
// 6) attachVenueSession
// ═══════════════════════════════════════════════════════════════════════════
export const attachVenueSession = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z.object({ match_id: z.string().uuid(), session_id: z.string().uuid() }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as { supabase: any; userId: string };
    const { match, aUser, bUser, paUser, pbUser } = await loadMatchAndAssertOpponent(
      supabase,
      data.match_id,
      userId,
    );
    const participants = [aUser, bUser, paUser, pbUser].filter(Boolean) as string[];
    const isParticipant = participants.includes(userId);
    if (!isParticipant) {
      // organizer/admin can also attach
      const { data: ok } = await supabase
        .from("leagues")
        .select("organizer_id")
        .eq(
          "id",
          (
            await supabase
              .from("league_seasons")
              .select("league_id")
              .eq("id", match.season_id)
              .single()
          ).data?.league_id,
        )
        .maybeSingle();
      if (!ok || ok.organizer_id !== userId) throw new Error("not_authorized");
    }
    if (
      ["attended", "reported", "confirmed", "disputed", "void"].includes(match.status as string)
    ) {
      throw new Error("match_locked");
    }
    const { error: e1 } = await supabase
      .from("flex_matches")
      .update({ session_id: data.session_id })
      .eq("id", data.match_id);
    if (e1) throw new Error(e1.message);
    const { error: e2 } = await supabase
      .from("sessions")
      .update({ flex_match_id: data.match_id })
      .eq("id", data.session_id);
    if (e2) throw new Error(e2.message);
    return { ok: true };
  });

// ═══════════════════════════════════════════════════════════════════════════
// 7) recordMatchAttendance
// ═══════════════════════════════════════════════════════════════════════════
export const recordMatchAttendance = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z.object({ match_id: z.string().uuid(), user_id: z.string().uuid() }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as { supabase: any; userId: string };
    const { data: matchState, error: matchStateError } = await supabase
      .from("flex_matches")
      .select("status")
      .eq("id", data.match_id)
      .maybeSingle();
    if (matchStateError || !matchState) throw new Error("match_not_found");
    if (matchState.status !== "accepted" && matchState.status !== "attended") {
      throw new Error("match_not_accepted");
    }
    // Self only (or organizer marking a real participant): RLS already enforces,
    // but the server must not let an organizer mint attendance for outsiders —
    // the flip decision below counts rows, so outsider rows would inflate it.
    if (data.user_id !== userId) {
      // Allow organizer fallback
      const { data: m } = await supabase
        .from("flex_matches")
        .select(
          "season_id, " +
            "side_a:flex_players!flex_matches_side_a_player_id_fkey(user_id), " +
            "side_b:flex_players!flex_matches_side_b_player_id_fkey(user_id), " +
            "partner_a:flex_players!flex_matches_partner_a_id_fkey(user_id), " +
            "partner_b:flex_players!flex_matches_partner_b_id_fkey(user_id)",
        )
        .eq("id", data.match_id)
        .maybeSingle();
      if (!m) throw new Error("match_not_found");
      const { data: org } = await supabase
        .from("league_seasons")
        .select("leagues!inner(organizer_id)")
        .eq("id", m.season_id)
        .maybeSingle();
      if (!org || (org as any).leagues?.organizer_id !== userId) throw new Error("not_authorized");
      const roster = [
        (m as any).side_a?.user_id,
        (m as any).side_b?.user_id,
        (m as any).partner_a?.user_id,
        (m as any).partner_b?.user_id,
      ].filter(Boolean) as string[];
      if (!roster.includes(data.user_id)) throw new Error("not_authorized");
    }
    // Idempotent insert: the table grants INSERT but no UPDATE, so a plain
    // ON CONFLICT DO UPDATE on an existing row is denied by RLS. DO NOTHING
    // keeps duplicate marks a safe no-op, and a real write error must surface
    // instead of silently leaving the match 'attended' with no record.
    const { error: attendanceWriteError } = await supabase
      .from("flex_match_attendance")
      .upsert(
        { match_id: data.match_id, user_id: data.user_id },
        { onConflict: "match_id,user_id", ignoreDuplicates: true },
      );
    if (attendanceWriteError) throw new Error(attendanceWriteError.message);

    // Attendance rows are self-attested (or organizer-attested) presence claims —
    // they must NEVER flip the match to "attended" by count alone, because
    // reportFlexResult's server-side scan gate would then strand the match:
    // scans only collect while status is "accepted", and no result (hence no
    // resolve path) can exist without a report. Only the QR scan ceremony
    // flips to "attended" (see scanFlexMatchQR). Staff recovery for legacy
    // scan-less "attended" rows is voidFlexMatch + re-propose.
    const { data: m } = await supabase
      .from("flex_matches")
      .select("status, side_a_scanned_at, side_b_scanned_at")
      .eq("id", data.match_id)
      .maybeSingle();
    if (!m) return { ok: true };
    const bothScanned = !!(m as any).side_a_scanned_at && !!(m as any).side_b_scanned_at;
    if (bothScanned && (m as any).status === "accepted") {
      await supabase.from("flex_matches").update({ status: "attended" }).eq("id", data.match_id);
    }
    return { ok: true, attended: bothScanned };
  });

// ═══════════════════════════════════════════════════════════════════════════
// 8) reportFlexResult
// ═══════════════════════════════════════════════════════════════════════════
export const reportFlexResult = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        match_id: z.string().uuid(),
        winner_side: z.enum(["a", "b"]),
        sets: z.array(SET_SCORE_SCHEMA).min(1).max(7),
        match_format: z.string().default("best_of_3_sets"),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as { supabase: any; userId: string };
    const { match, aUser, bUser, paUser, pbUser } = await loadMatchAndAssertOpponent(
      supabase,
      data.match_id,
      userId,
    );
    const participants = [aUser, bUser, paUser, pbUser].filter(Boolean) as string[];
    if (!participants.includes(userId)) throw new Error("not_participant");
    await assertFlexSeasonOpen(supabase, match.season_id);
    if (match.status !== "attended") throw new Error("attendance_required");
    // Server-side scan gate: the UI promises "No scan — no score", so the
    // server must hold it too. Self-attested attendance rows alone (or an
    // organizer mark without any player scan) must not unlock scoring.
    const { data: scanState, error: scanStateError } = await supabase
      .from("flex_matches")
      .select("side_a_scanned_at, side_b_scanned_at")
      .eq("id", data.match_id)
      .maybeSingle();
    if (scanStateError || !scanState) throw new Error("match_not_found");
    if (!(scanState as any).side_a_scanned_at || !(scanState as any).side_b_scanned_at) {
      throw new Error("scan_required");
    }

    // The declared winner must be the winner the sets produce. The client
    // already derives one from the other, so a mismatch means a hand-rolled
    // request — and the standings trigger would credit the win to the loser
    // while tallying points off the winning sets.
    const setProblem = validateReportedWinner(data.sets, data.winner_side);
    if (setProblem) throw new Error(setProblem);

    const { error: e1 } = await supabase.from("flex_match_results").insert({
      match_id: data.match_id,
      winner_side: data.winner_side,
      sets: data.sets,
      match_format: data.match_format,
      reported_by: userId,
      status: "pending_confirm",
    });
    if (e1) throw new Error(e1.message);
    await supabase.from("flex_matches").update({ status: "reported" }).eq("id", data.match_id);

    const opponents = participants.filter((u) => u !== userId);
    const leagueId = await leagueIdForSeason(supabase, match.season_id);
    await notifySafe({
      userIds: opponents,
      category: "sessions",
      title: "Score reported — please confirm",
      body: "Your opponent reported a match score. Tap to confirm or dispute.",
      url: flexMatchPath(leagueId, data.match_id),
      event: "flex_match_reported",
      dedupeKey: `flex_match_reported:${data.match_id}`,
    });
    return { ok: true };
  });

// ═══════════════════════════════════════════════════════════════════════════
// 8b) reportFlexWalkover — FR-042
// ═══════════════════════════════════════════════════════════════════════════
/**
 * Record a walkover (no-show).
 *
 * Before this existed a no-show had nowhere to go: the match stayed "accepted"
 * forever, the player who turned up got nothing for it, and the only way to
 * close the match was to invent a 0-0 score the set rules reject.
 *
 * The report is a ONE-SIDED claim, so it is bounded on both sides:
 *
 *  - Evidence. Only the side that has a scan may report. A scan is the one
 *    thing a player cannot manufacture from their sofa — it is read off the
 *    opponent's device in person — so "I was there, they were not" is at least
 *    falsifiable. The absent side has no scan by definition.
 *  - Direction. The winner of a walkover is the side that turned up, so the
 *    reporter can only report their OWN side. A walkover cannot be reported
 *    against yourself.
 *  - Window. The result lands as `pending_confirm`; the absent side may dispute
 *    it for 48 h (the same clock as an ordinary score), after which the
 *    auto-confirm runner settles it and staff can confirm it at any time.
 *
 * Zero sets, deliberately: `sets: []` is the honest record of a match that was
 * never played, and `flex_apply_confirmed_result` tallies an empty set list as
 * zero sets for both sides while still awarding the win from `winner_side`.
 */
export const reportFlexWalkover = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        match_id: z.string().uuid(),
        winner_side: z.enum(["a", "b"]),
        note: z.string().trim().min(2).max(1000).optional(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as { supabase: any; userId: string };
    const { match, aUser, bUser, paUser, pbUser } = await loadMatchAndAssertOpponent(
      supabase,
      data.match_id,
      userId,
    );
    const participants = [aUser, bUser, paUser, pbUser].filter(Boolean) as string[];
    if (!participants.includes(userId)) throw new Error("not_participant");
    await assertFlexSeasonOpen(supabase, match.season_id);
    // A walkover is reported on a match that was accepted and then not played,
    // or one where both sides scanned and one side retired on the day.
    if (match.status !== "accepted" && match.status !== "attended") {
      throw new Error("match_locked");
    }

    const mySide = flexSideOf(match, userId);
    if (!mySide) throw new Error("not_participant");
    // The present side's own scan is the evidence. The absent side has none.
    const myScan =
      mySide === "a" ? (match as any).side_a_scanned_at : (match as any).side_b_scanned_at;
    if (!myScan) throw new Error("walkover_scan_required");
    if (data.winner_side !== mySide) {
      throw new Error("walkover_winner_must_be_present_side");
    }

    const { data: inserted, error: insertError } = await supabase
      .from("flex_match_results")
      .insert({
        match_id: data.match_id,
        winner_side: data.winner_side,
        sets: [],
        match_format: FLEX_WALKOVER_FORMAT,
        reported_by: userId,
        status: "pending_confirm",
      })
      .select("id")
      .maybeSingle();
    if (insertError || !inserted) throw new Error(insertError?.message ?? "walkover_insert_failed");

    // `guard_flex_match_update` only allows attended -> reported. A walkover is
    // by definition a match that never reached 'attended' (one side never
    // scanned), so the lifecycle write goes through the service role — the same
    // documented bypass the cron and staff-recovery paths use. The authority is
    // this function's own participant + scan + season-state checks above.
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error: statusError } = await supabaseAdmin
      .from("flex_matches")
      .update({ status: "reported" })
      .eq("id", data.match_id);
    if (statusError) {
      // W4 compensation: a result row without the matching 'reported' lifecycle would sit as a
      // pending walkover nobody can see as reported. Remove the row this call just inserted.
      const { error: undoError } = await supabaseAdmin
        .from("flex_match_results")
        .delete()
        .eq("id", (inserted as { id: string }).id);
      if (undoError) console.warn("[flex] walkover compensation failed", undoError.message);
      throw new Error(
        "We could not record the walkover just now. Nothing was changed. Please try again in a moment.",
      );
    }

    try {
      const { writeAdminAudit } = await import("@/lib/admin-audit.server");
      await writeAdminAudit({
        actorUserId: userId,
        action: "league.flex_match_walkover_reported",
        targetTable: "flex_matches",
        targetId: data.match_id,
        after: {
          winner_side: data.winner_side,
          reporter_side: mySide,
          note: data.note ?? null,
          dispute_window_hours: FLEX_WALKOVER_DISPUTE_WINDOW_MS / (60 * 60 * 1000),
        },
      });
    } catch {
      /* audit is best-effort; never block the report */
    }

    const leagueId = await leagueIdForSeason(supabase, match.season_id);
    await notifySafe({
      userIds: participants.filter((u) => u !== userId),
      category: "sessions",
      title: "Walkover reported — confirm or dispute",
      body: "Your opponent reported a walkover. You have 48 hours to dispute it.",
      url: flexMatchPath(leagueId, data.match_id),
      event: "flex_match_walkover_reported",
      dedupeKey: `flex_match_walkover_reported:${data.match_id}`,
    });
    return { ok: true, winnerSide: data.winner_side, disputeWindowHours: 48 };
  });

// ═══════════════════════════════════════════════════════════════════════════
// 9) confirmFlexResult
// ═══════════════════════════════════════════════════════════════════════════
export const confirmFlexResult = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ match_id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as { supabase: any; userId: string };
    const { match, aUser, bUser, paUser, pbUser } = await loadMatchAndAssertOpponent(
      supabase,
      data.match_id,
      userId,
    );
    const participants = [aUser, bUser, paUser, pbUser].filter(Boolean) as string[];
    if (!participants.includes(userId)) throw new Error("not_participant");
    await assertFlexSeasonOpen(supabase, match.season_id);

    const { data: result } = await supabase
      .from("flex_match_results")
      .select("id, reported_by, status")
      .eq("match_id", data.match_id)
      .maybeSingle();
    if (!result) throw new Error("result_not_found");
    if (result.reported_by === userId) throw new Error("self_confirm_forbidden");
    if (result.status !== "pending_confirm") throw new Error("not_confirmable");

    // Spec 016 FR-016-04: confirm through the database authority, not a raw
    // row update. `confirm_flex_match_result` flips the result (which fires
    // the standings + Glicko-2 trigger), awards Honours XP to both sides and
    // writes the reporter's inbox row — all in one transaction. The old direct
    // UPDATE moved ratings but skipped Honours for every in-app confirm.
    const { data: rpcResult, error } = await supabase.rpc("confirm_flex_match_result", {
      p_result_id: result.id,
      p_confirm: true,
    });
    if (error) throw new Error(error.message);
    if (rpcResult && (rpcResult as { ok?: boolean }).ok === false) throw new Error("not_confirmable");
    // The same gap the auto-confirm runner had: resolveFlexDispute moved the
    // match to 'confirmed' and the ordinary confirm path never did, so a match
    // both players had agreed on stayed labelled 'reported'.
    await supabase.from("flex_matches").update({ status: "confirmed" }).eq("id", data.match_id);

    const leagueId = await leagueIdForSeason(supabase, match.season_id);
    await notifySafe({
      userIds: participants,
      category: "sessions",
      title: "Result confirmed",
      body: "Standings + ratings updated. View the new rank.",
      url: flexLeaguePath(leagueId),
      event: "flex_match_confirmed",
      dedupeKey: `flex_match_confirmed:${data.match_id}`,
    });
    return { ok: true };
  });

// ═══════════════════════════════════════════════════════════════════════════
// 10) disputeFlexResult
// ═══════════════════════════════════════════════════════════════════════════
export const disputeFlexResult = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        match_id: z.string().uuid(),
        note: z.string().trim().min(2).max(1000),
        counter_sets: z.array(SET_SCORE_SCHEMA).optional(),
        counter_winner_side: z.enum(["a", "b"]).optional(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as { supabase: any; userId: string };
    const { match, aUser, bUser, paUser, pbUser } = await loadMatchAndAssertOpponent(
      supabase,
      data.match_id,
      userId,
    );
    const participants = [aUser, bUser, paUser, pbUser].filter(Boolean) as string[];
    if (!participants.includes(userId)) throw new Error("not_participant");
    await assertFlexSeasonOpen(supabase, match.season_id);
    const { data: result } = await supabase
      .from("flex_match_results")
      .select("id, reported_by, status, match_format, reported_at")
      .eq("match_id", data.match_id)
      .maybeSingle();
    if (!result) throw new Error("result_not_found");
    if (result.reported_by === userId) throw new Error("self_dispute_forbidden");
    if (result.status !== "pending_confirm") throw new Error("not_disputable");
    // FR-042: a walkover is a one-sided claim, so the right to dispute it
    // expires. The 48 h clock is the same one the auto-confirm runner uses, so
    // a dispute can never arrive after the result has already been settled —
    // and an ordinary score keeps exactly the dispute rights it always had.
    if ((result as any).match_format === FLEX_WALKOVER_FORMAT) {
      const reportedAt = new Date((result as any).reported_at ?? 0).getTime();
      if (!Number.isFinite(reportedAt) || reportedAt <= 0) {
        throw new Error("walkover_reported_at_missing");
      }
      if (Date.now() - reportedAt > FLEX_WALKOVER_DISPUTE_WINDOW_MS) {
        throw new Error("walkover_dispute_window_closed");
      }
    }

    // A counter-score is the disputer's version of the same match, so it obeys
    // the same rule: the winner it names must be the winner its sets produce.
    // The organizer reads this pair to resolve the dispute; an internally
    // contradictory counter is worse than no counter at all.
    if (data.counter_sets) {
      if (!data.counter_winner_side) throw new Error("counter_winner_side_required");
      const counterProblem = validateReportedWinner(data.counter_sets, data.counter_winner_side);
      if (counterProblem) throw new Error(counterProblem);
    } else if (data.counter_winner_side) {
      throw new Error("counter_sets_required");
    }

    const { error } = await supabase
      .from("flex_match_results")
      .update({
        status: "disputed",
        dispute_note: data.note,
        counter_sets: data.counter_sets ?? null,
        counter_winner_side: data.counter_winner_side ?? null,
      })
      .eq("id", result.id);
    if (error) throw new Error(error.message);
    await supabase.from("flex_matches").update({ status: "disputed" }).eq("id", data.match_id);

    // Notify organizer
    const { data: org } = await supabase
      .from("league_seasons")
      .select("league_id, leagues!inner(organizer_id)")
      .eq("id", match.season_id)
      .maybeSingle();
    const orgId = (org as any)?.leagues?.organizer_id as string | undefined;
    const leagueId = (org as any)?.league_id as string | undefined;
    if (orgId) {
      await notifySafe({
        userIds: [orgId],
        category: "general",
        title: "Match dispute filed",
        body: "A player disputed a reported score. Review the dispute and resolve.",
        url: flexLeagueConsolePath(leagueId, "disputes"),
        event: "flex_match_disputed",
        dedupeKey: `flex_match_disputed:${data.match_id}`,
      });
    }
    return { ok: true };
  });

// ═══════════════════════════════════════════════════════════════════════════
// 11) organizerResolveDispute
// ═══════════════════════════════════════════════════════════════════════════
export const organizerResolveDispute = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        match_id: z.string().uuid(),
        winner_side: z.enum(["a", "b"]),
        sets: z.array(SET_SCORE_SCHEMA).min(1).max(7),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as { supabase: any; userId: string };
    const { match } = await loadMatchAndAssertOpponent(supabase, data.match_id, userId);
    const { data: org } = await supabase
      .from("league_seasons")
      .select("leagues!inner(organizer_id)")
      .eq("id", match.season_id)
      .maybeSingle();
    const orgId = (org as any)?.leagues?.organizer_id as string | undefined;
    // Organizer-owned action with a platform-admin fallback (admin|super_admin).
    if (orgId !== userId && !(await isPlatformAdmin(supabase, userId))) {
      throw new Error("not_organizer");
    }

    // One shared authority finalises the result — the same path the staff
    // force-confirm uses (D-236). It flips flex_match_results (firing the
    // standings + Glicko-2 trigger and awarding Honours XP), keeps the
    // flex_matches lifecycle row in step, and notifies the participants.
    return await finalizeFlexMatchResult(supabase, {
      matchId: data.match_id,
      actorUserId: userId,
      winnerSide: data.winner_side,
      sets: data.sets,
      notification: {
        title: "Dispute resolved by organizer",
        body: "The organizer has finalized the result.",
        event: "flex_match_confirmed",
        dedupeKey: `flex_dispute_resolved:${data.match_id}`,
      },
    });
  });

// ═══════════════════════════════════════════════════════════════════════════
// 12) autoConfirmStaleFlexResults (cron-callable)
// ═══════════════════════════════════════════════════════════════════════════
export const autoConfirmStaleFlexResults = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { userId } = context as { userId: string };
    // Platform-admin or server-cron only. We accept any authenticated caller
    // but protect with the admin|super_admin check unless the route handler
    // bypasses.
    const { supabase } = context as { supabase: any };
    if (!(await isPlatformAdmin(supabase, userId))) throw new Error("not_admin");
    return await runAutoConfirmStaleFlexResults();
  });

/** Cron-internal runner (no auth — caller is a verified cron route). */
export async function runAutoConfirmStaleFlexResults(): Promise<{ flipped: number }> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const cutoff = new Date(Date.now() - 48 * 60 * 60 * 1000).toISOString();
  const { data: stale } = await supabaseAdmin
    .from("flex_match_results")
    .select("id, match_id")
    .eq("status", "pending_confirm")
    .lt("reported_at", cutoff);
  // W4: a result in a completed season is frozen (see assertFlexSeasonOpen). The runner skips it, so it
  // cannot settle into standings that the season's podium was computed from.
  const closedSeasonMatches = await completedSeasonMatchIds(
    supabaseAdmin,
    (stale ?? []).map((r) => (r as any).match_id as string),
  );
  let flipped = 0;
  for (const r of stale ?? []) {
    if (closedSeasonMatches.has((r as any).match_id)) continue;
    const { error } = await supabaseAdmin
      .from("flex_match_results")
      .update({ status: "auto_confirmed", confirmed_at: new Date().toISOString() })
      .eq("id", (r as any).id);
    if (!error) {
      // The result trigger applies standings/ratings, but the match lifecycle
      // is a separate row. Keep both records final together so an auto-settled
      // score cannot leave the match UI stuck on "reported" forever.
      //
      // Counted on the RESULT, not on this follow-up write: the result is
      // already auto_confirmed and already counting towards the table, so
      // reporting fewer than were settled because a secondary update failed
      // would send the operator looking for results that are not stuck.
      flipped += 1;
      await supabaseAdmin
        .from("flex_matches")
        .update({ status: "confirmed" })
        .eq("id", (r as any).match_id);
    }
  }
  return { flipped };
}

// ═══════════════════════════════════════════════════════════════════════════
// 12b) listFlexDisputesAdmin + getFlexAutoConfirmStatus (T071, admin index).
// Platform-admin only. Disputes read through the service client (cross-user
// rows); the auto-confirm status reports the last observed auto-settle plus
// the current 48 h backlog — honest run evidence, not a cron heartbeat the
// app cannot observe.
// ═══════════════════════════════════════════════════════════════════════════
export const listFlexDisputesAdmin = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context as { supabase: any; userId: string };
    if (!(await isPlatformAdmin(supabase, userId))) throw new Error("not_admin");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: matches, error } = await supabaseAdmin
      .from("flex_matches")
      .select(
        "id, status, season_id, scheduled_at, side_a_player_id, side_b_player_id, " +
          "season:league_seasons!inner(name, league:leagues!inner(name))",
      )
      .eq("status", "disputed")
      .order("scheduled_at", { ascending: false, nullsFirst: false })
      .limit(100);
    if (error) throw new Error(error.message);
    const ids = ((matches ?? []) as any[]).map((m) => m.id);
    const { data: results } = ids.length
      ? await supabaseAdmin
          .from("flex_match_results")
          .select("match_id, status, reported_at, dispute_note")
          .in("match_id", ids)
      : { data: [] as any[] };
    const byMatch = new Map(((results ?? []) as any[]).map((r) => [r.match_id, r]));
    return {
      disputes: ((matches ?? []) as any[]).map((m) => ({
        match_id: m.id,
        season_name: m.season?.name ?? null,
        league_name: m.season?.league?.name ?? null,
        scheduled_at: m.scheduled_at ?? null,
        result_status: (byMatch.get(m.id) as any)?.status ?? null,
        reported_at: (byMatch.get(m.id) as any)?.reported_at ?? null,
        has_note: !!((byMatch.get(m.id) as any)?.dispute_note ?? "").trim(),
      })),
    };
  });

export const getFlexAutoConfirmStatus = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context as { supabase: any; userId: string };
    if (!(await isPlatformAdmin(supabase, userId))) throw new Error("not_admin");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const cutoff = new Date(Date.now() - 48 * 60 * 60 * 1000).toISOString();
    const [{ data: last }, { count: pending }] = await Promise.all([
      supabaseAdmin
        .from("flex_match_results")
        .select("confirmed_at")
        .eq("status", "auto_confirmed")
        .order("confirmed_at", { ascending: false })
        .limit(1)
        .maybeSingle(),
      supabaseAdmin
        .from("flex_match_results")
        .select("id", { count: "exact", head: true })
        .eq("status", "pending_confirm")
        .lt("reported_at", cutoff),
    ]);
    return {
      threshold_hours: 48,
      last_auto_confirmed_at: (last as any)?.confirmed_at ?? null,
      pending_overdue_count: pending ?? 0,
    };
  });

/**
 * Spec 015 T072 — qualifier rank value + deterministic tie-break comparator.
 * Order: league_points, then rating, then wins, then earliest join. Pure so
 * the seeding order is unit-testable without a database.
 */
export function flexQualifierRank(
  row: { league_points?: unknown; won?: unknown },
  player?: { rating?: unknown; joined_at?: unknown } | null,
) {
  return {
    points: Number((row as any)?.league_points ?? 0),
    rating: Number((player as any)?.rating ?? 1500),
    won: Number((row as any)?.won ?? 0),
    joinedAt:
      (player as any)?.joined_at != null
        ? new Date((player as any).joined_at as string).getTime()
        : Number.MAX_SAFE_INTEGER,
  };
}

export function compareFlexQualifier(
  a: ReturnType<typeof flexQualifierRank>,
  b: ReturnType<typeof flexQualifierRank>,
): number {
  return b.points - a.points || b.rating - a.rating || b.won - a.won || a.joinedAt - b.joinedAt;
}

// ═══════════════════════════════════════════════════════════════════════════
// 13) closeFlexSeason
// ═══════════════════════════════════════════════════════════════════════════
export const closeFlexSeason = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        season_id: z.string().uuid(),
        // C3-E: staff may close over disputed results with a reason. The engine checks the staff role.
        override: seasonCloseOverrideSchema.optional(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as { supabase: any; userId: string };
    const { data: season } = await supabase
      .from("league_seasons")
      .select("id, league_id, name, status, leagues!inner(organizer_id, name, sport, club_id)")
      .eq("id", data.season_id)
      .maybeSingle();
    if (!season) throw new Error("season_not_found");
    const leagueRow = (season as any).leagues;
    if (leagueRow.organizer_id !== userId) {
      if (!(await isPlatformAdmin(supabase, userId))) throw new Error("not_organizer");
    }

    return runFlexSeasonClose(supabase, data, userId);
  });

/**
 * The flex close engine: seeds the Finals from the standings, freezes the season and
 * publishes the honours. Two callers, one engine: the organizer/admin server fn
 * (closeFlexSeason, which checks the caller) and the scheduled auto-close hook
 * (season-close-scheduler, service client, userId null). This function never decides
 * who may close; callers own authorization.
 */
export async function runFlexSeasonClose(
  supabase: any,
  data: { season_id: string; override?: SeasonCloseOverride | null },
  userId: string | null,
) {
  const { data: season } = await supabase
    .from("league_seasons")
    .select("id, league_id, name, status, leagues!inner(organizer_id, name, sport, club_id)")
    .eq("id", data.season_id)
    .maybeSingle();
  if (!season) throw new Error("season_not_found");
  const leagueRow = (season as any).leagues;

  // Idempotent, and ordered so a failure is recoverable.
  //
  // closeLeagueSeason (the team-league sibling, written later) guards both of
  // these and documents why; this one did neither. A double-tap seeded a
  // SECOND Finals for the same season, and because the season was marked
  // completed before the tournament existed, a failed insert left a closed
  // season with no final and no way to re-run the close from the UI.
  const { data: existingFinal } = await supabase
    .from("tournaments")
    .select("id")
    .eq("league_season_id", data.season_id)
    .maybeSingle();
  // Phase C: a Finals row with the season still open means an earlier close created the
  // tournament and then failed to complete the season. Resume that close (complete, podium,
  // seed) on the existing Finals instead of returning early, or the season is stranded open.
  const resumeTournamentId =
    existingFinal?.id && (season as any).status !== "completed" ? (existingFinal.id as string) : null;
  if (existingFinal?.id && !resumeTournamentId) {
    return { tournamentId: existingFinal.id as string, seeded: 0, alreadyClosed: true, honoursWarning: null };
  }

  // The playoff size is the season's qualifier rule (default top 8), read before the override
  // audit so a failed read cannot leave an audit row for a close that never ran.
  const topN = await readSeasonPlayoffTopN(supabase, data.season_id);

  // C3-E: the same close rule as the team engine. The scheduler passes no override.
  // A staff override is audited before the first write, and a failed audit stops the close.
  const readiness = await computeSeasonCloseReadiness(data.season_id);
  const gate = evaluateSeasonCloseGate(readiness, data.override);
  if (!gate.ok) throw new Error(gate.message);
  if (gate.overriddenDisputes > 0 && data.override) {
    if (!userId) throw new Error("Only ILWIR staff can close a season over a disputed result.");
    await assertSeasonCloseOverrideStaff(userId);
    await writeSeasonCloseOverrideAudit({
      seasonId: data.season_id,
      actorId: userId,
      engine: "flex",
      reason: data.override.reason.trim(),
      readiness,
      overriddenDisputes: gate.overriddenDisputes,
    });
  }

  // Select top players per division (topN per division, from the season's qualifier rule). Tie-break is deterministic and
  // documented: league_points, then rating, then wins, then earliest join.
  const { data: standings } = await supabase
    .from("flex_standings")
    .select("user_id, division_id, league_points, played, won")
    .eq("season_id", data.season_id)
    .order("league_points", { ascending: false });
  const { data: playerRows } = await supabase
    .from("flex_players")
    .select("user_id, rating, joined_at")
    .eq("season_id", data.season_id);
  const playerByUser = new Map(
    ((playerRows ?? []) as any[]).map((p) => [p.user_id, p]),
  );
  const rankValue = (row: any) =>
    flexQualifierRank(row, playerByUser.get(row.user_id) as any);

  // Champion celebration — idempotent via unique (season_id, user_id, kind='champion').
  // NOTE: the celebration itself is written further down, once the season has
  // actually closed and the standings are frozen. Writing it here (as this
  // did) meant a close that failed at the tournament insert still left a
  // champion row for a season that never completed.

  const byDiv = new Map<string, any[]>();
  for (const row of standings ?? []) {
    const k = (row as any).division_id ?? "_none";
    if (!byDiv.has(k)) byDiv.set(k, []);
    byDiv.get(k)!.push(row);
  }
  const seeded: any[] = [];
  const podium: Array<{ user_id: string; division_id: string | null; rank: number; points: number }> =
    [];
  for (const [divisionId, list] of byDiv) {
    const ordered = [...list].sort((a, b) =>
      compareFlexQualifier(rankValue(a), rankValue(b)),
    );
    ordered.slice(0, topN).forEach((r) => seeded.push(r));
    ordered.slice(0, FLEX_PODIUM_DEPTH).forEach((r, i) => {
      if (!r?.user_id) return;
      podium.push({
        user_id: r.user_id as string,
        division_id: divisionId === "_none" ? null : divisionId,
        rank: i + 1,
        points: Number(r.league_points ?? 0),
      });
    });
  }

  // Zero qualifiers: no tournament, season stays open, organizer is told.
  // Creating an empty Finals (or closing the season over nothing) would
  // strand the division with no path forward.
  if (seeded.length === 0) {
    if (leagueRow.organizer_id) {
      await notifySafe({
        userIds: [leagueRow.organizer_id as string],
        category: "sessions",
        title: "Season closed with no qualifiers",
        body: `${leagueRow.name} · ${(season as any).name} has no ranked players, so no Finals was created. The season stays open.`,
        url: flexLeaguePath((season as any)?.league_id ?? null),
        event: "flex_season_no_qualifiers",
        dedupeKey: `flex_season_no_qualifiers:${data.season_id}`,
      });
    }
    return { tournamentId: null, seeded: 0, noQualifiers: true as const };
  }

  // Create tournament shell linked to season (reused when resuming a stranded close)
  const { data: tournament, error: tErr } = resumeTournamentId
    ? { data: { id: resumeTournamentId }, error: null }
    : await supabase
    .from("tournaments")
    .insert({
      name: `${leagueRow.name} — ${(season as any).name} Finals`,
      club_id: leagueRow.club_id ?? null,
      created_by: userId ?? (leagueRow.organizer_id as string),
      format: "single_elim",
      // "open", not "draft". RLS on tournaments is
      //   USING (review_status = 'approved' AND status <> 'draft')
      // so a draft Finals is invisible to every player who just qualified for
      // it -- only the organizer (organizer read own) could open the page.
      // createTournament has always used "open"; these two close paths were
      // the odd ones out, and the organizer console even tells the organizer
      // the close "publishes a draw everyone will see".
      status: "open",
      max_teams: Math.max(2, seeded.length),
      league_season_id: data.season_id,
      origin_type: "league_playoff",
      is_public: true,
    } as any)
    .select("id")
    .single();
  if (tErr || !tournament) throw new Error(tErr?.message ?? "tournament_create_failed");

  // The season closes only once the Finals exists, so a failed insert leaves
  // the season open and the close re-runnable.
  const { error: completeError } = await supabase
    .from("league_seasons")
    .update({ status: "completed" })
    .eq("id", data.season_id);
  if (completeError) {
    // W4: the podium is written only after the season is completed. If the completion did not land,
    // the podium is not written either, so nothing is published from a season that stayed open.
    console.warn("[flex] season completion failed", completeError.message);
    throw new Error("The season could not be closed just now. Nothing was published. Please try again.");
  }

  // ── Honours finalize ────────────────────────────────────────────────────
  // The season is now completed, which is also the freeze: every result
  // lifecycle path refuses a completed season, so nothing that happens from
  // here can re-tally the standings this podium was computed from.
  //
  // Written through the service client on purpose. `league_season_celebrations`
  // grants authenticated SELECT only and has no INSERT policy, so the client
  // insert this used to attempt could never have landed — the champion
  // celebration was silently failing and being swallowed by its own catch.
  //
  // W4: a podium failure is returned as `honoursWarning`, not only logged. The season is closed either
  // way, so the organizer has to be told the podium is missing.
  const PODIUM_WARNING =
    "The season is closed, but the honours podium was not saved. Check the honours before you share results.";
  let honoursWarning: string | null = null;
  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const leagueId = leagueRow.id ?? (season as any).league_id;
    const rows = podium.map((p) => ({
      season_id: data.season_id,
      league_id: leagueId,
      user_id: p.user_id,
      // Rank 1 is the champion; 2 and 3 carry their rank in the payload. The
      // celebrations CHECK allows only season_complete / champion /
      // promotion, so the podium depth lives in the payload rather than in a
      // kind the table would refuse.
      kind: p.rank === 1 ? "champion" : "season_complete",
      payload: {
        league_name: leagueRow.name,
        season_name: (season as any).name,
        division_id: p.division_id,
        rank: p.rank,
        points: p.points,
      } as any,
    }));
    if (rows.length) {
      const { error: honoursError } = await supabaseAdmin
        .from("league_season_celebrations")
        .upsert(rows as any, {
          onConflict: "season_id,user_id,kind",
          ignoreDuplicates: true,
        });
      if (honoursError) {
        console.warn("[flex] honours podium write failed", honoursError.message);
        honoursWarning = PODIUM_WARNING;
      }
    }
  } catch (e) {
    console.warn("[flex] honours podium write threw", (e as Error).message);
    honoursWarning = PODIUM_WARNING;
  }

  // One batched name lookup, not one per qualifier.
  const seededIds = seeded.map((p: any) => p.user_id).filter(Boolean);
  const nameById = new Map<string, string>();
  if (seededIds.length) {
    const { data: profs } = await supabase
      .from("profiles")
      .select("id, display_name")
      .in("id", seededIds);
    for (const pr of profs ?? []) nameById.set((pr as any).id, (pr as any).display_name ?? "");
  }

  // Seed top players as tournament_teams (singles model: 1 player = 1 team).
  // On a resumed close, players already seeded on the existing Finals are skipped.
  const alreadySeeded = new Set<string>();
  if (resumeTournamentId) {
    const { data: existingTeams } = await supabase
      .from("tournament_teams")
      .select("captain_id")
      .eq("tournament_id", resumeTournamentId);
    for (const t of existingTeams ?? []) if ((t as any).captain_id) alreadySeeded.add((t as any).captain_id);
  }
  let seed = 1;
  for (const p of seeded) {
    if (alreadySeeded.has((p as any).user_id)) {
      seed += 1;
      continue;
    }
    const name = nameById.get((p as any).user_id) || "Player";
    const { data: team } = await supabase
      .from("tournament_teams")
      .insert({
        tournament_id: tournament.id,
        captain_id: (p as any).user_id,
        name,
        seed,
      })
      .select("id")
      .single();
    if (team?.id) {
      await supabase.from("tournament_registrations").insert({
        tournament_id: tournament.id,
        team_id: team.id,
        user_id: (p as any).user_id,
        status: "confirmed",
        amount_cents: 0,
      });
    }
    seed += 1;
  }

  // Tell the players. Closing a season sent nothing to anyone: the organizer
  // was navigated to the draw and every qualifier was left to discover the
  // Finals by chance. This is the single biggest moment in a flex season.
  if (seededIds.length) {
    await notifySafe({
      userIds: seededIds,
      category: "sessions",
      title: "Season over — you made the Finals 🏆",
      body: `${leagueRow.name} · ${(season as any).name} is complete. The draw is up.`,
      url: seasonFinalsPath(tournament.id as string),
      event: "flex_season_closed",
      dedupeKey: `flex_season_closed:${data.season_id}`,
    });
  }

  return { tournamentId: tournament.id as string, seeded: seeded.length, honoursWarning };
}

// ═══════════════════════════════════════════════════════════════════════════
// getMyCompeteSnapshot — personal Compete hub cards (division + next match)
// ═══════════════════════════════════════════════════════════════════════════
export const getMyCompeteSnapshot = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context as { supabase: any; userId: string };

    const { data: playerRows } = await supabase
      .from("flex_players")
      .select(
        "id, rating, status, " +
          "division:league_divisions!flex_players_division_id_fkey(code, name), " +
          "season:league_seasons!flex_players_season_id_fkey(id, name, status, league:leagues!inner(name, sport))",
      )
      .eq("user_id", userId)
      .eq("status", "active");

    const active = (playerRows ?? []).filter((p: any) =>
      ["open", "active"].includes(p.season?.status),
    );
    const best = active[0] ?? null;

    let nextMatch: {
      id: string;
      scheduled_at: string | null;
      venue_name: string | null;
      opponent_display_name: string | null;
    } | null = null;

    let rank: number | null = null;

    if (best) {
      // Compute rank from flex_standings (by league_points desc, then sets diff)
      const { data: standings } = await supabase
        .from("flex_standings")
        .select("user_id, league_points, sets_for, sets_against")
        .eq("season_id", (best as any).season.id);
      // Sort + find my index
      if (standings && standings.length) {
        const sorted = [...standings].sort((a: any, b: any) => {
          const lp = (b.league_points ?? 0) - (a.league_points ?? 0);
          if (lp !== 0) return lp;
          return (
            (b.sets_for ?? 0) - (b.sets_against ?? 0) - ((a.sets_for ?? 0) - (a.sets_against ?? 0))
          );
        });
        const idx = sorted.findIndex((s: any) => s.user_id === userId);
        if (idx >= 0) rank = idx + 1;
      }

      const { data: matchRows } = await supabase
        .from("flex_matches")
        .select(
          "id, scheduled_at, " +
            "side_a:flex_players!flex_matches_side_a_player_id_fkey(id, user_id), " +
            "side_b:flex_players!flex_matches_side_b_player_id_fkey(id, user_id)",
        )
        .or(`side_a_player_id.eq.${(best as any).id},side_b_player_id.eq.${(best as any).id}`)
        .eq("status", "accepted")
        .gte("scheduled_at", new Date().toISOString())
        .order("scheduled_at", { ascending: true })
        .limit(1);

      const m = (matchRows ?? [])[0] as any;
      if (m) {
        const opponentUserId = m.side_a?.user_id === userId ? m.side_b?.user_id : m.side_a?.user_id;

        let opponentName: string | null = null;
        if (opponentUserId) {
          const { data: prof } = await supabase
            .from("profiles")
            .select("display_name")
            .eq("id", opponentUserId)
            .maybeSingle();
          opponentName = (prof as any)?.display_name ?? null;
        }

        nextMatch = {
          id: m.id,
          scheduled_at: m.scheduled_at,
          venue_name: null,
          opponent_display_name: opponentName,
        };
      }
    }

    // ── The Team League arm ──────────────────────────────────────────────
    // Everything above this point reads flex_players, and the hub renders
    // "You're not in a division yet — Join a Flex League season" whenever it
    // comes back empty. A player on a Team League roster met exactly that
    // message: a squad, a paid entry and a fixture on Saturday, and the hub
    // told them they had not started competing.
    //
    // Read through `list_public_league_teams`, NOT `league_teams` directly.
    // Since 20260720170000 the table's only SELECT policy is
    // `captain_user_id = auth.uid()`, so a squad player who is not the captain
    // — most of the squad — sees nothing at all through the table, and an
    // `!inner` embed of it silently drops their row. That RPC is the
    // SECURITY DEFINER projection built for exactly this, and it is why the
    // opponent's name is resolved through it too rather than through an embed.
    let myTeam: {
      teamId: string;
      teamName: string;
      leagueId: string;
      leagueName: string;
      seasonName: string;
      status: string;
    } | null = null;
    let nextFixture: {
      id: string;
      scheduled_at: string | null;
      opponent_name: string | null;
      teamId: string;
      leagueId: string;
    } | null = null;

    // league_team_players is readable (USING true); league_teams is not.
    const { data: rosterRows } = await supabase
      .from("league_team_players")
      .select("team_id")
      .eq("user_id", userId);
    const myTeamIds = Array.from(
      new Set((rosterRows ?? []).map((r: any) => r.team_id).filter(Boolean)),
    );

    if (myTeamIds.length) {
      const { data: teamRows } = await supabase.rpc("list_public_league_teams", {
        _team_ids: myTeamIds as string[],
      });
      const seasonIds = Array.from(
        new Set(((teamRows ?? []) as any[]).map((t) => t.season_id).filter(Boolean)),
      );

      // Same open/active window the flex arm uses, so both halves of the hub
      // agree about which seasons are still a commitment rather than history.
      const { data: seasonRows } = seasonIds.length
        ? await supabase
            .from("league_seasons")
            .select("id, name, status, league:leagues!inner(id, name)")
            .in("id", seasonIds as string[])
            .in("status", ["open", "active"])
        : { data: [] as any[] };

      const season = ((seasonRows ?? []) as any[])[0];
      const team = season
        ? ((teamRows ?? []) as any[]).find((t) => t.season_id === season.id)
        : null;

      if (season && team) {
        myTeam = {
          teamId: team.id,
          teamName: team.name ?? "My team",
          leagueId: season.league?.id ?? "",
          leagueName: season.league?.name ?? "",
          seasonName: season.name ?? "",
          status: team.status ?? "confirmed",
        };

        const { data: fixtureRows } = await supabase
          .from("league_fixtures")
          .select("id, scheduled_at, status, home_team_id, away_team_id")
          .eq("season_id", season.id)
          .or(`home_team_id.eq.${team.id},away_team_id.eq.${team.id}`)
          .neq("status", "played")
          .order("scheduled_at", { ascending: true, nullsFirst: false })
          .limit(1);

        const f = ((fixtureRows ?? []) as any[])[0];
        if (f) {
          const opponentTeamId = f.home_team_id === team.id ? f.away_team_id : f.home_team_id;
          let opponentName: string | null = null;
          if (opponentTeamId) {
            const { data: oppRows } = await supabase.rpc("list_public_league_teams", {
              _team_ids: [opponentTeamId] as string[],
            });
            opponentName = ((oppRows ?? []) as any[])[0]?.name ?? null;
          }
          nextFixture = {
            id: f.id,
            scheduled_at: f.scheduled_at ?? null,
            // Null here is real: an unscheduled round has no opponent drawn
            // yet. The screen writes "TBC" so it never reads as a failed load.
            opponent_name: opponentName,
            teamId: team.id,
            leagueId: myTeam.leagueId,
          };
        }
      }
    }

    // T071: withdraw is only offered before the first played match. A match
    // counts as played once it leaves proposed/void — accepted and beyond
    // means the season has started for this player.
    let hasPlayedMatch = false;
    let seasonId: string | null = null;
    if (best) {
      seasonId = (best as any).season?.id ?? null;
      const pid = (best as any).id as string | undefined;
      if (seasonId && pid) {
        const { data: played } = await supabase
          .from("flex_matches")
          .select("id")
          .eq("season_id", seasonId)
          .or(
            `side_a_player_id.eq.${pid},side_b_player_id.eq.${pid},partner_a_id.eq.${pid},partner_b_id.eq.${pid}`,
          )
          .not("status", "in", "(proposed,void)")
          .limit(1);
        hasPlayedMatch = ((played ?? []) as any[]).length > 0;
      }
    }

    return {
      myPlayer: best
        ? {
            rating: (best as any).rating ?? 1500,
            rank,
            divisionCode: (best as any).division?.code ?? "C",
            divisionName: (best as any).division?.name ?? "Division C",
            seasonName: (best as any).season?.name ?? "",
            leagueName: (best as any).season?.league?.name ?? "",
            sport: (best as any).season?.league?.sport ?? "",
            seasonId,
            hasPlayedMatch,
          }
        : null,
      nextMatch,
      myTeam,
      nextFixture,
    };
  });

/**
 * Spec 015 T070 / FR-G07 — rotating-code scan (v2 ceremony).
 *
 * Input is the 6-char code from the issuer's screen plus the scanner's geo
 * (absent/denied geo is allowed through: SQL decides accept vs review, never
 * accept without proximity). Rate limiting lives in SQL now
 * (flex_scan_attempts, 10/min) — the app-level audit-threshold check is
 * retired; the audit rows themselves are still written for the scan history.
 */
export const scanFlexMatchQR = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        match_id: z.string().uuid(),
        code: z
          .string()
          .trim()
          .toUpperCase()
          .regex(/^[A-Z0-9]{6}$/),
        lat: z.number().min(-90).max(90).nullable().optional(),
        lng: z.number().min(-180).max(180).nullable().optional(),
        accuracy: z.number().min(0).nullable().optional(),
        geo_denied: z.boolean().optional(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as { supabase: any; userId: string };

    // Best-effort capture of caller metadata for audit
    let ipAddress: string | null = null;
    let userAgent: string | null = null;
    try {
      ipAddress = getRequestIP({ xForwardedFor: true }) ?? null;
    } catch {
      /* not in request context */
    }
    try {
      userAgent = getRequestHeader("user-agent") ?? null;
    } catch {
      /* noop */
    }

    const writeAudit = async (side: "a" | "b" | "unknown", outcome: string) => {
      try {
        await supabase.from("flex_match_scan_audit").insert({
          match_id: data.match_id,
          user_id: userId,
          side: side === "unknown" ? "a" : side,
          outcome,
          ip_address: ipAddress,
          user_agent: userAgent,
        });
      } catch {
        /* audit failure must never break the flow */
      }
    };

    // Code verification, single-consume, rate limit AND the timestamp write
    // all happen inside the record_flex_scan RPC (SECURITY DEFINER, migration
    // 20261003105000). Direct client UPDATE of the scan columns is revoked at
    // the database, so presenting the live code through the RPC is the only
    // ceremony path. Concurrent scans serialise on the row lock; a screenshot
    // replayed inside its 15 s window loses the consume race.
    const { data: scan, error: scanErr } = await supabase.rpc("record_flex_scan" as never, {
      _match_id: data.match_id,
      _code: data.code,
      _geo: {
        lat: data.lat ?? null,
        lng: data.lng ?? null,
        accuracy: data.accuracy ?? null,
        denied: data.geo_denied ?? false,
      },
    } as never);
    if (scanErr) {
      const code =
        /match_not_found|match_not_ready|not_participant|issuer_cannot_self_scan|flex_scan_rate_limited/.exec(
          (scanErr as any)?.message ?? "",
        )?.[0] ?? "scan_failed";
      await writeAudit("unknown", code);
      throw new Error(code);
    }
    const s = (scan ?? {}) as any;
    // Returned (not thrown) refusals: the code was wrong or already consumed.
    if (s.decision === "reject") {
      const reason =
        Array.isArray(s.reasons) && typeof s.reasons[0] === "string"
          ? s.reasons[0]
          : "invalid_code";
      const code =
        /invalid_code|flex_scan_already_consumed/.exec(reason)?.[0] ?? "invalid_code";
      await writeAudit("unknown", code);
      throw new Error(code);
    }
    const mySide = (s.side === "b" ? "b" : "a") as "a" | "b";
    const bothScanned = !!s.both_scanned;

    if (s.already_scanned) {
      await writeAudit(mySide, "already_scanned");
      return { ok: true, alreadyScanned: true, attended: bothScanned };
    }
    if (s.decision === "review") {
      await writeAudit(mySide, "needs_review");
      return {
        ok: true,
        alreadyScanned: false,
        attended: false,
        needsReview: true as const,
        reasons: (Array.isArray(s.reasons) ? s.reasons : []) as string[],
      };
    }
    await writeAudit(mySide, "scan_recorded");

    // Record the scanner's OWN presence, on every successful scan.
    //
    // RLS on flex_match_attendance admits only `user_id = auth.uid()` (or the
    // season organizer/admin). A single statement naming BOTH sides therefore
    // fails its WITH CHECK on the opponent's row, and Postgres rolls the whole
    // upsert back — silently discarding the scanner's own row too, so a
    // QR-verified match carried no attendance rows at all. Each side writes
    // itself: the opponent's row comes from the opponent's own scan (or from
    // recordMatchAttendance when the organizer marks them present). Writing it
    // outside the bothScanned branch matters as well — that branch only runs for
    // the SECOND scanner, so the first scanner's presence would never be stored.
    //
    // `ignoreDuplicates` (ON CONFLICT DO NOTHING) rather than a plain upsert:
    // flex_match_attendance grants SELECT/INSERT/DELETE but has NO UPDATE policy
    // (20260618021645), so an ON CONFLICT DO UPDATE on an existing row is denied
    // by RLS and the whole statement fails. We only need the row to exist, and
    // the error must not be swallowed — a silent failure here is how the match
    // ends up 'attended' with no attendance record.
    const { error: attendanceError } = await supabase
      .from("flex_match_attendance")
      .upsert(
        { match_id: data.match_id, user_id: userId },
        { onConflict: "match_id,user_id", ignoreDuplicates: true },
      );
    if (attendanceError) {
      await writeAudit(mySide, `attendance_write_error:${attendanceError.message}`);
      throw new Error(attendanceError.message);
    }

    // Side owners for notifications (public, RLS-readable projection).
    const { data: sides } = await supabase
      .from("flex_matches")
      .select(
        "season_id, " +
          "side_a:flex_players!flex_matches_side_a_player_id_fkey(user_id), " +
          "side_b:flex_players!flex_matches_side_b_player_id_fkey(user_id)",
      )
      .eq("id", data.match_id)
      .maybeSingle();
    const aUser = (sides as any)?.side_a?.user_id as string | undefined;
    const bUser = (sides as any)?.side_b?.user_id as string | undefined;
    const leagueId = await leagueIdForSeason(supabase, (sides as any)?.season_id);
    if (bothScanned) {
      await notifySafe({
        userIds: [aUser, bUser].filter(Boolean) as string[],
        category: "sessions",
        title: "Both players verified ✓",
        body: "Attendance confirmed. You can now report the match score.",
        url: flexMatchPath(leagueId, data.match_id),
        event: "flex_match_attended",
        dedupeKey: `flex_match_attended:${data.match_id}`,
      });
    } else {
      const waiting = mySide === "a" ? (bUser ? [bUser] : []) : aUser ? [aUser] : [];
      if (waiting.length) {
        await notifySafe({
          userIds: waiting,
          category: "sessions",
          title: "Opponent verified — your turn",
          body: "Open the match and scan the QR code to confirm your attendance.",
          url: flexMatchPath(leagueId, data.match_id),
          event: "flex_match_qr_partial",
          dedupeKey: `flex_match_qr_partial:${data.match_id}:${userId}`,
        });
      }
    }

    return { ok: true, alreadyScanned: false, attended: bothScanned };
  });

// ═══════════════════════════════════════════════════════════════════════════
// getFlexScanCode — issuer (side B) reads the current 6-char rotating code.
// The RPC refuses side A and outsiders (not_authorized); the secret never
// leaves the database.
// ═══════════════════════════════════════════════════════════════════════════
export const getFlexScanCode = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ match_id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as { supabase: any; userId: string };
    const { data: code, error } = await supabase.rpc("get_flex_scan_code" as never, {
      _match_id: data.match_id,
    } as never);
    if (error || !code) {
      const mapped = /not_authorized|not_authenticated/.exec((error as any)?.message ?? "")?.[0];
      throw new Error(mapped ?? "scan_code_unavailable");
    }
    return code as { code: string; step_ends_at: string };
  });

// ═══════════════════════════════════════════════════════════════════════════
// reportFlexScanGeo — issuer (side B) reports its position for pair-distance
// scoring. Best effort: absent/stale issuer geo degrades scans to review.
// ═══════════════════════════════════════════════════════════════════════════
export const reportFlexScanGeo = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        match_id: z.string().uuid(),
        lat: z.number().min(-90).max(90),
        lng: z.number().min(-180).max(180),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as { supabase: any; userId: string };
    const { error } = await supabase.rpc("report_flex_scan_geo" as never, {
      _match_id: data.match_id,
      _lat: data.lat,
      _lng: data.lng,
    } as never);
    if (error) {
      const mapped = /not_authorized|not_authenticated|invalid_geo/.exec(
        (error as any)?.message ?? "",
      )?.[0];
      throw new Error(mapped ?? "scan_geo_unavailable");
    }
    return { ok: true as const };
  });

// ═══════════════════════════════════════════════════════════════════════════
// listMyFlexMatchScanAudit — participant-visible scan history for a match.
// RLS already restricts to user_id = auth.uid().
// ═══════════════════════════════════════════════════════════════════════════
export const listMyFlexMatchScanAudit = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ match_id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as { supabase: any; userId: string };
    const { data: rows, error } = await supabase
      .from("flex_match_scan_audit")
      .select("id, side, outcome, created_at")
      .eq("match_id", data.match_id)
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .limit(100);
    if (error) throw new Error(error.message);
    return { rows: rows ?? [] };
  });

// ═══════════════════════════════════════════════════════════════════════════
// getFlexMatchDisputeTimeline — admin-only timeline across BOTH sides
// including IP / user_agent. Uses supabaseAdmin to bypass per-user RLS.
// ═══════════════════════════════════════════════════════════════════════════
export const getFlexMatchDisputeTimeline = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ match_id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as { supabase: any; userId: string };
    // Platform-admin only (admin|super_admin, mirroring assertStaff).
    if (!(await isPlatformAdmin(supabase, userId))) {
      throw new Error("Forbidden: admin role required");
    }

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: match, error: mErr } = await supabaseAdmin
      .from("flex_matches")
      .select(
        "id, status, qr_token_expires_at, side_a_scanned_at, side_b_scanned_at, season_id, " +
          "side_a:flex_players!flex_matches_side_a_player_id_fkey(id, user_id), " +
          "side_b:flex_players!flex_matches_side_b_player_id_fkey(id, user_id)",
      )
      .eq("id", data.match_id)
      .maybeSingle();
    if (mErr || !match) throw new Error("match_not_found");

    const { data: events, error: eErr } = await supabaseAdmin
      .from("flex_match_scan_audit")
      .select("id, user_id, side, outcome, ip_address, user_agent, created_at")
      .eq("match_id", data.match_id)
      .order("created_at", { ascending: true });
    if (eErr) throw new Error(eErr.message);

    const userIds = Array.from(new Set((events ?? []).map((e: any) => e.user_id).filter(Boolean)));
    let profiles: Record<string, { display_name: string | null; username: string | null }> = {};
    if (userIds.length) {
      const { data: profs } = await supabaseAdmin
        .from("profiles")
        .select("id, display_name, username")
        .in("id", userIds);
      profiles = Object.fromEntries(
        (profs ?? []).map((p: any) => [
          p.id,
          { display_name: p.display_name, username: p.username },
        ]),
      );
    }

    const mAny = match as any;
    return {
      match: {
        id: mAny.id,
        status: mAny.status,
        qr_token_expires_at: mAny.qr_token_expires_at,
        side_a_scanned_at: mAny.side_a_scanned_at,
        side_b_scanned_at: mAny.side_b_scanned_at,
        season_id: mAny.season_id,
        side_a_user_id: mAny.side_a?.user_id ?? null,
        side_b_user_id: mAny.side_b?.user_id ?? null,
      },
      events: (events ?? []).map((e: any) => ({
        ...e,
        profile: profiles[e.user_id] ?? null,
      })),
    };
  });
