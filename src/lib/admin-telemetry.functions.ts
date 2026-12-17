/**
 * R162: Staff-guarded server functions for admin telemetry & PWA config routes
 * that previously queried `pwa_install_events`, `pwa_install_config`, and
 * `analytics_events` directly from the browser (where RLS blocked SELECT/UPDATE).
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { assertStaff } from "@/lib/staff-guard.server";

export type InstallEventRow = {
  event: string;
  platform: string | null;
  browser: string | null;
  created_at: string;
};

export type AdminAnalyticsEventRow = {
  id: string;
  name: string;
  props: Record<string, string | number | boolean | null> | null;
  user_id: string | null;
  path: string | null;
  session_id: string | null;
  created_at: string;
};

export const getAdminPwaConfig = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<Record<string, string | number | boolean | null> | null> => {
    await assertStaff(context.userId, ["admin", "super_admin"]);
    const { data, error } = await (supabaseAdmin as any)
      .from("pwa_install_config")
      .select("*")
      .limit(1)
      .maybeSingle();
    if (error) throw new Error(error.message || "Failed to load PWA install config");
    return (data ?? null) as Record<string, string | number | boolean | null> | null;
  });

const PWA_CONFIG_EDITABLE_KEYS = [
  "enabled",
  "cooldown_days",
  "min_sessions",
  "title",
  "subtitle",
  "max_reminders",
  "reminder_interval_hours",
  "delay_seconds",
  "min_page_views",
  "every_visit",
  "platform_filter",
  "aggressive_mode",
  "update_prompt_enabled",
  "update_check_interval_seconds",
  "update_title",
  "update_subtitle",
] as const;

export const saveAdminPwaConfig = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        patch: z.record(z.string(), z.union([z.string(), z.number(), z.boolean(), z.null()])),
      })
      .parse(d),
  )
  .handler(async ({ data, context }): Promise<{ ok: true }> => {
    await assertStaff(context.userId, ["admin", "super_admin"]);
    // Only the settings the install-prompt screen edits may be written. The
    // patch used to be spread straight into the update, so any column on the
    // row could be changed by naming it.
    const picked: Record<string, string | number | boolean | null> = {};
    for (const key of PWA_CONFIG_EDITABLE_KEYS) {
      if (Object.prototype.hasOwnProperty.call(data.patch, key)) picked[key] = data.patch[key] ?? null;
    }
    const payload = { ...picked, updated_at: new Date().toISOString() };
    const db = supabaseAdmin as any;
    const { error } = await db
      .from("pwa_install_config")
      .update(payload)
      .eq("id", true);
    if (error) throw new Error(error.message || "Failed to save PWA install config");
    try {
      await db.from("admin_audit_log").insert({
        admin_id: context.userId,
        action: "pwa_install_config_updated",
        target_type: "pwa_install_config",
        target_id: "singleton",
        details: payload,
      });
    } catch (auditErr) {
      console.warn("[admin-pwa] audit log insert failed", auditErr);
    }
    return { ok: true };
  });

export const getInstallAnalyticsAdmin = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        days: z.number().int().min(1).max(365).default(30),
        limit: z.number().int().min(1).max(5000).default(5000),
      })
      .parse(d ?? {}),
  )
  .handler(async ({ data, context }): Promise<{ rows: InstallEventRow[]; count: number | null }> => {
    await assertStaff(context.userId, ["admin", "super_admin"]);
    const since = new Date(Date.now() - data.days * 86_400_000).toISOString();
    const { data: rows, error, count } = await (supabaseAdmin as any)
      .from("pwa_install_events")
      .select("event,platform,browser,created_at", { count: "exact" })
      .gte("created_at", since)
      .order("created_at", { ascending: false })
      .limit(data.limit);
    if (error) throw new Error(error.message || "Failed to load install analytics");
    return { rows: (rows ?? []) as InstallEventRow[], count: typeof count === "number" ? count : null };
  });

export const getAnalyticsEventsAdmin = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        names: z.array(z.string()).max(30).optional(),
        fromISO: z.string().optional(),
        toISO: z.string().optional(),
        limit: z.number().int().min(1).max(10000).default(500),
        includeCount: z.boolean().default(false),
      })
      .parse(d ?? {}),
  )
  .handler(async ({ data, context }): Promise<{ rows: AdminAnalyticsEventRow[]; count: number | null }> => {
    await assertStaff(context.userId, ["admin", "super_admin"]);
    const db = supabaseAdmin as any;
    let q = db
      .from("analytics_events")
      .select("id, name, props, user_id, path, session_id, created_at", data.includeCount ? { count: "exact" } : undefined)
      .order("created_at", { ascending: false })
      .limit(data.limit);
    if (data.names && data.names.length > 0) {
      q = q.in("name", data.names);
    }
    if (data.fromISO) q = q.gte("created_at", data.fromISO);
    if (data.toISO) q = q.lte("created_at", data.toISO);
    const { data: rows, error, count } = await q;
    if (error) throw new Error(error.message || "Failed to load analytics events");
    return { rows: (rows ?? []) as AdminAnalyticsEventRow[], count: typeof count === "number" ? count : null };
  });
