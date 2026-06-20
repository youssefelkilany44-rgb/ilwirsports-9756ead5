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
    .eq("role", "admin")
    .order("created_at", { ascending: true })
    .limit(1)
    .maybeSingle();
  return (data as { user_id?: string } | null)?.user_id ?? null;
}

async function ensureDmThread(
  supabaseAdmin: any,
  userA: string,
  userB: string,
): Promise<string> {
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
    const ageDays = Math.floor(
      (Date.now() - createdAt.getTime()) / (1000 * 60 * 60 * 24),
    );
    if (ageDays < MIN_ACCOUNT_AGE_DAYS) {
      throw new Error(
        `Your account must be at least ${MIN_ACCOUNT_AGE_DAYS} days old to apply. (Currently ${ageDays} day${ageDays === 1 ? "" : "s"}.)`,
      );
    }

    const { count: sessionsJoined } = await supabase
      .from("session_participants")
      .select("id", { count: "exact", head: true })
      .eq("user_id", userId)
      .eq("status", "joined");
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
        .select("user_id")
        .eq("role", "admin");
      const adminIds = ((admins ?? []) as Array<{ user_id: string }>).map(
        (r) => r.user_id,
      );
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
      .update({ status: "rejected", reviewer_note: "Withdrawn by applicant", decided_at: new Date().toISOString() })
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
        status: z
          .array(z.enum(["pending", "needs_info", "approved", "rejected"]))
          .optional(),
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
    let profilesById = new Map<string, any>();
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
    const lastByThread = new Map<string, { body: string | null; created_at: string; sender_id: string }>();
    if (threadIds.length > 0) {
      const { data: msgs } = await supabaseAdmin
        .from("dm_messages")
        .select("thread_id,body,created_at,sender_id")
        .in("thread_id", threadIds)
        .order("created_at", { ascending: false })
        .limit(threadIds.length * 5);
      for (const m of (msgs ?? []) as Array<{ thread_id: string; body: string | null; created_at: string; sender_id: string }>) {
        if (!lastByThread.has(m.thread_id)) {
          lastByThread.set(m.thread_id, { body: m.body, created_at: m.created_at, sender_id: m.sender_id });
        }
      }
    }

    const items = ((rows ?? []) as any[]).map((r) => ({
      ...r,
      applicant: profilesById.get(r.user_id) ?? null,
      last_message: r.support_thread_id ? lastByThread.get(r.support_thread_id) ?? null : null,
    }));

    let q2 = supabaseAdmin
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
      data.decision === "approve" ? "approved" : data.decision === "reject" ? "rejected" : "needs_info";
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
            : data.note ?? "Tap to see the full message from our team.",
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
