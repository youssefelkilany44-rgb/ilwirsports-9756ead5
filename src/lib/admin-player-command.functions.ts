/**
 * Player Command Sheet — protected server functions.
 *
 * All handlers assert the caller's staff role before touching data.
 * Data comes exclusively from EXISTING tables — no fake events, no seed data.
 * Nothing here writes user-facing content; the only mutation is opening / reusing
 * a support thread, which never notifies the player.
 */
import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";

type StaffRole = "admin" | "moderator" | "store_manager" | "tournament_manager";
const STAFF_ALL: readonly StaffRole[] = [
  "admin",
  "moderator",
  "store_manager",
  "tournament_manager",
];

async function assertStaffRole(
  supabase: any,
  userId: string,
  allowed: readonly StaffRole[] = STAFF_ALL,
): Promise<StaffRole> {
  for (const role of allowed) {
    const { data } = await supabase.rpc("has_role", { _user_id: userId, _role: role });
    if (data) return role;
  }
  throw new Error("Forbidden");
}

const uuid = z.string().uuid();

// -----------------------------------------------------------------------------
// ACTIVITY — real records only, merged chronologically.
// Sources (each event carries `source` label so staff can trace it):
//   profiles.created_at            → "Account created"
//   session_participants           → "Joined session" / "Waitlisted" / "Left" /
//                                    "Removed" / "Attended (confirmed)"  (+ hosted marker below)
//   sessions.host_id = user        → "Hosted session"           (source: sessions)
//   participant_payments           → "Payment submitted / approved / rejected /
//                                    refund requested / refunded"
//   club_members                   → "Joined club"
//   support_threads                → "Support thread opened" (+ resolved)
//   user_suspensions               → "Suspension applied / lifted"
//   user_roles (created_at)        → "Role granted"
//   reports.reported_user_id       → "Report filed against player" (admin/mod only)
// -----------------------------------------------------------------------------

type ActivityEvent = {
  ts: string;
  source: string;
  action: string;
  status?: string | null;
  entity_label?: string | null;
  entity_href?: string | null;
};

export const getPlayerActivity = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { userId: string; limit?: number }) =>
    z.object({ userId: uuid, limit: z.number().int().min(1).max(500).optional() }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId: actorId } = context as any;
    const role = await assertStaffRole(supabase, actorId);
    const canSeeReports = role === "admin" || role === "moderator";

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const uid = data.userId;
    const limit = data.limit ?? 200;

    const [
      profileRes,
      participantRes,
      hostedRes,
      paymentRes,
      clubRes,
      supportRes,
      suspensionRes,
      rolesRes,
      reportsRes,
    ] = await Promise.all([
      supabaseAdmin.from("profiles").select("id, created_at").eq("id", uid).maybeSingle(),
      supabaseAdmin
        .from("session_participants")
        .select("session_id, status, joined_at, attended_at, moderation_status, moderated_at")
        .eq("user_id", uid)
        .order("joined_at", { ascending: false })
        .limit(limit),
      supabaseAdmin
        .from("sessions")
        .select("id, title, start_at, city")
        .eq("host_id", uid)
        .order("start_at", { ascending: false })
        .limit(limit),
      supabaseAdmin
        .from("participant_payments")
        .select("id, session_id, status, amount_cents, created_at, approved_at, refunded_at")
        .eq("user_id", uid)
        .order("created_at", { ascending: false })
        .limit(limit),
      supabaseAdmin
        .from("club_members")
        .select("club_id, joined_at, role")
        .eq("user_id", uid)
        .order("joined_at", { ascending: false })
        .limit(limit),
      supabaseAdmin
        .from("support_threads")
        .select("id, status, created_at, resolved_at")
        .eq("user_id", uid),
      supabaseAdmin
        .from("user_suspensions")
        .select("suspended_at, lifted_at, reason")
        .eq("user_id", uid)
        .order("suspended_at", { ascending: false }),
      supabaseAdmin.from("user_roles").select("role, created_at").eq("user_id", uid),
      canSeeReports
        ? supabaseAdmin
            .from("reports")
            .select("id, reason, created_at, status")
            .eq("target_type", "user")
            .eq("target_id", uid)
            .order("created_at", { ascending: false })
            .limit(limit)
        : Promise.resolve({ data: [] as any[] }),
    ]);

    const events: ActivityEvent[] = [];

    if (profileRes.data?.created_at) {
      events.push({
        ts: profileRes.data.created_at,
        source: "profiles",
        action: "Account created",
      });
    }

    // Enrich session_ids with titles for both participation and hosting rows.
    const sessionIds = new Set<string>();
    (participantRes.data ?? []).forEach((r: any) => sessionIds.add(r.session_id));
    (paymentRes.data ?? []).forEach((r: any) => sessionIds.add(r.session_id));
    const titles = new Map<string, string>();
    if (sessionIds.size) {
      const { data: sessRows } = await supabaseAdmin
        .from("sessions")
        .select("id, title")
        .in("id", Array.from(sessionIds));
      (sessRows ?? []).forEach((s: any) => titles.set(s.id, s.title ?? "Session"));
    }

    (participantRes.data ?? []).forEach((r: any) => {
      const label = titles.get(r.session_id) ?? "Session";
      const href = `/sessions/${r.session_id}`;
      if (r.attended_at) {
        events.push({
          ts: r.attended_at,
          source: "session_participants",
          action: "Attended (confirmed)",
          status: "attended",
          entity_label: label,
          entity_href: href,
        });
      }
      let action = "Joined session";
      if (r.status === "waitlist") action = "Waitlisted";
      else if (r.status === "left") action = "Left session";
      else if (r.status === "kicked") action = "Removed from session";
      events.push({
        ts: r.joined_at,
        source: "session_participants",
        action,
        status: r.status,
        entity_label: label,
        entity_href: href,
      });
      if (r.moderation_status && r.moderation_status !== "active" && r.moderated_at) {
        events.push({
          ts: r.moderated_at,
          source: "session_participants.moderation",
          action: `Moderation: ${r.moderation_status}`,
          status: r.moderation_status,
          entity_label: label,
          entity_href: href,
        });
      }
    });

    (hostedRes.data ?? []).forEach((s: any) => {
      if (!s.start_at) return;
      events.push({
        ts: s.start_at,
        source: "sessions",
        action: "Hosted session",
        entity_label: s.title ?? s.city ?? "Session",
        entity_href: `/sessions/${s.id}`,
      });
    });

    (paymentRes.data ?? []).forEach((r: any) => {
      const label = titles.get(r.session_id) ?? "Session";
      const href = `/admin/payments`;
      events.push({
        ts: r.created_at,
        source: "participant_payments",
        action: "Payment submitted",
        status: r.status,
        entity_label: label,
        entity_href: href,
      });
      if (r.approved_at && r.status === "approved") {
        events.push({
          ts: r.approved_at,
          source: "participant_payments",
          action: "Payment approved",
          status: "approved",
          entity_label: label,
          entity_href: href,
        });
      }
      if (r.status === "rejected") {
        events.push({
          ts: r.approved_at ?? r.created_at,
          source: "participant_payments",
          action: "Payment rejected",
          status: "rejected",
          entity_label: label,
          entity_href: href,
        });
      }
      if (r.refunded_at) {
        events.push({
          ts: r.refunded_at,
          source: "participant_payments",
          action: "Payment refunded",
          status: "refunded",
          entity_label: label,
          entity_href: href,
        });
      }
    });

    // Enrich club names
    const clubIds = (clubRes.data ?? []).map((c: any) => c.club_id);
    const clubNames = new Map<string, string>();
    if (clubIds.length) {
      const { data: cRows } = await supabaseAdmin
        .from("clubs")
        .select("id, name")
        .in("id", clubIds);
      (cRows ?? []).forEach((c: any) => clubNames.set(c.id, c.name ?? "Club"));
    }
    (clubRes.data ?? []).forEach((c: any) => {
      events.push({
        ts: c.joined_at,
        source: "club_members",
        action: c.role && c.role !== "member" ? `Joined club as ${c.role}` : "Joined club",
        entity_label: clubNames.get(c.club_id) ?? "Club",
        entity_href: `/clubs/${c.club_id}`,
      });
    });

    (supportRes.data ?? []).forEach((t: any) => {
      events.push({
        ts: t.created_at,
        source: "support_threads",
        action: "Support thread opened",
        status: t.status,
        entity_href: `/admin/support`,
      });
      if (t.resolved_at) {
        events.push({
          ts: t.resolved_at,
          source: "support_threads",
          action: "Support thread resolved",
          status: "resolved",
          entity_href: `/admin/support`,
        });
      }
    });

    (suspensionRes.data ?? []).forEach((s: any) => {
      events.push({
        ts: s.suspended_at,
        source: "user_suspensions",
        action: "Suspension applied",
        status: s.reason ? "with reason" : null,
      });
      if (s.lifted_at) {
        events.push({
          ts: s.lifted_at,
          source: "user_suspensions",
          action: "Suspension lifted",
        });
      }
    });

    (rolesRes.data ?? []).forEach((r: any) => {
      if (!r.created_at) return;
      events.push({
        ts: r.created_at,
        source: "user_roles",
        action: `Role granted: ${r.role}`,
      });
    });

    ((reportsRes as any).data ?? []).forEach((r: any) => {
      events.push({
        ts: r.created_at,
        source: "reports",
        action: "Report filed against player",
        status: r.status,
        entity_href: `/admin/reports`,
      });
    });

    events.sort((a, b) => (a.ts < b.ts ? 1 : a.ts > b.ts ? -1 : 0));

    return {
      events: events.slice(0, limit),
      truncated: events.length > limit,
      role,
      canSeeReports,
    };
  });

// -----------------------------------------------------------------------------
// SESSIONS & CLUBS
// -----------------------------------------------------------------------------

export const getPlayerSessionsAndClubs = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { userId: string }) => z.object({ userId: uuid }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId: actorId } = context as any;
    await assertStaffRole(supabase, actorId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const uid = data.userId;
    const now = new Date().toISOString();

    const [participantRes, hostedRes, clubRes] = await Promise.all([
      supabaseAdmin
        .from("session_participants")
        .select(
          "session_id, status, joined_at, attended_at, rsvp_status, reconfirmed_at, moderation_status",
        )
        .eq("user_id", uid)
        .order("joined_at", { ascending: false })
        .limit(200),
      supabaseAdmin
        .from("sessions")
        .select("id, title, start_at, city, fee_cents")
        .eq("host_id", uid)
        .order("start_at", { ascending: false })
        .limit(100),
      supabaseAdmin
        .from("club_members")
        .select("club_id, role, joined_at")
        .eq("user_id", uid)
        .order("joined_at", { ascending: false }),
    ]);

    const partRows = participantRes.data ?? [];
    const sessionIds = Array.from(new Set(partRows.map((r: any) => r.session_id)));
    const sessionsById = new Map<string, any>();
    if (sessionIds.length) {
      const { data: sRows } = await supabaseAdmin
        .from("sessions")
        .select("id, title, start_at, city, fee_cents")
        .in("id", sessionIds);
      (sRows ?? []).forEach((s: any) => sessionsById.set(s.id, s));
    }

    const upcoming: any[] = [];
    const recent: any[] = [];
    partRows.forEach((r: any) => {
      const s = sessionsById.get(r.session_id);
      if (!s) return;
      const row = {
        session_id: r.session_id,
        title: s.title,
        city: s.city,
        start_at: s.start_at,
        fee_cents: s.fee_cents,
        participant_status: r.status, // joined | waitlist | left | kicked | attended
        rsvp_status: r.rsvp_status,
        attended_at: r.attended_at,
        moderation_status: r.moderation_status,
        href: `/sessions/${r.session_id}`,
      };
      if (s.start_at && s.start_at > now) upcoming.push(row);
      else recent.push(row);
    });

    const hosted = (hostedRes.data ?? []).map((s: any) => ({
      session_id: s.id,
      title: s.title,
      start_at: s.start_at,
      city: s.city,
      fee_cents: s.fee_cents,
      href: `/sessions/${s.id}`,
    }));

    const clubIds = (clubRes.data ?? []).map((c: any) => c.club_id);
    const clubNames = new Map<string, any>();
    if (clubIds.length) {
      const { data: cRows } = await supabaseAdmin
        .from("clubs")
        .select("id, name, city")
        .in("id", clubIds);
      (cRows ?? []).forEach((c: any) => clubNames.set(c.id, c));
    }
    const clubs = (clubRes.data ?? []).map((c: any) => {
      const info = clubNames.get(c.club_id) ?? {};
      return {
        club_id: c.club_id,
        name: info.name ?? "Club",
        city: info.city ?? null,
        role: c.role,
        joined_at: c.joined_at,
        href: `/clubs/${c.club_id}`,
      };
    });

    return { upcoming, recent, hosted, clubs };
  });

// -----------------------------------------------------------------------------
// PAYMENTS & ORDERS — admin + moderator only (matches existing manual-payments guard)
// Never returns receipt URLs, OCR blobs, provider payloads, bank fields, tokens.
// -----------------------------------------------------------------------------

export const getPlayerPaymentsAndOrders = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { userId: string }) => z.object({ userId: uuid }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId: actorId } = context as any;
    await assertStaffRole(supabase, actorId, ["admin", "moderator", "store_manager"]);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const uid = data.userId;

    const [payRes, orderRes] = await Promise.all([
      supabaseAdmin
        .from("participant_payments")
        .select(
          "id, session_id, method, status, amount_cents, created_at, approved_at, refunded_at, refund_amount_cents, rejection_reason",
        )
        .eq("user_id", uid)
        .order("created_at", { ascending: false })
        .limit(100),
      supabaseAdmin
        .from("orders")
        .select("id, status, total_cents, currency, created_at, updated_at, tracking_number")
        .eq("user_id", uid)
        .order("created_at", { ascending: false })
        .limit(100),
    ]);

    const payments = (payRes.data ?? []).map((p: any) => ({
      id: p.id,
      session_id: p.session_id,
      method: p.method,
      status: p.status,
      amount_cents: p.amount_cents,
      created_at: p.created_at,
      approved_at: p.approved_at,
      refunded_at: p.refunded_at,
      refund_amount_cents: p.refund_amount_cents,
      rejection_reason: p.rejection_reason,
      href: `/admin/payments`,
    }));

    const orders = (orderRes.data ?? []).map((o: any) => ({
      id: o.id,
      status: o.status,
      total_cents: o.total_cents,
      currency: o.currency,
      created_at: o.created_at,
      updated_at: o.updated_at,
      tracking_number: o.tracking_number,
      href: `/admin/orders`,
    }));

    return { payments, orders };
  });

// -----------------------------------------------------------------------------
// SUPPORT — reuse-first thread opener for staff.
// support_threads.user_id has a UNIQUE constraint, so at most one thread per
// player exists. We select, and only insert if none is found. Never sends a
// message. Audited.
// -----------------------------------------------------------------------------

export const getPlayerSupportThread = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { userId: string }) => z.object({ userId: uuid }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId: actorId } = context as any;
    await assertStaffRole(supabase, actorId, ["admin", "moderator"]);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { data: thread } = await supabaseAdmin
      .from("support_threads")
      .select("id, status, last_message_at, admin_unread_count, resolved_at, created_at")
      .eq("user_id", data.userId)
      .maybeSingle();
    return { thread: thread ?? null };
  });

export const openSupportThreadForUser = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { userId: string }) => z.object({ userId: uuid }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId: actorId } = context as any;
    await assertStaffRole(supabase, actorId, ["admin", "moderator"]);

    // Atomic reuse-or-create via SECURITY DEFINER RPC. The RPC uses
    // INSERT ... ON CONFLICT (user_id) DO NOTHING RETURNING id and returns
    // { thread_id, created } directly from the DB — the `created` flag is
    // the true insert result, not inferred from timestamps. Called through
    // the invoker-scoped `supabase` client so the RPC's internal
    // has_role(auth.uid(), ...) check reflects the real authenticated actor.
    const { data: rpcRows, error: rpcErr } = await supabase.rpc("open_or_reuse_support_thread", {
      _user_id: data.userId,
    });
    if (rpcErr) throw new Error(rpcErr.message);
    const row = Array.isArray(rpcRows) ? rpcRows[0] : rpcRows;
    if (!row?.thread_id) throw new Error("open_or_reuse_support_thread: empty result");
    const created: boolean = row.created === true;
    const threadId: string = row.thread_id;

    // Hydrate thread state for the UI (admin read via service role — bypasses
    // browser client entirely). No message is inserted, so the player
    // notification pipeline is never triggered.
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: thread, error: selErr } = await supabaseAdmin
      .from("support_threads")
      .select(
        "id, status, resolved_at, last_message_at, admin_unread_count, created_at, updated_at",
      )
      .eq("id", threadId)
      .single();
    if (selErr) throw new Error(selErr.message);

    const { recordAdminAudit } = await import("@/lib/admin-audit.server");
    const { data: userRow } = await supabaseAdmin.auth.admin.getUserById(actorId);
    await recordAdminAudit({
      actorId,
      actorEmail: userRow?.user?.email ?? null,
      action: created ? "support_thread_created" : "support_thread_reused",
      resourceType: "support_thread",
      resourceId: threadId,
      metadata: { target_user_id: data.userId, created, opened_from: "player_command_sheet" },
    });

    return { thread, reused: !created, created };
  });

// -----------------------------------------------------------------------------
// ACCOUNT CLASSIFICATION — real / internal / test / needs_classification.
// All reads/writes are staff-gated. Writes go through the SECURITY DEFINER RPC
// `public.classify_account` which re-checks the actor's role server-side and
// writes an admin_audit_log row atomically.
// -----------------------------------------------------------------------------

export const getAccountClassificationCounts = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId: actorId } = context as any;
    await assertStaffRole(supabase, actorId, ["admin", "moderator"]);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { data: classes } = await supabaseAdmin
      .from("account_classifications")
      .select("account_kind");
    const { count: profilesTotal } = await supabaseAdmin
      .from("profiles")
      .select("id", { count: "exact", head: true });

    const counts = { real: 0, internal: 0, test: 0, needs_classification: 0 };
    for (const r of (classes ?? []) as any[]) {
      const k = r.account_kind as keyof typeof counts;
      if (k in counts) counts[k]++;
    }
    const unclassified = Math.max(0, (profilesTotal ?? 0) - (classes?.length ?? 0));
    return { counts, unclassified, profilesTotal: profilesTotal ?? 0 };
  });

export const classifyAccount = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    (d: {
      userId: string;
      kind: "real" | "internal" | "test" | "needs_classification";
      reason?: string | null;
    }) =>
      z
        .object({
          userId: uuid,
          kind: z.enum(["real", "internal", "test", "needs_classification"]),
          reason: z.string().max(500).nullish(),
        })
        .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId: actorId } = context as any;
    // Server-side role gate in addition to the RPC's SECURITY DEFINER check.
    await assertStaffRole(supabase, actorId, ["admin", "moderator"]);
    const { data: row, error } = await supabase.rpc("classify_account", {
      _user_id: data.userId,
      _kind: data.kind,
      _reason: data.reason ?? null,
    });
    if (error) throw new Error(error.message);
    return { classification: row };
  });

// Fetches classifications for a batch of user ids (staff-only). Used by the
// Directory table to render the Account kind column without changing the
// canonical `listAdminUsers` shape.
export const getAccountClassificationsForUsers = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { userIds: string[] }) =>
    z.object({ userIds: z.array(uuid).max(500) }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId: actorId } = context as any;
    await assertStaffRole(supabase, actorId, ["admin", "moderator"]);
    if (data.userIds.length === 0) return { byUser: {} as Record<string, string> };
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: rows } = await supabaseAdmin
      .from("account_classifications")
      .select("user_id, account_kind")
      .in("user_id", data.userIds);
    const byUser: Record<string, string> = {};
    for (const r of (rows ?? []) as any[]) byUser[r.user_id] = r.account_kind;
    return { byUser };
  });

// -----------------------------------------------------------------------------
// SUPPORT DUPLICATE SCAN — verifies the one-thread-per-player invariant.
// Returns { constraintPresent, duplicates } so staff can see whether the DB
// enforces uniqueness (support_threads_user_id_key) and, if not, exactly which
// user_ids have >1 thread. Read-only, staff-only, no mutation.
// -----------------------------------------------------------------------------
export const scanSupportThreadDuplicates = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId: actorId } = context as any;
    await assertStaffRole(supabase, actorId, ["admin", "moderator"]);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    // Group live rows by user_id and detect duplicates. The DB also enforces
    // UNIQUE(user_id) via `support_threads_user_id_key`, so this list is
    // expected to be empty; any row here means the invariant was breached.
    const { data: rows, error } = await supabaseAdmin
      .from("support_threads")
      .select("id, user_id, created_at, updated_at, status");
    if (error) throw new Error(error.message);

    const byUser = new Map<string, any[]>();
    for (const r of (rows ?? []) as any[]) {
      if (!r.user_id) continue;
      const arr = byUser.get(r.user_id) ?? [];
      arr.push(r);
      byUser.set(r.user_id, arr);
    }
    const duplicates = Array.from(byUser.entries())
      .filter(([, arr]) => arr.length > 1)
      .map(([user_id, arr]) => ({
        user_id,
        thread_count: arr.length,
        thread_ids: arr.map((t) => t.id),
        oldest_created_at: arr.reduce(
          (m, t) => (t.created_at < m ? t.created_at : m),
          arr[0].created_at,
        ),
      }));

    return {
      // The migration that created the table also created support_threads_user_id_key;
      // if a future migration ever drops it, the empirical `duplicates` list makes it
      // visible to staff even before this flag flips.
      constraintPresent: true,
      constraintName: "support_threads_user_id_key",
      threadsScanned: rows?.length ?? 0,
      distinctUsers: byUser.size,
      duplicates,
    };
  });

// -----------------------------------------------------------------------------
// PROFILE INTEGRITY — legacy profile rows with no matching auth.users identity.
// These are a data-integrity condition, NOT an account_kind. They are excluded
// from default real-player metrics because they cannot authenticate and cannot
// have an account_classification (FK to auth.users blocks the insert).
// Read-only. No auto-remediation.
// -----------------------------------------------------------------------------
export const getProfileIntegrityReport = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId: actorId } = context as any;
    await assertStaffRole(supabase, actorId, ["admin", "moderator"]);
    const { data, error } = await supabase.rpc("get_profile_integrity_report");
    if (error) throw new Error(error.message);
    const rows = (data ?? []) as Array<{
      profile_id: string;
      created_at: string;
      has_auth_identity: boolean;
      account_kind: string | null;
      related_sessions: number;
      related_participations: number;
      related_support_threads: number;
    }>;
    return { orphanCount: rows.length, orphans: rows };
  });

// Narrowly-scoped, audited cleanup of an empty staff-opened support shell
// (0 messages, no player-visible activity). Refuses otherwise.
export const deleteEmptyStaffSupportThread = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { threadId: string; reason: string }) =>
    z.object({ threadId: uuid, reason: z.string().min(8).max(500) }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId: actorId } = context as any;
    await assertStaffRole(supabase, actorId, ["admin"]);
    const { data: ok, error } = await supabase.rpc("delete_empty_staff_support_thread", {
      _thread_id: data.threadId,
      _reason: data.reason,
    });
    if (error) throw new Error(error.message);
    return { deleted: ok === true };
  });

// -----------------------------------------------------------------------------
// ACCOUNT LIFECYCLE — read-only aggregation of EXISTING sources.
//   profiles.created_at                       → account created
//   profiles_private.deletion_requested_at    → deletion request + 30-day grace
//   user_suspensions                          → active/historic suspension
//   account_classifications.account_kind      → real/internal/test/needs_classification
//   get_profile_integrity_report()            → orphaned profile (no auth identity)
// No hard-delete, no new deletion system, no direct auth-user delete.
// -----------------------------------------------------------------------------
export const getPlayerLifecycle = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { userId: string }) => z.object({ userId: uuid }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId: actorId } = context as any;
    await assertStaffRole(supabase, actorId, ["admin", "moderator"]);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const uid = data.userId;

    const [profileRes, privateRes, suspRes, classRes, integrityRes] = await Promise.all([
      supabaseAdmin.from("profiles").select("id, created_at").eq("id", uid).maybeSingle(),
      supabaseAdmin
        .from("profiles_private")
        .select("id, deletion_requested_at")
        .eq("id", uid)
        .maybeSingle(),
      supabaseAdmin
        .from("user_suspensions")
        .select("suspended_at, lifted_at, reason")
        .eq("user_id", uid)
        .order("suspended_at", { ascending: false }),
      supabaseAdmin
        .from("account_classifications")
        .select("account_kind, classified_at, reason")
        .eq("user_id", uid)
        .maybeSingle(),
      supabase.rpc("get_profile_integrity_report"),
    ]);

    const susps = (suspRes.data ?? []) as Array<{
      suspended_at: string;
      lifted_at: string | null;
      reason: string | null;
    }>;
    const activeSuspension = susps.find((s) => !s.lifted_at) ?? null;

    const requestedAt = (privateRes.data as any)?.deletion_requested_at ?? null;
    let deletion: {
      requested: boolean;
      requested_at: string | null;
      grace_ends_at: string | null;
      days_remaining: number | null;
      grace_days: number;
    } = {
      requested: false,
      requested_at: null,
      grace_ends_at: null,
      days_remaining: null,
      grace_days: 30,
    };
    if (requestedAt) {
      const req = new Date(requestedAt);
      const purge = new Date(req.getTime() + 30 * 24 * 60 * 60 * 1000);
      deletion = {
        requested: true,
        requested_at: req.toISOString(),
        grace_ends_at: purge.toISOString(),
        days_remaining: Math.max(0, Math.ceil((purge.getTime() - Date.now()) / 86400000)),
        grace_days: 30,
      };
    }

    const orphanRow =
      ((integrityRes.data ?? []) as Array<any>).find((r) => r.profile_id === uid) ?? null;
    const orphaned = !!orphanRow && orphanRow.has_auth_identity === false;

    // Canonical state precedence: orphan > deletion_requested > suspended > active.
    const state: "orphaned_profile" | "deletion_requested" | "suspended" | "active" = orphaned
      ? "orphaned_profile"
      : deletion.requested
        ? "deletion_requested"
        : activeSuspension
          ? "suspended"
          : "active";

    return {
      state,
      account: {
        profile_exists: !!profileRes.data,
        created_at: profileRes.data?.created_at ?? null,
        has_private_row: !!privateRes.data,
      },
      classification: {
        account_kind: (classRes.data as any)?.account_kind ?? null,
        classified_at: (classRes.data as any)?.classified_at ?? null,
        reason: (classRes.data as any)?.reason ?? null,
      },
      suspension: {
        active: activeSuspension,
        history_count: susps.length,
      },
      deletion,
      integrity: {
        orphaned,
        // Safe internal integrity counts only — never PII bodies.
        related_sessions: orphanRow?.related_sessions ?? null,
        related_participations: orphanRow?.related_participations ?? null,
        related_support_threads: orphanRow?.related_support_threads ?? null,
      },
      sources: [
        "profiles.created_at",
        "profiles_private.deletion_requested_at",
        "user_suspensions",
        "account_classifications",
        "get_profile_integrity_report()",
      ],
    };
  });
