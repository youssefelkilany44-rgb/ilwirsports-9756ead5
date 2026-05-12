import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/**
 * Returns the current user's sessions grouped into Active / Upcoming /
 * Hosting / Completed buckets. "Active" = starts within next 4h or in progress.
 */
export const listMySessionsGrouped = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({}).optional().parse(d ?? {}))
  .handler(async ({ context }) => {
    const { supabase, userId } = context as any;

    const [{ data: hostingRows }, { data: partRows }] = await Promise.all([
      supabase
        .from("sessions")
        .select("*, sports(name,slug)")
        .eq("host_id", userId)
        .order("start_at", { ascending: true }),
      supabase
        .from("session_participants")
        .select(
          "status, session:session_id(*, sports(name,slug))",
        )
        .eq("user_id", userId),
    ]);

    const now = Date.now();
    const FOUR_H = 4 * 60 * 60 * 1000;

    const hosting = (hostingRows ?? []) as any[];
    const joinedSessions = ((partRows ?? []) as any[])
      .map((r) => ({ status: r.status, ...(r.session ?? {}) }))
      .filter((s) => s && s.id);

    const all = new Map<string, any>();
    for (const s of [...hosting.map((h) => ({ ...h, _hosting: true })), ...joinedSessions]) {
      if (!all.has(s.id)) all.set(s.id, s);
      else all.set(s.id, { ...all.get(s.id), ...s });
    }

    const active: any[] = [];
    const upcoming: any[] = [];
    const completed: any[] = [];
    for (const s of all.values()) {
      const start = new Date(s.start_at).getTime();
      const end = s.end_at
        ? new Date(s.end_at).getTime()
        : start + 3 * 60 * 60 * 1000;
      if (now > end || s.status === "completed" || s.status === "cancelled") {
        completed.push(s);
      } else if (now >= start - FOUR_H && now <= end) {
        active.push(s);
      } else {
        upcoming.push(s);
      }
    }
    const sortAsc = (a: any, b: any) =>
      new Date(a.start_at).getTime() - new Date(b.start_at).getTime();
    const sortDesc = (a: any, b: any) =>
      new Date(b.start_at).getTime() - new Date(a.start_at).getTime();

    return {
      active: active.sort(sortAsc),
      upcoming: upcoming.sort(sortAsc),
      hosting: hosting.sort(sortAsc),
      completed: completed.sort(sortDesc),
    };
  });
