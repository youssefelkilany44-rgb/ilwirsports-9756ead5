import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { supabaseAdmin } from "@/integrations/supabase/client.server";

import { ALL_DEEP_LINK_TYPES, resolveDeepLink, type DeepLinkTargetType } from "@/lib/deep-link";

/**
 * Admin-only self tests share canonical provider attempts and signed receipts.
 * Old/manual deep_link_test_events remain visible as unverified records.
 */

async function assertAdmin(supabase: unknown, userId: string) {
  // D4-F2: same detached-method bug as campaigns.functions.ts — `supabase.rpc`
  // was copied into a local, so `this` was undefined and supabase-js threw
  // "Cannot read properties of undefined (reading 'rest')" inside rpc(),
  // breaking dl-targets and dl-events on the deep-link tester.
  const rpc = (
    supabase as {
      rpc: (
        fn: string,
        args: Record<string, unknown>,
      ) => Promise<{ data: unknown; error?: unknown }>;
    }
  ).rpc.bind(supabase);
  const { data, error } = await rpc("has_role", { _user_id: userId, _role: "admin" });
  if (error || data !== true) throw new Error("Forbidden");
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
      eq: (
        col: string,
        val: string,
      ) => {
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
  const checks: Partial<
    Record<DeepLinkTargetType, { table: string; column: string; label: string }>
  > = {
    session: { table: "sessions", column: "slug", label: "session" },
    club: { table: "clubs", column: "slug", label: "club" },
    tournament: { table: "tournaments", column: "id", label: "tournament" },
    profile: { table: "profiles", column: "username", label: "profile" },
  };
  const check = checks[target.type];
  if (!check || !id) return;
  const { data, error } = await admin
    .from(check.table)
    .select("id")
    .eq(check.column, id)
    .maybeSingle();
  if (error) throw new Error(error.message ?? "target lookup failed");
  if (!data)
    throw new Error(
      `No ${check.label} found for "${id}" — refusing to send a push to a dead route.`,
    );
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
      .from("fcm_tokens")
      .select("id")
      .eq("user_id", context.userId)
      .eq("token", data.token)
      .maybeSingle();
    if (deviceError) throw new Error("test_push_device_lookup_failed");
    if (!ownDevice) throw new Error("test_push_requires_own_registered_device");
    const resolved = resolveDeepLink(data.target);
    // T036: refuse a push to a target that does not exist — BEFORE writing
    // campaign/history rows, so a typo cannot pollute diagnostics as "sent".
    await assertDeepLinkTargetExists(supabaseAdmin as never, data.target);

    // A selected-device test uses the same approval, claim, transport and
    // signed-receipt path as normal campaigns. Provider acceptance is not delivery.
    const { data: campaign, error: campaignError } = await supabaseAdmin
      .from("push_campaigns")
      .insert({
        title: data.title,
        body: data.body,
        url: resolved.path,
        audience: { type: "tokens", user_ids: [context.userId], registration_ids: [ownDevice.id] },
        status: "draft",
        is_test: true,
        deep_link_target: data.target,
        category: "general",
        created_by: context.userId,
      } as never)
      .select("id")
      .single();
    if (campaignError || !campaign) throw new Error("Test campaign could not be saved.");
    const { approveExplicitSelfTest } = await import("./push-campaign-approval.server");
    const approval = await approveExplicitSelfTest({
      actorId: context.userId,
      campaignId: campaign.id,
    });
    if (approval.state !== "confirmed")
      throw new Error("Test campaign approval was not confirmed.");
    const { dispatchPushCampaign } = await import("./push-campaign-delivery.server");
    const result = await dispatchPushCampaign(campaign.id);
    const accepted = "provider_accepted" in result && result.provider_accepted > 0;
    const error = accepted
      ? undefined
      : "The provider has not confirmed acceptance. Inspect this test campaign's attempt state.";
    return {
      ok: accepted,
      campaignId: campaign.id,
      resolvedRoute: resolved.path,
      error,
      provider_accepted: accepted,
      device_delivery: "not_read" as const,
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
    const { data: receipt, error } = await supabaseAdmin.rpc(
      "read_push_self_test_events" as never,
      {
        p_actor: context.userId,
        p_limit: data.limit,
      } as never,
    );
    if (error) throw new Error("Test event evidence could not be loaded.");
    return SelfTestEventsSchema.parse(receipt);
  });

export const SelfTestEventsSchema = z.object({
  rows: z.array(
    z.object({
      id: z.string().min(1),
      campaign_id: z.string().uuid().nullable(),
      target_type: z.string().nullable(),
      target_id: z.string().nullable(),
      resolved_route: z.string().nullable(),
      event: z.string().min(1),
      platform: z.string().nullable(),
      installed: z.boolean().nullable(),
      error: z.string().nullable(),
      created_at: z.string().datetime({ offset: true }),
      evidence: z.enum([
        "campaign_record",
        "provider_attempt",
        "signed_receipt",
        "legacy_unverified",
      ]),
    }),
  ),
  total: z.number().int().nonnegative(),
  complete: z.boolean(),
});
