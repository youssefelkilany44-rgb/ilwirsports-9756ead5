/**
 * Organizer program server functions (Batch 1).
 *
 * - submitOrganizerApplication: applicant submits + DM thread auto-opens with
 *   the first admin so questions can be asked before deciding.
 * - withdrawOrganizerApplication: applicant pulls back an open app.
 * - listOrganizerApplications: admin queue.
 * - decideOrganizerApplication: admin approves/rejects/needs_info.
 * - setProfileVerified: admin toggles blue tick on any profile.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
// One definition of who may create a competition, shared with the /leagues/new
// and /tournaments/new paths so the rule cannot drift between the two doors.
import { loadCanOrganize } from "@/lib/organizer-capability";
import { ADMIN_AUTHORITY_ROLES } from "@/lib/admin-authority-roles";
import { dedupeAdminRecipients } from "@/lib/admin-recipients";

const MIN_ACCOUNT_AGE_DAYS = 14;
const MIN_SESSIONS_JOINED = 5;

const SubmitSchema = z.object({
  sport: z.string().trim().min(1).max(60),
  city: z.string().trim().min(1).max(120),
  igHandle: z.string().trim().max(60).optional().nullable(),
  whatsapp: z.string().trim().min(5).max(40),
  venuesText: z.string().trim().min(5).max(2000),
  pitchText: z.string().trim().min(20).max(4000),
});

async function loadIsAdmin(supabase: any, userId: string): Promise<boolean> {
  const { data, error } = await supabase.rpc("has_role", {
    _user_id: userId,
    _role: "admin",
  });
  return !error && data === true;
}

async function pickAdminRecipient(supabaseAdmin: any): Promise<string | null> {
  const { data } = await supabaseAdmin
    .from("user_roles")
    .select("user_id, created_at")
    .in("role", ADMIN_AUTHORITY_ROLES)
    .order("created_at", { ascending: true })
    .limit(1)
    .maybeSingle();
  return (data as { user_id?: string } | null)?.user_id ?? null;
}

async function ensureDmThread(supabaseAdmin: any, userA: string, userB: string): Promise<string> {
  // Normalize ordering so a thread between two users is unique regardless of who initiated.
  const [a, b] = userA < userB ? [userA, userB] : [userB, userA];
  const { data: existing } = await supabaseAdmin
    .from("dm_threads")
    .select("id")
    .or(`and(user_a.eq.${a},user_b.eq.${b}),and(user_a.eq.${b},user_b.eq.${a})`)
    .limit(1)
    .maybeSingle();
  if ((existing as { id?: string } | null)?.id) return (existing as { id: string }).id;
  const { data: created, error } = await supabaseAdmin
    .from("dm_threads")
    .insert({ user_a: a, user_b: b })
    .select("id")
    .single();
  if (error) throw new Error(`dm_threads insert failed: ${error.message}`);
  return (created as { id: string }).id;
}

async function postSystemMessage(
  supabaseAdmin: any,
  threadId: string,
  senderId: string,
  body: string,
) {
  await supabaseAdmin.from("dm_messages").insert({
    thread_id: threadId,
    sender_id: senderId,
    body,
    kind: "text",
  });
  await supabaseAdmin
    .from("dm_threads")
    .update({ last_message_at: new Date().toISOString() })
    .eq("id", threadId);
}

// ─── submitOrganizerApplication ──────────────────────────────────────────────
export const submitOrganizerApplication = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => SubmitSchema.parse(d))
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context as any;

    // Block if user already has an open app or is already an organizer
    const { data: existing } = await supabase
      .from("organizer_applications")
      .select("id,status")
      .eq("user_id", userId)
      .in("status", ["pending", "needs_info"])
      .maybeSingle();
    if (existing) {
      throw new Error("You already have an application in review.");
    }

    const { data: profile } = await supabase
      .from("profiles")
      .select("id,can_organize,display_name,created_at")
      .eq("id", userId)
      .maybeSingle();
    if ((profile as any)?.can_organize) {
      throw new Error("You are already an ILWIR Organizer.");
    }

    // Eligibility: account age + sessions joined (via session_participants).
    const createdAt = (profile as any)?.created_at
      ? new Date((profile as any).created_at)
      : new Date();
    const ageDays = Math.floor((Date.now() - createdAt.getTime()) / (1000 * 60 * 60 * 24));
    if (ageDays < MIN_ACCOUNT_AGE_DAYS) {
      throw new Error(
        `Your account must be at least ${MIN_ACCOUNT_AGE_DAYS} days old to apply. (Currently ${ageDays} day${ageDays === 1 ? "" : "s"}.)`,
      );
    }

    const { count: sessionsJoined } = await supabase
      .from("session_participants")
      .select("id", { count: "exact", head: true })
      .eq("user_id", userId)
      .in("status", ["joined", "attended"]);
    const joined = sessionsJoined ?? 0;
    if (joined < MIN_SESSIONS_JOINED) {
      throw new Error(
        `You need to have joined at least ${MIN_SESSIONS_JOINED} sessions to apply. (Currently ${joined}.)`,
      );
    }

    // Privileged writes from here on
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const adminRecipient = await pickAdminRecipient(supabaseAdmin);
    let threadId: string | null = null;
    if (adminRecipient && adminRecipient !== userId) {
      try {
        threadId = await ensureDmThread(supabaseAdmin, userId, adminRecipient);
        await postSystemMessage(
          supabaseAdmin,
          threadId,
          userId,
          `📨 Organizer application submitted by ${(profile as any)?.display_name ?? "user"}. Sport: ${data.sport} · City: ${data.city}. The team will reply here with any questions.`,
        );
      } catch (e) {
        console.warn("[organizer] thread bootstrap failed", e);
      }
    }

    const { data: inserted, error: insErr } = await supabaseAdmin
      .from("organizer_applications")
      .insert({
        user_id: userId,
        sport: data.sport,
        city: data.city,
        ig_handle: data.igHandle ?? null,
        whatsapp: data.whatsapp,
        venues_text: data.venuesText,
        pitch_text: data.pitchText,
        support_thread_id: threadId,
      })
      .select("id")
      .single();
    if (insErr) throw new Error(`Application insert failed: ${insErr.message}`);
    const applicationId = (inserted as { id: string }).id;

    // Audit + notify admins (best-effort)
    try {
      const { writeAdminAudit } = await import("@/lib/admin-audit.server");
      await writeAdminAudit({
        actorUserId: userId,
        action: "organizer.application_submitted",
        targetTable: "organizer_applications",
        targetId: applicationId,
        after: { sport: data.sport, city: data.city },
      });
    } catch {}

    try {
      const { notifyUsers } = await import("@/lib/notify.server");
      const { data: admins } = await supabaseAdmin
        .from("user_roles")
        .select("user_id, role")
        .in("role", ADMIN_AUTHORITY_ROLES);
      const adminIds = dedupeAdminRecipients((admins ?? []) as Array<{ user_id: string; role: string }>);
      if (adminIds.length > 0) {
        await notifyUsers({
          userIds: adminIds,
          category: "general",
          title: "New organizer application",
          body: `${(profile as any)?.display_name ?? "A user"} applied to organize (${data.sport}, ${data.city}).`,
          url: `/admin/organizers?app=${applicationId}`,
          source: "organizer.application_submitted",
          dedupeKey: `organizer_app_submitted:${applicationId}`,
        });
      }
    } catch (e) {
      console.warn("[organizer] notify admins failed", e);
    }

    return { ok: true, applicationId, threadId };
  });

// ─── withdrawOrganizerApplication ────────────────────────────────────────────
export const withdrawOrganizerApplication = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { applicationId: string }) =>
    z.object({ applicationId: z.string().uuid() }).parse(d),
  )
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context as any;
    const { data: row, error: loadErr } = await supabase
      .from("organizer_applications")
      .select("id,user_id,status,support_thread_id")
      .eq("id", data.applicationId)
      .maybeSingle();
    if (loadErr || !row) throw new Error("Application not found.");
    if ((row as any).user_id !== userId) throw new Error("Not your application.");
    if (!["pending", "needs_info"].includes((row as any).status)) {
      throw new Error("Only open applications can be withdrawn.");
    }

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin
      .from("organizer_applications")
      .update({
        status: "rejected",
        reviewer_note: "Withdrawn by applicant",
        decided_at: new Date().toISOString(),
      })
      .eq("id", data.applicationId);
    if (error) throw new Error(error.message);

    if ((row as any).support_thread_id) {
      try {
        await postSystemMessage(
          supabaseAdmin,
          (row as any).support_thread_id,
          userId,
          "↩️ The applicant withdrew their organizer application.",
        );
      } catch {}
    }

    try {
      const { writeAdminAudit } = await import("@/lib/admin-audit.server");
      await writeAdminAudit({
        actorUserId: userId,
        action: "organizer.application_withdrawn",
        targetTable: "organizer_applications",
        targetId: data.applicationId,
      });
    } catch {}

    return { ok: true };
  });

// ─── listOrganizerApplications ───────────────────────────────────────────────
export const listOrganizerApplications = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        status: z.array(z.enum(["pending", "needs_info", "approved", "rejected"])).optional(),
        search: z.string().trim().max(120).optional(),
        page: z.number().int().min(1).max(1000).optional(),
        pageSize: z.number().int().min(1).max(100).optional(),
      })
      .parse(d ?? {}),
  )
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context as any;
    if (!(await loadIsAdmin(supabase, userId))) throw new Error("Forbidden: admin only.");

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const page = data.page ?? 1;
    const pageSize = data.pageSize ?? 25;
    const from = (page - 1) * pageSize;
    const to = from + pageSize - 1;

    let q = supabaseAdmin
      .from("organizer_applications")
      .select(
        "id,user_id,sport,city,ig_handle,whatsapp,venues_text,pitch_text,status,reviewer_note,support_thread_id,created_at,decided_at",
        { count: "exact" },
      )
      .order("created_at", { ascending: false })
      .range(from, to);
    if (data.status && data.status.length > 0) q = q.in("status", data.status);

    const { data: rows, error, count } = await q;
    if (error) throw new Error(error.message);

    const userIds = Array.from(
      new Set(((rows ?? []) as Array<{ user_id: string }>).map((r) => r.user_id)),
    );
    const profilesById = new Map<string, any>();
    if (userIds.length > 0) {
      const { data: profs } = await supabaseAdmin
        .from("profiles")
        .select("id,username,display_name,avatar_url,is_verified,can_organize,display_tier")
        .in("id", userIds);
      for (const p of (profs ?? []) as any[]) profilesById.set(p.id, p);
    }

    // Most recent message preview per thread
    const threadIds = Array.from(
      new Set(
        ((rows ?? []) as Array<{ support_thread_id: string | null }>)
          .map((r) => r.support_thread_id)
          .filter((x): x is string => !!x),
      ),
    );
    const lastByThread = new Map<
      string,
      { body: string | null; created_at: string; sender_id: string }
    >();
    if (threadIds.length > 0) {
      const { data: msgs } = await supabaseAdmin
        .from("dm_messages")
        .select("thread_id,body,created_at,sender_id")
        .in("thread_id", threadIds)
        .order("created_at", { ascending: false })
        .limit(threadIds.length * 5);
      for (const m of (msgs ?? []) as Array<{
        thread_id: string;
        body: string | null;
        created_at: string;
        sender_id: string;
      }>) {
        if (!lastByThread.has(m.thread_id)) {
          lastByThread.set(m.thread_id, {
            body: m.body,
            created_at: m.created_at,
            sender_id: m.sender_id,
          });
        }
      }
    }

    const items = ((rows ?? []) as any[]).map((r) => ({
      ...r,
      applicant: profilesById.get(r.user_id) ?? null,
      last_message: r.support_thread_id ? (lastByThread.get(r.support_thread_id) ?? null) : null,
    }));

    const q2 = supabaseAdmin
      .from("organizer_applications")
      .select("*", { count: "exact", head: true });
    if (data.search && userIds.length > 0) {
      // simple search: filter resulting items by display_name client-side
    }

    return { items, total: count ?? items.length, page, pageSize };
  });

// ─── decideOrganizerApplication ──────────────────────────────────────────────
export const decideOrganizerApplication = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        applicationId: z.string().uuid(),
        decision: z.enum(["approve", "reject", "needs_info"]),
        note: z.string().trim().max(2000).optional(),
      })
      .parse(d),
  )
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context as any;
    if (!(await loadIsAdmin(supabase, userId))) throw new Error("Forbidden: admin only.");
    if (data.decision === "needs_info" && !data.note) {
      throw new Error("A note is required when requesting more info.");
    }

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: before } = await supabaseAdmin
      .from("organizer_applications")
      .select("*")
      .eq("id", data.applicationId)
      .maybeSingle();
    if (!before) throw new Error("Application not found.");

    const nextStatus =
      data.decision === "approve"
        ? "approved"
        : data.decision === "reject"
          ? "rejected"
          : "needs_info";
    const decidedAt = data.decision === "needs_info" ? null : new Date().toISOString();

    const { data: after, error: upErr } = await supabaseAdmin
      .from("organizer_applications")
      .update({
        status: nextStatus,
        reviewer_id: userId,
        reviewer_note: data.note ?? (before as any).reviewer_note ?? null,
        decided_at: decidedAt,
      })
      .eq("id", data.applicationId)
      .select("*")
      .single();
    if (upErr) throw new Error(upErr.message);

    // On approve: flip organizer + verified flags on profile
    if (data.decision === "approve") {
      const nowIso = new Date().toISOString();
      const { error: profErr } = await supabaseAdmin
        .from("profiles")
        .update({
          can_organize: true,
          organizer_approved_at: nowIso,
          is_verified: true,
          verified_at: nowIso,
          verified_by: userId,
        })
        .eq("id", (before as any).user_id);
      if (profErr) console.warn("[organizer] profile flag update failed", profErr.message);
    }

    // System message in thread
    if ((before as any).support_thread_id) {
      try {
        const msg =
          data.decision === "approve"
            ? "✅ Your application has been approved. Welcome aboard."
            : data.decision === "reject"
              ? `❌ Your application was not approved.${data.note ? ` Note: ${data.note}` : ""}`
              : `ℹ️ We need a bit more information. ${data.note ?? ""}`;
        await postSystemMessage(supabaseAdmin, (before as any).support_thread_id, userId, msg);
      } catch {}
    }

    // Audit
    try {
      const { writeAdminAudit } = await import("@/lib/admin-audit.server");
      await writeAdminAudit({
        actorUserId: userId,
        action: "organizer.application_decided",
        targetTable: "organizer_applications",
        targetId: data.applicationId,
        before,
        after,
        metadata: { decision: data.decision, note: data.note ?? null },
      });
      if (data.decision === "approve") {
        await writeAdminAudit({
          actorUserId: userId,
          action: "user.organizer_approved",
          targetTable: "profiles",
          targetId: (before as any).user_id,
        });
        await writeAdminAudit({
          actorUserId: userId,
          action: "user.verified",
          targetTable: "profiles",
          targetId: (before as any).user_id,
          metadata: { reason: "organizer_approval" },
        });
      }
    } catch {}

    // Notify applicant
    try {
      const { notifyUsers } = await import("@/lib/notify.server");
      await notifyUsers({
        userIds: [(before as any).user_id],
        category: "general",
        title:
          data.decision === "approve"
            ? "You're now an ILWIR Organizer 🎉"
            : data.decision === "reject"
              ? "Organizer application update"
              : "We need more info on your application",
        body:
          data.decision === "approve"
            ? "Your blue tick is live. Open the app to set up your first league or tournament."
            : (data.note ?? "Tap to see the full message from our team."),
        url: "/become-organizer",
        source: "organizer.application_decided",
        dedupeKey: `organizer_app_decided:${data.applicationId}:${nextStatus}`,
      });
    } catch (e) {
      console.warn("[organizer] notify applicant failed", e);
    }

    return { ok: true, status: nextStatus };
  });

// ─── setProfileVerified (Staff Lens blue-tick toggle) ────────────────────────
export const setProfileVerified = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        userId: z.string().uuid(),
        verified: z.boolean(),
        reason: z.string().trim().max(500).optional(),
      })
      .parse(d),
  )
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context as any;
    if (!(await loadIsAdmin(supabase, userId))) throw new Error("Forbidden: admin only.");

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: before } = await supabaseAdmin
      .from("profiles")
      .select("id,is_verified,verified_at,verified_by")
      .eq("id", data.userId)
      .maybeSingle();
    if (!before) throw new Error("Profile not found.");

    const nowIso = new Date().toISOString();
    const { error } = await supabaseAdmin
      .from("profiles")
      .update({
        is_verified: data.verified,
        verified_at: data.verified ? nowIso : null,
        verified_by: data.verified ? userId : null,
      })
      .eq("id", data.userId);
    if (error) throw new Error(error.message);

    try {
      const { writeAdminAudit } = await import("@/lib/admin-audit.server");
      await writeAdminAudit({
        actorUserId: userId,
        action: data.verified ? "user.verified" : "user.unverified",
        targetTable: "profiles",
        targetId: data.userId,
        before,
        after: { is_verified: data.verified },
        metadata: { reason: data.reason ?? null, source: "staff_lens_toggle" },
      });
    } catch {}

    return { ok: true, isVerified: data.verified };
  });

// ─── Batch 2: Competition creation + review workflow ─────────────────────────

export const getMyOrganizerCapability = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context as any;
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const gate = await loadCanOrganize(supabase, supabaseAdmin, userId);
    return gate;
  });


function slugify(s: string): string {
  return (
    (s
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/(^-|-$)/g, "")
      .slice(0, 60) || "competition") +
    "-" +
    Math.random().toString(36).slice(2, 7)
  );
}

async function ensureOrganizerSupportThread(
  supabaseAdmin: any,
  organizerId: string,
): Promise<string | null> {
  const admin = await pickAdminRecipient(supabaseAdmin);
  if (!admin || admin === organizerId) return null;
  try {
    return await ensureDmThread(supabaseAdmin, organizerId, admin);
  } catch (e) {
    console.warn("[organizer] support thread bootstrap failed", e);
    return null;
  }
}

async function notifyAdmins(
  supabaseAdmin: any,
  title: string,
  body: string,
  url: string,
  dedupeKey: string,
) {
  try {
    const { notifyUsers } = await import("@/lib/notify.server");
    const { data: admins } = await supabaseAdmin
      .from("user_roles")
      .select("user_id, role")
      .in("role", ADMIN_AUTHORITY_ROLES);
    const ids = dedupeAdminRecipients((admins ?? []) as Array<{ user_id: string; role: string }>);
    if (ids.length > 0) {
      await notifyUsers({
        userIds: ids,
        category: "general",
        title,
        body,
        url,
        source: "organizer.review",
        dedupeKey,
      });
    }
  } catch (e) {
    console.warn("[organizer] notify admins failed", e);
  }
}

const CreateLeagueSchema = z.object({
  name: z.string().trim().min(3).max(120),
  sport: z.string().trim().min(1).max(60),
  format: z.string().trim().min(1).max(40).default("team"),
  city: z.string().trim().max(120).optional().nullable(),
  region: z.string().trim().max(120).optional().nullable(),
  description: z.string().trim().max(4000).optional().nullable(),
  logoUrl: z.string().url().max(1000).optional().nullable(),
  clubId: z.string().uuid().optional().nullable(),
  sportConfig: z.record(z.string(), z.unknown()).optional(),
});

export const createOrganizerLeague = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => CreateLeagueSchema.parse(d))
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context as any;
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    // FR-029/FR-030: this door used to bypass the switch entirely. The shared gate now decides: staff create
    // approved leagues, a club creates only while `clubs_may_create_leagues` is ON and is saved pending_review.
    const { assertMayCreateLeague } = await import("@/lib/leagues/lifecycle-create.server");
    const grant = await assertMayCreateLeague(supabase, userId);
    const isStaff = grant.isStaff;

    const reviewStatus = grant.reviewStatus;
    // A competition attached to a club must belong to a club the caller runs.
    // club_id went into the insert unchecked, so any organiser could pass another
    // club's id and have their competition appear under it. is_club_admin is the
    // helper the club policies already use; it covers the club's owner and admins.
    if (data.clubId && !isStaff) {
      const { data: runsClub, error: clubErr } = await supabaseAdmin.rpc("is_club_admin", {
        _club_id: data.clubId,
        _user_id: userId,
      });
      if (clubErr) throw new Error("club_authority_check_failed");
      if (runsClub !== true) throw new Error("club_authority_required");
    }

    const { data: profile } = await supabaseAdmin
      .from("profiles")
      .select("display_name")
      .eq("id", userId)
      .maybeSingle();

    // Lock commission rate at creation time (tier-discounted)
    const { resolveCommissionBpsForOrganizer } = await import("@/lib/commission");
    const commissionBps = isStaff
      ? null // platform-owned leagues have no commission
      : await resolveCommissionBpsForOrganizer(supabase, userId);

    const { data: created, error } = await supabaseAdmin
      .from("leagues")
      .insert({
        name: data.name,
        slug: slugify(data.name),
        sport: data.sport,
        format: data.format ?? "team",
        city: data.city ?? null,
        region: data.region ?? null,
        description: data.description ?? null,
        logo_url: data.logoUrl ?? null,
        club_id: data.clubId ?? null,
        organizer_id: userId,
        organizer_user_id: userId,
        sport_config: data.sportConfig ?? {},
        status: "draft",
        review_status: reviewStatus,
        commission_rate_bps: commissionBps,
      } as any)
      .select("id,name,slug,review_status")
      .single();
    if (error) throw new Error(`League create failed: ${error.message}`);
    const leagueId = (created as { id: string }).id;

    try {
      const { writeAdminAudit } = await import("@/lib/admin-audit.server");
      await writeAdminAudit({
        actorUserId: userId,
        action: isStaff ? "league.created" : "league.submitted_for_review",
        targetTable: "leagues",
        targetId: leagueId,
        after: { name: data.name, sport: data.sport, review_status: reviewStatus },
      });
    } catch {}

    if (!isStaff) {
      const threadId = await ensureOrganizerSupportThread(supabaseAdmin, userId);
      if (threadId) {
        try {
          await postSystemMessage(
            supabaseAdmin,
            threadId,
            userId,
            `📨 Submitted league "${data.name}" (${data.sport}) for review.`,
          );
        } catch {}
      }
      await notifyAdmins(
        supabaseAdmin,
        "New league pending review",
        `${(profile as any)?.display_name ?? "An organizer"} submitted "${data.name}" (${data.sport}).`,
        `/admin/competitions-queue?id=${leagueId}&type=league`,
        `league_submitted:${leagueId}`,
      );
    }

    return { ok: true, leagueId, reviewStatus };
  });

const CreateTournamentSchema = z.object({
  name: z.string().trim().min(3).max(120),
  sport: z.string().trim().min(1).max(60),
  format: z.enum(["single_elim", "double_elim", "round_robin", "swiss"]).default("single_elim"),
  city: z.string().trim().max(120).optional().nullable(),
  description: z.string().trim().max(4000).optional().nullable(),
  bannerUrl: z.string().url().max(1000).optional().nullable(),
  clubId: z.string().uuid().optional().nullable(),
  maxTeams: z.number().int().min(2).max(256).default(8),
  feeCents: z.number().int().min(0).max(10_000_000).default(0),
  startsAt: z.string().datetime().optional().nullable(),
  endsAt: z.string().datetime().optional().nullable(),
  registrationClosesAt: z.string().datetime().optional().nullable(),
  isPublic: z.boolean().default(true),
});

export const createOrganizerTournament = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => CreateTournamentSchema.parse(d))
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context as any;
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const gate = await loadCanOrganize(supabase, supabaseAdmin, userId);
    if (!gate.canOrganize) {
      throw new Error(
        "Forbidden: you need to be an approved ILWIR Organizer to create a competition.",
      );
    }

    const reviewStatus = gate.isAdmin ? "approved" : "pending_review";

    // Bank-fields gate: paid competitions require verified payout bank.
    if (!gate.isAdmin && (data.feeCents ?? 0) > 0) {
      const { data: ready } = await supabaseAdmin.rpc("is_organizer_payout_ready", {
        _user_id: userId,
      });
      if (ready !== true) {
        throw new Error(
          "Add your payout bank details in Profile → Settings → Payouts before creating a paid competition.",
        );
      }
    }

    // Lock commission at creation
    const { resolveCommissionBpsForOrganizer } = await import("@/lib/commission");
    const commissionBps = gate.isAdmin
      ? null
      : await resolveCommissionBpsForOrganizer(supabase, userId);

    // A competition attached to a club must belong to a club the caller runs.
    // club_id went into the insert unchecked, so any organiser could pass another
    // club's id and have their competition appear under it. is_club_admin is the
    // helper the club policies already use; it covers the club's owner and admins.
    if (data.clubId && !gate.isAdmin) {
      const { data: runsClub, error: clubErr } = await supabaseAdmin.rpc("is_club_admin", {
        _club_id: data.clubId,
        _user_id: userId,
      });
      if (clubErr) throw new Error("club_authority_check_failed");
      if (runsClub !== true) throw new Error("club_authority_required");
    }

    const { data: profile } = await supabaseAdmin
      .from("profiles")
      .select("display_name")
      .eq("id", userId)
      .maybeSingle();

    const { data: created, error } = await supabaseAdmin
      .from("tournaments")
      .insert({
        name: data.name,
        description: data.description ?? null,
        banner_url: data.bannerUrl ?? null,
        club_id: data.clubId ?? null,
        created_by: userId,
        organizer_user_id: userId,
        format: data.format,
        status: "draft",
        max_teams: data.maxTeams,
        fee_cents: data.feeCents,
        starts_at: data.startsAt ?? null,
        ends_at: data.endsAt ?? null,
        registration_closes_at: data.registrationClosesAt ?? null,
        is_public: data.isPublic,
        city: data.city ?? null,
        review_status: reviewStatus,
        commission_rate_bps: commissionBps,
      } as any)
      .select("id,name,review_status")
      .single();
    if (error) throw new Error(`Tournament create failed: ${error.message}`);
    const tournamentId = (created as { id: string }).id;

    try {
      const { writeAdminAudit } = await import("@/lib/admin-audit.server");
      await writeAdminAudit({
        actorUserId: userId,
        action: gate.isAdmin ? "tournament.created" : "tournament.submitted_for_review",
        targetTable: "tournaments",
        targetId: tournamentId,
        after: { name: data.name, sport: data.sport, review_status: reviewStatus },
      });
    } catch {}

    if (!gate.isAdmin) {
      const threadId = await ensureOrganizerSupportThread(supabaseAdmin, userId);
      if (threadId) {
        try {
          await postSystemMessage(
            supabaseAdmin,
            threadId,
            userId,
            `📨 Submitted tournament "${data.name}" (${data.sport}) for review.`,
          );
        } catch {}
      }
      await notifyAdmins(
        supabaseAdmin,
        "New tournament pending review",
        `${(profile as any)?.display_name ?? "An organizer"} submitted "${data.name}" (${data.sport}).`,
        `/admin/competitions-queue?id=${tournamentId}&type=tournament`,
        `tournament_submitted:${tournamentId}`,
      );
    }

    return { ok: true, tournamentId, reviewStatus };
  });

export const listCompetitionsPendingReview = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        status: z.enum(["pending_review", "approved", "rejected"]).optional(),
        page: z.number().int().min(1).max(1000).optional(),
        pageSize: z.number().int().min(1).max(100).optional(),
      })
      .parse(d ?? {}),
  )
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context as any;
    if (!(await loadIsAdmin(supabase, userId))) throw new Error("Forbidden: admin only.");

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const reviewStatus = data.status ?? "pending_review";
    const page = data.page ?? 1;
    const pageSize = data.pageSize ?? 25;

    const [leaguesRes, tournamentsRes] = await Promise.all([
      supabaseAdmin
        .from("leagues")
        .select(
          "id,name,sport,organizer_user_id,review_status,review_note,reviewed_at,created_at,status",
        )
        .eq("review_status", reviewStatus)
        .order("created_at", { ascending: false })
        .limit(200),
      supabaseAdmin
        .from("tournaments")
        .select(
          "id,name,organizer_user_id,review_status,review_note,reviewed_at,created_at,status,fee_cents",
        )
        .eq("review_status", reviewStatus)
        .order("created_at", { ascending: false })
        .limit(200),
    ]);
    if (leaguesRes.error) throw new Error(leaguesRes.error.message);
    if (tournamentsRes.error) throw new Error(tournamentsRes.error.message);

    const merged = [
      ...((leaguesRes.data ?? []) as any[]).map((r) => ({ ...r, _type: "league" as const })),
      ...((tournamentsRes.data ?? []) as any[]).map((r) => ({
        ...r,
        _type: "tournament" as const,
        sport: null,
      })),
    ].sort((a, b) => (a.created_at < b.created_at ? 1 : -1));

    const total = merged.length;
    const from = (page - 1) * pageSize;
    const items = merged.slice(from, from + pageSize);

    const organizerIds = Array.from(
      new Set(items.map((r) => r.organizer_user_id).filter((x): x is string => !!x)),
    );
    const profilesById = new Map<string, any>();
    if (organizerIds.length > 0) {
      const { data: profs } = await supabaseAdmin
        .from("profiles")
        .select("id,username,display_name,avatar_url,is_verified,can_organize,display_tier")
        .in("id", organizerIds);
      for (const p of (profs ?? []) as any[]) profilesById.set(p.id, p);
    }

    return {
      items: items.map((r) => ({
        ...r,
        organizer: r.organizer_user_id ? (profilesById.get(r.organizer_user_id) ?? null) : null,
      })),
      total,
      page,
      pageSize,
    };
  });

export const decideCompetitionReview = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        competitionType: z.enum(["league", "tournament"]),
        competitionId: z.string().uuid(),
        decision: z.enum(["approve", "reject"]),
        note: z.string().trim().max(2000).optional(),
      })
      .parse(d),
  )
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context as any;
    if (!(await loadIsAdmin(supabase, userId))) throw new Error("Forbidden: admin only.");
    if (data.decision === "reject" && !data.note) {
      throw new Error("A note is required when rejecting a competition.");
    }

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { snapshotRow, writeAdminAudit } = await import("@/lib/admin-audit.server");
    const table = data.competitionType === "league" ? "leagues" : "tournaments";
    const before = await snapshotRow(table, data.competitionId);
    if (!before) throw new Error("Competition not found.");

    const nextStatus = data.decision === "approve" ? "approved" : "rejected";
    const nowIso = new Date().toISOString();
    const { data: after, error } = await supabaseAdmin
      .from(table as any)
      .update({
        review_status: nextStatus,
        reviewed_by: userId,
        reviewed_at: nowIso,
        review_note: data.note ?? (before as any).review_note ?? null,
      })
      .eq("id", data.competitionId)
      .select("*")
      .single();
    if (error) throw new Error(error.message);

    const organizerId = (before as any).organizer_user_id as string | null;
    const compName = (before as any).name as string;

    try {
      await writeAdminAudit({
        actorUserId: userId,
        action: `${data.competitionType}.${data.decision === "approve" ? "approved" : "rejected"}`,
        targetTable: table,
        targetId: data.competitionId,
        before,
        after,
        metadata: { note: data.note ?? null },
      });
    } catch {}

    if (organizerId) {
      const threadId = await ensureOrganizerSupportThread(supabaseAdmin, organizerId);
      if (threadId) {
        const msg =
          data.decision === "approve"
            ? `✅ Your ${data.competitionType} "${compName}" has been approved and is now visible to players.`
            : `❌ Your ${data.competitionType} "${compName}" was rejected. Note: ${data.note}`;
        try {
          await postSystemMessage(supabaseAdmin, threadId, userId, msg);
        } catch {}
      }
      try {
        const { notifyUsers } = await import("@/lib/notify.server");
        await notifyUsers({
          userIds: [organizerId],
          category: "general",
          title:
            data.decision === "approve"
              ? `Your ${data.competitionType} was approved 🎉`
              : `Your ${data.competitionType} needs changes`,
          body:
            data.decision === "approve"
              ? `"${compName}" is now live.`
              : (data.note ?? "Tap to see the reviewer's note."),
          url: "/me/organizing",
          source: "organizer.competition_decided",
          dedupeKey: `comp_decided:${data.competitionType}:${data.competitionId}:${nextStatus}`,
        });
      } catch (e) {
        console.warn("[organizer] notify organizer failed", e);
      }
    }

    return { ok: true, status: nextStatus };
  });

export const listMyOrganizing = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        status: z.enum(["pending_review", "approved", "rejected"]).optional(),
      })
      .parse(d ?? {}),
  )
  .handler(async ({ context, data }) => {
    const { userId } = context as any;
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    let lq = supabaseAdmin
      .from("leagues")
      .select("id,name,sport,review_status,review_note,reviewed_at,created_at,status,slug")
      .eq("organizer_user_id", userId)
      .order("created_at", { ascending: false });
    let tq = supabaseAdmin
      .from("tournaments")
      .select("id,name,review_status,review_note,reviewed_at,created_at,status,fee_cents")
      .eq("organizer_user_id", userId)
      .order("created_at", { ascending: false });
    if (data.status) {
      lq = lq.eq("review_status", data.status);
      tq = tq.eq("review_status", data.status);
    }
    const [lRes, tRes] = await Promise.all([lq, tq]);
    if (lRes.error) throw new Error(lRes.error.message);
    if (tRes.error) throw new Error(tRes.error.message);

    const items = [
      ...((lRes.data ?? []) as any[]).map((r) => ({ ...r, _type: "league" as const })),
      ...((tRes.data ?? []) as any[]).map((r) => ({
        ...r,
        _type: "tournament" as const,
        sport: null,
      })),
    ].sort((a, b) => (a.created_at < b.created_at ? 1 : -1));

    return { items };
  });

export const resubmitCompetitionForReview = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        competitionType: z.enum(["league", "tournament"]),
        competitionId: z.string().uuid(),
      })
      .parse(d),
  )
  .handler(async ({ context, data }) => {
    const { userId } = context as any;
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { snapshotRow, writeAdminAudit } = await import("@/lib/admin-audit.server");
    const table = data.competitionType === "league" ? "leagues" : "tournaments";
    const before = await snapshotRow(table, data.competitionId);
    if (!before) throw new Error("Competition not found.");
    if ((before as any).organizer_user_id !== userId) throw new Error("Not your competition.");
    if ((before as any).review_status !== "rejected") {
      throw new Error("Only rejected competitions can be resubmitted.");
    }

    const { data: after, error } = await supabaseAdmin
      .from(table as any)
      .update({
        review_status: "pending_review",
        reviewed_by: null,
        reviewed_at: null,
        review_note: null,
      })
      .eq("id", data.competitionId)
      .select("*")
      .single();
    if (error) throw new Error(error.message);

    try {
      await writeAdminAudit({
        actorUserId: userId,
        action: `${data.competitionType}.resubmitted_for_review`,
        targetTable: table,
        targetId: data.competitionId,
        before,
        after,
      });
    } catch {}

    await notifyAdmins(
      supabaseAdmin,
      `Resubmitted ${data.competitionType} for review`,
      `"${(before as any).name}" is back in the queue.`,
      `/admin/competitions-queue?id=${data.competitionId}&type=${data.competitionType}`,
      `comp_resubmit:${data.competitionType}:${data.competitionId}:${Date.now()}`,
    );

    return { ok: true };
  });

