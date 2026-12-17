/**
 * Session Fixtures — Phase A+B server functions.
 *
 * Host generates teams from joined participants (manual / balanced shuffle /
 * AI smart balance). Captains can be appointed per team. Players can request
 * to switch teams; target captain (or host) approves/rejects. All gated by
 * RLS + tier perks. Notifications fire via notifyUsers (fire-and-forget).
 *
 * Solo sports (running, cycling, hiking, gym, fitness) are NEVER eligible.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { hasPerk, type MembershipTier } from "@/lib/membership-perks";
import { resolveActiveMembershipTier } from "@/lib/membership.functions";

const SOLO_SPORT_SLUGS = new Set(["running", "cycling", "hiking", "gym", "fitness"]);

type Sb = any;

async function loadSessionMeta(
  supabase: Sb,
  sessionId: string,
  callerId: string,
): Promise<{
  title: string | null;
  host_id: string | null;
  sport_id: string | null;
  sport_slug: string | null;
  sport_name: string | null;
  play_format: string | null;
  host_tier: MembershipTier | null;
}> {
  const { data: s } = await supabase
    .from("sessions")
    .select("title,host_id,sport_id,play_format,sports(slug,name)")
    .eq("id", sessionId)
    .maybeSingle();
  if (!s) throw new Error("SESSION_NOT_FOUND");
  let host_tier: MembershipTier | null = null;
  // Only the host-only fixture creation path uses the tier. Captains and
  // players need the session metadata, not a cross-user membership lookup.
  if ((s as any).host_id && (s as any).host_id === callerId) {
    const tierResult = await resolveActiveMembershipTier(supabase, (s as any).host_id);
    if (tierResult.ok) host_tier = tierResult.tier;
  }
  return {
    title: (s as any).title ?? null,
    host_id: (s as any).host_id ?? null,
    sport_id: (s as any).sport_id ?? null,
    sport_slug: ((s as any).sports?.slug ?? null) as string | null,
    sport_name: ((s as any).sports?.name ?? null) as string | null,
    play_format: (s as any).play_format ?? null,
    host_tier,
  };
}

function parseNumTeams(playFormat: string | null | undefined): number {
  if (!playFormat) return 2;
  const m = playFormat.match(/^(\d+)v(\d+)/i);
  if (!m) return 2;
  // 5v5 / 7v7 / 11v11 / 3v3 → always 2 sides for now.
  return 2;
}

function shuffle<T>(arr: T[], seed: number): T[] {
  // Simple seeded shuffle (mulberry32) — deterministic per seed.
  let a = seed >>> 0;
  const out = arr.slice();
  const rand = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

async function getDisplayName(supabase: Sb, userId: string): Promise<string> {
  try {
    const { data } = await supabase
      .from("profiles")
      .select("display_name")
      .eq("id", userId)
      .maybeSingle();
    return (data as any)?.display_name || "Player";
  } catch {
    return "Player";
  }
}

async function safeNotify(args: any) {
  try {
    const { notifyUsers } = await import("@/lib/notify.server");
    await notifyUsers(args);
  } catch (e) {
    console.warn("[session-fixtures] notify failed", (e as Error).message);
  }
}

/**
 * Fire-and-forget audit log entry into session_change_log.
 * Uses service role so the writer is always allowed; reads remain host-gated.
 */
async function logAudit(args: {
  session_id: string;
  actor_id: string;
  field: string; // e.g. fixtures.generate, fixtures.reassign, fixtures.captain, fixtures.switch.decide
  prev_value?: string | null;
  new_value?: string | null;
  summary: string;
}) {
  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    await supabaseAdmin.from("session_change_log").insert({
      session_id: args.session_id,
      actor_id: args.actor_id,
      field: args.field,
      prev_value: args.prev_value ?? null,
      new_value: args.new_value ?? null,
      summary: args.summary,
      priority: "info",
    });
  } catch (e) {
    console.warn("[session-fixtures] audit failed", (e as Error).message);
  }
}

/* ───────────────────── 1. Generate fixtures ───────────────────── */

export const generateSessionFixtures = createServerFn({ method: "POST" })
  .inputValidator((d) =>
    z
      .object({
        session_id: z.string().uuid(),
        method: z.enum(["manual", "balanced_shuffle", "ai_smart_balance"]),
      })
      .parse(d),
  )
  .middleware([requireSupabaseAuth])
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context as any;
    const meta = await loadSessionMeta(supabase, data.session_id, userId);
    if (meta.host_id !== userId) throw new Error("HOST_ONLY");
    if (meta.sport_slug && SOLO_SPORT_SLUGS.has(meta.sport_slug.toLowerCase())) {
      throw new Error("FIXTURES_NOT_APPLICABLE");
    }
    // Tier gate — fail CLOSED.
    if (
      data.method === "balanced_shuffle" &&
      !(meta.host_tier && hasPerk(meta.host_tier, "fixtures.balanced"))
    ) {
      throw new Error("MEMBERSHIP_REQUIRED:fixtures.balanced");
    }
    if (
      data.method === "ai_smart_balance" &&
      !(meta.host_tier && hasPerk(meta.host_tier, "fixtures.ai_balance"))
    ) {
      throw new Error("MEMBERSHIP_REQUIRED:fixtures.ai_balance");
    }

    // Load joined / attended participants only.
    const { data: parts, error: partsErr } = await supabase
      .from("session_participants")
      .select("user_id,status")
      .eq("session_id", data.session_id)
      .in("status", ["joined", "attended"]);
    if (partsErr) throw partsErr;
    const players = ((parts as any[]) ?? []).map((p) => p.user_id).filter(Boolean);
    if (players.length === 0) throw new Error("NO_PLAYERS");

    // Determine next version number.
    const { data: prev } = await supabase
      .from("session_fixtures")
      .select("version")
      .eq("session_id", data.session_id)
      .order("version", { ascending: false })
      .limit(1)
      .maybeSingle();
    const nextVersion = ((prev as any)?.version ?? 0) + 1;

    // Insert fixture row.
    const { data: fxRow, error: fxErr } = await supabase
      .from("session_fixtures")
      .insert({
        session_id: data.session_id,
        generated_by: userId,
        generation_method: data.method,
        version: nextVersion,
        published_at: new Date().toISOString(),
      })
      .select("id")
      .single();
    if (fxErr) throw fxErr;
    const fixture_id = (fxRow as any).id as string;

    const numTeams = parseNumTeams(meta.play_format);
    const useEliteNames =
      data.method !== "manual" &&
      !!meta.host_tier &&
      hasPerk(meta.host_tier, "fixtures.elite_team_names");
    const colors = ["#10b981", "#f5c542", "#3b82f6", "#ef4444"];
    const eliteNames = ["Team Iman", "Team Workrate", "Team Sabr", "Team Niyyah"];
    const plainNames = ["Team A", "Team B", "Team C", "Team D"];
    const teamRows = Array.from({ length: numTeams }).map((_, i) => ({
      fixture_id,
      session_id: data.session_id,
      team_index: i,
      team_name: useEliteNames ? eliteNames[i] : plainNames[i],
      team_color: colors[i % colors.length],
    }));
    const { data: teamsInserted, error: teamsErr } = await supabase
      .from("session_teams")
      .insert(teamRows)
      .select("id,team_index,team_name,team_color");
    if (teamsErr) throw teamsErr;

    // Assign members.
    let memberRows: any[] = [];
    if (data.method === "manual") {
      memberRows = players.map((uid) => ({
        session_id: data.session_id,
        fixture_id,
        team_id: null,
        user_id: uid,
        is_bench: true,
      }));
    } else {
      const seed =
        Array.from(data.session_id).reduce((acc, ch) => (acc * 31 + ch.charCodeAt(0)) | 0, 0) ^
        Date.now();
      // TODO Phase C+ — wire ai_smart_balance to per-sport ratings.
      const ordered = shuffle(players, seed);
      memberRows = ordered.map((uid, i) => {
        const t = teamsInserted![i % numTeams] as any;
        return {
          session_id: data.session_id,
          fixture_id,
          team_id: t.id,
          user_id: uid,
          is_bench: false,
        };
      });
    }
    const { error: memErr } = await supabase.from("session_team_members").insert(memberRows);
    if (memErr) throw memErr;

    // Notify participants.
    await safeNotify({
      userIds: players,
      category: "sessions",
      title: `⚡ Teams are out — ${meta.sport_name ?? "session"}`,
      body: `Check your team for "${meta.title ?? "your session"}". Tap to see your squad.`,
      url: `/sessions/${data.session_id}`,
      source: "session-fixtures.generate",
      event: "session_fixtures_published",
      dedupeKey: `fixtures:${fixture_id}`,
    });

    await logAudit({
      session_id: data.session_id,
      actor_id: userId,
      field: nextVersion === 1 ? "fixtures.generate" : "fixtures.regenerate",
      new_value: `${data.method}|v${nextVersion}|players=${players.length}`,
      summary:
        nextVersion === 1
          ? `Published fixtures v${nextVersion} via ${data.method} (${players.length} players)`
          : `Regenerated fixtures v${nextVersion} via ${data.method} (${players.length} players)`,
    });

    return {
      fixture_id,
      teams: (teamsInserted ?? []).map((t: any) => ({
        id: t.id,
        name: t.team_name,
        color: t.team_color,
      })),
    };
  });

/* ───────────────────── 2. Reassign player ───────────────────── */

export const reassignPlayerToTeam = createServerFn({ method: "POST" })
  .inputValidator((d) =>
    z
      .object({
        session_id: z.string().uuid(),
        fixture_id: z.string().uuid(),
        user_id: z.string().uuid(),
        to_team_id: z.string().uuid().nullable(),
      })
      .parse(d),
  )
  .middleware([requireSupabaseAuth])
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context as any;
    const meta = await loadSessionMeta(supabase, data.session_id, userId);
    if (meta.host_id !== userId) throw new Error("HOST_ONLY");

    let teamName = "bench";
    if (data.to_team_id) {
      const { data: t } = await supabase
        .from("session_teams")
        .select("team_name,fixture_id")
        .eq("id", data.to_team_id)
        .maybeSingle();
      if (!t || (t as any).fixture_id !== data.fixture_id) {
        throw new Error("INVALID_TEAM");
      }
      teamName = (t as any).team_name;
    }

    const { data: moved, error } = await supabase
      .from("session_team_members")
      .update({
        team_id: data.to_team_id,
        is_bench: data.to_team_id === null,
      })
      .eq("fixture_id", data.fixture_id)
      .eq("user_id", data.user_id)
      .select("user_id");
    if (error) throw error;
    // The updated row is the proof that this person is on this fixture. Without
    // it a host could name any account in the app and the "Team change" push
    // below would land on someone who was never on the team.
    if (!moved || moved.length !== 1) throw new Error("PLAYER_NOT_IN_FIXTURE");

    await safeNotify({
      userIds: [data.user_id],
      category: "sessions",
      title: "Team change",
      body: `You've been moved to ${teamName}.`,
      url: `/sessions/${data.session_id}`,
      source: "session-fixtures.reassign",
      event: "team_reassigned",
      dedupeKey: `reassign:${data.fixture_id}:${data.user_id}:${Date.now()}`,
    });

    await logAudit({
      session_id: data.session_id,
      actor_id: userId,
      field: "fixtures.reassign",
      new_value: `${data.user_id}->${data.to_team_id ?? "bench"}`,
      summary: `Moved player to ${teamName}`,
    });

    return { ok: true };
  });

/* ───────────────────── 3. Appoint captain ───────────────────── */

export const appointTeamCaptain = createServerFn({ method: "POST" })
  .inputValidator((d) =>
    z
      .object({
        session_id: z.string().uuid(),
        team_id: z.string().uuid(),
        user_id: z.string().uuid(),
      })
      .parse(d),
  )
  .middleware([requireSupabaseAuth])
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context as any;
    const meta = await loadSessionMeta(supabase, data.session_id, userId);
    if (meta.host_id !== userId) throw new Error("HOST_ONLY");

    const { data: t } = await supabase
      .from("session_teams")
      .select("id,team_name,fixture_id,session_id")
      .eq("id", data.team_id)
      .maybeSingle();
    if (!t || (t as any).session_id !== data.session_id) {
      throw new Error("INVALID_TEAM");
    }
    const teamName = (t as any).team_name as string;
    const fixtureId = (t as any).fixture_id as string;

    // Verify candidate is on that team.
    const { data: mem } = await supabase
      .from("session_team_members")
      .select("user_id")
      .eq("fixture_id", fixtureId)
      .eq("team_id", data.team_id);
    const ok = ((mem as any[]) ?? []).some((m) => m.user_id === data.user_id);
    if (!ok) throw new Error("USER_NOT_ON_TEAM");

    const { error } = await supabase
      .from("session_teams")
      .update({ captain_user_id: data.user_id })
      .eq("id", data.team_id);
    if (error) throw error;

    const captainName = await getDisplayName(supabase, data.user_id);
    const others = ((mem as any[]) ?? []).map((m) => m.user_id).filter((u) => u !== data.user_id);

    await safeNotify({
      userIds: [data.user_id],
      category: "sessions",
      title: "⛨ You're captain",
      body: `Leading ${teamName} for "${meta.title ?? "your session"}". Lead with workrate.`,
      url: `/sessions/${data.session_id}`,
      source: "session-fixtures.appointCaptain",
      event: "team_captain_appointed",
      dedupeKey: `captain:${data.team_id}:${data.user_id}`,
    });
    if (others.length) {
      await safeNotify({
        userIds: others,
        category: "sessions",
        title: `Your captain is ${captainName}`,
        body: `${teamName} — tap to coordinate.`,
        url: `/sessions/${data.session_id}`,
        source: "session-fixtures.appointCaptain",
        event: "team_captain_appointed_member",
        dedupeKey: `captain-member:${data.team_id}:${data.user_id}`,
      });
    }

    await logAudit({
      session_id: data.session_id,
      actor_id: userId,
      field: "fixtures.captain",
      new_value: `${teamName}:${captainName}`,
      summary: `Appointed ${captainName} as captain of ${teamName}`,
    });

    return { ok: true };
  });

/* ───────────────────── 4. Request switch ───────────────────── */

export const requestTeamSwitch = createServerFn({ method: "POST" })
  .inputValidator((d) =>
    z
      .object({
        session_id: z.string().uuid(),
        fixture_id: z.string().uuid(),
        to_team_id: z.string().uuid(),
        reason: z.string().max(280).optional(),
      })
      .parse(d),
  )
  .middleware([requireSupabaseAuth])
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context as any;

    // Validate requester is in fixture.
    const { data: cur } = await supabase
      .from("session_team_members")
      .select("team_id")
      .eq("fixture_id", data.fixture_id)
      .eq("user_id", userId)
      .maybeSingle();
    if (!cur) throw new Error("NOT_IN_FIXTURE");
    if ((cur as any).team_id === data.to_team_id) {
      throw new Error("ALREADY_ON_TEAM");
    }

    // Resolve target team for notification target.
    const { data: target } = await supabase
      .from("session_teams")
      .select("id,team_name,captain_user_id,session_id,fixture_id")
      .eq("id", data.to_team_id)
      .maybeSingle();
    if (!target || (target as any).fixture_id !== data.fixture_id) {
      throw new Error("INVALID_TEAM");
    }

    const { data: ins, error } = await supabase
      .from("session_team_switch_requests")
      .insert({
        session_id: data.session_id,
        fixture_id: data.fixture_id,
        requester_user_id: userId,
        from_team_id: (cur as any).team_id,
        to_team_id: data.to_team_id,
        reason: data.reason ?? null,
      })
      .select("id")
      .single();
    if (error) throw error;
    const requestId = (ins as any).id as string;

    const requesterName = await getDisplayName(supabase, userId);
    // Notify captain if present, else host.
    const meta = await loadSessionMeta(supabase, data.session_id, userId);
    const recipient = (target as any).captain_user_id ?? meta.host_id ?? null;
    if (recipient) {
      await safeNotify({
        userIds: [recipient],
        category: "sessions",
        title: `${requesterName} wants to switch to ${(target as any).team_name}`,
        body: data.reason ?? "Tap to approve or reject.",
        url: `/sessions/${data.session_id}`,
        source: "session-fixtures.requestSwitch",
        event: "team_switch_requested",
        dedupeKey: `switch:${requestId}`,
      });
    }

    return { request_id: requestId };
  });

/* ───────────────────── 5. Decide switch ───────────────────── */

export const decideTeamSwitch = createServerFn({ method: "POST" })
  .inputValidator((d) =>
    z
      .object({
        request_id: z.string().uuid(),
        decision: z.enum(["approved", "rejected"]),
        decision_note: z.string().max(280).optional(),
      })
      .parse(d),
  )
  .middleware([requireSupabaseAuth])
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context as any;

    const { data: req } = await supabase
      .from("session_team_switch_requests")
      .select("id,session_id,fixture_id,requester_user_id,from_team_id,to_team_id,status")
      .eq("id", data.request_id)
      .maybeSingle();
    if (!req) throw new Error("REQUEST_NOT_FOUND");
    if ((req as any).status !== "pending") throw new Error("ALREADY_DECIDED");

    // Authorization — host or target captain.
    const meta = await loadSessionMeta(supabase, (req as any).session_id, userId);
    let allowed = meta.host_id === userId;
    if (!allowed) {
      const { data: t } = await supabase
        .from("session_teams")
        .select("captain_user_id")
        .eq("id", (req as any).to_team_id)
        .maybeSingle();
      if ((t as any)?.captain_user_id === userId) allowed = true;
    }
    if (!allowed) throw new Error("NOT_AUTHORIZED");

    // Conflict-safe: compare-and-swap on status='pending'. If a concurrent
    // approval/rejection already moved the row, our UPDATE matches 0 rows
    // and we surface ALREADY_DECIDED to the loser without mutating members.
    const { data: updated, error: uErr } = await supabase
      .from("session_team_switch_requests")
      .update({
        status: data.decision,
        decided_by: userId,
        decided_at: new Date().toISOString(),
        decision_note: data.decision_note ?? null,
      })
      .eq("id", data.request_id)
      .eq("status", "pending")
      .select("id");
    if (uErr) throw uErr;
    if (!updated || (updated as any[]).length === 0) {
      throw new Error("ALREADY_DECIDED");
    }

    if (data.decision === "approved") {
      const { error: mErr } = await supabase
        .from("session_team_members")
        .update({
          team_id: (req as any).to_team_id,
          is_bench: false,
        })
        .eq("fixture_id", (req as any).fixture_id)
        .eq("user_id", (req as any).requester_user_id);
      if (mErr) throw mErr;
    }

    const deciderName = await getDisplayName(supabase, userId);
    await safeNotify({
      userIds: [(req as any).requester_user_id],
      category: "sessions",
      title: data.decision === "approved" ? "Switch approved" : "Switch rejected",
      body: `${deciderName}: ${data.decision_note ?? (data.decision === "approved" ? "You're on the new team." : "Stay where you are.")}`,
      url: `/sessions/${(req as any).session_id}`,
      source: "session-fixtures.decideSwitch",
      event: "team_switch_decided",
      dedupeKey: `switch-decide:${data.request_id}:${data.decision}`,
    });

    await logAudit({
      session_id: (req as any).session_id,
      actor_id: userId,
      field: "fixtures.switch.decide",
      prev_value: "pending",
      new_value: data.decision,
      summary: `${deciderName} ${data.decision} switch request`,
    });

    return { ok: true };
  });

/* ───────────────────── 6. Withdraw switch ───────────────────── */

export const withdrawTeamSwitchRequest = createServerFn({ method: "POST" })
  .inputValidator((d) => z.object({ request_id: z.string().uuid() }).parse(d))
  .middleware([requireSupabaseAuth])
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context as any;
    const { error } = await supabase
      .from("session_team_switch_requests")
      .update({ status: "withdrawn" })
      .eq("id", data.request_id)
      .eq("requester_user_id", userId)
      .eq("status", "pending");
    if (error) throw error;
    return { ok: true };
  });

/* ───────────────────── 7. Snapshot ───────────────────── */

export const getSessionFixturesSnapshot = createServerFn({ method: "GET" })
  .inputValidator((d) => z.object({ session_id: z.string().uuid() }).parse(d))
  .middleware([requireSupabaseAuth])
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context as any;

    const { data: fx } = await supabase
      .from("session_fixtures")
      .select("id,session_id,generation_method,generated_at,published_at,version")
      .eq("session_id", data.session_id)
      .not("published_at", "is", null)
      .order("version", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (!fx) {
      return {
        fixture: null,
        teams: [],
        myTeam: null,
        myPendingSwitch: null,
        isCaptainOf: [] as string[],
      };
    }
    const fixtureId = (fx as any).id as string;

    const [teamsRes, membersRes, switchesRes] = await Promise.all([
      supabase
        .from("session_teams")
        .select("id,team_index,team_name,team_color,captain_user_id")
        .eq("fixture_id", fixtureId)
        .order("team_index", { ascending: true }),
      supabase
        .from("session_team_members")
        .select("id,team_id,user_id,is_bench")
        .eq("fixture_id", fixtureId),
      supabase
        .from("session_team_switch_requests")
        .select(
          "id,requester_user_id,from_team_id,to_team_id,reason,status,decided_at,decision_note,created_at",
        )
        .eq("fixture_id", fixtureId)
        .in("status", ["pending"]),
    ]);

    const teams = ((teamsRes.data as any[]) ?? []).map((t) => ({ ...t }));
    const members = ((membersRes.data as any[]) ?? []) as any[];
    const switches = ((switchesRes.data as any[]) ?? []) as any[];

    // Hydrate profiles.
    const allUserIds = Array.from(
      new Set([
        ...members.map((m) => m.user_id),
        ...teams.map((t) => t.captain_user_id).filter(Boolean),
        ...switches.map((s) => s.requester_user_id),
      ]),
    );
    const profileMap: Record<string, any> = {};
    if (allUserIds.length) {
      const { data: profs } = await supabase
        .from("profiles")
        .select("id,display_name,avatar_url,display_tier,is_verified")
        .in("id", allUserIds);
      for (const p of (profs as any[]) ?? []) profileMap[p.id] = p;
    }

    const teamsOut = teams.map((t) => {
      const teamMembers = members
        .filter((m) => m.team_id === t.id)
        .map((m) => ({
          user_id: m.user_id,
          is_bench: false,
          is_captain: t.captain_user_id === m.user_id,
          profile: profileMap[m.user_id] ?? null,
        }));
      return {
        id: t.id,
        name: t.team_name,
        color: t.team_color,
        team_index: t.team_index,
        captain_user_id: t.captain_user_id ?? null,
        captain_profile: t.captain_user_id ? (profileMap[t.captain_user_id] ?? null) : null,
        members: teamMembers,
      };
    });

    const bench = members
      .filter((m) => !m.team_id)
      .map((m) => ({
        user_id: m.user_id,
        is_bench: true,
        is_captain: false,
        profile: profileMap[m.user_id] ?? null,
      }));

    const myMember = members.find((m) => m.user_id === userId);
    const myTeam = myMember?.team_id ?? null;
    const myPendingSwitch = switches.find((s) => s.requester_user_id === userId) ?? null;

    const isCaptainOf = teams.filter((t) => t.captain_user_id === userId).map((t) => t.id);

    // Pending switches scoped to teams the caller captains (for inbox).
    const captainPendingForMe = switches
      .filter((s) => isCaptainOf.includes(s.to_team_id))
      .map((s) => ({
        ...s,
        requester_profile: profileMap[s.requester_user_id] ?? null,
        to_team: teamsOut.find((t) => t.id === s.to_team_id) ?? null,
        from_team: teamsOut.find((t) => t.id === s.from_team_id) ?? null,
      }));

    // All pending switches (host view).
    const allPending = switches.map((s) => ({
      ...s,
      requester_profile: profileMap[s.requester_user_id] ?? null,
      to_team: teamsOut.find((t) => t.id === s.to_team_id) ?? null,
      from_team: teamsOut.find((t) => t.id === s.from_team_id) ?? null,
    }));

    return {
      fixture: fx,
      teams: teamsOut,
      bench,
      myTeam,
      myPendingSwitch,
      isCaptainOf,
      captainPending: captainPendingForMe,
      allPending,
    };
  });

/* ───────────────────── 8. Fixtures audit log ───────────────────── */

/**
 * Returns the fixtures-scoped audit trail for a session (host only by RLS).
 * Reads from session_change_log filtered to `fixtures.*` fields and hydrates
 * the actor profile. Participants get an empty list (RLS blocks the read).
 */
export const listFixturesAudit = createServerFn({ method: "GET" })
  .inputValidator((d) =>
    z
      .object({
        session_id: z.string().uuid(),
        limit: z.number().int().min(1).max(200).optional(),
      })
      .parse(d),
  )
  .middleware([requireSupabaseAuth])
  .handler(async ({ context, data }) => {
    const { supabase } = context as any;
    const { data: rows, error } = await supabase
      .from("session_change_log")
      .select("id,actor_id,field,prev_value,new_value,summary,created_at")
      .eq("session_id", data.session_id)
      .like("field", "fixtures.%")
      .order("created_at", { ascending: false })
      .limit(data.limit ?? 50);
    if (error) {
      // Non-host → RLS denies read; degrade to empty list rather than throw.
      return { entries: [] as any[] };
    }
    const actorIds = Array.from(
      new Set(((rows as any[]) ?? []).map((r) => r.actor_id).filter(Boolean)),
    );
    const profiles: Record<string, any> = {};
    if (actorIds.length) {
      const { data: profs } = await supabase
        .from("profiles")
        .select("id,display_name,avatar_url")
        .in("id", actorIds);
      for (const p of (profs as any[]) ?? []) profiles[p.id] = p;
    }
    return {
      entries: ((rows as any[]) ?? []).map((r) => ({
        ...r,
        actor: profiles[r.actor_id] ?? null,
      })),
    };
  });

