import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/**
 * Returns the current user's sessions grouped into Active / Upcoming /
 * Hosting / Invited / Pending / Completed / Archived buckets.
 */
export const listMySessionsGrouped = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({}).optional().parse(d ?? {}))
  .handler(async ({ context }) => {
    const { supabase, userId } = context as any;

    const [
      { data: hostingRows },
      { data: partRows },
      { data: invitedRows },
      { data: pendingRows },
    ] = await Promise.all([
      supabase
        .from("sessions")
        .select("*, sports(name,slug)")
        .eq("host_id", userId)
        .order("start_at", { ascending: true }),
      supabase
        .from("session_participants")
        .select("status, session:session_id(*, sports(name,slug))")
        .eq("user_id", userId),
      supabase
        .from("session_invites")
        .select("session:session_id(*, sports(name,slug)), expires_at, revoked_at")
        .eq("invited_user_id", userId)
        .is("revoked_at", null),
      supabase
        .from("session_access_requests")
        .select("status, session:session_id(*, sports(name,slug))")
        .eq("user_id", userId)
        .eq("status", "pending"),
    ]);

    const now = Date.now();
    const FOUR_H = 4 * 60 * 60 * 1000;

    const hostingAll = (hostingRows ?? []) as any[];
    // Hosting bucket only shows live + upcoming hosted sessions. Past or
    // cancelled hosted sessions fall into history via the merged `all` map
    // below (so they appear under History for both hosts and players).
    const hosting = hostingAll.filter((s: any) => {
      const start = new Date(s.start_at).getTime();
      const end = s.end_at ? new Date(s.end_at).getTime() : start + 3 * 60 * 60 * 1000;
      if (s.status === "cancelled" || s.status === "completed") return false;
      return now <= end;
    });
    const joinedSessions = ((partRows ?? []) as any[])
      .map((r) => ({ ...(r.session ?? {}), _my_part_status: r.status }))
      .filter((s) => s && s.id)
      .filter((s) => {
        // Keep user-left sessions only while they're still rejoinable
        // (session itself isn't cancelled and end time hasn't passed).
        // Past user-left sessions stay hidden, matching prior behavior.
        if (s._my_part_status !== "cancelled") return true;
        if (s.status === "cancelled") return true; // host cancelled — show in archived
        const start = new Date(s.start_at).getTime();
        const end = s.end_at ? new Date(s.end_at).getTime() : start + 3 * 60 * 60 * 1000;
        return Date.now() <= end;
      });

    const all = new Map<string, any>();
    for (const s of [
      ...hostingAll.map((h) => ({ ...h, _hosting: true, is_host: true })),
      ...joinedSessions,
    ]) {
      if (!all.has(s.id)) all.set(s.id, s);
      else all.set(s.id, { ...all.get(s.id), ...s });
    }

    const active: any[] = [];
    const upcoming: any[] = [];
    const completed: any[] = [];
    const archived: any[] = [];
    for (const s of all.values()) {
      const start = new Date(s.start_at).getTime();
      const end = s.end_at
        ? new Date(s.end_at).getTime()
        : start + 3 * 60 * 60 * 1000;
      if (s.status === "cancelled") {
        archived.push(s);
      } else if (now > end || s.status === "completed") {
        completed.push(s);
      } else if (now >= start - FOUR_H && now <= end) {
        active.push(s);
      } else {
        upcoming.push(s);
      }
    }

    const invited = ((invitedRows ?? []) as any[])
      .map((r: any) => r.session)
      .filter((s) => s && s.id && !all.has(s.id));

    const pending = ((pendingRows ?? []) as any[])
      .map((r: any) => r.session)
      .filter((s) => s && s.id);

    const sortAsc = (a: any, b: any) =>
      new Date(a.start_at).getTime() - new Date(b.start_at).getTime();
    const sortDesc = (a: any, b: any) =>
      new Date(b.start_at).getTime() - new Date(a.start_at).getTime();

    return {
      active: active.sort(sortAsc),
      upcoming: upcoming.sort(sortAsc),
      hosting: hosting.sort(sortAsc),
      invited: invited.sort(sortAsc),
      pending: pending.sort(sortAsc),
      completed: completed.sort(sortDesc),
      archived: archived.sort(sortDesc),
    };
  });
