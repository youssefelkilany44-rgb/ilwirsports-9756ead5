import { createServerFn, createServerOnlyFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { LOCK_REASONS } from "@/lib/session-lock-copy";
import { sanitizePlayFormat } from "@/lib/play-format";
import {
  sanitizeSportSettings,
  validateSportSettings,
  getDefaultSportSettings,
} from "@/lib/sport-settings";
import { FREE_LIMITS, hasPerk } from "@/lib/membership-perks";
import { assertSessionPayment } from "@/lib/session-payment-rules";
import { coHostCan } from "@/lib/sessions/co-host-authority";
import { mapJoinRefusal } from "@/lib/sessions/join-refusal";
import { resolveActiveMembershipTier } from "@/lib/membership.functions";
import { notifyCustomerBestEffort } from "@/lib/notify-best-effort";
import { serviceNotifier } from "@/lib/service-notifier.server";
import { readSessionOccupancy } from "@/lib/session-occupancy";
import { claimSessionView } from "@/lib/session-view-dedupe";
import { SESSION_LIST_WITH_SPORT, RELATED_SESSION_LIST_SELECT } from "@/lib/sessions-list-projection";
import { singleVisibleSeriesOccurrence } from "@/lib/session-series-visibility";
import { SPLIT_HALVES_RELEASE_ENABLED, parseSplitHalvesForSport, splitHalvesHasMixedPaymentClasses, splitHalvesPriceForChoice, splitHalvesSegmentsExceedWindow, sessionWindowMinutes } from "@/lib/sessions/split-halves";
export { sanitizePlayFormat, PLAY_FORMATS_BY_SPORT } from "@/lib/play-format";

type CallerSupabaseResult =
  | { supabase: any; userId: string }
  | { error: "UNAUTHORIZED" | "CONFIGURATION_ERROR"; message: string };

async function getCallerSupabase(
  fn: string,
  input?: Record<string, unknown>,
): Promise<CallerSupabaseResult> {
  try {
    const { createClient } = await import("@supabase/supabase-js");
    const { getRequest } = await import("@tanstack/react-start/server");
    const auth = getRequest()?.headers.get("authorization") ?? "";
    const SUPABASE_URL = process.env.SUPABASE_URL;
    const SUPABASE_PUBLISHABLE_KEY = process.env.SUPABASE_PUBLISHABLE_KEY;

    if (!SUPABASE_URL || !SUPABASE_PUBLISHABLE_KEY) {
      console.error(JSON.stringify({ fn, level: "error", msg: "missing backend config", input }));
      return { error: "CONFIGURATION_ERROR", message: "Backend configuration is unavailable" };
    }
    if (!auth) {
      console.warn(JSON.stringify({ fn, level: "warn", msg: "missing auth header", input }));
      return { error: "UNAUTHORIZED", message: "Sign in required" };
    }

    const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
      global: { headers: { Authorization: auth } },
      auth: { storage: undefined, persistSession: false, autoRefreshToken: false },
    });
    const { data, error } = await supabase.auth.getUser();
    if (error || !data.user?.id) {
      console.warn(
        JSON.stringify({ fn, level: "warn", msg: "invalid auth", input, error: error?.message }),
      );
      return { error: "UNAUTHORIZED", message: "Sign in required" };
    }
    return { supabase, userId: data.user.id };
  } catch (err: any) {
    console.error(
      JSON.stringify({
        fn,
        level: "error",
        msg: "auth setup failed",
        input,
        error: err?.message ?? String(err),
      }),
    );
    return { error: "UNAUTHORIZED", message: "Sign in required" };
  }
}

const SessionInput = z.object({
  title: z.string().min(3).max(120),
  description: z.string().max(2000).optional().nullable(),
  sport_id: z.string().uuid().optional().nullable(),
  club_id: z.string().uuid().optional().nullable(),
  start_at: z.string(),
  end_at: z.string().optional().nullable(),
  venue_name: z.string().max(200).optional().nullable(),
  venue_address: z.string().max(500).optional().nullable(),
  venue_type: z.enum(["indoor", "outdoor"]).optional().default("outdoor"),
  lat: z.number().min(-90).max(90).optional().nullable(),
  lng: z.number().min(-180).max(180).optional().nullable(),
  capacity: z.number().int().min(2).max(200),
  fee_cents: z.number().int().min(0).max(100000).default(0),
  // Reserved optional field. A102 is fail-closed until atomic join and
  // receipt authority are deployed; never silently discard a paid tier intent.
  split_halves: z.unknown().optional(),
  currency: z.string().default("MYR"),
  visibility: z.enum(["public", "private", "club", "unlisted"]).default("public"),
  access: z.enum(["open", "private"]).default("open"),
  min_skill: z.enum(["beginner", "intermediate", "advanced", "pro"]).optional().nullable(),
  recurrence_rule: z.string().optional().nullable(),
  game_template: z.enum(["casual", "king_stay", "league", "mini_playoff"]).optional().nullable(),
  min_games_per_team: z.number().int().min(1).max(50).optional().nullable(),
  include_host: z.boolean().optional().default(true),
  gender: z.enum(["any", "male", "female"]).optional().nullable(),
  play_format: z.string().max(20).optional().nullable(),
  photographer: z.boolean().optional().default(false),
  payment_qr_url: z.string().url().max(2048).optional().nullable(),
  // Set true client-side only after a QR was actually decoded from the upload.
  payment_qr_verified: z.boolean().optional().default(false),
  // Per-sport dynamic settings — value is { [groupId]: string | string[] | boolean }.
  // We accept loose JSON here, then sanitize + validate against the SPORT_SETTINGS
  // registry inside the handler so callers can't sneak in arbitrary keys.
  sport_settings: z
    .record(
      z
        .string()
        .min(1)
        .max(48)
        .regex(/^[a-z0-9_]+$/i),
      z.union([z.string().max(48), z.boolean(), z.array(z.string().max(48)).max(16)]),
    )
    .optional()
    .nullable(),
  // ── Club-vs-Club challenge fixture (both sides or neither) ──────────────
  home_club_id: z.string().uuid().optional().nullable(),
  away_club_id: z.string().uuid().optional().nullable(),
});

export const createSession = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: z.infer<typeof SessionInput>) => SessionInput.parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as any;
    return createSessionCore(supabase, userId, data);
  });

/**
 * Production create-response recovery. This is a READ ONLY owner-scoped lookup:
 * it never resubmits a create RPC or guesses success from a timeout.
 *
 * A late/lost server-function response may follow an atomic commit. Checking
 * only a just-attempted EXACT title/start pair + owning host avoids linking
 * somebody else's event or an older session with the same title.
 */
const SessionCreateRecoveryInput = z.object({
  title: z.string().trim().min(1).max(160),
  start_at: z.string().datetime({ offset: true }),
  attempted_at: z.string().datetime({ offset: true }),
}).strict();

export const checkSessionCreateCommit = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => SessionCreateRecoveryInput.parse(input))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as { supabase: any; userId: string };
    const attempt = new Date(data.attempted_at).getTime();
    if (!Number.isFinite(attempt) || attempt > Date.now() + 60_000 ||
        Date.now() - attempt > 15 * 60_000) {
      return { status: "unconfirmed" as const, id: null };
    }
    const earliest = new Date(attempt - 60_000).toISOString();
    const { data: rows, error } = await supabase
      .from("sessions")
      .select("id")
      .eq("host_id", userId)
      .eq("title", data.title)
      .eq("start_at", data.start_at)
      .gte("created_at", earliest)
      .limit(2);
    if (error) throw new Error("Create status lookup unavailable");
    const matches = (rows ?? []).filter((r: { id?: string }) =>
      typeof r?.id === "string" &&
      /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(r.id),
    );
    // Exactly one is the only safe positive. Zero could be an in-flight write;
    // two are ambiguous and must never trigger an automatic navigation.
    return matches.length === 1 && (rows ?? []).length === 1
      ? { status: "found" as const, id: matches[0].id as string }
      : { status: "unconfirmed" as const, id: null };
  });

/**
 * A paid Split-Halves QR is a prerequisite to creating a session, not a
 * problem to discover *after* showing the completion scene. Owner-scoped,
 * read-only preflight; no booking, payment, attestation or session write.
 * The canonical create endpoint repeats the check (never trusts a browser).
 */
const SplitCreateQrCheckInput = z.object({
  payment_qr_url: z.string().url().max(2048),
}).strict();
export const preflightSplitCreateQr = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => SplitCreateQrCheckInput.parse(input))
  .handler(async ({ data, context }) => {
    const { assertOwnedStaticDuitNowQr } = await import("@/lib/sessions/split-halves-qr.server");
    try {
      await assertOwnedStaticDuitNowQr(data.payment_qr_url, (context as {userId: string}).userId);
      return { ok: true as const, code: null };
    } catch (error) {
      const reason = error instanceof Error ? error.message : "";
      const code = reason.split(":")[0];
      if ([
        "SPLIT_HALVES_QR_UNTRUSTED",
        "SPLIT_HALVES_QR_UNREADABLE",
        "SPLIT_HALVES_QR_NOT_REUSABLE",
        "SPLIT_HALVES_QR_STORAGE_UNAVAILABLE",
        "SPLIT_HALVES_QR_SERVER_UNAVAILABLE",
        "SPLIT_HALVES_QR_IMAGE_TOO_LARGE",
      ].includes(code)) {
        return { ok: false as const, code };
      }
      // Unknown provider error: don't claim the QR is bad or create anything.
      throw new Error("SPLIT_HALVES_QR_PREFLIGHT_UNAVAILABLE");
    }
  });

/** The validated input the app wizard and the MCP connector both submit. */
export const SessionCreateInput = SessionInput;
export type SessionCreateData = z.infer<typeof SessionInput>;

/**
 * Spec 017 FR-017-20: ONE create path for the app wizard and the MCP
 * connector. `supabase` is the caller's user-scoped client (RLS + auth.uid()
 * apply), so every rule — payment QR required for a fee, host cap, club
 * posting rights, sport settings, hooks — runs identically for both.
 */
export const createSessionCore = createServerOnlyFn(async (supabase: any, userId: string, data: SessionCreateData) => {
  // The opt-in create mode must not produce a legacy flat-fee session by
  // silently dropping tiers. Reject before ANY mutation while release is OFF.
  if (!SPLIT_HALVES_RELEASE_ENABLED && data.split_halves != null && data.split_halves !== false) {
    throw new Error("SPLIT_HALVES_NOT_RELEASED: package joining and payment validation are not available yet.");
  }
  {
    // Sanitize play_format against the sport so callers can't sneak in
    // a "11v11" futsal or arbitrary string. Invalid values fall back to null.
    let sportName: string | null = null;
    if (data.sport_id) {
      const { data: sportRow } = await supabase
        .from("sports")
        .select("name")
        .eq("id", data.sport_id)
        .maybeSingle();
      sportName = sportRow?.name ?? null;
    }
    const splitConfig = parseSplitHalvesForSport(sportName, data.split_halves);
    if (splitConfig) {
      // F62: the package ladder must fit the session it is sold for. Same helper the edit path
      // uses, so the wizard, the MCP connector and the edit panel cannot disagree.
      const splitWindowConflict = splitHalvesSegmentsExceedWindow(
        splitConfig,
        sessionWindowMinutes(data.start_at, data.end_at ?? null),
      );
      if (splitWindowConflict) {
        throw new Error(`SPLIT_HALVES_SEGMENTS_EXCEED_WINDOW: ${splitWindowConflict}`);
      }
      if (splitHalvesHasMixedPaymentClasses(splitConfig)) {
        throw new Error("SPLIT_HALVES_MIXED_PAYMENT_UNSUPPORTED: each package must be paid, or all must be free.");
      }
      // The admin visibility switch is not the release flag. Both must allow
      // new Split-Halves sessions. A missing row or unreadable flag fails closed.
      const { supabaseAdmin: flagsClient } = await import("@/integrations/supabase/client.server");
      const { data: hostingFlag, error: hostingError } = await flagsClient
        .from("feature_flags").select("enabled")
        .eq("key", "split_halves_hosting").maybeSingle();
      if (hostingError || hostingFlag?.enabled !== true) {
        throw new Error("SPLIT_HALVES_HOSTING_DISABLED: ILWIR has temporarily hidden the mode.");
      }
      // The existing payment lifecycle distinguishes paid/free by session fee.
      // Until mixed packages are supported, SQL requires each offered tier to
      // belong to the same paid/free class. Both layers require the full fee.
      const fullCents = splitHalvesPriceForChoice(splitConfig, splitConfig.halves_count);
      if (data.fee_cents !== fullCents || data.currency !== "MYR") {
        throw new Error("SPLIT_HALVES_PRICE_MISMATCH: full-match price must match the stored session fee in MYR.");
      }
      if (data.recurrence_rule) {
        throw new Error("SPLIT_HALVES_SERIES_PENDING: weekly/recurring packages require verified series inheritance.");
      }
      if (fullCents > 0) {
        // The browser's verified flag is never authoritative. Download only
        // the host's own private QR object and decode it on the server to
        // reject fixed-price dynamic QR before creating any paid booking.
        const { assertOwnedStaticDuitNowQr } = await import("@/lib/sessions/split-halves-qr.server");
        await assertOwnedStaticDuitNowQr(data.payment_qr_url, userId);
      }
    }
    // Server-side validation: reject invalid cross-field combinations so we
    // never persist a known-bad state (e.g. Cricket T10 + leather ball).
    const settingsErrors = validateSportSettings(sportName, data.sport_settings);
    if (Object.keys(settingsErrors).length) {
      throw new Error("Invalid sport settings: " + Object.values(settingsErrors).join("; "));
    }
    // Backfill defaults when the caller didn't send anything — guarantees the
    // panel & downstream cards always have a meaningful starting point.
    const incomingSettings = data.sport_settings ?? null;
    const hasAnySetting =
      incomingSettings &&
      typeof incomingSettings === "object" &&
      Object.keys(incomingSettings).length > 0;
    const mergedSettings = hasAnySetting
      ? sanitizeSportSettings(sportName, incomingSettings)
      : getDefaultSportSettings(sportName);
    const cleaned = {
      ...data,
      play_format: sanitizePlayFormat(sportName, data.play_format),
      sport_settings: mergedSettings,
    };
    // A fee with no DuitNow QR is a session that asks players for money and
    // then shows them nothing to pay to. The wizard blocks it too, but the
    // wizard is not a boundary: this is the only place a bypassed client,
    // a stale tab or a script has to get past.
    assertSessionPayment(cleaned);
    // MEM-5 — Server-side host limit re-check. Fail-CLOSED: blocks the write even
    // if the client-side gate is bypassed. Members with host.unlimited skip the check.
    let tierResult: Awaited<ReturnType<typeof resolveActiveMembershipTier>>;
    try {
      tierResult = await resolveActiveMembershipTier(supabase, userId);
    } catch {
      throw new Error("MEMBERSHIP_RESOLUTION_FAILED: membership could not be verified");
    }
    if (!tierResult?.ok) {
      throw new Error(
        `MEMBERSHIP_RESOLUTION_FAILED: session creation refused until membership is verified (${tierResult?.reason ?? "unavailable"})`,
      );
    }
    if (!hasPerk(tierResult.tier, "host.unlimited")) {
      let activeSessions: { count: number | null; error: { message?: string } | null } | null;
      try {
        activeSessions = await supabase
          .from("sessions")
          .select("id", { count: "exact", head: true })
          .eq("host_id", userId)
          .neq("status", "cancelled")
          .gte("start_at", new Date().toISOString());
      } catch {
        throw new Error("MEMBERSHIP_RESOLUTION_FAILED: active session count could not be verified");
      }
      if (
        !activeSessions ||
        activeSessions.error ||
        typeof activeSessions.count !== "number" ||
        !Number.isFinite(activeSessions.count)
      ) {
        throw new Error("MEMBERSHIP_RESOLUTION_FAILED: active session count could not be verified");
      }
      if (activeSessions.count >= FREE_LIMITS.hostActiveMax) {
        throw new Error(
          `MEMBERSHIP_REQUIRED:host.unlimited:Free hosts can have ${FREE_LIMITS.hostActiveMax} active sessions. Upgrade to ILWIR+ for unlimited hosting.`,
        );
      }
    }
    // ── Club-vs-Club fixture validation (before any write) ─────────────────
    // Both sides or neither; never self-challenge. The creator must be
    // owner/admin of at least ONE of the two clubs.
    const homeClubId = cleaned.home_club_id ?? null;
    const awayClubId = cleaned.away_club_id ?? null;
    let isChallenge = false;
    if (homeClubId || awayClubId) {
      if (!homeClubId || !awayClubId) {
        throw new Error("A club challenge needs BOTH home_club_id and away_club_id.");
      }
      if (homeClubId === awayClubId) {
        throw new Error("A club cannot challenge itself.");
      }
      const { data: myMemberships, error: mmErr } = await supabase
        .from("club_members")
        .select("club_id, role")
        .eq("user_id", userId)
        .in("role", ["owner", "admin"]);
      if (mmErr) throw new Error(mmErr.message);
      const managed = new Set(((myMemberships ?? []) as any[]).map((m) => m.club_id));
      if (!managed.has(homeClubId) && !managed.has(awayClubId)) {
        throw new Error("Only an owner or admin of one of the two clubs can create the challenge.");
      }
      // Verify both clubs exist and capture names for the title fallback.
      const { data: clubsRows, error: clubsErr } = await supabase
        .from("clubs")
        .select("id, name")
        .in("id", [homeClubId, awayClubId]);
      if (clubsErr) throw new Error(clubsErr.message);
      if (((clubsRows ?? []) as any[]).length !== 2) {
        throw new Error("Unknown club in challenge fixture.");
      }
      isChallenge = true;
    }

    // Required integrity write: session row + host participant row commit in
    // one database transaction. If host seating fails, the session insert is
    // rolled back by the RPC and no hostless session is returned as success.
    //
    // Club scoping is a privilege: creating under a club_id notifies every
    // club member, so the creator must own/admin that club. Without this,
    // any user could spam any club's members by attaching its id.
    if (cleaned.club_id) {
      const { assertHostCanPostToClub } = await import("@/lib/session-manage.functions");
      await assertHostCanPostToClub(supabase, userId, cleaned.club_id);
    }

    // Spec 015 T061 / FR-F02 — session feature hooks, before the row is written.
    // A registered feature may veto the create; the veto is surfaced through the
    // SAME thrown-Error path this handler already uses for every refusal (the
    // feature's own code + message, never a raw error). With no hooked feature
    // registered this is a no-op, so behaviour is unchanged.
    {
      const { registerSessionFeatures } = await import("@/lib/sessions/features");
      const { runSessionHooks } = await import("@/lib/sessions/hook-runner.server");
      registerSessionFeatures();
      const hook = await runSessionHooks("beforeCreate", {
        sessionId: "",
        settings: mergedSettings,
        actor: { userId, role: "player" },
        phase: "beforeCreate",
      });
      if (!hook.ok) throw new Error(`${hook.code}: ${hook.message}`);
    }

    const createArgs = {
        _title: cleaned.title,
        _description: cleaned.description ?? null,
        _sport_id: cleaned.sport_id ?? null,
        _club_id: cleaned.club_id ?? null,
        _start_at: cleaned.start_at,
        _end_at: cleaned.end_at ?? null,
        _venue_name: cleaned.venue_name ?? null,
        _venue_address: cleaned.venue_address ?? null,
        _venue_type: cleaned.venue_type ?? "outdoor",
        _lat: cleaned.lat ?? null,
        _lng: cleaned.lng ?? null,
        _capacity: cleaned.capacity,
        _fee_cents: cleaned.fee_cents,
        _currency: cleaned.currency,
        _visibility: isChallenge ? "public" : cleaned.visibility,
        _access: cleaned.access,
        _min_skill: cleaned.min_skill ?? null,
        _recurrence_rule: cleaned.recurrence_rule ?? null,
        _game_template: cleaned.game_template ?? null,
        _min_games_per_team: cleaned.min_games_per_team ?? null,
        _include_host: cleaned.include_host,
        _gender: cleaned.gender ?? null,
        _play_format: cleaned.play_format ?? null,
        _photographer: cleaned.photographer,
        _payment_qr_url: cleaned.payment_qr_url ?? null,
        _payment_qr_verified: cleaned.payment_qr_verified,
        _sport_settings: cleaned.sport_settings,
      };
    // Split-only creates wrap the EXISTING secure create RPC inside the same
    // PostgreSQL transaction. No extra QR: every tier reuses payment_qr_url.
    // Legacy creates retain the original RPC and arguments unchanged.
    // Server issues this short-lived certificate only after QR byte checks.
    // The DB consumes it atomically with creation; direct unguarded RPCs
    // remain revoked from authenticated clients.
    const splitData = splitConfig
      ? Object.fromEntries(Object.entries(createArgs).map(([key, value]) => [key.slice(1), value]))
      : null;
    const splitTiersCents = splitConfig
      ? Object.fromEntries(splitConfig.tiers.map((tier) => [String(tier.halves), tier.price_cents]))
      : null;
    const splitAttestationId = splitConfig
      ? await (await import("@/lib/sessions/split-halves-attestation.server"))
          .issueSplitHalvesAttestation({
            actorUserId: userId,
            action: "create",
            sessionId: null,
            paymentQrUrl: cleaned.payment_qr_url ?? null,
            fullAmountCents: splitHalvesPriceForChoice(splitConfig, splitConfig.halves_count),
            requestArgs: {
              p_data: splitData,
              p_halves_count: splitConfig.halves_count,
              p_segment_minutes_note: splitConfig.segment_minutes_note,
              p_tiers_cents: splitTiersCents,
            },
          })
      : null;
    const splitArgs = splitConfig ? {
      p_data: splitData,
      p_attestation_id: splitAttestationId,
      p_halves_count: splitConfig.halves_count,
      p_segment_minutes_note: splitConfig.segment_minutes_note,
      p_tiers_cents: splitTiersCents,
    } : null;
    const { data: row, error } = (await supabase.rpc(
      (splitArgs ? "create_session_with_split_halves_attested" : "create_session_with_host_participant") as never,
      (splitArgs ?? createArgs) as never,
    )) as { data: any; error: any };
    if (error) throw new Error(error.message);
    if (!row?.id) throw new Error("Session creation failed before host seating completed");

    // Best-effort linking after the atomic create; ambiguous venues are never guessed.
    if ((data as SessionCreateData & { venue_id?: string | null }).venue_id == null &&
        typeof data.lat === "number" && typeof data.lng === "number") {
      try {
        const delta = 0.001;
        const { data: venues, error: venueError } = await supabase
          .from("venues")
          .select("id")
          .eq("is_active", true)
          .gte("lat", data.lat - delta)
          .lte("lat", data.lat + delta)
          .gte("lng", data.lng - delta)
          .lte("lng", data.lng + delta)
          .limit(2);
        if (venueError) throw new Error(venueError.message);
        if (venues?.length === 1 && venues[0]?.id) {
          const { error: linkError } = await supabase
            .from("sessions")
            .update({ venue_id: venues[0].id })
            .eq("id", row.id);
          if (linkError) throw new Error(linkError.message);
        }
      } catch (venueLinkError) {
        console.warn("[createSession] venue linking skipped", (venueLinkError as Error).message);
      }
    }

    // Spec 018 FR-018-08 (D-139/D-217): guarantee a public slug at creation
    // time using the same helper as the lazy backfill, so a created session
    // (and the MCP share link) never falls back to the raw UUID. The insert
    // trigger normally supplies one; this covers any path that bypasses it.
    if (!row.slug) {
      try {
        const { ensureSessionSlug } = await import("@/lib/slug");
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const nextSlug = await ensureSessionSlug(supabaseAdmin as any, {
          id: row.id,
          title: row.title ?? cleaned.title,
          slug: row.slug,
        });
        if (nextSlug) row.slug = nextSlug;
      } catch (slugErr) {
        console.warn("[createSession] slug assignment skipped", (slugErr as Error).message);
      }
    }

    // Spec 015 T061 / FR-F02 — afterCreate hooks, now that the row exists.
    // Best-effort: the runner never throws and its result is discarded, so a
    // failing or hanging hook can never fail a session that already committed.
    {
      const { registerSessionFeatures } = await import("@/lib/sessions/features");
      const { runSessionHooks } = await import("@/lib/sessions/hook-runner.server");
      registerSessionFeatures();
      await runSessionHooks("afterCreate", {
        sessionId: row.id,
        settings: mergedSettings,
        actor: { userId, role: "player" },
        phase: "afterCreate",
      });
    }

    // Stamp the fixture columns after the RPC (the RPC's fixed signature
    // doesn't carry club sides). The DB CHECK enforces both-or-neither, so a
    // partial write can never persist. The host's own side row is written by
    // the trg_assign_club_side trigger from the RPC's participant insert.
    if (isChallenge && homeClubId && awayClubId) {
      const { error: fxErr } = await supabase
        .from("sessions")
        .update({ home_club_id: homeClubId, away_club_id: awayClubId } as never)
        .eq("id", row.id);
      if (fxErr) {
        // Fail-closed: a half-stamped fixture must not masquerade as a
        // challenge. Cancel the just-created session rather than leave an
        // ambiguous fixture live.
        await supabase
          .from("sessions")
          .update({ status: "cancelled" } as never)
          .eq("id", row.id);
        throw new Error("Challenge fixture stamping failed: " + fxErr.message);
      }
    }

    // Seed the session group chat with a system welcome (non-critical).
    const { error: welcomeErr } = await supabase.from("session_chat_messages").insert({
      session_id: row.id,
      user_id: userId,
      kind: "system",
      body: `Welcome to ${row.title ?? "the session"} — say salaam to your team 👋`,
    });
    if (welcomeErr) {
      console.warn("[createSession] non-critical welcome message failed", {
        code: (welcomeErr as any).code,
        message: welcomeErr.message,
      });
    }
    // A system welcome is not an acknowledgement of incoming chat messages.

    // Spec 023 FR-020: publish the deterministic session-story template as a
    // best-effort side effect. The linked article is never allowed to fail a
    // session that has already committed; the cron hook adds AI prose later.
    try {
      const [{ supabaseAdmin }, { createSessionArticleBestEffort }] = await Promise.all([
        import("@/integrations/supabase/client.server"),
        import("@/lib/session-article/automation.server"),
      ]);
      await createSessionArticleBestEffort(supabaseAdmin as any, row);
    } catch (articleErr) {
      console.warn("[createSession] non-critical session article setup failed", {
        code: (articleErr as any)?.code ?? "unknown",
      });
    }

    // Instant city auto-broadcast (ILWIR+ perk). Fire-and-forget: tier-gated,
    // KL quiet-hours guarded, verified same-city players only, host-excluded,
    // hard-capped, and it NEVER throws — a broadcast failure must not fail the
    // session that was already committed. Only reaches users after Publish.
    try {
      const [tierResult, { data: hostProfile }] = await Promise.all([
        resolveActiveMembershipTier(supabase, userId),
        supabase.from("profiles").select("city").eq("id", userId).maybeSingle(),
      ]);
      if (!tierResult.ok) {
        throw new Error(`Membership resolution failed: ${tierResult.reason}`);
      }
      const hostTier = tierResult.tier;
      const { broadcastNewSession } = await import("@/lib/session-broadcast.server");
      await broadcastNewSession({
        sessionId: row.id,
        hostId: userId,
        tier: hostTier,
        city: (hostProfile as any)?.city ?? null,
        sportId: cleaned.sport_id ?? null,
        sportName,
        title: row.title ?? cleaned.title,
      });
    } catch (e) {
      console.warn("[createSession] session broadcast skipped", (e as Error).message);
    }

    // Invalidate the public-discovery edge cache: a new session must appear
    // on /sessions immediately, not up to 60s later.
    try {
      const { invalidateEdgeCache } = await import("@/lib/edge-cache");
      invalidateEdgeCache(["sessions:public"]);
    } catch {
      /* cache invalidation is best-effort */
    }

    // T012: Notify club members when their club creates a session.
    // Dispatches through notifyUsers so in-app notifications appear at the
    // bell and notifications inbox for every club member (excluding the host).
    if (cleaned.club_id) {
      try {
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const [{ data: members }, { data: club }] = await Promise.all([
          supabaseAdmin.from("club_members").select("user_id").eq("club_id", cleaned.club_id),
          supabaseAdmin.from("clubs").select("name").eq("id", cleaned.club_id).maybeSingle(),
        ]);
        const recipients = Array.from(
          new Set(
            ((members ?? []) as Array<{ user_id: string }>)
              .map((m) => m.user_id)
              .filter((id): id is string => !!id && id !== userId),
          ),
        );
        if (recipients.length) {
          const { notifyUsers } = await import("@/lib/notify.server");
          const clubName = (club as any)?.name ?? "Your club";
          await notifyUsers({
            userIds: recipients,
            category: "clubs",
            title: `New session from ${clubName} ⚡`,
            body: `${row.title ?? cleaned.title} has been scheduled. Tap to view and join.`,
            url: `/sessions/${row.id}`,
            source: "sessions.createSession",
            event: "club_session_created",
            dedupeKey: `club_session:${cleaned.club_id}:${row.id}`,
          });
        }
      } catch (e) {
        console.warn("[createSession] club member notification skipped", (e as Error).message);
      }
    }

    // FR-014 / T231: a recurrence rule creates the rest of the series. The
    // parent is already committed, so the series result is reported on the row
    // rather than thrown. A lost response can follow a successful child commit;
    // only a returned PostgreSQL error proves the series transaction rolled back.
    // The RPC is idempotent on (parent_session_id, start_at).
    row.series_created = 0;
    row.series_status = cleaned.recurrence_rule ? "unknown" : "not_requested";
    if (cleaned.recurrence_rule && !hasPerk(tierResult.tier, "host.unlimited")) {
      // Free: never allocate seven future hosted sessions or bypass the
      // two-upcoming cap. The restricted Postgres rollover creates exactly
      // one successor after the current occurrence ends.
      row.series_status = "deferred";
    } else if (cleaned.recurrence_rule) {
      let seriesRpcStarted = false;
      try {
        const { additionalOccurrenceStarts } = await import("@/lib/session-recurrence");
        const starts = additionalOccurrenceStarts(
          cleaned.recurrence_rule,
          (row.start_at as string | null) ?? cleaned.start_at,
        );
        if (starts.length) {
          seriesRpcStarted = true;
          const { data: created, error: seriesErr, status: seriesStatus } = await supabase.rpc(
            "create_session_series" as never,
            { p_parent_id: row.id, p_starts: starts } as never,
          );
          if (seriesErr) {
            // PostgREST preserves PostgreSQL SQLSTATEs for transaction errors.
            // A network failure has status 0 and no SQLSTATE, so it remains
            // explicitly unconfirmed instead of being described as a rollback.
            const definitePrewriteCodes = new Set(["28000", "22023", "P0002", "42501"]);
            const hasDatabaseRollback =
              typeof seriesStatus === "number" &&
              seriesStatus >= 400 &&
              seriesStatus < 500 &&
              typeof seriesErr.code === "string" &&
              definitePrewriteCodes.has(seriesErr.code);
            row.series_status = hasDatabaseRollback ? "failed" : "unknown";
            console.warn("[createSession] series RPC returned an error", {
              status: seriesStatus,
              code: seriesErr.code,
            });
          } else {
            row.series_created = ((created ?? []) as unknown[]).length;
            row.series_status = "created";
          }
        } else {
          row.series_status = "no_additional_occurrences";
        }
      } catch (seriesErr) {
        // Errors before invoking the RPC are definite local refusals. Once the
        // RPC starts, a thrown exception may mean its response was lost after
        // commit, so do not claim that no child sessions were created.
        row.series_status = seriesRpcStarted ? "unknown" : "failed";
        console.warn("[createSession] series processing did not complete", seriesRpcStarted);
      }
    }

    return row;
  }
});

/**
 * Auth-only joined-count fetch for a session. Replaces the raw client HEAD
 * probe in the New Session wizard's ReviewStep — routing through a bearer-
 * authenticated server function eliminates client-side 400/401 races that
 * fired twice (React StrictMode double-effect + realtime callback) whenever
 * the browser's Supabase session token was mid-attach.
 */
export const getSessionJoinedCount = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { sessionId: string }) => z.object({ sessionId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabase } = context as any;
    const counts = await readSessionOccupancy(supabase, [data.sessionId]);
    const count = counts.get(data.sessionId);
    if (count === undefined) throw new Error("Session capacity is unavailable");
    return { count };
  });

/**
 * F69 - "do I already have this slot?" for the create wizard.
 *
 * The list showed the same game twice (a171963c free, fe6222ee paid, same host, same venue, same
 * start minute) with the roster split across the two cards. The wizard had no way to notice.
 *
 * Scoped to the caller's own sessions: another host at the same venue and time is another game, not
 * a duplicate. Cancelled rows are ignored - they are not on the list, so they cannot be duplicated.
 * Never throws for a caller-facing reason: the client treats any failure as "no conflict".
 */
export const findSameSlotSession = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { venue_id: string; start_at: string; exclude_id?: string | null }) =>
    z
      .object({
        venue_id: z.string().uuid(),
        start_at: z.string().min(10),
        exclude_id: z.string().uuid().optional().nullable(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as any;
    // A minute either side rather than an exact instant: the wizard's picker and the stored row can
    // differ by a few seconds and an exact match would miss the very duplicate this is looking for.
    const startMs = new Date(data.start_at).getTime();
    if (!Number.isFinite(startMs)) return { session: null };
    const from = new Date(startMs - 60_000).toISOString();
    const to = new Date(startMs + 60_000).toISOString();
    let q = supabase
      .from("sessions")
      .select("id,title,start_at,venue_name,status")
      .eq("host_id", userId)
      .eq("venue_id", data.venue_id)
      .gte("start_at", from)
      .lte("start_at", to)
      .neq("status", "cancelled")
      .order("start_at", { ascending: true })
      .limit(1);
    if (data.exclude_id) q = q.neq("id", data.exclude_id);
    const { data: rows, error } = await q;
    if (error) return { session: null };
    return { session: ((rows ?? [])[0] as any) ?? null };
  });

export const cancelSession = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { id: string }) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;

    // Fetch title for the participant notification body (best-effort, non-audited).
    const { data: row } = await supabase
      .from("sessions")
      .select("title")
      .eq("id", data.id)
      .maybeSingle();

    // Atomic: host check + status flip + session_change_log insert in one txn.
    // If audit insert fails inside the RPC, the status flip is rolled back.
    const { data: rpcRes, error: rpcErr } = await supabase.rpc("cancel_session_with_audit", {
      _session_id: data.id,
    });
    if (rpcErr) {
      const msg = rpcErr.message ?? "Cancel failed";
      const e: any = new Error(msg);
      if (/Only the host/i.test(msg)) e.status = 403;
      else if (/Session not found/i.test(msg)) e.status = 404;
      throw e;
    }
    const changed = (rpcRes as any)?.changed === true;
    if (!changed) return { ok: true, alreadyCancelled: true };

    // Notify all joined participants only after the atomic commit succeeded.
    try {
      const { data: parts } = await supabase
        .from("session_participants")
        .select("user_id")
        .eq("session_id", data.id)
        .in("status", ["joined", "attended", "waitlist"]);
      const recipients: string[] = Array.from(
        new Set(
          ((parts ?? []) as Array<{ user_id: string }>)
            .map((p) => p.user_id)
            .filter((id): id is string => !!id && id !== userId),
        ),
      );
      if (recipients.length) {
        const { notifyUsers } = await import("@/lib/notify.server");
        await notifyUsers({
          userIds: recipients,
          category: "sessions",
          title: "Session cancelled",
          body: `${(row as any)?.title ?? "A session you joined"} was cancelled by the host.`,
          url: `/sessions/${data.id}`,
          source: "sessions.cancelSession",
          event: "session_cancelled",
          dedupeKey: `session_cancelled:${data.id}`,
        });
      }
    } catch (e) {
      console.warn("[cancelSession] notify failed", (e as Error).message);
    }

    // Edge-cache invalidation: cancelled sessions must vanish from public
    // discovery immediately.
    try {
      const { invalidateEdgeCache } = await import("@/lib/edge-cache");
      invalidateEdgeCache(["sessions:public"]);
    } catch {
      /* cache invalidation is best-effort */
    }

    return { ok: true };
  });

/**
 * Mark the caller as left through the service-only row-lock transition. The
 * same database transaction releases the seat, promotes at most one waiter,
 * and returns that exact user for the existing notification path.
 */
export const cancelParticipation = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { sessionId: string }) => z.object({ sessionId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { userId } = context as any;
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const admin = supabaseAdmin as any;
    // Read current state
    const { data: row, error: rowErr } = await admin
      .from("session_participants")
      .select("status, session_id")
      .eq("session_id", data.sessionId)
      .eq("user_id", userId)
      .maybeSingle();
    if (rowErr) throw new Error(rowErr.message);
    if (!row) return { ok: true, notFound: true };
    if ((row.status as string) === "left") return { ok: true, alreadyLeft: true };
    // Kicked means kicked: mirror leaveSession's guard so a moderated
    // removal cannot be laundered into "left" (which join_session would
    // then re-admit, since its kicked check only sees non-left rows).
    if ((row.status as string) === "kicked") {
      return {
        ok: false,
        error: "KICKED",
        message: "You were removed from this session.",
      };
    }

    const { data: transitionData, error: transitionErr } = await admin.rpc(
      "release_session_participant_and_promote_waitlist",
      {
        p_session_id: data.sessionId,
        p_user_id: userId,
        p_rsvp_at: new Date().toISOString(),
        p_actor_id: userId,
        p_action: "self_leave",
      },
    );
    if (transitionErr) {
      if (transitionErr.code === "55P03") {
        throw new Error("[session_busy_retry] This session is being updated — retry your leave.");
      }
      if (String(transitionErr.message ?? "").includes("ATTENDED_PARTICIPANT_CANNOT_SELF_LEAVE")) {
        throw new Error("[attendance_preserved] Your attendance is already recorded, so you can't leave this session. Your seat and attendance remain; use RSVP out if you only need to update your RSVP status.");
      }
      throw new Error("[session_release_failed] Your seat could not be released — retry your leave.");
    }
    const transition = transitionData as { updated?: boolean; status?: string | null; promoted_user_id?: unknown } | null;
    if (!transition?.updated) {
      if (transition?.status === "left") return { ok: true, alreadyLeft: true };
      if (transition?.status === "kicked") {
        return { ok: false, error: "KICKED", message: "You were removed from this session." };
      }
      throw new Error("[session_release_failed] Your seat changed — refresh and retry your leave.");
    }
    let promotedUserId: string | null = null;
    if (typeof transition.promoted_user_id === "string") {
      const { data: sess } = await admin
        .from("sessions")
        .select("title")
        .eq("id", data.sessionId)
        .maybeSingle();
      promotedUserId = transition.promoted_user_id;
      try {
        const { enqueueNotification } = await import("@/lib/notify.server");
        await enqueueNotification({
          userId: promotedUserId,
          category: "session_reminder",
          type: "waitlist_promoted",
          title: "You're in!",
          body: `A spot opened up for ${sess?.title ?? "the session"} — you've been promoted from the waitlist.`,
          link: `/sessions/${data.sessionId}`,
          dedupKey: `waitlist-promote:${data.sessionId}:${promotedUserId}`,
          priority: 8,
        });
      } catch {
        /* notification is best-effort */
      }
    }

    // Spec 015 T061 / FR-F02 — afterLeave hooks, once the seat is actually
    // vacated. Best-effort: the runner never throws and the result is ignored,
    // so no hook can turn a successful leave into an error.
    {
      const { registerSessionFeatures } = await import("@/lib/sessions/features");
      const { runSessionHooks } = await import("@/lib/sessions/hook-runner.server");
      registerSessionFeatures();
      await runSessionHooks("afterLeave", {
        sessionId: data.sessionId,
        settings: {},
        actor: { userId, role: "player" },
        phase: "afterLeave",
      });
    }
    return { ok: true, promotedUserId };
  });

export const joinSession = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { id: string; halves_selected?: number }) =>
    z.object({ id: z.string().uuid(), halves_selected: z.number().int().min(1).max(4).optional() }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as any;

    // Legacy joins run the exact same RPC. Split-mode joins must carry a
    // package chosen AFTER the Dua and inside Pick Your Spot.
    if (!SPLIT_HALVES_RELEASE_ENABLED && data.halves_selected !== undefined) {
      return { status: null, error: "SPLIT_HALVES_NOT_RELEASED", message: "Package joining is not available yet." };
    }
    let splitModeForJoin = false;
    if (SPLIT_HALVES_RELEASE_ENABLED) {
      const { data: config, error: configError } = await supabase
        .from("session_split_halves" as never).select("halves_count")
        .eq("session_id", data.id).maybeSingle();
      if (configError) return { status: null, error: "JOIN_FAILED", message: "Package options cannot be verified." };
      splitModeForJoin = !!config;
      if (splitModeForJoin && data.halves_selected == null) {
        return { status: null, error: "SPLIT_HALVES_CHOICE_REQUIRED", message: "Choose your playing halves before joining." };
      }
      if (!splitModeForJoin && data.halves_selected != null) {
        return { status: null, error: "SPLIT_HALVES_NOT_ENABLED", message: "This session uses standard joining." };
      }
    }

    // Kicked means kicked (Astra blocker 3): a host-moderated removal must
    // not be reversible by re-calling join_session. The DB RPC gets the same
    // guard via 20260915100000_join_session_current_gender_and_kicked_guard.sql.
    // The older 20260909 draft is superseded and must not be replayed. The
    // wrapper also refuses here so callers fail closed before the DB repair is
    // verified on an owner-controlled environment.
    {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const { data: myExisting, error: myExistingError } = await supabaseAdmin
        .from("session_participants")
        .select("status")
        .eq("session_id", data.id)
        .eq("user_id", userId)
        .maybeSingle();
      if (myExistingError) {
        console.error(
          JSON.stringify({
            fn: "joinSession",
            level: "error",
            msg: "could not verify existing participation",
            sessionId: data.id,
            userId,
            error: myExistingError.message,
          }),
        );
        return {
          status: null,
          error: "JOIN_FAILED",
          message: "We could not verify your current session status. Please try again.",
        };
      }
      if (myExisting?.status === "kicked") {
        return {
          status: null,
          error: "KICKED",
          message: "You were removed from this session.",
        };
      }
      // A cancelled, completed, or ended session must not accept joins. The
      // join_session RPC never reads sessions.status, so without this guard
      // a stale link or race joins a dead session.
      const { data: sess } = await supabaseAdmin
        .from("sessions")
        .select("status")
        .eq("id", data.id)
        .maybeSingle();
      const st = (sess as any)?.status as string | undefined;
      if (!sess || st === "cancelled" || st === "completed" || st === "ended") {
        return {
          status: null,
          error: "SESSION_CLOSED",
          message: !sess
            ? "This session no longer exists."
            : "This session is no longer accepting players.",
        };
      }
    }

    // Spec 015 T061 / FR-F02 — beforeJoin hooks, before the canonical join RPC.
    // A feature veto is surfaced through the SAME `{ status, error, message }`
    // result shape this handler already returns for KICKED / SESSION_CLOSED /
    // JOIN_FAILED — the feature's own code becomes `error`, its own text
    // becomes `message`. No new error shape, and the join_session RPC contract
    // is untouched (this only runs before it). With no hooked feature
    // registered this is a no-op.
    {
      const { registerSessionFeatures } = await import("@/lib/sessions/features");
      const { runSessionHooks } = await import("@/lib/sessions/hook-runner.server");
      registerSessionFeatures();
      const hook = await runSessionHooks("beforeJoin", {
        sessionId: data.id,
        settings: {},
        actor: { userId, role: "player" },
        phase: "beforeJoin",
      });
      if (!hook.ok) return { status: null, error: hook.code, message: hook.message };
    }

    // Preserve the original canonical join_session call and exact old
    // arguments for all legacy sessions. Only explicit new-mode sessions use
    // the separate selected-package RPC.
    let { data: status, error } = splitModeForJoin
      ? await supabase.rpc("join_session_split_halves", {
          p_session_id: data.id, p_halves_selected: data.halves_selected,
        })
      : await supabase.rpc("join_session", { _session_id: data.id });
    const recoverableRpcFailure =
      error &&
      (["42703", "42883", "PGRST202"].includes(error.code ?? "") ||
        /column .* does not exist|function .*join_session/i.test(error.message ?? ""));

    // A schema-drift fallback cannot reproduce the RPC's transaction and row
    // lock. Never replace the database authorization/capacity boundary with a
    // service-role count-then-upsert. The owner-applied forward migration is
    // the only valid repair; business-rule errors remain user-visible below.
    if (recoverableRpcFailure) {
      console.error(
        JSON.stringify({
          fn: "joinSession",
          level: "error",
          msg: "join RPC requires the current schema migration",
          sessionId: data.id,
          userId,
          code: error.code,
        }),
      );
      return {
        status: null,
        error: "JOIN_FAILED",
        message: "Session joining is temporarily unavailable while the session service is being updated. Please try again shortly.",
      };
    }
    if (error) {
      console.error(
        JSON.stringify({
          fn: "joinSession",
          level: "error",
          msg: "rpc failed",
          sessionId: data.id,
          userId,
          code: error.code,
          message: error.message,
        }),
      );
      // Spec 015 T062 / FR-F04 — the RPC raises stable refusal codes
      // (SESSION_CLOSED / SESSION_LOCKED / PHONE_REQUIRED /
      // CATEGORY_RESTRICTED). Map a code to our own copy; never forward the raw
      // `error.message` for a known refusal. Anything else keeps its existing
      // handling (private/approval refusals still reach the client verbatim).
      const refusal = mapJoinRefusal(error.message);
      if (refusal) return { status: null, ...refusal };
      return {
        status: null,
        error: "JOIN_FAILED",
        message: error.message,
      };
    }

    // Spec 015 T061 / FR-F02 — afterJoin hooks, once the join has committed.
    // Best-effort: the runner never throws and the result is ignored, so no hook
    // can turn a successful join into an error or alter the returned status.
    {
      const { registerSessionFeatures } = await import("@/lib/sessions/features");
      const { runSessionHooks } = await import("@/lib/sessions/hook-runner.server");
      registerSessionFeatures();
      await runSessionHooks("afterJoin", {
        sessionId: data.id,
        settings: {},
        actor: { userId, role: "player" },
        phase: "afterJoin",
      });
    }
    // Notify host only after the join RPC has committed. The enqueue ladder
    // owns preference, quiet-hours, dedupe, in-app persistence, and FCM fanout;
    // a notification failure must never turn a successful join into an error.
    const { data: sess } = await supabase
      .from("sessions")
      .select("host_id, title, start_at, venue_name")
      .eq("id", data.id)
      .single();
    if (
      sess &&
      sess.host_id !== userId &&
      (status === "joined" || status === "waitlist")
    ) {
      try {
        const { enqueueNotification } = await import("@/lib/notify.server");
        const isWaitlist = status === "waitlist";
        const event = isWaitlist ? "session_waitlisted" : "session_joined";
        const result = await enqueueNotification({
          userId: sess.host_id,
          category: "host_op",
          type: event,
          title: isWaitlist ? "New waitlist entry" : "New player joined",
          body: sess.title,
          link: `/sessions/${data.id}`,
          dedupKey: `${event}:${data.id}:${userId}`,
          priority: isWaitlist ? 6 : 7,
          metadata: {
            session_id: data.id,
            participant_id: userId,
            join_status: status,
          },
        });
        if (!result.sent) {
          console.warn("[joinSession] host notification not sent", result.reason);
        }
      } catch (notifyError) {
        console.warn("[joinSession] host notification failed", notifyError);
      }
    }
    // Auto-confirmation email (best-effort; never block the join response).
    if (status === "joined" && sess) {
      void (async () => {
        try {
          const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
          const { sendTransactionalEmailServer } = await import("@/lib/email/send.server");
          const { data: u } = await supabaseAdmin.auth.admin.getUserById(userId);
          const email = u?.user?.email;
          if (!email) return;
          // Respect minimal mode / suppression handled inside dispatcher.
          const { data: pref } = await supabaseAdmin
            .from("profiles_private")
            .select("notif_minimal_mode, notif_sessions")
            .eq("id", userId)
            .maybeSingle();
          if (pref?.notif_minimal_mode || pref?.notif_sessions === false) return;
          const startAt = sess.start_at ? new Date(sess.start_at) : null;
          const sessionWhen = startAt
            ? startAt.toLocaleString("en-GB", {
                weekday: "short",
                day: "numeric",
                month: "short",
                hour: "2-digit",
                minute: "2-digit",
              })
            : undefined;
          const r = await sendTransactionalEmailServer({
            templateName: "session-confirmation",
            recipientEmail: email,
            templateData: {
              sessionTitle: sess.title,
              sessionWhen,
              venueName: (sess as any).venue_name ?? undefined,
              sessionUrl: `https://ilwirsports.app/sessions/${data.id}`,
            },
            idempotencyKey: `session-confirm:${data.id}:${userId}`,
          });
          // The send API resolves (never throws) with {sent:false} on
          // unknown_template / suppressed / invalid_product_url / send_failed.
          // That is exactly how the session-confirmation incident stayed
          // silent — log the reason so a future mis-registration is visible.
          if (!r.sent) {
            console.error("[joinSession] confirmation email not sent", r.reason);
          }
        } catch (err) {
          console.error("[joinSession] confirmation email failed", err);
        }
      })();
    }
    // Edge-cache invalidation: joined counts feed the discovery cards.
    if (status === "joined") {
      try {
        const { invalidateEdgeCache } = await import("@/lib/edge-cache");
        invalidateEdgeCache(["sessions:public"]);
      } catch {
        /* cache invalidation is best-effort */
      }
    }
    return { status, error: null };
  });

// ── Position capture & squad auto-balancing (migration 20260824161000) ──────

const PICKUP_POSITIONS = ["GK", "DEF", "MID", "FWD"] as const;
type PickupPosition = (typeof PICKUP_POSITIONS)[number];

/**
 * Set or clear the caller's position for a session. Pass `null` to clear.
 * Participants only; works for both 'joined' and 'waitlist' rows so a
 * waitlisted player's preference survives promotion.
 */
export const setMySessionPosition = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        sessionId: z.string().uuid(),
        position: z.enum(PICKUP_POSITIONS).nullable(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { userId } = context as any;
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const admin = supabaseAdmin as any;

    const { error } = await admin
      .from("session_participants")
      .update({ position: data.position })
      .eq("session_id", data.sessionId)
      .eq("user_id", userId);
    if (error) throw new Error(error.message);
    return { ok: true, position: data.position };
  });

/**
 * Auto-balance the session's ACTIVE players (status joined/attended) into two
 * teams using the pure position balancer. Host-only: team sheets are a host
 * authority surface, not something any participant can reshuffle.
 *
 * Untagged players (position NULL) are balanced by rating alone inside the
 * balancer — they are passed through with their Glicko and never dropped.
 * The response shape is UI-ready: teamA/teamB carry id+position+glicko per
 * player, plus the average ratings and the delta for display.
 */
export const autoBalanceSessionTeams = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ sessionId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { userId } = context as any;
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const admin = supabaseAdmin as any;

    // Host gate.
    const { data: session } = await admin
      .from("sessions")
      .select("host_id, title")
      .eq("id", data.sessionId)
      .maybeSingle();
    if (!session) throw new Error("Session not found");
    if (session.host_id !== userId) {
      throw new Error("Only the host can auto-balance teams");
    }

    // Active participants. Rating source of truth = the player's most recent
    // flex_players row (flex is ILWIR's only Glicko-rated competition today);
    // players who never played flex get the neutral 1500 default.
    const { data: rows, error } = await admin
      .from("session_participants")
      .select("user_id, status, position")
      .eq("session_id", data.sessionId)
      .in("status", ["joined", "attended"]);
    if (error) throw new Error(error.message);

    const active = rows ?? [];
    if (active.length < 2) {
      throw new Error("Need at least 2 active players to balance teams");
    }

    const userIds = active.map((r: any) => r.user_id as string);
    const { data: ratingRows } = await admin
      .from("flex_players")
      .select("user_id, rating, joined_at")
      .in("user_id", userIds)
      .order("joined_at", { ascending: true }); // later rows overwrite → latest wins

    const ratingByUser = new Map<string, number>();
    for (const r of ratingRows ?? []) {
      if (typeof r.rating === "number" && Number.isFinite(r.rating)) {
        ratingByUser.set(r.user_id as string, Math.round(r.rating as number));
      }
    }

    const { balanceTeamsByPosition } = await import("@/lib/position-balance");
    const players = active.map((row: any) => ({
      id: row.user_id as string,
      position: (row.position as PickupPosition | null) ?? "MID",
      glicko: ratingByUser.get(row.user_id as string) ?? 1500,
    }));

    const result = balanceTeamsByPosition(players);

    return {
      teamA: result.a.map(({ id, position, glicko }) => ({ id, position, glicko })),
      teamB: result.b.map(({ id, position, glicko }) => ({ id, position, glicko })),
      avgRatingA: result.avgA,
      avgRatingB: result.avgB,
      ratingDelta: Math.abs(result.avgA - result.avgB),
      withinTolerance: result.withinTolerance,
      sessionTitle: session.title as string | undefined,
    };
  });

// Legacy leaveSession entry point. It keeps its existing result shape while
// sharing the same atomic database transition and notification contract.
export const leaveSession = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { id: string }) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { userId } = context as any;
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const admin = supabaseAdmin as any;

    const { data: row, error: participantReadError } = await admin
      .from("session_participants")
      .select("status")
      .eq("session_id", data.id)
      .eq("user_id", userId)
      .maybeSingle();
    if (participantReadError) {
      throw new Error(
        "[session_lookup_failed] Could not verify your session participation. Refresh and retry.",
      );
    }
    if (!row) return { ok: false, notFound: true as const };
    if ((row.status as string) === "left") return { ok: true, alreadyLeft: true };
    // A kick is a moderation decision. This function writes with the service
    // role, which bypasses guard_session_participant_update, so without this
    // check a kicked user could "leave" (clearing the kick) and then rejoin
    // through join_session, whose kicked-guard only sees the current status.
    if ((row.status as string) === "kicked") return { ok: false, kicked: true as const };

    const { data: transitionData, error: transitionErr } = await admin.rpc(
      "release_session_participant_and_promote_waitlist",
      {
        p_session_id: data.id,
        p_user_id: userId,
        p_rsvp_at: new Date().toISOString(),
        p_actor_id: userId,
        p_action: "self_leave",
      },
    );
    if (transitionErr) {
      if (transitionErr.code === "55P03") {
        throw new Error("[session_busy_retry] This session is being updated — retry your leave.");
      }
      if (String(transitionErr.message ?? "").includes("ATTENDED_PARTICIPANT_CANNOT_SELF_LEAVE")) {
        throw new Error("[attendance_preserved] Your attendance is already recorded, so you can't leave this session. Your seat and attendance remain; use RSVP out if you only need to update your RSVP status.");
      }
      throw new Error("[session_release_failed] Your seat could not be released — retry your leave.");
    }
    const transition = transitionData as { updated?: boolean; status?: string | null; promoted_user_id?: unknown } | null;
    if (!transition?.updated) {
      if (transition?.status === "left") return { ok: true, alreadyLeft: true };
      if (transition?.status === "kicked") return { ok: false, kicked: true as const };
      throw new Error("[session_release_failed] Your seat changed — refresh and retry your leave.");
    }
    let promotedUserId: string | null = null;
    if (typeof transition.promoted_user_id === "string") {
      const { data: sess } = await admin
        .from("sessions")
        .select("title")
        .eq("id", data.id)
        .maybeSingle();
      promotedUserId = transition.promoted_user_id;
      try {
        const { enqueueNotification } = await import("@/lib/notify.server");
        await enqueueNotification({
          userId: promotedUserId,
          category: "session_reminder",
          type: "waitlist_promoted",
          title: "You're in!",
          body: `A spot opened up for ${sess?.title ?? "the session"} — you've been promoted from the waitlist.`,
          link: `/sessions/${data.id}`,
          dedupKey: `waitlist-promote:${data.id}:${promotedUserId}`,
          priority: 8,
        });
      } catch {
        /* best-effort */
      }
    }
    // Edge-cache invalidation: leaving frees a seat, changing discovery counts.
    try {
      const { invalidateEdgeCache } = await import("@/lib/edge-cache");
      invalidateEdgeCache(["sessions:public"]);
    } catch {
      /* cache invalidation is best-effort */
    }
    return { ok: true, promotedUserId };
  });

export const checkInWithQr = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { id: string; token: string }) =>
    z.object({ id: z.string().uuid(), token: z.string().min(8) }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as any;

    // PART 5A: attendance flip + audit row happen atomically in a single
    // SECURITY DEFINER RPC.
    //
    // TRUST BOUNDARY (migration 20260914210000): `attended_at` is the canonical
    // QR-verified stamp. It is now writable only by the authorized, token-checked
    // stamper — a raw participant PATCH is rejected by
    // guard_session_participant_update(). `checkin_with_qr_self` writes the same
    // shape and is retained as the atomic flip+audit path.
    const { data: rpcResult, error: rpcErr } = await supabase.rpc("checkin_with_qr_self", {
      _session_id: data.id,
      _token: data.token,
    });
    if (rpcErr) {
      // Translate PL/pgSQL RAISE codes into user-facing messages.
      const raw = String(rpcErr.message || "");
      if (raw.includes("invalid_qr_token")) throw new Error("Invalid QR token");
      if (raw.includes("checkin_window_closed")) throw new Error("Check-in window closed");
      if (raw.includes("not_a_participant")) throw new Error("You are not a participant");
      if (raw.includes("not_authenticated")) throw new Error("Sign in required");
      if (raw.includes("invalid_status_transition"))
        throw new Error("Cannot check in from your current status");
      throw new Error(rpcErr.message);
    }
    const changed = !!(rpcResult && (rpcResult as any).changed);

    // Best-effort venue/weather enrichment — non-authoritative, cannot
    // change attendance truth. Only runs on the first real check-in.
    // The participant guard permits these two columns write-once (migration
    // 20260918140000); a rejection here is logged loudly, never swallowed —
    // silent enrichment loss starved achievement queries with no signal.
    if (changed) {
      try {
        const { data: sess } = await supabase
          .from("sessions")
          .select("start_at, venue_type, lat, lng")
          .eq("id", data.id)
          .single();
        let weatherTone: string | null = null;
        const venueType: string | null = (sess as any)?.venue_type ?? null;
        if (venueType === "outdoor" && (sess as any)?.lat != null && (sess as any)?.lng != null) {
          const { fetchVenueForecast } = await import("@/lib/weather");
          const ac = new AbortController();
          const to = setTimeout(() => ac.abort(), 2000);
          const fc = await fetchVenueForecast({
            lat: (sess as any).lat,
            lng: (sess as any).lng,
            at: (sess as any).start_at,
            signal: ac.signal,
          });
          clearTimeout(to);
          weatherTone = fc?.tone ?? null;
        }
        await supabase
          .from("session_participants")
          .update({
            venue_type_at_attended: venueType,
            weather_tone_at_attended: weatherTone,
          })
          .eq("session_id", data.id)
          .eq("user_id", userId);
      } catch (e: any) {
        // Loud, never swallowed: enrichment loss is invisible otherwise.
        console.error("[self-check-in] enrichment write failed", e?.message ?? e);
      }

      // Blue-tick side-effect. Idempotent; must never break check-in.
      try {
        const { data: prof } = await supabase
          .from("profiles")
          .select("is_verified")
          .eq("id", userId)
          .maybeSingle();
        if (!prof?.is_verified) {
          const { supabaseAdmin: sbAdmin } = await import("@/integrations/supabase/client.server");
          await sbAdmin
            .from("profiles")
            .update({
              is_verified: true,
              verified_trigger: "qr_checkin",
              verification_celebrated_at: null,
            })
            .eq("id", userId);
          const { createBellNotification } = await import("@/lib/bell-notification.server");
          await createBellNotification({
            userId,
            type: "verification_earned",
            title: "You're Verified ✓",
            body: "Your first real check-in earned your ILWIR blue tick.",
            link: "/profile",
            logTag: "checkIn.verificationEarned",
          });
        }
      } catch {
        /* swallow — never block check-in */
      }
    }

    return { ok: true, changed };
  });

const finiteNumber = z
  .number()
  .optional()
  .nullable()
  .transform((v) => (typeof v === "number" && Number.isFinite(v) ? v : null));
/**
 * 021 FR-008 / OD-6 — the radius recovery summary.
 *
 * `beyondCount` is an EXACT count of rows outside the radius whose distance is
 * known. It is null when the page was truncated, because a truncated page cannot
 * prove how many rows lie beyond it — an approximate number would be a fabricated
 * statistic. `complete` says whether the caller has seen the whole result set.
 */
export function summariseRadiusRecovery(
  items: ReadonlyArray<{ distance_km?: number | null }>,
  radiusKm: number,
  truncated: boolean,
): { beyondCount: number | null; complete: boolean } {
  const complete = !truncated;
  if (!complete) return { beyondCount: null, complete };
  const beyondCount = items.filter(
    (row) => typeof row.distance_km === "number" && Number.isFinite(row.distance_km) && row.distance_km > radiusKm,
  ).length;
  return { beyondCount, complete };
}

const NearbyInput = z.object({
  lat: finiteNumber,
  lng: finiteNumber,
  radius_km: z.number().min(1).max(500).default(50).catch(50),
  // 021 FR-008 — distance-free mode. Removes ONLY the distance filter; every
  // other filter (sport, fee, when, query) still applies.
  ignore_radius: z.boolean().default(false).catch(false),
  sport_id: z.string().uuid().optional().nullable().catch(null),
  fee: z.enum(["any", "free", "paid"]).default("any").catch("any"),
  when: z.enum(["any", "today", "tomorrow", "week"]).default("any").catch("any"),
  query: z.string().max(120).optional().nullable().catch(null),
  city: z.string().max(80).optional().nullable().catch(null),
  limit: z.number().int().min(1).max(100).default(30).catch(30),
  // Cursor = ISO start_at of the last row of the previous page. Pages are
  // ordered by start_at ASC so the cursor is monotonic and stable.
  cursor: z.string().optional().nullable().catch(null),
});

export const listNearbySessions = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => {
    // NEVER throw from the validator — a thrown Zod error becomes an h3 500
    // and the client sees a raw "Error: [object Response]". When the input
    // is partially malformed (e.g. NaN coords from stale localStorage, or
    // an undefined payload from a background prefetch), fall back to the
    // schema defaults so the handler can return a safe empty envelope.
    const parsed = NearbyInput.safeParse(d ?? {});
    if (parsed.success) return parsed.data;
    return NearbyInput.parse({});
  })
  .handler(async ({ data }) => {
    // Public discovery: usable signed-out (RLS hides private/club rows for
    // anon via the "sessions read public anon" policy). Forwards the caller's
    // bearer token when present so logged-in users see their club sessions.
    //
    // Returns a typed JSON envelope { items, nextCursor, error?, fallback? }
    // so the client never sees a raw thrown Response (which TanStack wraps as
    // "Error: [object Response]" and surfaces as a blank-screen runtime error).
    const log = (level: "info" | "warn" | "error", msg: string, extra?: any) => {
      const line = { fn: "listNearbySessions", level, msg, ...(extra ?? {}) };

      (level === "error" ? console.error : console.log)(JSON.stringify(line));
    };

    // Visibility and occupancy are mutable. A process-local cache cannot be
    // invalidated by joins or privacy changes served on another instance.

    try {
      const { createClient } = await import("@supabase/supabase-js");
      const { getRequest } = await import("@tanstack/react-start/server");
      const SUPABASE_URL = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
      const SUPABASE_PUBLISHABLE_KEY =
        process.env.SUPABASE_PUBLISHABLE_KEY || process.env.VITE_SUPABASE_PUBLISHABLE_KEY;
      if (!SUPABASE_URL || !SUPABASE_PUBLISHABLE_KEY) {
        log("error", "Missing Supabase env", {
          hasUrl: !!SUPABASE_URL,
          hasKey: !!SUPABASE_PUBLISHABLE_KEY,
        });
        return { items: [], nextCursor: null, error: "CONFIG_MISSING", fallback: true };
      }
      const auth = getRequest()?.headers.get("authorization") ?? "";
      log("info", "request", {
        hasAuth: !!auth,
        when: data.when,
        city: data.city ?? null,
        fee: data.fee,
        sport_id: data.sport_id ?? null,
        radius_km: data.radius_km,
        hasGeo: data.lat != null && data.lng != null,
        cursor: data.cursor ?? null,
        limit: data.limit,
      });

      const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
        global: { headers: auth ? { Authorization: auth } : {} },
        auth: { storage: undefined, persistSession: false, autoRefreshToken: false },
      });
      let q = supabase
        .from("sessions")
        .select(
          "id,title,description,sport_id,venue_id,venue_name,venue_address,lat,lng,start_at,end_at,capacity,fee_cents,currency,visibility,min_skill,host_id,status,club_id,is_golden,golden_source,game_template,min_games_per_team,include_host,gender,play_format,photographer,sport_settings,parent_session_id,recurrence_rule,city,sports(name,slug)",
        )
        .gt("end_at", new Date().toISOString())
        .neq("status", "cancelled")
        .in("visibility", ["public", "club"])
        .order("start_at", { ascending: true })
        .limit(data.limit);

      if (data.cursor) q = q.gt("start_at", data.cursor);
      if (data.sport_id) q = q.eq("sport_id", data.sport_id);
      if (data.fee === "free") q = q.eq("fee_cents", 0);
      if (data.fee === "paid") q = q.gt("fee_cents", 0);
      if (data.query) q = q.ilike("title", `%${data.query}%`);
      if (data.city) q = q.ilike("city", data.city);

      // Day boundaries are Malaysian time (UTC+8, no DST) so "today" and
      // "tomorrow" match what a Kuala Lumpur visitor sees on their phone,
      // regardless of the Worker's server timezone.
      const now = new Date();
      const MYT_MS = 8 * 60 * 60 * 1000;
      const mytDay = (offsetDays: number) => {
        const shifted = new Date(now.getTime() + MYT_MS);
        const y = shifted.getUTCFullYear();
        const m = shifted.getUTCMonth();
        const d = shifted.getUTCDate() + offsetDays;
        return {
          start: new Date(Date.UTC(y, m, d, 0, 0, 0, 0) - MYT_MS),
          end: new Date(Date.UTC(y, m, d, 23, 59, 59, 999) - MYT_MS),
        };
      };
      if (data.when === "today") {
        q = q.gte("start_at", mytDay(0).start.toISOString()).lte("start_at", mytDay(0).end.toISOString());
      } else if (data.when === "tomorrow") {
        const day = mytDay(1);
        q = q.gte("start_at", day.start.toISOString()).lte("start_at", day.end.toISOString());
      } else if (data.when === "week") {
        const e = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
        q = q.lte("start_at", e.toISOString());
      }

      const { data: rows, error } = await q;
      if (error) {
        log("error", "sessions query failed", {
          code: (error as any).code,
          message: error.message,
          details: (error as any).details,
          hint: (error as any).hint,
        });
        return { items: [], nextCursor: null, error: "QUERY_FAILED", fallback: true };
      }

      let visibleRows = singleVisibleSeriesOccurrence(rows ?? [], Date.now());

      // Account-kind read-path filter (owner request, 18 Dec). Only a session
      // hosted by a real account sits on the public board (/play, /sessions):
      // internal, test, needs_classification and unclassified hosts are out -
      // the same convention admin-metric-scope.ts applies to real-player
      // metrics. A failed classification read returns null and leaves the board
      // untouched. Read-path only: no session row is deleted, cancelled or
      // modified, and the cursor below still comes from the unfiltered rows.
      const { realAccountUserIds } = await import("@/lib/account-kind-scope.server");
      const realHostIds = await realAccountUserIds();
      if (realHostIds) {
        visibleRows = visibleRows.filter((r: any) => !!r.host_id && realHostIds.has(r.host_id));
      }
      const ids = visibleRows.map((r: any) => r.id);
      const hostIds = Array.from(new Set(visibleRows.map((r: any) => r.host_id).filter(Boolean)));
      const venueIds = Array.from(
        new Set(visibleRows.map((r: any) => r.venue_id).filter(Boolean)),
      ) as string[];
      const [countMap, profilesRes, venuesRes, activityRes] = await Promise.all([
        readSessionOccupancy(supabase, ids).catch(() => {
          log("warn", "occupancy unavailable");
          return new Map<string, number>();
        }),
        hostIds.length
          ? supabase
              .from("profiles")
              .select("id,display_name,username,avatar_url,display_tier,is_verified,verified_trigger")
              .in("id", hostIds)
          : Promise.resolve({ data: [] as any[] }),
        venueIds.length
          ? supabase
              .from("venues")
              .select("id,popularity_score,source,featured,verified")
              .in("id", venueIds)
          : Promise.resolve({ data: [] as any[] }),
        venueIds.length
          ? supabase.rpc("get_venue_activity_counts", {
              _venue_ids: venueIds,
              _sport_id: data.sport_id ?? null,
            })
          : Promise.resolve({ data: [] as any[] }),
      ]);
      const hostMap: Record<
        string,
        {
          name: string | null;
          avatar: string | null;
          tier: string | null;
          verified: boolean;
          verified_trigger: string | null;
        }
      > = {};
      for (const pr of (profilesRes as any).data ?? []) {
        hostMap[pr.id] = {
          name: pr.display_name ?? pr.username ?? null,
          avatar: pr.avatar_url ?? null,
          tier: pr.display_tier ?? null,
          verified: !!pr.is_verified,
          verified_trigger: (pr as any).verified_trigger ?? null,
        };
      }

      const venueMeta: Record<
        string,
        { popularity_score: number; source: "seed" | "host"; featured: boolean; verified: boolean }
      > = {};
      for (const v of (venuesRes as any).data ?? []) {
        venueMeta[v.id] = {
          popularity_score: Number(v.popularity_score ?? 0),
          source: (v.source as "seed" | "host") ?? "host",
          featured: !!v.featured,
          verified: !!v.verified,
        };
      }
      const activityMap: Record<string, any> = {};
      for (const a of (activityRes as any).data ?? []) {
        activityMap[a.venue_id] = a;
      }
      const { classifyVenueBadge } = await import("@/lib/venues-utils");

      const items = visibleRows.map((r: any) => {
        let distance_km: number | null = null;
        if (data.lat != null && data.lng != null && r.lat != null && r.lng != null) {
          distance_km = haversine(data.lat, data.lng, r.lat, r.lng);
        }
        const host = r.host_id ? hostMap[r.host_id] : null;
        let venue_badge: ReturnType<typeof classifyVenueBadge> = null;
        let venue_social: {
          session_count: number;
          favorite_count: number;
          recent_session_count: number;
        } | null = null;
        if (r.venue_id && venueMeta[r.venue_id]) {
          const meta = venueMeta[r.venue_id];
          const act = activityMap[r.venue_id] ?? {};
          const session_count = Number(act.session_count ?? 0);
          const favorite_count = Number(act.favorite_count ?? 0);
          const recent_session_count = Number(act.recent_session_count ?? 0);
          venue_badge = classifyVenueBadge({
            popularity_score: meta.popularity_score,
            source: meta.source,
            featured: meta.featured,
            verified: meta.verified,
            session_count,
            booking_count: Number(act.booking_count ?? 0),
            attendance_count: Number(act.attendance_count ?? 0),
            favorite_count,
            recent_session_count,
            repeat_host_count: Number(act.repeat_host_count ?? 0),
          });
          if (session_count > 0 || favorite_count > 0 || recent_session_count > 0) {
            venue_social = { session_count, favorite_count, recent_session_count };
          }
        }
        return {
          ...r,
          distance_km,
          joined_count: countMap.get(r.id) ?? null,
          host_name: host?.name ?? null,
          host_avatar_url: host?.avatar ?? null,
          host_id: r.host_id ?? null,
          host_tier: host?.tier ?? null,
          host_is_verified: host?.verified ?? false,
          host_verified_trigger: host?.verified_trigger ?? null,

          venue_badge,
          venue_social,
        };
      });

      const distanceApplied = data.lat != null && data.lng != null && !data.ignore_radius;
      const filtered =
        distanceApplied
          ? items.filter((r: any) => r.distance_km == null || r.distance_km <= data.radius_km)
          : items;

      const truncated = !!(rows && rows.length === data.limit);
      const nextCursor = truncated ? rows![rows!.length - 1].start_at : null;
      const radiusRecovery = data.lat != null && data.lng != null
        ? summariseRadiusRecovery(items as Array<{ distance_km?: number | null }>, data.radius_km, truncated)
        : { beyondCount: null, complete: !truncated };
      // 044 (issue #644) — tell the list whether ANY upcoming session exists
      // site-wide. With zero upcoming sessions the old radius-recovery empty
      // state still offered "Show all distances", which refetched and changed
      // nothing. Only probe when the first page is empty, so the hot path pays
      // nothing; the probe drops the visitor's sport/city/date/radius filters
      // and applies the same visibility + account-kind rules.
      let hasAnyUpcoming: boolean | null = visibleRows.length > 0 ? true : null;
      if (hasAnyUpcoming === null && !data.cursor) {
        try {
          const probe = await supabase
            .from("sessions")
            .select("id,host_id,start_at,end_at,status,visibility,parent_session_id,recurrence_rule")
            .gt("end_at", new Date().toISOString())
            .neq("status", "cancelled")
            .in("visibility", ["public", "club"])
            .order("start_at", { ascending: true })
            .limit(30);
          if (!probe.error) {
            let probeRows = singleVisibleSeriesOccurrence(probe.data ?? [], Date.now());
            if (realHostIds) {
              probeRows = probeRows.filter((r: any) => !!r.host_id && realHostIds.has(r.host_id));
            }
            hasAnyUpcoming = probeRows.length > 0;
          }
        } catch {
          hasAnyUpcoming = null;
        }
      }
      log("info", "ok", { rows: rows?.length ?? 0, returned: filtered.length, distanceApplied, hasAnyUpcoming });
      const payload = { items: filtered, nextCursor, radiusRecovery, hasAnyUpcoming };
      return payload;
    } catch (err: any) {
      log("error", "unhandled", { message: err?.message ?? String(err), name: err?.name });
      return { items: [], nextCursor: null, error: "SERVICE_FAILED", fallback: true };
    }
  });

export const getSessionDetail = createServerFn({ method: "POST" })
  .inputValidator((d: { id: string }) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data }) => {
    const log = (level: "info" | "warn" | "error", msg: string, extra?: any) => {
      const line = { fn: "getSessionDetail", level, msg, session_id: data.id, ...(extra ?? {}) };

      (level === "error" ? console.error : console.log)(JSON.stringify(line));
    };

    try {
      const { createClient } = await import("@supabase/supabase-js");
      const { getRequest } = await import("@tanstack/react-start/server");
      const SUPABASE_URL = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
      const SUPABASE_PUBLISHABLE_KEY =
        process.env.SUPABASE_PUBLISHABLE_KEY || process.env.VITE_SUPABASE_PUBLISHABLE_KEY;
      if (!SUPABASE_URL || !SUPABASE_PUBLISHABLE_KEY) {
        log("error", "Missing Supabase env", {
          hasUrl: !!SUPABASE_URL,
          hasKey: !!SUPABASE_PUBLISHABLE_KEY,
        });
        return { session: null, participants: [], host: null, error: "CONFIG_MISSING" };
      }

      const auth = getRequest()?.headers.get("authorization") ?? "";
      log("info", "request", { hasAuth: !!auth });
      const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
        global: { headers: auth ? { Authorization: auth } : {} },
        auth: { storage: undefined, persistSession: false, autoRefreshToken: false },
      });

      // The session row and the verified viewer are independent — issue both
      // now instead of waiting for the row before asking who is looking.
      const viewerLookup: Promise<{ data: any; error: any }> = auth
        ? supabase.auth.getUser().catch((err: any) => ({
            data: null,
            error: { message: err?.message ?? String(err) },
          }))
        : Promise.resolve({ data: null, error: null });

      // Explicit safe projection — NEVER select("*"): sessions.qr_token is
      // column-revoked for anon/authenticated, and a star projection either
      // fails the whole query (permission denied) or silently leaks the
      // static secret. Same discipline as admin.functions.ts:2592.
      //
      // PROD-TRUTH LOCK (2026-09-24, live-verified): every column below was
      // probed against production PostgREST as anon. sessions.price_cents
      // DOES NOT EXIST in production (42703) — the money column is
      // fee_cents; skill_level, tags, venue_slug, venue_radius_expanded are
      // also absent and MUST NOT be added without a landed migration.
      // Private payment_qr_url is intentionally absent from this caller-scoped
      // projection. Fetch it with the server-only client below only after a
      // verified host/participant check; direct client column access is revoked.
      // qr_token remains a separate check-in secret accessed by its own RPC.
      const { data: session, error } = await supabase
        .from("sessions")
        .select(
          "id, title, description, sport_id, venue_id, host_id, start_at, end_at, status, capacity, fee_cents, currency, slug, lat, lng, venue_name, venue_address, visibility, access, club_id, joins_locked, venue_type, play_format, min_skill, gender, is_golden, golden_source, min_confirmed, auto_release_unconfirmed, ai_calls_enabled, photographer, home_club_id, away_club_id, flex_match_id, parent_session_id, recurrence_rule, sport_settings, created_at, updated_at, sports(name,slug), venues(city)",
        )
        .eq("id", data.id)
        .maybeSingle();
      if (error) {
        log("error", "session query failed", {
          code: (error as any).code,
          message: error.message,
          details: (error as any).details,
          hint: (error as any).hint,
        });
        return { session: null, participants: [], host: null, error: "QUERY_FAILED" };
      }
      if (!session) return { session: null, participants: [], host: null, error: "NOT_FOUND" };
      const sAny = session as any;

      // Derived display-friendly city: prefer the joined venues.city, then
      // parse the first token of venue_address, else fall back to venue_name.
      // The sessions table no longer stores venue_city — this keeps UIs stable.
      {
        const joined = sAny.venues?.city ?? null;
        const fromAddress =
          typeof sAny.venue_address === "string" && sAny.venue_address.includes(",")
            ? sAny.venue_address.split(",").slice(-2, -1)[0]?.trim() || null
            : null;
        sAny.venue_city = joined || fromAddress || sAny.venue_name || null;
      }

      // ── One parallel wave for everything that depends only on session.id ──
      // Each of these used to be awaited in sequence (occupancy → clubs →
      // sides → participant_sides → participants → host → venue badge →
      // review counts → slug backfill), stacking round-trips on the slowest
      // page of the app.
      const occupancyPromise = readSessionOccupancy(supabase, [data.id]).catch(() => {
        log("warn", "occupancy unavailable");
        return new Map<string, number>();
      });

      const clubFixturePromise: Promise<{
        home: { id: string; name: string; logo_url: string | null } | null;
        away: { id: string; name: string; logo_url: string | null } | null;
        sides: Record<string, "home" | "away" | "neutral"> | null;
      } | null> = (async () => {
        if (!(sAny.home_club_id && sAny.away_club_id)) return null;
        try {
          const [{ data: clubsRows }, { data: sideRows }] = await Promise.all([
            supabase
              .from("clubs")
              .select("id, name, logo_url")
              .in("id", [sAny.home_club_id, sAny.away_club_id]),
            supabase
              .from("session_participant_sides")
              .select("user_id, side")
              .eq("session_id", data.id),
          ]);
          const byId = new Map(((clubsRows ?? []) as any[]).map((c) => [c.id, c]));
          const mk = (id: string) => {
            const c = byId.get(id);
            return c
              ? { id: c.id, name: c.name, logo_url: (c.logo_url as string) ?? null }
              : null;
          };
          let sides: Record<string, "home" | "away" | "neutral"> | null = null;
          if (sideRows) {
            sides = {};
            for (const r of sideRows as any[]) sides[r.user_id] = r.side;
          }
          return {
            home: mk(sAny.home_club_id),
            away: mk(sAny.away_club_id),
            sides,
          };
        } catch (fxErr) {
          log("warn", "club fixture hydration failed", {
            message: (fxErr as Error)?.message,
          });
          return null;
        }
      })();

      const partsAndHostPromise = Promise.all([
        auth
          ? supabase
              .from("session_participants")
              .select("id, user_id, status, joined_at, rsvp_status, rsvp_eta_min, rsvp_at, position")
              .eq("session_id", data.id)
          : Promise.resolve({ data: [], error: null }),
        supabase
          .from("profiles")
          .select("id, display_name, avatar_url, username, is_verified, verified_trigger, display_tier")
          .eq("id", session.host_id)
          .maybeSingle(),
      ]);

      const venueBadgePromise = (async (): Promise<{
        badge: import("@/lib/venues-utils").VenueBadgeKind;
        social: {
          session_count: number;
          favorite_count: number;
          recent_session_count: number;
        } | null;
      }> => {
        try {
          const { attachVenueBadges } = await import("@/lib/venue-badge.server");
          const [withBadge] = await attachVenueBadges(supabase, [session as any]);
          return {
            badge: withBadge?.venue_badge ?? null,
            social: (withBadge as any)?.venue_social ?? null,
          };
        } catch (badgeErr: any) {
          log("warn", "venue badge attach failed", {
            message: badgeErr?.message ?? String(badgeErr),
          });
          return { badge: null, social: null };
        }
      })();

      // A89: QR check-in OR eligible joined non-host review after the game.
      // The count-only RPC does not expose reviewer identities publicly.
      const reviewCountsPromise = (async (): Promise<number> => {
        try {
          const { data: counts, error: countsError } = await (supabase as any)
            .rpc("review_validated_player_counts", { _session_ids: [data.id] });
          if (countsError) {
            log("warn", "review validation aggregate unavailable", { message: countsError.message });
            return 0;
          }
          return Math.max(0, Number(counts?.[0]?.review_player_count ?? 0) || 0);
        } catch (countErr: any) {
          log("warn", "review validation aggregate failed", { message: countErr?.message ?? String(countErr) });
          return 0;
        }
      })();

      // Lazy slug backfill — guarantees every shareable URL can render as
      // the premium `/session/<slug>` form instead of leaking the raw UUID.
      // Uses the admin client so it works for any viewer, not just the host.
      const slugBackfillPromise = (async (): Promise<string | null> => {
        if (sAny.slug || !(process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY)) {
          return null;
        }
        try {
          const { uniqueSessionSlugFrom } = await import("@/lib/slug");
          const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
          const titleSeed = sAny.title?.toString().trim() || "session";
          const exists = async (candidate: string): Promise<boolean> => {
            const { data: hit } = await supabaseAdmin
              .from("sessions")
              .select("id")
              .ilike("slug", candidate)
              .neq("id", data.id)
              .maybeSingle();
            return !!hit;
          };
          const nextSlug = await uniqueSessionSlugFrom(titleSeed, exists);
          const { error: upErr } = await supabaseAdmin
            .from("sessions")
            .update({
              slug: nextSlug,
              slug_updated_at: new Date().toISOString(),
            } as never)
            .eq("id", data.id);
          if (upErr) return null;
          return nextSlug;
        } catch (slugErr) {
          log("warn", "slug backfill failed", {
            message: (slugErr as Error)?.message,
          });
          return null;
        }
      })();

      const [
        occupancy,
        [{ data: parts, error: partsError }, { data: host, error: hostError }],
        club_fixture,
        venueBadgeResult,
        reviewValidatedCount,
        nextSlug,
        { data: viewerData, error: viewerError },
      ] = await Promise.all([
        occupancyPromise,
        partsAndHostPromise,
        clubFixturePromise,
        venueBadgePromise,
        reviewCountsPromise,
        slugBackfillPromise,
        viewerLookup,
      ]);

      sAny.joined_count = occupancy.get(data.id) ?? null;
      if (nextSlug) sAny.slug = nextSlug;

      const venue_badge = venueBadgeResult.badge;
      const venue_social = venueBadgeResult.social;

      // Resolved from the verified JWT (never from input); gates payment_qr_url below.
      let viewerId: string | null = null;
      if (viewerError) {
        log("warn", "viewer lookup failed", { message: (viewerError as any).message });
      } else {
        viewerId = viewerData?.user?.id ?? null;
      }

      // View telemetry is fire-and-forget and deduplicated per viewer/session
      // (see session-view-dedupe): it must neither block the detail render nor
      // insert a row on every re-render/reload. Analytics reads it per user per
      // day, so a 30-minute window keeps every signal intact.
      if (viewerId && claimSessionView(viewerId, data.id)) {
        const viewWrite = Promise.resolve(
          supabase.from("session_views").insert({
            session_id: data.id,
            user_id: viewerId,
          }),
        )
          .then(({ error: viewError }: any) => {
            if (viewError) {
              log("warn", "session view tracking failed", {
                user_id: viewerId,
                code: viewError.code,
                message: viewError.message,
                details: viewError.details,
                hint: viewError.hint,
              });
            } else {
              log("info", "session view tracked", { user_id: viewerId });
            }
          })
          .catch((viewErr: any) => {
            log("warn", "session view tracking threw", {
              message: viewErr?.message ?? String(viewErr),
            });
          });
        try {
          const { continueAfterResponse } = await import("@/lib/worker-request-context.server");
          continueAfterResponse(viewWrite);
        } catch {
          /* the pending write still resolves best-effort */
        }
      }

      if (partsError) {
        log("warn", "participants query failed", {
          code: (partsError as any).code,
          message: partsError.message,
        });
        // A failed roster read is not an empty roster. Reuse the existing
        // retry/stale-detail state instead of showing false participation.
        return { session: null, participants: [], host: null, error: "QUERY_FAILED" };
      }
      if (hostError)
        log("warn", "host query failed", {
          code: (hostError as any).code,
          message: hostError.message,
        });

      let participants: any[] = parts ?? [];
      const hostId = sAny.host_id;

      // ── Second wave: everything that depends on the roster ───────────────
      // Host-only on purpose - session detail is readable by every participant,
      // and RLS filters rows, not columns, so the check has to be in code,
      // exactly as the payment QR block below does.
      const hostPaymentsPromise = (async (): Promise<{
        packageByUser: Map<string, number>;
        paidByUser: Map<string, { amount_cents: number; currency: string }>;
        halvesCount: number | null;
      } | null> => {
        if (!(viewerId && viewerId === hostId && participants.length > 0)) return null;
        const playerIds = participants
          .map((p: any) => p.user_id)
          .filter((id: any): id is string => typeof id === "string" && id.length > 0);
        if (!playerIds.length) return null;
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const [bookingsRes, halvesRes, paidRes] = await Promise.all([
          supabaseAdmin
            .from("session_split_halves_bookings")
            .select("user_id, halves_selected")
            .eq("session_id", data.id)
            .in("user_id", playerIds),
          supabaseAdmin
            .from("session_split_halves")
            .select("halves_count")
            .eq("session_id", data.id)
            .maybeSingle(),
          supabaseAdmin
            .from("payments")
            .select("user_id, amount_cents, currency, status")
            .eq("session_id", data.id)
            .in("user_id", playerIds)
            .in("status", ["succeeded", "pending_review"]),
        ]);
        const halvesCount = Number((halvesRes as any)?.data?.halves_count ?? 0) || null;
        const packageByUser = new Map<string, number>(
          (((bookingsRes as any)?.data ?? []) as any[]).map((b) => [
            String(b.user_id),
            Number(b.halves_selected ?? 0),
          ]),
        );
        const paidByUser = new Map<string, { amount_cents: number; currency: string }>(
          (((paidRes as any)?.data ?? []) as any[]).map((r) => [
            String(r.user_id),
            { amount_cents: Number(r.amount_cents ?? 0), currency: String(r.currency ?? "MYR") },
          ]),
        );
        return { packageByUser, paidByUser, halvesCount };
      })();

      // STD-01: the host's receiving QR encodes bank/phone identity. Never
      // include it in the public/caller-scoped projection: RLS only filters
      // rows, so a column grant would let outsiders bypass this check via the
      // Data API. Fetch with service role only after verifying the JWT and
      // host/active participation; all other viewers get null.
      const canSeePaymentQr =
        !!viewerId &&
        (viewerId === hostId ||
          participants.some(
            (p: any) =>
              p?.user_id === viewerId && (p?.status === "joined" || p?.status === "waitlist"),
          ));
      const paymentQrPromise = (async (): Promise<string | null> => {
        if (!(canSeePaymentQr && process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY)) {
          return null;
        }
        try {
          const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
          const { data: qrRow, error: qrError } = await supabaseAdmin
            .from("sessions")
            .select("payment_qr_url")
            .eq("id", data.id)
            .maybeSingle();
          if (qrError) {
            log("warn", "payment QR read failed", { code: qrError.code });
            return null;
          }
          return qrRow?.payment_qr_url ?? null;
        } catch (qrError) {
          log("warn", "payment QR read failed", { message: (qrError as Error).message });
          return null;
        }
      })();

      const userIds = Array.from(
        new Set(participants.map((p: any) => p.user_id).filter(Boolean)),
      );
      const profilesPromise =
        userIds.length > 0
          ? supabase
              .from("profiles")
              .select("id, display_name, avatar_url, username, is_verified, verified_trigger, display_tier")
              .in("id", userIds)
          : Promise.resolve({ data: [] as any[], error: null });

      const qrValidatedCount = participants.filter(
        (p: any) => p?.status === "attended" && p?.user_id && p.user_id !== hostId,
      ).length;
      const validated_attendance_count =
        sAny.status === "cancelled" ? 0 : qrValidatedCount + reviewValidatedCount;
      const is_validated_session = validated_attendance_count >= 1;

      // Cross-device idempotency for the "session validated" celebration:
      // record persists forever once shown, so it never re-fires on another
      // device or after logout. Only meaningful to the host.
      const celebrationPromise: Promise<{ data: any; error: any }> =
        is_validated_session && viewerId && viewerId === hostId
          ? Promise.resolve(
              supabase
                .from("session_validation_celebrations")
                .select("session_id")
                .eq("session_id", data.id)
                .maybeSingle(),
            ).catch((celebErr: any) => {
              log("warn", "celebration seen lookup failed", {
                message: celebErr?.message ?? String(celebErr),
              });
              return { data: null, error: null };
            })
          : Promise.resolve({ data: null, error: null });

      const [hostPayments, paymentQrValue, profilesRes, celebrationRes] = await Promise.all([
        hostPaymentsPromise,
        paymentQrPromise,
        profilesPromise,
        celebrationPromise,
      ]);

      if (hostPayments) {
        participants = participants.map((p: any) => ({
          ...p,
          package_halves: hostPayments.packageByUser.get(String(p.user_id)) ?? null,
          halves_count: hostPayments.halvesCount,
          payment: hostPayments.paidByUser.get(String(p.user_id)) ?? null,
        }));
      }

      sAny.payment_qr_url = paymentQrValue ?? null;

      if (userIds.length > 0) {
        if ((profilesRes as any).error) {
          log("warn", "profiles lookup failed", {
            code: ((profilesRes as any).error as any).code,
            message: (profilesRes as any).error.message,
          });
        } else {
          const byId = new Map((((profilesRes as any).data ?? []) as any[]).map((p: any) => [p.id, p]));
          participants = participants.map((p: any) => ({
            ...p,
            profiles: byId.get(p.user_id) ?? null,
          }));
        }
      }

      const validation_celebration_seen = !!celebrationRes?.data;

      return {
        session: {
          ...(session as any),
          venue_badge,
          venue_social,
          validated_attendance_count,
          is_validated_session,
          validation_celebration_seen,
        },
        participants,
        host: hostError ? null : host,
        club_fixture,
      };
    } catch (err: any) {
      log("error", "unhandled", { message: err?.message ?? String(err), name: err?.name });
      return { session: null, participants: [], host: null, error: "SERVICE_FAILED" };
    }
  });

/**
 * Host-only, cross-device idempotency guard for the "session validated"
 * celebration. Inserts one row per session; RLS confines writes to the host
 * of that session. Safe to call multiple times — unique PK makes repeat
 * inserts a no-op.
 */
export const markSessionValidationCelebrationSeen = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { session_id: string }) =>
    z.object({ session_id: z.string().uuid() }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as any;
    // Verify caller is the host of this session (RLS also enforces it).
    const { data: sess } = await supabase
      .from("sessions")
      .select("host_id")
      .eq("id", data.session_id)
      .maybeSingle();
    if (!sess || sess.host_id !== userId) return { ok: false, first_time: false };
    // Pre-check so we can report first-time to the caller (needed for
    // one-shot analytics). Race-safe: the unique PK still makes the upsert
    // idempotent if two devices land here at the same moment.
    const { data: existing } = await supabase
      .from("session_validation_celebrations")
      .select("session_id")
      .eq("session_id", data.session_id)
      .maybeSingle();
    const first_time = !existing;
    const { error } = await supabase
      .from("session_validation_celebrations")
      .upsert(
        { session_id: data.session_id, host_id: userId },
        { onConflict: "session_id", ignoreDuplicates: true },
      );
    if (error) return { ok: false, first_time: false, error: error.message };
    return { ok: true, first_time };
  });

export const listMySessions = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { scope?: "upcoming" | "past" }) =>
    z.object({ scope: z.enum(["upcoming", "past"]).default("upcoming") }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as any;
    const cmp = data.scope === "past" ? "lt" : "gte";
    const { data: hosting } = await supabase
      .from("sessions")
      .select(SESSION_LIST_WITH_SPORT)
      [cmp]("start_at", new Date().toISOString())
      .eq("host_id", userId);
    const { data: parts } = await supabase
      .from("session_participants")
      .select(RELATED_SESSION_LIST_SELECT)
      .eq("user_id", userId)
      .in("status", ["joined", "attended"]);
    const joined = (parts ?? [])
      .map((p: any) => p.session)
      .filter((s: any) => {
        if (!s) return false;
        const t = new Date(s.start_at).getTime();
        const now = Date.now();
        return data.scope === "past" ? t < now : t >= now;
      });

    // Attach fair validation flags (≥1 non-host attended) to every session
    // so cards render the Validated chip consistently.
    const allSessions = [...(hosting ?? []), ...joined] as any[];
    const sessionIds = Array.from(new Set(allSessions.map((s) => s?.id).filter(Boolean)));
    const hostBySession = new Map<string, string>(allSessions.map((s) => [s.id, s.host_id]));
    const validatedCount = new Map<string, number>();
    if (sessionIds.length > 0) {
      const { data: attended } = await supabase
        .from("session_participants")
        .select("session_id, user_id")
        .in("session_id", sessionIds)
        .eq("status", "attended");
      for (const row of (attended ?? []) as any[]) {
        const host = hostBySession.get(row.session_id);
        if (!row.user_id || row.user_id === host) continue;
        validatedCount.set(row.session_id, (validatedCount.get(row.session_id) ?? 0) + 1);
      }
      for (let from = 0; from < sessionIds.length; from += 200) {
        const { data: reviews, error: reviewCountError } = await (supabase as any)
          .rpc("review_validated_player_counts", { _session_ids: sessionIds.slice(from, from + 200) });
        if (reviewCountError) {
          console.warn("[session-validation] review count failed", reviewCountError.message);
          break;
        }
        for (const row of (reviews ?? []) as any[]) {
          validatedCount.set(row.session_id,
            (validatedCount.get(row.session_id) ?? 0) + Math.max(0, Number(row.review_player_count ?? 0)));
        }
      }
    }
    const withFlags = (s: any) => {
      const count = s?.status === "cancelled" ? 0 : (validatedCount.get(s?.id) ?? 0);
      return { ...s, validated_attendance_count: count, is_validated_session: count >= 1 };
    };
    return {
      hosting: (hosting ?? []).map(withFlags),
      joined: joined.map(withFlags),
    };
  });

function haversine(lat1: number, lng1: number, lat2: number, lng2: number) {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
  return Math.round(2 * R * Math.asin(Math.sqrt(a)) * 10) / 10;
}

// ===== Sport-specific settings (host-editable) =====

const SportSettingsInput = z.object({
  id: z.string().uuid(),
  sport_settings: z
    .record(
      z
        .string()
        .min(1)
        .max(48)
        .regex(/^[a-z0-9_]+$/i),
      z.union([z.string().max(48), z.boolean(), z.array(z.string().max(48)).max(16)]),
    )
    .default({}),
});

/**
 * Host-only: replace the session's sport_settings jsonb. Sanitized + validated
 * against SPORT_SETTINGS so we never persist invalid combinations. Used by
 * the Settings edit screen at /sessions_/$sessionId/settings.
 */
export const updateSessionSportSettings = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: z.infer<typeof SportSettingsInput>) => SportSettingsInput.parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as any;
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const admin = supabaseAdmin as any;

    // Resolve sport name for validation/sanitization (read-only, non-audited).
    const { data: sess, error: sErr } = await admin
      .from("sessions")
      .select("host_id, sport_id")
      .eq("id", data.id)
      .maybeSingle();
    if (sErr) throw new Error(sErr.message);
    if (!sess) throw new Error("Session not found");
    if (sess.host_id !== userId) throw new Error("Only the host can edit settings");

    let sportName: string | null = null;
    if (sess.sport_id) {
      const { data: sportRow } = await admin
        .from("sports")
        .select("name")
        .eq("id", sess.sport_id)
        .maybeSingle();
      sportName = sportRow?.name ?? null;
    }

    const errors = validateSportSettings(sportName, data.sport_settings);
    if (Object.keys(errors).length) {
      throw new Error("Invalid sport settings: " + Object.values(errors).join("; "));
    }
    const cleaned = sanitizeSportSettings(sportName, data.sport_settings);

    const { data: prevRow, error: prevErr } = await admin
      .from("sessions")
      .select("sport_settings")
      .eq("id", data.id)
      .maybeSingle();
    if (prevErr) throw new Error(prevErr.message);
    const prevSettings = (prevRow?.sport_settings ?? {}) as Record<string, unknown>;
    const changed = JSON.stringify(prevSettings) !== JSON.stringify(cleaned);
    if (!changed) return { ok: true, sport_settings: cleaned, changed: false };

    const { error: updateErr } = await admin
      .from("sessions")
      .update({ sport_settings: cleaned } as any)
      .eq("id", data.id)
      .eq("host_id", userId);
    if (updateErr) throw new Error(updateErr.message);

    const changedKeys = Array.from(
      new Set([...Object.keys(prevSettings), ...Object.keys(cleaned)]),
    ).filter((key) => JSON.stringify(prevSettings[key]) !== JSON.stringify(cleaned[key]));
    const { error: logErr } = await admin.from("session_change_log").insert({
      session_id: data.id,
      actor_id: userId,
      field: "sport_settings",
      prev_value: changedKeys.join(",") || null,
      new_value: changedKeys.join(",") || null,
      summary: `Sport settings updated (${changedKeys.length} field${changedKeys.length === 1 ? "" : "s"}).`,
      priority: "low",
    });
    if (logErr) throw new Error(logErr.message);
    return { ok: true, sport_settings: cleaned, changed: true };
  });

// ===== Privacy & Invite management =====

const PrivacyInput = z.object({
  id: z.string().uuid(),
  visibility: z.enum(["public", "private", "club", "unlisted"]).optional(),
  club_id: z.string().uuid().nullable().optional(),
});

export const updateSessionPrivacy = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: z.infer<typeof PrivacyInput>) => PrivacyInput.parse(d))
  .handler(async ({ data, context }) => {
    const { supabase } = context as any;
    const setVisibility = data.visibility !== undefined;
    const setClubId = data.club_id !== undefined;
    if (!setVisibility && !setClubId) return { ok: true, changed: false };

    // Atomic: RPC does auth.uid() actor + host check + per-field diff +
    // update + session_change_log inserts in one transaction. Audit failure
    // rolls back the whole change.
    const { data: rpcRes, error: rpcErr } = await supabase.rpc(
      "update_session_privacy_with_audit",
      {
        _session_id: data.id,
        _visibility: setVisibility ? data.visibility : null,
        _club_id: setClubId ? data.club_id : null,
        _set_visibility: setVisibility,
        _set_club_id: setClubId,
      },
    );
    if (rpcErr) throw new Error(rpcErr.message);
    return { ok: true, changed: (rpcRes as any)?.changed === true };
  });

const CreateInviteInput = z.object({
  session_id: z.string().uuid(),
  mode: z.enum(["link", "user"]),
  invited_user_id: z.string().uuid().optional().nullable(),
  expires_in_days: z.number().int().min(1).max(90).optional().nullable(),
});

export const createSessionInvite = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: z.infer<typeof CreateInviteInput>) => CreateInviteInput.parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as any;
    // Authorize: must be host
    const { data: sess } = await supabase
      .from("sessions")
      .select("host_id, joins_locked, status")
      .eq("id", data.session_id)
      .single();
    if (!sess || sess.host_id !== userId) throw new Error("Only the host can create invites");
    // Lock/cancel gate — mirrors the invite UI exactly (session-lock-copy).
    if (sess.status === "cancelled") throw new Error(LOCK_REASONS.cancelled.createInvite);
    if (sess.joins_locked) throw new Error(LOCK_REASONS.locked.createInvite);

    const row: Record<string, unknown> = {
      session_id: data.session_id,
      created_by: userId,
    };
    if (data.mode === "link") {
      // 24-char URL-safe token
      const bytes = new Uint8Array(18);
      crypto.getRandomValues(bytes);
      row.token = Buffer.from(bytes).toString("base64url");
    } else {
      if (!data.invited_user_id) throw new Error("invited_user_id required");
      row.invited_user_id = data.invited_user_id;
    }
    if (data.expires_in_days) {
      row.expires_at = new Date(Date.now() + data.expires_in_days * 86400_000).toISOString();
    }
    const { data: inv, error } = await supabase
      .from("session_invites")
      .insert(row)
      .select("*")
      .single();
    if (error) throw new Error(error.message);
    return inv;
  });

/**
 * Host-only: ensure a primary, non-revoked, non-expired link-mode invite
 * exists for the session and return its plaintext token + expiry. Used
 * by the Share Sheet so non-PUBLIC sessions (private / club / unlisted)
 * can always emit the canonical `/invite/<TOKEN>` share URL instead of
 * leaking `/sessions/<uuid>` as a fallback.
 *
 * Idempotent: reuses the most recent active token rather than minting a
 * new one on every render. Expired or revoked tokens are filtered out
 * server-side, so a refetch automatically mints a fresh link if the
 * previous one lapsed.
 *
 * Pass `{ rotate: true }` to revoke ALL currently active link-mode
 * tokens for this session before minting a fresh one — used by the
 * host's "Rotate invite link" control to retire a leaked or stale URL.
 */
export const ensureSessionShareInvite = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { session_id: string; rotate?: boolean }) =>
    z
      .object({
        session_id: z.string().uuid(),
        rotate: z.boolean().optional(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as any;

    const { data: sess } = await supabase
      .from("sessions")
      .select("host_id, visibility, joins_locked, status")
      .eq("id", data.session_id)
      .maybeSingle();
    if (!sess) throw new Error("Session not found");
    if (sess.host_id !== userId) {
      throw new Error("Only the host can mint share invites");
    }
    if (sess.status === "cancelled") throw new Error(LOCK_REASONS.cancelled.shareInvite);
    if (sess.joins_locked) throw new Error(LOCK_REASONS.locked.shareInvite);

    const nowIso = new Date().toISOString();

    // Rotation path: revoke every active link-mode token so existing
    // copies of the URL die immediately, then mint a fresh primary.
    if (data.rotate) {
      const { error: revokeErr } = await supabase
        .from("session_invites")
        .update({ revoked_at: nowIso, revoked_by: userId })
        .eq("session_id", data.session_id)
        .is("invited_user_id", null)
        .is("revoked_at", null);
      if (revokeErr) throw new Error(revokeErr.message);
    } else {
      const { data: existing } = await supabase
        .from("session_invites")
        .select("token, expires_at, revoked_at")
        .eq("session_id", data.session_id)
        .is("invited_user_id", null)
        .is("revoked_at", null)
        .or(`expires_at.is.null,expires_at.gt.${nowIso}`)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (existing?.token) {
        return {
          token: existing.token as string,
          expires_at: (existing.expires_at as string | null) ?? null,
          rotated: false,
        };
      }
    }

    const bytes = new Uint8Array(18);
    crypto.getRandomValues(bytes);
    const token = Buffer.from(bytes).toString("base64url");
    const expiresAt = new Date(Date.now() + 30 * 86400_000).toISOString();
    const { error } = await supabase.from("session_invites").insert({
      session_id: data.session_id,
      created_by: userId,
      token,
      // 30-day rolling TTL — the host can revoke from the invite vault.
      expires_at: expiresAt,
    });
    if (error) throw new Error(error.message);
    return { token, expires_at: expiresAt, rotated: !!data.rotate };
  });

/**
 * Access-checked: return the current active link-mode invite TOKEN for a
 * session to any viewer who already has access (host, joined participant,
 * holder of a personal invite, or club member for club-gated sessions).
 *
 * If the caller is the HOST and no active token exists yet, it is minted
 * (idempotent). For non-host viewers we never mint — we only surface the
 * existing host-issued share token. This is what lets the player-side
 * share sheet emit `/invite/<TOKEN>` for gated sessions instead of
 * falling back to `/sessions/<uuid>`.
 *
 * Returns `{ token: null }` when no token is available (e.g. host hasn't
 * minted one and the viewer isn't the host) so the caller can degrade
 * gracefully.
 */
export const getSessionShareInvite = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { session_id: string }) =>
    z.object({ session_id: z.string().uuid() }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as any;

    const { data: sess } = await supabase
      .from("sessions")
      .select("host_id, club_id, visibility")
      .eq("id", data.session_id)
      .maybeSingle();
    if (!sess) return { token: null as string | null };

    const isHost = sess.host_id === userId;

    // Access check (only matters for non-public sessions; for public we
    // always allow surfacing the token since the URL itself is public).
    let hasAccess = isHost || (sess.visibility ?? "public") === "public";
    if (!hasAccess) {
      const { data: part } = await supabase
        .from("session_participants")
        .select("id")
        .eq("session_id", data.session_id)
        .eq("user_id", userId)
        .limit(1)
        .maybeSingle();
      if (part) hasAccess = true;
    }
    if (!hasAccess) {
      try {
        const { data: hi } = await supabase.rpc("has_session_invite", {
          _session_id: data.session_id,
          _user_id: userId,
        });
        if (hi) hasAccess = true;
      } catch {
        /* ignore */
      }
    }
    if (!hasAccess && sess.club_id) {
      try {
        const { data: ic } = await supabase.rpc("is_club_member", {
          _club_id: sess.club_id,
          _user_id: userId,
        });
        if (ic) hasAccess = true;
      } catch {
        /* ignore */
      }
    }
    if (!hasAccess) return { token: null as string | null };

    const nowIso = new Date().toISOString();
    const { data: existing } = await supabase
      .from("session_invites")
      .select("token")
      .eq("session_id", data.session_id)
      .is("invited_user_id", null)
      .is("revoked_at", null)
      .or(`expires_at.is.null,expires_at.gt.${nowIso}`)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (existing?.token) return { token: existing.token as string };

    if (!isHost) return { token: null as string | null };

    // Host fallback — mint a fresh primary link-mode token.
    const bytes = new Uint8Array(18);
    crypto.getRandomValues(bytes);
    const token = Buffer.from(bytes).toString("base64url");
    const { error } = await supabase.from("session_invites").insert({
      session_id: data.session_id,
      created_by: userId,
      token,
      expires_at: new Date(Date.now() + 30 * 86400_000).toISOString(),
    });
    if (error) throw new Error(error.message);
    return { token };
  });

export const listSessionInvites = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { session_id: string }) =>
    z.object({ session_id: z.string().uuid() }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase } = context as any;
    const { data: rows, error } = await supabase
      .from("session_invites")
      .select(
        "id, token, invited_user_id, expires_at, revoked_at, revoked_by, last_used_at, used_count, created_at, created_by",
      )
      .eq("session_id", data.session_id)
      .order("created_at", { ascending: false });
    if (error) throw new Error(error.message);
    const userIds = Array.from(
      new Set(
        (rows ?? []).flatMap((r: any) =>
          [r.invited_user_id, r.created_by, r.revoked_by].filter(Boolean),
        ),
      ),
    );
    let profilesById: Record<string, any> = {};
    if (userIds.length) {
      const { data: profs } = await supabase
        .from("profiles")
        .select("id, display_name, username, avatar_url")
        .in("id", userIds);
      profilesById = Object.fromEntries((profs ?? []).map((p: any) => [p.id, p]));
    }
    return (rows ?? []).map((r: any) => ({
      ...r,
      profiles: r.invited_user_id ? (profilesById[r.invited_user_id] ?? null) : null,
      creator: r.created_by ? (profilesById[r.created_by] ?? null) : null,
      revoker: r.revoked_by ? (profilesById[r.revoked_by] ?? null) : null,
    }));
  });

export const revokeSessionInvite = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { id: string }) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as any;
    const { data: inv, error: lookupErr } = await supabase
      .from("session_invites")
      .select("session_id, sessions:session_id(host_id)")
      .eq("id", data.id)
      .maybeSingle();
    if (lookupErr) throw new Error(lookupErr.message);
    if (!inv) throw new Error("Invite not found");
    const hostId = (inv as any).sessions?.host_id;
    if (!hostId || hostId !== userId) {
      throw new Error("Only the host can revoke invites");
    }
    const { error } = await supabase
      .from("session_invites")
      .update({ revoked_at: new Date().toISOString(), revoked_by: userId })
      .eq("id", data.id);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const lookupSessionByToken = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { token: string }) =>
    z.object({ token: z.string().min(8).max(120) }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase } = context as any;
    const { data: rows, error } = await supabase.rpc("get_session_by_invite_token", {
      _token: data.token,
    });
    if (error) throw new Error(error.message);
    return Array.isArray(rows) ? (rows[0] ?? null) : rows;
  });

export const redeemSessionInvite = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { token: string }) =>
    z.object({ token: z.string().min(8).max(120) }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase } = context as any;
    const { data: sid, error } = await supabase.rpc("redeem_session_invite", {
      _token: data.token,
    });
    if (error) throw new Error(error.message);
    return { session_id: sid as string };
  });

/* ─────────── Session Access Requests (Open vs Private gating) ─────────── */

export const requestSessionAccess = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { session_id: string; message?: string | null }) =>
    z
      .object({
        session_id: z.string().uuid(),
        message: z.string().max(500).optional().nullable(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as any;
    const { data: sess, error: sErr } = await supabase
      .from("sessions")
      .select("id, host_id, title")
      .eq("id", data.session_id)
      .maybeSingle();
    if (sErr) throw new Error(sErr.message);
    if (!sess) throw new Error("Session not found");
    if (sess.host_id === userId) throw new Error("You are the host");

    const { data: row, error } = await supabase
      .from("session_access_requests")
      .upsert(
        {
          session_id: data.session_id,
          user_id: userId,
          message: data.message ?? null,
          status: "pending",
        },
        { onConflict: "session_id,user_id" },
      )
      .select("*")
      .single();
    if (error) throw new Error(error.message);

    // Look up the requester's display name so the notification reads
    // "Alex requested access" instead of a generic title.
    const { data: prof } = await supabase
      .from("profiles")
      .select("display_name, username")
      .eq("id", userId)
      .maybeSingle();
    const requesterName = (prof as any)?.display_name ?? (prof as any)?.username ?? "Someone";

    await notifyCustomerBestEffort(serviceNotifier, {
      userId: sess.host_id,
      type: "session_access_request",
      title: `${requesterName} requested access`,
      body: sess.title,
      link: `/sessions/${data.session_id}`,
      logTag: "requestSessionAccess.host",
    });
    try {
      const { notifyUsers } = await import("@/lib/notify.server");
      await notifyUsers({
        userIds: [sess.host_id],
        category: "sessions",
        title: `${requesterName} requested access`,
        body: sess.title ?? "Tap to review the request.",
        url: `/sessions/${data.session_id}/requests`,
        source: "sessions.requestSessionAccess",
        event: "session_join_request_received",
        dedupeKey: `session_access_request:${data.session_id}:${userId}`,
      });
    } catch (e) {
      console.warn("[requestSessionAccess] notify failed", (e as Error).message);
    }
    return row;
  });

export const getMySessionAccessRequest = createServerFn({ method: "POST" })
  .inputValidator((d: { session_id: string }) =>
    z.object({ session_id: z.string().uuid() }).parse(d),
  )
  .handler(async ({ data }) => {
    const auth = await getCallerSupabase("getMySessionAccessRequest", {
      session_id: data.session_id,
    });
    if ("error" in auth) return { status: null, error: auth.error, message: auth.message };
    const { supabase, userId } = auth;
    const { data: row, error } = await supabase
      .from("session_access_requests")
      .select("id, status, message, created_at, decided_at")
      .eq("session_id", data.session_id)
      .eq("user_id", userId)
      .maybeSingle();
    if (error) {
      console.error(
        JSON.stringify({
          fn: "getMySessionAccessRequest",
          level: "error",
          msg: "query failed",
          sessionId: data.session_id,
          userId,
          code: (error as any).code,
          message: error.message,
        }),
      );
      return { status: null, error: "QUERY_FAILED", message: error.message };
    }
    return row;
  });

async function resolveSessionSeriesKey(supabase: any, id: string) {
  const { data: row, error } = await supabase
    .from("sessions")
    .select("id, title, parent_session_id, recurrence_rule, status")
    .eq("id", id)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!row) return null;
  const r = row as any;
  const key: string | null = r.parent_session_id ?? (r.recurrence_rule ? r.id : null);
  return { row: r, key };
}

/**
 * How many scheduled occurrences this session's weekly series still has.
 *
 * Product note (do not read a single-occurrence series as a bug): on the free
 * hosting tier a recurring series only ever holds ONE scheduled occurrence —
 * the wizard's own copy says "Free recurring series auto-schedule 1 game at a
 * time after each game ends", and `create_session_series` therefore returns no
 * additional rows. For a free host the cancel dialog correctly shows the plain
 * single-session confirm, because there is nothing else in the series to
 * cancel. The two-choice dialog ("this session only" vs "all N sessions")
 * appears once a series really does hold two or more scheduled occurrences,
 * which in practice means a paid (ILWIR+) series or a legacy auto-created one.
 */
export const getSessionSeriesInfo = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { id: string }) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabase } = context as any;
    const info = await resolveSessionSeriesKey(supabase, data.id);
    if (!info) return { inSeries: false, seriesId: null, scheduledCount: 0, otherCount: 0 };
    if (!info.key) return { inSeries: false, seriesId: null, scheduledCount: 1, otherCount: 0 };
    const { data: rows, error } = await supabase
      .from("sessions")
      .select("id, status")
      .or(`id.eq.${info.key},parent_session_id.eq.${info.key}`);
    if (error) throw new Error(error.message);
    const scheduled = ((rows ?? []) as Array<{ id: string; status: string }>).filter(
      (r) => r.status === "scheduled",
    );
    return {
      inSeries: true,
      seriesId: info.key,
      scheduledCount: scheduled.length,
      otherCount: Math.max(0, scheduled.length - 1),
    };
  });

/** Cancel every scheduled occurrence in the session's weekly series. */
export const cancelSessionSeries = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { id: string }) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const info = await resolveSessionSeriesKey(supabase, data.id);
    if (!info) {
      const e: any = new Error("Session not found");
      e.status = 404;
      throw e;
    }
    const key = info.key;
    let targets: Array<{ id: string; title: string | null }> = [];
    if (!key) {
      targets = [{ id: info.row.id, title: info.row.title ?? null }];
    } else {
      const { data: rows, error } = await supabase
        .from("sessions")
        .select("id, title, status")
        .or(`id.eq.${key},parent_session_id.eq.${key}`);
      if (error) throw new Error(error.message);
      targets = ((rows ?? []) as Array<{ id: string; title: string | null; status: string }>)
        .filter((r) => r.status === "scheduled")
        .map((r) => ({ id: r.id, title: r.title ?? null }));
      // The session being cancelled always comes first.
      targets.sort((a, b) => (a.id === data.id ? -1 : b.id === data.id ? 1 : 0));
    }

    const cancelledIds: string[] = [];
    for (const t of targets) {
      const { data: rpcRes, error: rpcErr } = await supabase.rpc("cancel_session_with_audit", {
        _session_id: t.id,
      });
      if (rpcErr) {
        const msg = rpcErr.message ?? "Cancel failed";
        // If nothing has been cancelled yet, surface the real reason.
        if (!cancelledIds.length) {
          const e: any = new Error(msg);
          if (/Only the host/i.test(msg)) e.status = 403;
          else if (/Session not found/i.test(msg)) e.status = 404;
          throw e;
        }
        console.warn("[cancelSessionSeries] partial cancel failed", msg);
        break;
      }
      if ((rpcRes as any)?.changed === true) cancelledIds.push(t.id);
      try {
        const { data: parts } = await supabase
          .from("session_participants")
          .select("user_id")
          .eq("session_id", t.id)
          .in("status", ["joined", "attended", "waitlist"]);
        const recipients: string[] = Array.from(
          new Set(
            ((parts ?? []) as Array<{ user_id: string }>)
              .map((p) => p.user_id)
              .filter((id): id is string => !!id && id !== userId),
          ),
        );
        if (recipients.length) {
          const { notifyUsers } = await import("@/lib/notify.server");
          await notifyUsers({
            userIds: recipients,
            category: "sessions",
            title: "Session cancelled",
            body: `${t.title ?? "A session you joined"} was cancelled by the host.`,
            url: `/sessions/${t.id}`,
            source: "sessions.cancelSessionSeries",
            event: "session_cancelled",
            dedupeKey: `session_cancelled:${t.id}`,
          });
        }
      } catch (e) {
        console.warn("[cancelSessionSeries] notify failed", (e as Error).message);
      }
    }

    try {
      const { invalidateEdgeCache } = await import("@/lib/edge-cache");
      invalidateEdgeCache(["sessions:public"]);
    } catch {
      /* cache invalidation is best-effort */
    }

    return { ok: true, cancelledCount: cancelledIds.length };
  });

export const cancelSessionAccessRequest = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { session_id: string }) =>
    z.object({ session_id: z.string().uuid() }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as any;
    const { error } = await supabase
      .from("session_access_requests")
      .update({ status: "cancelled", decided_at: new Date().toISOString() })
      .eq("session_id", data.session_id)
      .eq("user_id", userId)
      .eq("status", "pending");
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const listSessionAccessRequests = createServerFn({ method: "GET" })
  .inputValidator((d: { session_id: string }) =>
    z.object({ session_id: z.string().uuid() }).parse(d),
  )
  .handler(async ({ data }) => {
    const auth = await getCallerSupabase("listSessionAccessRequests", {
      session_id: data.session_id,
    });
    if ("error" in auth) return [];
    const { supabase, userId } = auth;

    const { data: sess, error: sessError } = await supabase
      .from("sessions")
      .select("host_id")
      .eq("id", data.session_id)
      .maybeSingle();
    if (sessError) {
      throw new Error(`listSessionAccessRequests: session lookup failed — ${sessError.message}`);
    }
    if (!sess) return [];
    if (sess.host_id !== userId) return [];

    const { data: rows, error } = await supabase
      .from("session_access_requests")
      .select("id, user_id, status, message, created_at, decided_at")
      .eq("session_id", data.session_id)
      .order("created_at", { ascending: false });
    if (error) {
      throw new Error(`listSessionAccessRequests: request query failed — ${error.message}`);
    }
    if (!rows || rows.length === 0) return [];

    const ids = Array.from(new Set(rows.map((r: any) => r.user_id)));
    const { data: profs, error: profErr } = await supabase
      .from("profiles")
      .select("id, display_name, avatar_url, username")
      .in("id", ids);
    if (profErr) {
      throw new Error(`listSessionAccessRequests: profile lookup failed — ${profErr.message}`);
    }
    const byId = new Map((profs ?? []).map((p: any) => [p.id, p]));

    return rows.map((r: any) => ({
      ...r,
      profiles: byId.get(r.user_id) ?? null,
    }));
  });

/** Conversion metrics for a Request Approval session. Host-only.
 * Optional range_days narrows the metrics to recent activity and powers the
 * sparkline series for approved-rate / drop-off-rate over time. */
export const getSessionAccessStats = createServerFn({ method: "POST" })
  .inputValidator((d: { session_id: string; range_days?: number | null }) =>
    z
      .object({
        session_id: z.string().uuid(),
        range_days: z.number().int().min(1).max(365).optional().nullable(),
      })
      .parse(d),
  )
  .handler(async ({ data }) => {
    const empty = {
      total: 0,
      pending: 0,
      approved: 0,
      rejected: 0,
      cancelled: 0,
      approved_rate: 0,
      drop_off_rate: 0,
      range_days: data.range_days ?? null,
      series: [] as Array<{
        day: string;
        approved_rate: number;
        drop_off_rate: number;
        total: number;
      }>,
    };
    const auth = await getCallerSupabase("getSessionAccessStats", { session_id: data.session_id });
    if ("error" in auth) return empty;
    const { supabase, userId } = auth;
    const { data: sess } = await supabase
      .from("sessions")
      .select("host_id")
      .eq("id", data.session_id)
      .maybeSingle();
    if (!sess || sess.host_id !== userId) return empty;
    let q = supabase
      .from("session_access_requests")
      .select("status, created_at")
      .eq("session_id", data.session_id);
    if (data.range_days && data.range_days > 0) {
      const since = new Date(Date.now() - data.range_days * 24 * 3600 * 1000).toISOString();
      q = q.gte("created_at", since);
    }
    const { data: rows, error } = await q;
    if (error) return empty;
    const counts = { pending: 0, approved: 0, rejected: 0, cancelled: 0 };
    for (const r of rows ?? []) {
      const k = (r as any).status as keyof typeof counts;
      if (k in counts) counts[k] += 1;
    }
    const total = counts.pending + counts.approved + counts.rejected + counts.cancelled;
    const decided = counts.approved + counts.rejected;

    // Build a daily series across the selected window (default 14 days when "all")
    // so the sparkline always renders ~10-30 buckets even without an explicit range.
    const days = data.range_days && data.range_days > 0 ? data.range_days : 14;
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const buckets = new Map<
      string,
      { approved: number; rejected: number; cancelled: number; pending: number }
    >();
    for (let i = days - 1; i >= 0; i -= 1) {
      const d = new Date(today);
      d.setDate(d.getDate() - i);
      const key = d.toISOString().slice(0, 10);
      buckets.set(key, { approved: 0, rejected: 0, cancelled: 0, pending: 0 });
    }
    for (const r of rows ?? []) {
      const key = ((r as any).created_at as string).slice(0, 10);
      const b = buckets.get(key);
      if (!b) continue;
      const k = (r as any).status as keyof typeof b;
      if (k in b) b[k] += 1;
    }
    const series = Array.from(buckets.entries()).map(([day, b]) => {
      const t = b.approved + b.rejected + b.cancelled + b.pending;
      const dec = b.approved + b.rejected;
      return {
        day,
        approved_rate: dec > 0 ? b.approved / dec : 0,
        drop_off_rate: t > 0 ? b.cancelled / t : 0,
        total: t,
      };
    });

    return {
      total,
      ...counts,
      approved_rate: decided > 0 ? counts.approved / decided : 0,
      drop_off_rate: total > 0 ? counts.cancelled / total : 0,
      range_days: data.range_days ?? null,
      series,
    };
  });

/** Bulk approve or reject every pending access request for a session.
 * Host-only. Sends a notification per affected requester. */
export const decideAllPendingSessionAccessRequests = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { session_id: string; decision: "approved" | "rejected" }) =>
    z
      .object({
        session_id: z.string().uuid(),
        decision: z.enum(["approved", "rejected"]),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as any;

    // PART 5B: atomic bulk decide + per-request audit inside one SECURITY
    // DEFINER RPC (migration 20260703-154534). Host ownership re-checked
    // server-side; audit rows and status updates share one transaction.
    const { data: rpcResult, error: rpcErr } = await supabase.rpc(
      "decide_all_pending_session_access_requests_with_audit",
      { _session_id: data.session_id, _decision: data.decision },
    );
    if (rpcErr) {
      const raw = String(rpcErr.message || "");
      if (raw.includes("not_authenticated")) throw new Error("Sign in required");
      if (raw.includes("not_host")) throw new Error("Only the host can decide access requests");
      if (raw.includes("session_not_found")) throw new Error("Session not found");
      throw new Error(rpcErr.message);
    }

    const changedRows: Array<{ request_id: string; requester_id: string }> =
      (rpcResult as any)?.changed ?? [];
    const count = changedRows.length;
    if (count === 0) return { ok: true, count: 0 };

    // Post-commit notifications only. If notification best-effort fails,
    // audit + decision are already durable — no rollback needed.
    const { data: sess } = await supabase
      .from("sessions")
      .select("title")
      .eq("id", data.session_id)
      .maybeSingle();
    const { data: hostProf } = await supabase
      .from("profiles")
      .select("display_name, username")
      .eq("id", userId)
      .maybeSingle();
    const hostName = (hostProf as any)?.display_name ?? (hostProf as any)?.username ?? "the host";
    const title =
      data.decision === "approved"
        ? `Access approved by ${hostName}`
        : `Access declined by ${hostName}`;
    const sessTitle = (sess as any)?.title ?? "";

    await Promise.all(
      changedRows.map((r) =>
        notifyCustomerBestEffort(serviceNotifier, {
          userId: r.requester_id,
          type: "session_access_decision",
          title,
          body: sessTitle,
          link: `/sessions/${data.session_id}`,
          logTag: "decideAllPending.requester",
        }),
      ),
    );
    try {
      const { notifyUsers } = await import("@/lib/notify.server");
      await notifyUsers({
        userIds: changedRows.map((r) => r.requester_id),
        category: "sessions",
        title,
        body: sessTitle,
        url: `/sessions/${data.session_id}`,
        source: "sessions.decideAllPending",
        event: "session_join_request_decided",
        dedupeKey: `session_access_decision:${data.session_id}:bulk:${data.decision}`,
      });
    } catch (e) {
      console.warn("[decideAll] notify failed", (e as Error).message);
    }
    return { ok: true, count };
  });

export const decideSessionAccessRequest = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { request_id: string; decision: "approved" | "rejected" }) =>
    z
      .object({
        request_id: z.string().uuid(),
        decision: z.enum(["approved", "rejected"]),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as any;

    // PART 5B: atomic decision + audit inside one SECURITY DEFINER RPC
    // (migration 20260703-154534). Host ownership re-checked server-side.
    const { data: rpcResult, error: rpcErr } = await supabase.rpc(
      "decide_session_access_request_with_audit",
      { _request_id: data.request_id, _decision: data.decision },
    );
    if (rpcErr) {
      const raw = String(rpcErr.message || "");
      if (raw.includes("not_authenticated")) throw new Error("Sign in required");
      if (raw.includes("not_host")) throw new Error("Only the host can decide access requests");
      if (raw.includes("request_not_found")) throw new Error("Request not found");
      if (raw.includes("invalid_decision")) throw new Error("Invalid decision");
      throw new Error(rpcErr.message);
    }

    const changed = !!(rpcResult as any)?.changed;
    const requesterId = (rpcResult as any)?.requester_id as string | undefined;
    const sessionId = (rpcResult as any)?.session_id as string | undefined;

    // Idempotent already-decided path: no duplicate notification.
    if (!changed || !requesterId || !sessionId) {
      return { ok: true, changed: false };
    }

    // Post-commit notifications only.
    const { data: sess } = await supabase
      .from("sessions")
      .select("title")
      .eq("id", sessionId)
      .maybeSingle();
    const { data: hostProf } = await supabase
      .from("profiles")
      .select("display_name, username")
      .eq("id", userId)
      .maybeSingle();
    const hostName = (hostProf as any)?.display_name ?? (hostProf as any)?.username ?? "the host";
    const sessTitle = (sess as any)?.title ?? "";
    const decisionTitle =
      data.decision === "approved"
        ? `Access approved by ${hostName}`
        : `Access declined by ${hostName}`;

    await notifyCustomerBestEffort(serviceNotifier, {
      userId: requesterId,
      type: "session_access_decision",
      title: decisionTitle,
      body: sessTitle,
      link: `/sessions/${sessionId}`,
      logTag: "decideAccessRequest.requester",
    });
    try {
      const { notifyUsers } = await import("@/lib/notify.server");
      await notifyUsers({
        userIds: [requesterId],
        category: "sessions",
        title: decisionTitle,
        body: sessTitle,
        url: `/sessions/${sessionId}`,
        source: "sessions.decideAccessRequest",
        event: "session_join_request_decided",
        dedupeKey: `session_access_decision:${data.request_id}:${data.decision}`,
      });
    } catch (e) {
      console.warn("[decideAccessRequest] notify failed", (e as Error).message);
    }
    return { ok: true, changed: true };
  });

export const listMyAccessRequests = createServerFn({ method: "POST" })
  .inputValidator((d: { limit?: number }) =>
    z.object({ limit: z.number().int().min(1).max(100).default(50) }).parse(d),
  )
  .handler(async ({ data }) => {
    try {
      const auth = await getCallerSupabase("listMyAccessRequests", { limit: data.limit });
      if ("error" in auth) return [];
      const { supabase, userId } = auth;
      const { data: rows, error } = await supabase
        .from("session_access_requests")
        .select(
          "id, session_id, status, message, created_at, decided_at, sessions:session_id(title, start_at, host_id)",
        )
        .eq("user_id", userId)
        .order("created_at", { ascending: false })
        .limit(data.limit);
      if (error) {
        console.error(
          JSON.stringify({
            fn: "listMyAccessRequests",
            level: "error",
            msg: "query failed",
            code: (error as any).code,
            message: error.message,
          }),
        );
        return [];
      }
      return rows ?? [];
    } catch (err: any) {
      console.error(
        JSON.stringify({
          fn: "listMyAccessRequests",
          level: "error",
          msg: "unhandled",
          message: err?.message ?? String(err),
        }),
      );
      return [];
    }
  });

export const listInviteJoins = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { invite_id: string }) => z.object({ invite_id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabase } = context as any;
    const { data: rows, error } = await supabase
      .from("session_invite_joins")
      .select("id, user_id, joined_at, session_id")
      .eq("invite_id", data.invite_id)
      .order("joined_at", { ascending: false })
      .limit(50);
    if (error) throw new Error(error.message);
    const userIds = Array.from(new Set((rows ?? []).map((r: any) => r.user_id)));
    let profilesById: Record<string, any> = {};
    if (userIds.length) {
      const { data: profs } = await supabase
        .from("profiles")
        .select("id, display_name, username, avatar_url")
        .in("id", userIds);
      profilesById = Object.fromEntries((profs ?? []).map((p: any) => [p.id, p]));
    }
    const sessionIds = Array.from(new Set((rows ?? []).map((r: any) => r.session_id)));
    let sessionsById: Record<string, any> = {};
    if (sessionIds.length) {
      const { data: sess } = await supabase
        .from("sessions")
        .select("id, title")
        .in("id", sessionIds);
      sessionsById = Object.fromEntries((sess ?? []).map((s: any) => [s.id, s]));
    }
    return (rows ?? []).map((r: any) => ({
      id: r.id,
      user_id: r.user_id,
      joined_at: r.joined_at,
      profile: profilesById[r.user_id] ?? null,
      session: sessionsById[r.session_id] ?? null,
    }));
  });

/**
 * Resolve the current viewer's access state for a session so the join UI can
 * render an honest CTA (Join / Invite required / Request access) without
 * waiting for the join RPC to fail. The `join_session` RPC remains the
 * authoritative gate — this is a display helper.
 */
export const getMySessionAccessState = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { session_id: string }) =>
    z.object({ session_id: z.string().uuid() }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as any;
    const { data: sess, error } = await supabase
      .from("sessions")
      .select("id, host_id, club_id, visibility, access")
      .eq("id", data.session_id)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!sess) {
      return {
        hasInvite: false,
        isClubMember: false,
        isHost: false,
        visibility: null as string | null,
        clubId: null as string | null,
        access: null as string | null,
      };
    }

    let hasInvite = false;
    try {
      const { data: hi } = await supabase.rpc("has_session_invite", {
        _session_id: data.session_id,
        _user_id: userId,
      });
      hasInvite = !!hi;
    } catch {
      hasInvite = false;
    }

    let isClubMember = false;
    if (sess.club_id) {
      try {
        const { data: ic } = await supabase.rpc("is_club_member", {
          _club_id: sess.club_id,
          _user_id: userId,
        });
        isClubMember = !!ic;
      } catch {
        isClubMember = false;
      }
    }

    return {
      hasInvite,
      isClubMember,
      isHost: sess.host_id === userId,
      visibility: sess.visibility ?? null,
      clubId: sess.club_id ?? null,
      access: (sess as any).access ?? null,
    };
  });

// ===== Session co-host management (Packet S1) =====
//
// Host-only grant/revoke of co-host powers. Co-host rows live in
// `session_co_hosts` (migration 20260904030200); an active row has
// `revoked_at IS NULL`. Every grant/revoke writes an `admin_audit_log` row;
// an audit failure throws so the call never reports success without a trail.
//
// The permission boundary itself (what a co-host may/may not do) stays in the
// read-only `co-host-authority.ts` allowlist — this module only decides WHO
// holds the role, never what the role can do.

export const GrantSessionCoHostInput = z.object({
  sessionId: z.string().uuid(),
  targetUserId: z.string().uuid(),
});

export const RevokeSessionCoHostInput = z.object({
  sessionId: z.string().uuid(),
  targetUserId: z.string().uuid(),
});

type CoHostContext = { userId: string };

async function readSessionHost(admin: any, sessionId: string) {
  const { data: session, error } = await admin
    .from("sessions")
    .select("id, host_id")
    .eq("id", sessionId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!session) throw new Error("Session not found");
  return session as { id: string; host_id: string };
}

async function auditCoHostChange(
  admin: any,
  action: "grant_session_co_host" | "revoke_session_co_host",
  sessionId: string,
  actorId: string,
  targetUserId: string,
) {
  const { error } = await admin.from("admin_audit_log").insert({
    actor_id: actorId,
    action,
    resource_type: "session_co_host",
    resource_id: sessionId,
    metadata: {
      session_id: sessionId,
      target_user_id: targetUserId,
      granted_by: actorId,
    },
  });
  // Fail-closed: a grant/revoke without an audit trail must not report success.
  if (error) throw new Error(error.message);
}

/**
 * Testable core of `grantSessionCoHost` — takes the privileged client
 * explicitly so unit tests can inject a mock instead of the service role.
 */
export async function grantSessionCoHostCore(
  supabaseAdmin: any,
  input: { sessionId: string; targetUserId: string },
  context: CoHostContext,
) {
  const { sessionId, targetUserId } = GrantSessionCoHostInput.parse(input);
  if (!context?.userId) throw new Error("Sign in required");
  const session = await readSessionHost(supabaseAdmin, sessionId);
  if (session.host_id !== context.userId) {
    throw new Error("FORBIDDEN: Only the session host can grant co-host permissions.");
  }
  if (targetUserId === session.host_id) {
    throw new Error("FORBIDDEN: The session host cannot be a co-host of their own session.");
  }
  // Allowlist invariant pin: granting is a host-only power — the action is
  // deliberately absent from CO_HOST_ALLOWED, so an active co-host reaching
  // this line is still rejected fail-closed (the host gate above is the
  // enforcer; this assertion survives allowlist edits that would otherwise
  // silently widen co-host power).
  if (coHostCan("grant_session_co_host")) {
    throw new Error("FORBIDDEN: Co-hosts cannot grant co-host permissions.");
  }
  // Plain insert against the partial-unique active-row index (uq_active_co_host).
  // A 23505 means an active row already exists for this pair. Resolve that
  // row's ID so a retry after an audit or notification failure reuses the
  // same notification dedupe key.
  const { data: insertedCoHost, error: insertError } = await supabaseAdmin
    .from("session_co_hosts")
    .insert({
      session_id: sessionId,
      user_id: targetUserId,
      granted_by: context.userId,
      revoked_at: null,
    })
    .select("id")
    .single();
  if (insertError && insertError.code !== "23505") throw new Error(insertError.message);
  let grantId = (insertedCoHost as { id?: string } | null)?.id ?? null;
  if (insertError?.code === "23505") {
    const { data: activeCoHost, error: activeReadError } = await supabaseAdmin
      .from("session_co_hosts")
      .select("id")
      .eq("session_id", sessionId)
      .eq("user_id", targetUserId)
      .is("revoked_at", null)
      .maybeSingle();
    if (activeReadError) throw new Error(activeReadError.message);
    grantId = (activeCoHost as { id?: string } | null)?.id ?? null;
  }
  if (!grantId) {
    throw new Error("The active co-host grant could not be identified.");
  }
  await auditCoHostChange(
    supabaseAdmin,
    "grant_session_co_host",
    sessionId,
    context.userId,
    targetUserId,
  );
  return { success: true, sessionId, targetUserId, grantId };
}

type SessionCoHostGrantNotification = {
  userId: string;
  category: "host_op";
  type: string;
  title: string;
  body: string;
  link: string;
  dedupKey: string;
  priority: number;
  metadata: Record<string, string>;
};

type SessionCoHostNotificationResult =
  | { sent: true; notificationId: string }
  | { sent: false; reason: string };

type SessionCoHostNotificationEnqueuer = (
  args: SessionCoHostGrantNotification,
) => Promise<SessionCoHostNotificationResult>;

async function notifySessionCoHostGrant(
  args: {
    targetUserId: string;
    sessionId: string;
    grantId: string;
  },
  enqueueNotification: SessionCoHostNotificationEnqueuer,
) {
  try {
    const notification = {
      userId: args.targetUserId,
      category: "host_op" as const,
      type: "session_co_host_granted",
      title: "You're now a co-host",
      body: "The session host added you to help with check-in.",
      link: `/sessions/${args.sessionId}`,
      dedupKey: `session-cohost-granted:${args.grantId}`,
      priority: 7,
      metadata: {
        session_id: args.sessionId,
        co_host_grant_id: args.grantId,
      },
    };

    let result = await enqueueNotification(notification);
    const transientRpcFailure = !result.sent &&
      (result.reason.startsWith("rpc_exception:") ||
        (result.reason.startsWith("rpc_error:") &&
          !result.reason.includes("uq_notif_deliv_dedup")));
    if (transientRpcFailure) {
      // A lost response may follow a committed enqueue. The grant ID keeps
      // this retry idempotent while giving transient RPC failures one retry.
      result = await enqueueNotification(notification);
    }
    if (!result.sent) {
      console.warn("[grantSessionCoHost] notification not sent");
    }
  } catch {
    // The grant and audit are authoritative; notification delivery is best-effort.
    console.warn("[grantSessionCoHost] notification failed");
  }
}

/**
 * Testable core of `revokeSessionCoHost` — soft-revokes by stamping
 * `revoked_at` on the active row (history is preserved, never deleted).
 */
export async function revokeSessionCoHostCore(
  supabaseAdmin: any,
  input: { sessionId: string; targetUserId: string },
  context: CoHostContext,
) {
  const { sessionId, targetUserId } = RevokeSessionCoHostInput.parse(input);
  if (!context?.userId) throw new Error("Sign in required");
  const session = await readSessionHost(supabaseAdmin, sessionId);
  if (session.host_id !== context.userId) {
    throw new Error("FORBIDDEN: Only the session host can revoke co-host permissions.");
  }
  const { error: updateError } = await supabaseAdmin
    .from("session_co_hosts")
    .update({ revoked_at: new Date().toISOString() })
    .eq("session_id", sessionId)
    .eq("user_id", targetUserId)
    .is("revoked_at", null);
  if (updateError) throw new Error(updateError.message);
  await auditCoHostChange(
    supabaseAdmin,
    "revoke_session_co_host",
    sessionId,
    context.userId,
    targetUserId,
  );
  return { success: true, sessionId, targetUserId };
}

export const grantSessionCoHost = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { sessionId: string; targetUserId: string }) =>
    z.object({ sessionId: z.string().uuid(), targetUserId: z.string().uuid() }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const { userId } = context as any;
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const grant = await grantSessionCoHostCore(supabaseAdmin as any, data, { userId });
    try {
      const { enqueueNotification } = await import("@/lib/notify.server");
      await notifySessionCoHostGrant(
        {
          targetUserId: grant.targetUserId,
          sessionId: grant.sessionId,
          grantId: grant.grantId,
        },
        enqueueNotification,
      );
    } catch {
      console.warn("[grantSessionCoHost] notification unavailable");
    }
    return {
      success: grant.success,
      sessionId: grant.sessionId,
      targetUserId: grant.targetUserId,
    };
  });

export const revokeSessionCoHost = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { sessionId: string; targetUserId: string }) =>
    z.object({ sessionId: z.string().uuid(), targetUserId: z.string().uuid() }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const { userId } = context as any;
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    return revokeSessionCoHostCore(supabaseAdmin as any, data, { userId });
  });


/**
 * Distinct upcoming city list for the /sessions city filter rail.
 * Public read (RLS hides private/club rows for anon, same as listNearbySessions).
 * Returns the 12 cities with the most upcoming sessions, most active first.
 */
export const listSessionCities = createServerFn({ method: "GET" })
  .inputValidator(() => ({}))
  .handler(async (): Promise<{ cities: { city: string; count: number }[] }> => {
    try {
      const { createClient } = await import("@supabase/supabase-js");
      const { getRequest } = await import("@tanstack/react-start/server");
      const SUPABASE_URL = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
      const SUPABASE_PUBLISHABLE_KEY =
        process.env.SUPABASE_PUBLISHABLE_KEY || process.env.VITE_SUPABASE_PUBLISHABLE_KEY;
      if (!SUPABASE_URL || !SUPABASE_PUBLISHABLE_KEY) return { cities: [] };
      const auth = getRequest()?.headers.get("authorization") ?? "";
      const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
        global: { headers: auth ? { Authorization: auth } : {} },
        auth: { storage: undefined, persistSession: false, autoRefreshToken: false },
      });
      const { data: rows, error } = await supabase
        .from("sessions")
        .select("city")
        .gt("end_at", new Date().toISOString())
        .neq("status", "cancelled")
        .in("visibility", ["public", "club"])
        .not("city", "is", null)
        .order("start_at", { ascending: true })
        .limit(500);
      if (error || !rows) return { cities: [] };
      const counts = new Map<string, number>();
      for (const r of rows as Array<{ city?: string | null }>) {
        const c = typeof r.city === "string" ? r.city.trim() : "";
        if (!c) continue;
        counts.set(c, (counts.get(c) ?? 0) + 1);
      }
      const cities = Array.from(counts.entries())
        .map(([city, count]) => ({ city, count }))
        .sort((a, b) => b.count - a.count || a.city.localeCompare(b.city))
        .slice(0, 12);
      return { cities };
    } catch {
      return { cities: [] };
    }
  });
