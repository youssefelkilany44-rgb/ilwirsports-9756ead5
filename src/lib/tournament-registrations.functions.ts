/**
 * Step 18 (TRN-2) — paid team registration server functions.
 *
 * Mirrors the Clubs Step-17 fee-join pattern:
 *  - registerForTournament: create team + a pending tournament_registrations row
 *    (free → confirmed immediately; paid → pending_payment + payment_ref).
 *  - listRegistrations: organizer console rows with team/captain info.
 *  - approveRegistration: organizer flips pending_payment → confirmed, sets
 *    approved_by/approved_at; capacity trigger demotes overflow to waitlist.
 *  - scheduleAsSession: organizer creates a `sessions` row linked to a match
 *    so QR check-in/host tools "just work" — zero new attendance code.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { startEntryCheckout, entryTag, ENTRY_TAG_TOURNAMENT } from "@/lib/entry-checkout.server";
import { MANUAL_RAIL_CLOSED_MESSAGE } from "@/lib/leagues.functions";
import { matchWhenText } from "@/lib/tournament-schedule";
import { resolveActiveMembershipTier } from "@/lib/membership.functions";

const PaymentMethod = z.enum(["free", "hitpay", "duitnow_receipt"]);

export const registerForTournament = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        tournament_id: z.string().uuid(),
        team_name: z.string().min(2).max(60),
        club_id: z.string().uuid().nullable().optional(),
        payment_method: PaymentMethod.default("free"),
        payment_ref: z.string().max(120).optional(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { data: t, error: tErr } = await supabase
      .from("tournaments")
      .select("id, status, fee_cents, max_teams, early_bird_pct, early_bird_until")
      .eq("id", data.tournament_id)
      .single();
    if (tErr || !t) throw new Error("Tournament not found");
    if (t.status !== "open") throw new Error("Registration closed");

    // Same rule as league entry: the manual receipt rail asked for proof of a
    // payment while showing no destination to send it to. See
    // MANUAL_RAIL_CLOSED_MESSAGE for the full reasoning.
    if (data.payment_method === "duitnow_receipt") {
      throw new Error(MANUAL_RAIL_CLOSED_MESSAGE);
    }

    // Resolve effective price (early-bird discount).
    let amount = t.fee_cents ?? 0;
    if (amount > 0 && t.early_bird_pct && t.early_bird_until) {
      const until = new Date(t.early_bird_until).getTime();
      if (Date.now() < until) {
        amount = Math.max(0, Math.round(amount * (1 - t.early_bird_pct / 100)));
      }
    }

    // Tier perk: stack member discount on top of early-bird.
    // Elite 25% (fees.discount25) > Pro 10% (fees.discount10).
    let discount_pct = 0;
    let discount_source_tier: "pro" | "elite" | null = null;
    const tierResult = await resolveActiveMembershipTier(supabase as any, userId);
    if (!tierResult.ok) {
      throw new Error(
        `MEMBERSHIP_RESOLUTION_FAILED: tournament entry pricing refused until membership is verified (${tierResult.reason})`,
      );
    }
    if (tierResult.tier === "elite") {
      discount_pct = 25;
      discount_source_tier = "elite";
    } else if (tierResult.tier === "pro") {
      discount_pct = 10;
      discount_source_tier = "pro";
    }
    if (amount > 0 && discount_pct > 0) {
      amount = Math.max(0, Math.round(amount * (1 - discount_pct / 100)));
    }

    // Capacity BEFORE the team row: reserve-then-pay starts with a slot.
    // The DB backstop (trg_treg_capacity) demotes overflow CONFIRMS to
    // waitlist, but it cannot un-create the team row above — so refuse here
    // rather than minting teams that can never play. A simultaneous race can
    // still overshoot; the trigger absorbs that overflow as waitlist.
    const maxTeams = Number((t as any).max_teams ?? 8);
    if (maxTeams > 0) {
      const { count: teamCount } = await supabase
        .from("tournament_teams")
        .select("id", { count: "exact", head: true })
        .eq("tournament_id", data.tournament_id);
      if ((teamCount ?? 0) >= maxTeams) throw new Error("tournament_full");
    }

    // Create the team (captain = current user).
    const { count } = await supabase
      .from("tournament_teams")
      .select("id", { count: "exact", head: true })
      .eq("tournament_id", data.tournament_id);
    const { data: team, error: teamErr } = await supabase
      .from("tournament_teams")
      .insert({
        tournament_id: data.tournament_id,
        name: data.team_name,
        club_id: data.club_id ?? null,
        captain_id: userId,
        seed: (count ?? 0) + 1,
      })
      .select("id")
      .single();
    if (teamErr || !team) throw new Error(teamErr?.message ?? "Team create failed");

    const isFree = amount === 0; // never trust a client "free" label on a paid entry
    const status: "confirmed" | "pending_payment" = isFree ? "confirmed" : "pending_payment";

    const { data: reg, error: regErr } = await supabase
      .from("tournament_registrations")
      .insert({
        tournament_id: data.tournament_id,
        team_id: team.id,
        user_id: userId,
        amount_cents: amount,
        payment_method: data.payment_method,
        payment_ref: data.payment_ref ?? null,
        status,
        discount_pct,
        discount_source_tier,
        ...(isFree ? { approved_by: userId, approved_at: new Date().toISOString() } : {}),
      })
      .select("id, status")
      .single();
    if (regErr) throw new Error(regErr.message);

    return {
      team_id: team.id,
      registration_id: reg.id,
      status: reg.status,
      amount_cents: amount,
      discount_pct,
      discount_source_tier,
    };
  });

export const listRegistrations = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ tournament_id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabase } = context;
    const { data: rows, error } = await supabase
      .from("tournament_registrations")
      .select(
        "id, tournament_id, team_id, user_id, status, payment_method, payment_ref, amount_cents, approved_at, created_at",
      )
      .eq("tournament_id", data.tournament_id)
      .order("created_at", { ascending: false });
    if (error) throw new Error(error.message);

    const teamIds = [...new Set((rows ?? []).map((r) => r.team_id))];
    const userIds = [...new Set((rows ?? []).map((r) => r.user_id))];
    const [{ data: teams }, { data: profiles }] = await Promise.all([
      teamIds.length
        ? supabase.from("tournament_teams").select("id, name").in("id", teamIds)
        : Promise.resolve({ data: [] as { id: string; name: string }[] }),
      userIds.length
        ? supabase.from("profiles").select("id, display_name, avatar_url").in("id", userIds)
        : Promise.resolve({
            data: [] as { id: string; display_name: string | null; avatar_url: string | null }[],
          }),
    ]);
    const teamById = new Map((teams ?? []).map((x) => [x.id, x]));
    const profById = new Map((profiles ?? []).map((x) => [x.id, x]));
    return (rows ?? []).map((r) => ({
      ...r,
      team_name: teamById.get(r.team_id)?.name ?? "—",
      captain: profById.get(r.user_id) ?? null,
    }));
  });

export const approveRegistration = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ registration_id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    // Org check via RLS: the UPDATE policy already restricts to tournament owner / admin.
    const { data: updated, error } = await supabase
      .from("tournament_registrations")
      .update({
        status: "confirmed",
        approved_by: userId,
        approved_at: new Date().toISOString(),
      })
      .eq("id", data.registration_id)
      .select("id, status, tournament_id, user_id")
      .single();
    if (error) throw new Error(error.message);

    // Best-effort in-app notification.
    if (updated) {
      const { createBellNotification } = await import("@/lib/bell-notification.server");
      await createBellNotification({
        userId: updated.user_id,
        type: "tournament_registration_approved",
        title: "You're in!",
        body: "Your tournament registration is confirmed.",
        link: `/tournaments/${updated.tournament_id}`,
        logTag: "approveTournamentRegistration",
      });
    }
    return updated;
  });

export const scheduleMatchAsSession = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        match_id: z.string().uuid(),
        starts_at: z.string(),
        venue_id: z.string().uuid().nullable().optional(),
        sport_id: z.string().uuid().nullable().optional(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { data: m, error: mErr } = await supabase
      .from("tournament_matches")
      .select("id, tournament_id, session_id, scheduled_at")
      .eq("id", data.match_id)
      .single();
    if (mErr || !m) throw new Error("Match not found");
    if (m.session_id) {
      // Already scheduled. Backfill the kick-off onto the MATCH if an earlier
      // call left it only on the private session -- otherwise every match
      // scheduled before this fix stays invisible to players forever.
      if (!(m as any).scheduled_at) {
        const { data: prev } = await supabase
          .from("sessions")
          .select("start_at")
          .eq("id", m.session_id)
          .maybeSingle();
        if (prev?.start_at) {
          await supabase
            .from("tournament_matches")
            .update({ scheduled_at: prev.start_at })
            .eq("id", data.match_id);
        }
      }
      return { session_id: m.session_id };
    }

    const { data: t } = await supabase
      .from("tournaments")
      .select("name, created_by")
      .eq("id", m.tournament_id)
      .single();
    if (!t) throw new Error("Tournament not found");
    if (t.created_by !== userId) throw new Error("Not authorized");

    const { data: s, error: sErr } = await supabase
      .from("sessions")
      .insert({
        title: `${t.name} — Match`,
        host_id: userId,
        start_at: data.starts_at,
        venue_id: data.venue_id ?? null,
        sport_id: data.sport_id ?? null,
        visibility: "private",
        capacity: 30,
      })
      .select("id")
      .single();
    if (sErr || !s) throw new Error(sErr?.message ?? "Session create failed");

    // The kick-off goes on the MATCH, not only on the session. The session is
    // created `visibility: "private"`, so a player in the bracket cannot read it
    // -- which is why every card said "Scheduled" with no time under it.
    await supabase
      .from("tournament_matches")
      .update({ session_id: s.id, scheduled_at: data.starts_at })
      .eq("id", data.match_id);

    // Tell the two captains. Scheduling a match previously changed the data and
    // told nobody: the organizer picked a time and the players found out only if
    // they happened to reopen the bracket. Best-effort — a notification failure
    // must never roll back a scheduling that already succeeded.
    try {
      const { data: sides } = await supabase
        .from("tournament_matches")
        .select("home_team_id, away_team_id")
        .eq("id", data.match_id)
        .maybeSingle();
      const teamIds = [sides?.home_team_id, sides?.away_team_id].filter(Boolean) as string[];
      if (teamIds.length > 0) {
        const { data: teams } = await supabase
          .from("tournament_teams")
          .select("captain_id")
          .in("id", teamIds);
        const captains = Array.from(
          new Set((teams ?? []).map((t: any) => t.captain_id).filter(Boolean) as string[]),
        ).filter((id) => id !== userId);
        if (captains.length > 0) {
          const { notifyUsers } = await import("@/lib/notify.server");
          await notifyUsers({
            userIds: captains,
            // host_updates, not sessions: "sessions" is a CRITICAL category that
            // bypasses quiet hours, and announcing a fixture days out does not
            // earn waking someone at 3am. This is the organizer telling players
            // about something they are in, which is exactly host_updates.
            category: "host_updates",
            title: `${t.name} — your match is scheduled`,
            body: matchWhenText({ scheduled_at: data.starts_at }, new Date()),
            url: `/tournaments/${m.tournament_id}/matches/${data.match_id}`,
            source: "tournaments.scheduleMatchAsSession",
            event: "tournament_match_scheduled",
            // Keyed on the TIME as well as the match, so a reschedule notifies
            // again while a repeated save of the same time stays silent.
            dedupeKey: `tournament_match_scheduled:${data.match_id}:${data.starts_at}`,
          });
        }
      }
    } catch (e) {
      console.warn("[scheduleMatchAsSession] notify failed", (e as Error).message);
    }
    return { session_id: s.id };
  });

/**
 * User-facing cancel + refund for a tournament registration.
 * Enforces a 48-hour-before-start window via the SECURITY DEFINER RPC,
 * which also flips status to "cancelled" and best-effort-triggers the
 * refund-reversal engine so organizer_earnings net out automatically.
 */
export const cancelTournamentRegistration = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        registration_id: z.string().uuid().optional(),
        team_id: z.string().uuid().optional(),
        reason: z.string().max(280).optional(),
      })
      .refine((v) => !!(v.registration_id || v.team_id), {
        message: "registration_id or team_id required",
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    let registrationId = data.registration_id ?? null;
    if (!registrationId && data.team_id) {
      const { data: row } = await supabase
        .from("tournament_registrations")
        .select("id")
        .eq("team_id", data.team_id)
        .eq("user_id", userId)
        .maybeSingle();
      registrationId = row?.id ?? null;
    }
    if (!registrationId) throw new Error("registration_not_found");

    const { data: res, error } = await supabase.rpc(
      "cancel_tournament_registration" as any,
      { _registration_id: registrationId, _reason: data.reason ?? null } as any,
    );
    if (error) {
      const m = error.message || "cancel_failed";
      if (m.includes("cancellation_window_closed")) {
        throw new Error("Cancellation closed (within 48h of start).");
      }
      if (m.includes("already_cancelled")) throw new Error("Already cancelled.");
      if (m.includes("not_authorized")) throw new Error("Not authorized.");
      throw new Error(m);
    }
    return res as { ok: boolean; registration_id: string; cancelled_at: string };
  });

// ─── startTournamentEntryCheckout ───────────────────────────────────────────
/**
 * Start the HitPay payment for a tournament registration on the paid rail.
 *
 * Mirrors startLeagueTeamCheckout: `registerForTournament` records the entry as
 * `pending_payment` without contacting a provider, and payment happens here so
 * a provider outage can never cost someone their place in the draw.
 *
 * Only the registrant may pay, and only while the entry still owes money. A
 * cancelled registration cannot be paid — that would take money for a place
 * that no longer exists.
 */
export const startTournamentEntryCheckout = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ registration_id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId, claims } = context;

    const { data: reg } = await supabase
      .from("tournament_registrations")
      .select("id, tournament_id, user_id, amount_cents, status, cancelled_at")
      .eq("id", data.registration_id)
      .maybeSingle();
    if (!reg) throw new Error("Registration not found");
    if (reg.user_id !== userId) throw new Error("Forbidden");
    if (reg.cancelled_at) throw new Error("registration_cancelled");
    if (reg.status === "confirmed") throw new Error("already_paid");

    const amount = Number(reg.amount_cents ?? 0);
    if (amount <= 0) throw new Error("entry_is_free");

    // `tournaments` carries no currency column — entry fees are MYR, the same
    // assumption `registerForTournament` already makes when it stores
    // amount_cents.
    const { data: t } = await supabase
      .from("tournaments")
      .select("id, name")
      .eq("id", reg.tournament_id)
      .maybeSingle();
    if (!t) throw new Error("Tournament not found");

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const customerEmail =
      (claims?.email as string | undefined) ??
      (await supabaseAdmin.auth.admin.getUserById(userId)).data.user?.email ??
      "";

    return await startEntryCheckout(supabaseAdmin, {
      userId,
      customerEmail,
      amountCents: amount,
      currency: "MYR",
      notesTag: entryTag(ENTRY_TAG_TOURNAMENT, reg.id),
      name: `Tournament Entry · ${t.name}`,
      redirectPath: `/tournaments/${reg.tournament_id}?entry_paid=${reg.id}`,
      auditAction: "tournament_entry_checkout_started",
    });
  });

/* --- getMyTournamentRegistration -------------------------------------- */
/**
 * Spec 015 T074 � the caller'"'"'s own entry for a tournament (any status).
 * Powers the resume-payment card: a pending_payment entry younger than the
 * 60-minute sweep window can still pay; anything else explains itself.
 * Own-rows-only via the caller'"'"'s client (treg_select_own); nothing leaks.
 */
export const getMyTournamentRegistration = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ tournament_id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { data: reg, error } = await (supabase.from("tournament_registrations") as any)
      .select("id, team_id, status, created_at, amount_cents")
      .eq("tournament_id", data.tournament_id)
      .eq("user_id", userId)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!reg) return { registration: null };
    return {
      registration: {
        registration_id: reg.id as string,
        team_id: reg.team_id as string,
        status: reg.status as string,
        created_at: reg.created_at as string,
        amount_cents: Number(reg.amount_cents ?? 0),
      },
    };
  });