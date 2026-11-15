import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { supabaseAdmin } from "@/integrations/supabase/client.server";

import { ALL_DEEP_LINK_TYPES, resolveDeepLink, type DeepLinkTargetType } from "@/lib/deep-link";

/**
 * Admin-only "Send test push to my device" + per-event logger.
 * Everything writes to `deep_link_test_events` for the diagnostics view.
 */

async function assertAdmin(supabase: unknown, userId: string) {
  // D4-F2: same detached-method bug as campaigns.functions.ts — `supabase.rpc`
  // was copied into a local, so `this` was undefined and supabase-js threw
  // "Cannot read properties of undefined (reading 'rest')" inside rpc(),
  // breaking dl-targets and dl-events on the deep-link tester.
  const rpc = (
    supabase as { rpc: (fn: string, args: Record<string, unknown>) => Promise<{ data: unknown }> }
  ).rpc.bind(supabase);
  const { data } = await rpc("has_role", { _user_id: userId, _role: "admin" });
  if (!data) throw new Error("Forbidden");
}

const TargetSchema = z.object({
  type: z.enum(ALL_DEEP_LINK_TYPES as [DeepLinkTargetType, ...DeepLinkTargetType[]]),
  id: z.string().min(1).max(200).optional().nullable(),
});

/**
 * 009 T036: the class-C finding was "no visible refusal after invalid
 * route" — the tester happily built `/session/<garbage>` and reported
 * "sent". A control that cannot refuse is decoration. Existence is checked
 * server-side before anything is sent; a missing target throws, which the
 * page surfaces as a toast error. Extracted + exported for unit proof.
 */
export interface DeepLinkAdminLike {
  from: (table: string) => {
    select: (cols: string) => {
      eq: (col: string, val: string) => {
        maybeSingle: () => Promise<{ data: unknown | null; error: { message?: string } | null }>;
      };
    };
  };
}

export async function assertDeepLinkTargetExists(
  admin: DeepLinkAdminLike,
  target: { type: DeepLinkTargetType; id?: string | null },
): Promise<void> {
  const id = target.id ?? null;
  const checks: Partial<Record<DeepLinkTargetType, { table: string; column: string; label: string }>> = {
    session: { table: "sessions", column: "slug", label: "session" },
    club: { table: "clubs", column: "slug", label: "club" },
    tournament: { table: "tournaments", column: "id", label: "tournament" },
    profile: { table: "profiles", column: "username", label: "profile" },
  };
  const check = checks[target.type];
  if (!check || !id) return;
  const { data, error } = await admin.from(check.table).select("id").eq(check.column, id).maybeSingle();
  if (error) throw new Error(error.message ?? "target lookup failed");
  if (!data) throw new Error(`No ${check.label} found for "${id}" — refusing to send a push to a dead route.`);
}

export const listTargetRecords = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) =>
    z
      .object({
        type: z.enum(ALL_DEEP_LINK_TYPES as [DeepLinkTargetType, ...DeepLinkTargetType[]]),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    await assertAdmin(context.supabase as never, context.userId);
    switch (data.type) {
      case "session": {
        const { data: rows } = await supabaseAdmin
          .from("sessions")
          .select("slug,title")
          .order("created_at", { ascending: false })
          .limit(50);
        return (rows ?? []).map((r) => ({
          id: (r as { slug: string }).slug,
          label: (r as { title: string }).title || (r as { slug: string }).slug,
        }));
      }
      case "club": {
        const { data: rows } = await supabaseAdmin
          .from("clubs")
          .select("slug,name")
          .order("name")
          .limit(50);
        return (rows ?? []).map((r) => ({
          id: (r as { slug: string }).slug,
          label: (r as { name: string }).name || (r as { slug: string }).slug,
        }));
      }
      case "tournament": {
        const { data: rows } = await supabaseAdmin
          .from("tournaments")
          .select("id,name")
          .order("created_at", { ascending: false })
          .limit(50);
        return ((rows ?? []) as unknown as Array<{ id: string; name: string | null }>).map((r) => ({
          id: r.id,
          label: r.name || r.id,
        }));
      }
      case "profile": {
        const { data: rows } = await supabaseAdmin
          .from("profiles")
          .select("username,display_name")
          .not("username", "is", null)
          .order("created_at", { ascending: false })
          .limit(50);
        return (
          (rows ?? []) as unknown as Array<{ username: string; display_name: string | null }>
        ).map((r) => ({
          id: r.username,
          label: r.display_name || `@${r.username}`,
        }));
      }
      case "chat":
      case "deen":
      case "store":
      case "notifications":
        return [];
    }
  });

export const sendDeepLinkTestPush = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) =>
    z
      .object({
        target: TargetSchema,
        token: z.string().min(20).max(4096),
        title: z.string().min(1).max(80).default("Deep-link test"),
        body: z.string().min(1).max(240).default("Tap to open the target"),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    await assertAdmin(context.supabase as never, context.userId);
    // Never let an admin test-push to an arbitrary external device token.
    // Only an FCM token currently registered to this exact admin may receive it.
    const { data: ownDevice, error: deviceError } = await supabaseAdmin
      .from("fcm_tokens").select("id")
      .eq("user_id", context.userId).eq("token", data.token).maybeSingle();
    if (deviceError) throw new Error("test_push_device_lookup_failed");
    if (!ownDevice) throw new Error("test_push_requires_own_registered_device");
    const resolved = resolveDeepLink(data.target);
    // T036: refuse a push to a target that does not exist — BEFORE writing
    // campaign/history rows, so a typo cannot pollute diagnostics as "sent".
    await assertDeepLinkTargetExists(supabaseAdmin as never, data.target);

    // Create a 'test' push_campaigns row so the SW click events update real campaign stats.
    const { data: campaign, error: cErr } = await supabaseAdmin
      .from("push_campaigns")
      .insert({
        title: data.title,
        body: data.body,
        url: resolved.path,
        audience: { type: "tokens" },
        status: "sending",
        sent_at: new Date().toISOString(),
        is_test: true,
        deep_link_target: data.target,
        category: "test",
        created_by: context.userId,
      } as never)
      .select("id")
      .single();
    if (cErr || !campaign) throw new Error(cErr?.message || "campaign_insert_failed");

    // Create notification_history row for the test push.
    const { data: hist } = await supabaseAdmin
      .from("notification_history")
      .insert({
        user_id: context.userId,
        campaign_id: (campaign as { id: string }).id,
        title: data.title,
        body: data.body,
        url: resolved.path,
        category: "test",
        status: "delivered",
      } as never)
      .select("id")
      .single();
    const { sendFcmMessage } = await import("@/lib/fcm.server");
    const r = await sendFcmMessage({
      token: data.token,
      title: data.title,
      body: data.body,
      url: resolved.path,
      campaignId: (campaign as { id: string }).id,
      notificationId: (hist as { id: string } | null)?.id ?? null,
      category: "test",
    });

    await supabaseAdmin
      .from("push_campaigns")
      .update({
        status: r.ok ? "sent" : "failed",
        sent_count: r.ok ? 1 : 0,
        failed_count: r.ok ? 0 : 1,
        delivered_count: r.ok ? 1 : 0,
        error: r.ok ? null : (r.error?.slice(0, 400) ?? "send_failed"),
      } as never)
      .eq("id", (campaign as { id: string }).id);

    await supabaseAdmin.from("deep_link_test_events").insert({
      admin_id: context.userId,
      campaign_id: (campaign as { id: string }).id,
      target_type: data.target.type,
      target_id: data.target.id ?? null,
      resolved_route: resolved.path,
      event: r.ok ? "sent" : "route_failed",
      error: r.ok ? null : (r.error?.slice(0, 400) ?? null),
    } as never);

    return {
      ok: r.ok,
      campaignId: (campaign as { id: string }).id,
      resolvedRoute: resolved.path,
      error: r.error,
    };
  });

export const logDeepLinkTestEvent = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) =>
    z
      .object({
        campaignId: z.string().uuid().optional().nullable(),
        targetType: z.enum(ALL_DEEP_LINK_TYPES as [DeepLinkTargetType, ...DeepLinkTargetType[]]),
        targetId: z.string().max(200).optional().nullable(),
        resolvedRoute: z.string().max(400).optional().nullable(),
        event: z.enum(["sent", "delivered", "clicked", "opened", "route_resolved", "route_failed"]),
        platform: z.string().max(80).optional().nullable(),
        userAgent: z.string().max(500).optional().nullable(),
        installed: z.boolean().optional().nullable(),
        error: z.string().max(400).optional().nullable(),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    await assertAdmin(context.supabase as never, context.userId);
    await supabaseAdmin.from("deep_link_test_events").insert({
      admin_id: context.userId,
      campaign_id: data.campaignId ?? null,
      target_type: data.targetType,
      target_id: data.targetId ?? null,
      resolved_route: data.resolvedRoute ?? null,
      event: data.event,
      platform: data.platform ?? null,
      user_agent: data.userAgent ?? null,
      installed: data.installed ?? null,
      error: data.error ?? null,
    } as never);
    return { ok: true as const };
  });

export const listTestEvents = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) =>
    z.object({ limit: z.number().int().min(1).max(100).default(50) }).parse(input ?? {}),
  )
  .handler(async ({ data, context }) => {
    await assertAdmin(context.supabase as never, context.userId);
    const { data: rows } = await supabaseAdmin
      .from("deep_link_test_events")
      .select(
        "id,campaign_id,target_type,target_id,resolved_route,event,platform,installed,error,created_at",
      )
      .eq("admin_id", context.userId)
      .order("created_at", { ascending: false })
      .limit(data.limit);
    return { rows: rows ?? [] };
  });
