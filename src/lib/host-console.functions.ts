import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/**
 * Aggregated host operations snapshot for a single session:
 *  - participant counts (joined/waitlist/attended/no_show/left)
 *  - payment review funnel (pending/approved/rejected/refunded)
 *  - access-request queue depth
 *  - recent scan attempts (last 10) for live attendance feed
 *
 * RLS already restricts each table to host/admin where appropriate; we still
 * verify host ownership upfront so unauthorized callers get a clean 403-style
 * error instead of an empty payload.
 */
export const getHostSessionStats = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { session_id: string }) =>
    z.object({ session_id: z.string().uuid() }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as any;

    const { data: sess, error: sessErr } = await supabase
      .from("sessions")
      .select(
        "id, title, host_id, capacity, fee_cents, currency, start_at, end_at, status, access, visibility",
      )
      .eq("id", data.session_id)
      .maybeSingle();
    if (sessErr || !sess) throw new Error("Session not found");
    if (sess.host_id !== userId) throw new Error("Not the host");

    const [
      { data: parts },
      { data: pays },
      { data: accessReqs },
      { data: scans },
    ] = await Promise.all([
      supabase
        .from("session_participants")
        .select("id, user_id, status, joined_at")
        .eq("session_id", data.session_id),
      supabase
        .from("participant_payments")
        .select("id, user_id, status, method, amount_cents, created_at, approved_at")
        .eq("session_id", data.session_id),
      supabase
        .from("session_access_requests")
        .select("id, status")
        .eq("session_id", data.session_id),
      supabase
        .from("session_qr_scan_attempts")
        .select("id, target_user_id, success, reason, created_at")
        .eq("session_id", data.session_id)
        .order("created_at", { ascending: false })
        .limit(10),
    ]);

    const participants = parts ?? [];
    const counts = {
      joined: participants.filter((p: any) => p.status === "joined").length,
      waitlist: participants.filter((p: any) => p.status === "waitlist").length,
      attended: participants.filter((p: any) => p.status === "attended").length,
      no_show: participants.filter((p: any) => p.status === "no_show").length,
      left: participants.filter((p: any) => p.status === "left").length,
      total: participants.length,
    };

    const payments = pays ?? [];
    const paymentFunnel = {
      pending: payments.filter((p: any) => p.status === "pending").length,
      approved: payments.filter((p: any) => p.status === "approved").length,
      rejected: payments.filter((p: any) => p.status === "rejected").length,
      refunded: payments.filter((p: any) => p.status === "refunded").length,
      total: payments.length,
    };

    const requests = accessReqs ?? [];
    const accessQueue = {
      pending: requests.filter((r: any) => r.status === "pending").length,
      total: requests.length,
    };

    // Hydrate scan rows with display names so the host feed reads naturally.
    const scanRows = scans ?? [];
    const scanUserIds = Array.from(
      new Set(
        scanRows
          .map((s: any) => s.target_user_id)
          .filter((u: string | null): u is string => !!u),
      ),
    );
    let nameById = new Map<string, string>();
    if (scanUserIds.length > 0) {
      const { data: profs } = await supabase
        .from("profiles")
        .select("id, display_name, username")
        .in("id", scanUserIds);
      nameById = new Map(
        (profs ?? []).map((p: any) => [
          p.id,
          p.display_name ?? (p.username ? `@${p.username}` : "Player"),
        ]),
      );
    }
    const recentScans = scanRows.map((s: any) => ({
      id: s.id,
      success: s.success,
      reason: s.reason,
      created_at: s.created_at,
      display_name: s.target_user_id
        ? nameById.get(s.target_user_id) ?? "Player"
        : "Unknown",
    }));

    // Attendance rate excludes waitlist (they were never expected to attend).
    const expectedDenom = counts.joined + counts.attended + counts.no_show;
    const attendanceRate =
      expectedDenom > 0 ? counts.attended / expectedDenom : null;

    return {
      session: {
        id: sess.id,
        title: sess.title,
        capacity: sess.capacity,
        fee_cents: sess.fee_cents ?? 0,
        currency: sess.currency ?? "MYR",
        start_at: sess.start_at,
        end_at: sess.end_at,
        status: sess.status,
        access: sess.access,
        visibility: sess.visibility,
      },
      counts,
      paymentFunnel,
      accessQueue,
      attendanceRate,
      recentScans,
    };
  });
