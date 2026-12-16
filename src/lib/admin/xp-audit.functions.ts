import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { z } from "zod";
import { levelFromXp } from "@/lib/xp-utils";
import { withAdminErrorReporting } from "./_report";

const STAFF_ROLES = ["admin", "super_admin", "moderator"] as const;

async function assertStaff(userId: string) {
  const { data, error } = await supabaseAdmin
    .from("user_roles")
    .select("role")
    .eq("user_id", userId);
  if (error) throw new Error(error.message);
  const roles = (data ?? []).map((r: any) => r.role);
  if (!roles.some((r: string) => (STAFF_ROLES as readonly string[]).includes(r))) {
    throw new Error("Staff access required");
  }
}

const MISSION_XP_DEFAULT = 15;
const MILESTONE_XP = 150;

/**
 * Backfill XP events that were silently rejected before the xp_reason enum
 * gained `weekly_mission` / `weekly_milestone` values. Uses
 * plan_item_completions as the source of truth.
 *
 * Idempotent: for each completion, checks whether a matching xp_event already
 * exists (by ref_type + metadata->>week_start + metadata->>title +
 * metadata->>category) before inserting.
 *
 * Pass dryRun=true to preview the work without writing.
 */
export const backfillMissionXp = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { dryRun?: boolean; userId?: string }) =>
    z
      .object({
        dryRun: z.boolean().optional().default(false),
        userId: z.string().uuid().optional(),
      })
      .parse(input ?? {}),
  )
  .handler(async ({ data, context }) =>
    withAdminErrorReporting(
      { action: "backfillMissionXp", args: data, critical: true },
      async () => {
        await assertStaff((context as any).userId);

        // 1. Pull all plan completions (optionally scoped to a single user).
        let picQ = supabaseAdmin
          .from("plan_item_completions")
          .select("user_id,week_start,category,title")
          .neq("category", "challenge")
          .limit(50000);
        if (data.userId) picQ = picQ.eq("user_id", data.userId);
        const { data: completions, error: picErr } = await picQ;
        // What a staff member sees must not name internal tables or echo a raw
        // Postgres error; the detail goes to the server log instead.
        if (picErr) { console.error("xp audit: plan_item_completions", picErr.message); throw new Error("xp_audit_read_failed"); }

        // 2. Pull existing weekly_mission xp_events to detect duplicates.
        let xpQ = supabaseAdmin
          .from("xp_events")
          .select("user_id,metadata")
          .eq("reason", "weekly_mission")
          .limit(50000);
        if (data.userId) xpQ = xpQ.eq("user_id", data.userId);
        const { data: existingXp, error: xpErr } = await xpQ;
        if (xpErr) { console.error("xp audit: xp_events", xpErr.message); throw new Error("xp_audit_read_failed"); }

        const seenMission = new Set<string>();
        for (const e of existingXp ?? []) {
          const m = (e as any).metadata ?? {};
          seenMission.add(`${(e as any).user_id}|${m.week_start}|${m.category}|${m.title}`);
        }

        // 3. Build mission XP rows to insert.
        const missionsToInsert: any[] = [];
        const weekTally = new Map<string, number>(); // user|week -> completed count
        for (const c of completions ?? []) {
          const ws = String((c as any).week_start);
          const key = `${(c as any).user_id}|${ws}|${(c as any).category}|${(c as any).title}`;
          if (!seenMission.has(key)) {
            missionsToInsert.push({
              user_id: (c as any).user_id,
              amount: MISSION_XP_DEFAULT,
              reason: "weekly_mission",
              ref_type: "weekly_mission",
              metadata: {
                week_start: ws,
                category: (c as any).category,
                title: (c as any).title,
                backfilled: true,
              },
            });
          }
          const wk = `${(c as any).user_id}|${ws}`;
          weekTally.set(wk, (weekTally.get(wk) ?? 0) + 1);
        }

        // 4. Milestones: any user/week with >=6 completions in sport+deen.
        const { data: existingMile } = await supabaseAdmin
          .from("weekly_milestone_unlocks")
          .select("user_id,week_start")
          .limit(50000);
        const seenMile = new Set(
          (existingMile ?? []).map((r: any) => `${r.user_id}|${r.week_start}`),
        );

        let milestoneXpQ = supabaseAdmin
          .from("xp_events")
          .select("user_id,metadata")
          .eq("reason", "weekly_milestone")
          .limit(50000);
        if (data.userId) milestoneXpQ = milestoneXpQ.eq("user_id", data.userId);
        const { data: existingMileXp } = await milestoneXpQ;
        const seenMileXp = new Set(
          (existingMileXp ?? []).map((e: any) => `${e.user_id}|${e.metadata?.week_start}`),
        );

        const milestoneRows: any[] = [];
        const milestoneXpRows: any[] = [];
        for (const [wk, n] of weekTally.entries()) {
          if (n < 6) continue;
          const [user_id, week_start] = wk.split("|");
          if (!seenMile.has(wk)) {
            milestoneRows.push({ user_id, week_start, xp_awarded: MILESTONE_XP });
          }
          if (!seenMileXp.has(wk)) {
            milestoneXpRows.push({
              user_id,
              amount: MILESTONE_XP,
              reason: "weekly_milestone",
              ref_type: "weekly_milestone",
              metadata: { week_start, backfilled: true },
            });
          }
        }

        if (data.dryRun) {
          return {
            ok: true,
            dryRun: true,
            missionsToInsert: missionsToInsert.length,
            milestoneRows: milestoneRows.length,
            milestoneXpRows: milestoneXpRows.length,
            completionsScanned: completions?.length ?? 0,
            existingMissionXp: existingXp?.length ?? 0,
          };
        }

        let insertedMissions = 0;
        let insertedMilestoneUnlocks = 0;
        let insertedMilestoneXp = 0;

        if (missionsToInsert.length) {
          const { error, count } = await supabaseAdmin
            .from("xp_events")
            .insert(missionsToInsert, { count: "exact" });
          if (error) { console.error("xp audit: insert mission xp", error.message); throw new Error("xp_audit_write_failed"); }
          insertedMissions = count ?? missionsToInsert.length;
        }

        if (milestoneRows.length) {
          const { error, count } = await supabaseAdmin
            .from("weekly_milestone_unlocks")
            .upsert(milestoneRows, {
              onConflict: "user_id,week_start",
              ignoreDuplicates: true,
              count: "exact",
            });
          if (error) { console.error("xp audit: insert milestones", error.message); throw new Error("xp_audit_write_failed"); }
          insertedMilestoneUnlocks = count ?? milestoneRows.length;
        }

        if (milestoneXpRows.length) {
          const { error, count } = await supabaseAdmin
            .from("xp_events")
            .insert(milestoneXpRows, { count: "exact" });
          if (error) { console.error("xp audit: insert milestone xp", error.message); throw new Error("xp_audit_write_failed"); }
          insertedMilestoneXp = count ?? milestoneXpRows.length;
        }

        return {
          ok: true,
          dryRun: false,
          insertedMissions,
          insertedMilestoneUnlocks,
          insertedMilestoneXp,
          completionsScanned: completions?.length ?? 0,
        };
      },
    ),
  );

/**
 * Audit a single user's XP across surfaces. Returns the raw xp_events sum,
 * the canonical level, surface-by-surface counts so an admin can confirm
 * profile / rewards / athlete-stats agree, and any anomalies.
 */
export const getUserXpAudit = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { userId?: string; handle?: string; email?: string }) =>
    z
      .object({
        userId: z.string().uuid().optional(),
        handle: z.string().min(1).max(64).optional(),
        email: z.string().email().optional(),
      })
      .parse(input ?? {}),
  )
  .handler(async ({ data, context }) =>
    withAdminErrorReporting({ action: "getUserXpAudit", args: data }, async () => {
      await assertStaff((context as any).userId);

      // Resolve userId from handle/email if needed.
      let userId = data.userId ?? null;
      if (!userId && data.handle) {
        const { data: p } = await supabaseAdmin
          .from("profiles")
          .select("id")
          .eq("username", data.handle)
          .maybeSingle();
        userId = (p as any)?.id ?? null;
      }
      if (!userId && data.email) {
        const { data: list } = await supabaseAdmin.auth.admin.listUsers({ perPage: 200 });
        const u = list?.users.find((x) => x.email?.toLowerCase() === data.email!.toLowerCase());
        userId = u?.id ?? null;
      }
      if (!userId) throw new Error("User not found");

      const [profileRes, xpAllRes, picRes, mileRes] = await Promise.all([
        supabaseAdmin
          .from("profiles")
          .select("id,username,display_name")
          .eq("id", userId)
          .maybeSingle(),
        supabaseAdmin
          .from("xp_events")
          .select("amount,reason,created_at,metadata")
          .eq("user_id", userId)
          .order("created_at", { ascending: false })
          .limit(50000),
        supabaseAdmin
          .from("plan_item_completions")
          .select("week_start,category,title")
          .eq("user_id", userId)
          .neq("category", "challenge")
          .limit(50000),
        supabaseAdmin
          .from("weekly_milestone_unlocks")
          .select("week_start")
          .eq("user_id", userId)
          .limit(5000),
      ]);

      const xpRows = xpAllRes.data ?? [];
      const xpTotal = xpRows.reduce((a: number, r: any) => a + (r.amount ?? 0), 0);
      const { level, xpIntoLevel, xpForNext } = levelFromXp(xpTotal);

      const byReason: Record<string, { count: number; sum: number }> = {};
      for (const r of xpRows as any[]) {
        const k = r.reason ?? "unknown";
        byReason[k] ??= { count: 0, sum: 0 };
        byReason[k].count += 1;
        byReason[k].sum += r.amount ?? 0;
      }

      // Detect missing mission XP rows (plan completion w/o matching xp_event).
      const seen = new Set(
        (xpRows as any[])
          .filter((r) => r.reason === "weekly_mission")
          .map((r) => `${r.metadata?.week_start}|${r.metadata?.category}|${r.metadata?.title}`),
      );
      const missingMissionXp = (picRes.data ?? []).filter(
        (c: any) => !seen.has(`${c.week_start}|${c.category}|${c.title}`),
      ).length;

      // Detect milestone weeks (>=6 completions) without milestone XP.
      const weekTally = new Map<string, number>();
      for (const c of (picRes.data ?? []) as any[]) {
        weekTally.set(c.week_start, (weekTally.get(c.week_start) ?? 0) + 1);
      }
      const milestoneWeeks = [...weekTally.entries()].filter(([, n]) => n >= 6).map(([w]) => w);
      const milestoneXpWeeks = new Set(
        (xpRows as any[])
          .filter((r) => r.reason === "weekly_milestone")
          .map((r) => r.metadata?.week_start),
      );
      const missingMilestoneXp = milestoneWeeks.filter((w) => !milestoneXpWeeks.has(w)).length;

      return {
        user: {
          id: userId,
          username: (profileRes.data as any)?.username ?? null,
          display_name: (profileRes.data as any)?.display_name ?? null,
        },
        canonical: { xpTotal, level, xpIntoLevel, xpForNext },
        xpEventsCount: xpRows.length,
        byReason,
        planCompletions: picRes.data?.length ?? 0,
        milestoneUnlocksRecorded: mileRes.data?.length ?? 0,
        milestoneWeeksEarned: milestoneWeeks.length,
        anomalies: {
          missingMissionXp,
          missingMilestoneXp,
          // If hit, profile.functions.ts would have truncated the all-time sum.
          xpEventsAtLimit: xpRows.length >= 50000,
          planCompletionsAtLimit: (picRes.data?.length ?? 0) >= 50000,
          milestoneUnlocksAtLimit: (mileRes.data?.length ?? 0) >= 5000,
        },
        recent: (xpRows as any[]).slice(0, 25).map((r) => ({
          amount: r.amount,
          reason: r.reason,
          created_at: r.created_at,
          meta: r.metadata,
        })),
      };
    }),
  );

