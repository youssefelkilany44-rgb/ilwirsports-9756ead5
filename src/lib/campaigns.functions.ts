import type { UnverifiedRpcResponse } from "@/lib/rpc-response";
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { recordAdminAudit, recordAdminAuditWithResult } from "./admin-audit.server";
import { ADMIN_AUTHORITY_ROLES } from "@/lib/admin-authority-roles";
import { dedupeAdminRecipients } from "@/lib/admin-recipients";
import { resolveDeepLink, type DeepLinkTargetType } from "@/lib/deep-link";
import {
  PushCampaignStatsSchema,
  PushMonitoringSchema,
  PushDeliveryPageSchema,
} from "./push-metrics";
import type { Json, TablesInsert } from "@/integrations/supabase/types";

/**
 * Campaign-Center server fns: CRUD, audience resolution / preview counts,
 * dispatch-now, cancel, and per-campaign reconciled stats. All handlers
 * require an admin role and emit an admin_audit_log entry for mutations.
 */

export const AudienceSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("all") }),
  z.object({ type: z.literal("admins") }),
  z.object({ type: z.literal("members") }),
  z.object({
    type: z.literal("topic"),
    topic: z
      .string()
      .min(1)
      .max(64)
      .regex(/^[a-zA-Z0-9_-]+$/),
  }),
  z.object({
    type: z.literal("tokens"),
    user_ids: z.array(z.string().uuid()).min(1).max(5000),
    registration_ids: z.array(z.string().uuid()).min(1).max(20).optional(),
  }),
  z.object({
    type: z.literal("countries"),
    countries: z.array(z.string().min(2).max(3)).min(1).max(30),
  }),
  z.object({
    type: z.literal("cities"),
    cities: z.array(z.string().min(1).max(80)).min(1).max(30),
  }),
  z.object({
    type: z.literal("sports"),
    sport_ids: z.array(z.string().uuid()).min(1).max(20),
  }),
  z.object({
    type: z.literal("tiers"),
    tiers: z
      .array(z.enum(["free", "plus", "pro", "elite"]))
      .min(1)
      .max(4),
  }),
  z.object({ type: z.literal("store_buyers") }),
  z.object({ type: z.literal("club"), club_id: z.string().uuid() }),
  z.object({ type: z.literal("club_members") }),
  z.object({ type: z.literal("tournament_participants"), tournament_id: z.string().uuid() }),
  z.object({ type: z.literal("session"), session_id: z.string().uuid() }),
]);

const VALID_CATEGORIES = [
  "general",
  "sessions",
  "clubs",
  "tournaments",
  "messages",
  "mentions",
  "deen",
  "store",
  "promos",
  "orders",
  "nearby",
  "drops",
  "achievements",
  "host_updates",
  "referrals",
] as const;

const CampaignTestWriteSchema = z.object({
  title: z.string().trim().min(1).max(80),
  body: z.string().trim().min(1).max(240),
  category: z.enum(VALID_CATEGORIES),
  deep_link_target: z.object({
    type: z.enum([
      "session",
      "club",
      "tournament",
      "chat",
      "deen",
      "store",
      "profile",
      "notifications",
    ]),
    id: z
      .string()
      .max(256)
      .regex(/^[a-z0-9_.@-]+$/i)
      .refine((value) => value !== "." && value !== "..")
      .nullable()
      .optional(),
  }),
});

type CampaignTestWrite = z.infer<typeof CampaignTestWriteSchema>;

export function buildSelfTargetedTestCampaign(
  campaign: CampaignTestWrite,
  userId: string,
): TablesInsert<"push_campaigns"> {
  const actorId = z.string().uuid().parse(userId);
  const input = CampaignTestWriteSchema.parse(campaign);
  const target = {
    type: input.deep_link_target.type as DeepLinkTargetType,
    id: input.deep_link_target.id,
  };
  const resolved = resolveDeepLink(target);

  return {
    title: input.title,
    body: input.body,
    url: resolved.path,
    category: input.category,
    audience: { type: "tokens", user_ids: [actorId] } as Json,
    deep_link_target: target as Json,
    scheduled_at: null,
    status: "draft",
    is_test: true,
    created_by: actorId,
  };
}

const CampaignTestInputSchema = z.object({ campaign: CampaignTestWriteSchema });

async function pingCampaignDispatcher(campaignId: string): Promise<boolean> {
  const origin = process.env.PUBLIC_APP_ORIGIN || "https://ilwirsports.app";
  try {
    const { getCronSecret } = await import("@/lib/cron-auth.server");
    const cronSecret = await getCronSecret();
    if (!cronSecret) return false;
    const response = await fetch(
      `${origin}/api/public/push-dispatch?campaign_id=${encodeURIComponent(campaignId)}`,
      { method: "POST", headers: { authorization: `Bearer ${cronSecret}` } },
    );
    return response.ok;
  } catch {
    return false;
  }
}

const CampaignWriteSchema = z.object({
  title: z.string().trim().min(1).max(80),
  body: z.string().trim().min(1).max(240),
  url: z.string().min(1).max(2048),
  category: z.enum(VALID_CATEGORIES),
  audience: AudienceSchema,
  deep_link_target: z.object({
    type: z.string().min(1).max(64),
    id: z.string().max(256).nullable().optional(),
  }),
  scheduled_at: z
    .string()
    .datetime({ offset: true })
    .nullable()
    .optional()
    .refine((v) => !v || new Date(v).getTime() > Date.now() + 30_000, {
      message: "scheduled_at must be at least 30s in the future",
    }),
  is_test: z.boolean().optional(),
});

async function assertAdmin(supabase: unknown, userId: string) {
  // D4-F2: `const rpc = supabase.rpc` DETACHES the method from its instance, so
  // it runs with `this === undefined` and supabase-js dies inside rpc() reading
  // `this.rest` — surfacing as the opaque "Cannot read properties of undefined
  // (reading 'rest')" on every route that used this helper (mon-list,
  // mon-failures, campaigns-drafts). Bind it. Same pattern as
  // src/lib/store/product-authority.server.ts, which already did this correctly.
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

async function getActorEmail(userId: string): Promise<string | null> {
  try {
    const { data } = await supabaseAdmin.auth.admin.getUserById(userId);
    return data?.user?.email ?? null;
  } catch {
    return null;
  }
}

export type AudienceInput = z.infer<typeof AudienceSchema>;

const CAMPAIGN_AUDIENCE_PAGE_SIZE = 1_000;
const CAMPAIGN_AUDIENCE_MAX_USERS = 50_000;

async function readCampaignAudienceRows<T>(
  fetchPage: (
    from: number,
    to: number,
  ) => PromiseLike<{
    data: T[] | null;
    error: unknown;
    count: number | null;
  }>,
  failureMessage: string,
): Promise<T[]> {
  const rows: T[] = [];
  let expectedCount: number | null = null;
  for (let from = 0; ; from += CAMPAIGN_AUDIENCE_PAGE_SIZE) {
    const to = from + CAMPAIGN_AUDIENCE_PAGE_SIZE - 1;
    const { data, error, count } = await fetchPage(from, to);
    if (error) throw new Error(failureMessage);
    if (count === null) throw new Error("Could not verify the full campaign audience size.");
    if (expectedCount === null) {
      expectedCount = count;
      if (expectedCount > CAMPAIGN_AUDIENCE_MAX_USERS) {
        throw new Error("Audience exceeds 50,000 accounts. Narrow it before previewing.");
      }
    } else if (count !== expectedCount) {
      throw new Error("Audience changed while it was being previewed. Retry the preview.");
    }

    const page = data ?? [];
    const expectedPageSize = Math.max(
      0,
      Math.min(CAMPAIGN_AUDIENCE_PAGE_SIZE, expectedCount - from),
    );
    if (page.length !== expectedPageSize) {
      throw new Error(
        "The campaign audience query returned an incomplete page. Retry the preview.",
      );
    }
    rows.push(...page);
    if (rows.length >= expectedCount) return rows;
  }
}

/** True when the audience explicitly means "all users with tokens". */
export function isExplicitAllAudience(audience: AudienceInput | null | undefined): boolean {
  return audience?.type === "all" || audience?.type === "members";
}

/** True when the audience is an FCM topic broadcast (no per-user expansion). */
export function isTopicAudience(audience: AudienceInput | null | undefined): boolean {
  return audience?.type === "topic";
}

/**
 * Resolve an audience definition to the set of user_ids it targets.
 *
 * Returns `null` ONLY for the explicit all-users sentinel (`type: "all"` or
 * `type: "members"`) and for `type: "topic"` (handled via FCM topic, no
 * per-user expansion). Every other type returns a concrete user_id array.
 * Unknown/unsupported shapes throw — callers must FAIL CLOSED (empty list),
 * never interpret unknown as all-users.
 */
export async function resolveAudienceUserIds(audience: AudienceInput): Promise<string[] | null> {
  switch (audience.type) {
    case "all":
    case "members":
      return null; // null sentinel = all users with tokens
    case "topic":
      return null; // handled via FCM topic, no per-user expansion
    case "tokens":
      return audience.user_ids;
    case "admins": {
      const { data } = await supabaseAdmin
        .from("user_roles")
        .select("user_id, role")
        .in("role", ADMIN_AUTHORITY_ROLES);
      // A dual-role admin appears twice in user_roles; the audience must list them once.
      return dedupeAdminRecipients((data ?? []) as Array<{ user_id: string; role: string }>);
    }
    case "countries": {
      const { data } = await supabaseAdmin
        .from("profiles_private")
        .select("id")
        .in("preferred_country", audience.countries);
      return (data ?? []).map((r) => (r as { id: string }).id);
    }
    case "cities": {
      const { data } = await supabaseAdmin
        .from("profiles_private")
        .select("id")
        .in("preferred_city", audience.cities);
      return (data ?? []).map((r) => (r as { id: string }).id);
    }
    case "sports": {
      const rows = await readCampaignAudienceRows(
        (from, to) =>
          supabaseAdmin
            .from("user_sports")
            .select("user_id", { count: "exact" })
            .in("sport_id", audience.sport_ids)
            .order("user_id")
            .order("id")
            .range(from, to),
        "Could not resolve the selected sport audience.",
      );
      return [...new Set(rows.map((row) => (row as { user_id: string }).user_id))];
    }
    case "tiers": {
      const now = new Date().toISOString();
      const memberships = await readCampaignAudienceRows(
        (from, to) =>
          supabaseAdmin
            .from("memberships")
            .select("id,user_id,tier,status,period_end", { count: "exact" })
            .in("status", ["active", "cancelled"])
            .or(`period_end.is.null,period_end.gt.${now}`)
            .order("user_id")
            .order("id")
            .range(from, to),
        "Could not resolve the selected membership tiers.",
      );

      const rank: Record<string, number> = { free: 1, plus: 2, pro: 3, elite: 4 };
      const effectiveTierByUser = new Map<string, string>();
      for (const row of memberships as Array<{ user_id: string; tier: string }>) {
        const current = effectiveTierByUser.get(row.user_id);
        if (rank[row.tier] && (!current || rank[row.tier] > rank[current])) {
          effectiveTierByUser.set(row.user_id, row.tier);
        }
      }

      if (audience.tiers.includes("free")) {
        const profiles = await readCampaignAudienceRows(
          (from, to) =>
            supabaseAdmin
              .from("profiles")
              .select("id", { count: "exact" })
              .order("id")
              .range(from, to),
          "Could not resolve the free-tier audience.",
        );
        for (const profile of profiles as Array<{ id: string }>) {
          if (!effectiveTierByUser.has(profile.id)) effectiveTierByUser.set(profile.id, "free");
        }
      }

      const selected = new Set(audience.tiers);
      return [...effectiveTierByUser]
        .filter(([, tier]) => selected.has(tier as (typeof audience.tiers)[number]))
        .map(([userId]) => userId);
    }
    case "store_buyers": {
      const orders = await readCampaignAudienceRows(
        (from, to) =>
          supabaseAdmin
            .from("orders")
            .select("id,user_id", { count: "exact" })
            .in("status", ["paid", "packed", "shipped", "delivered"])
            .order("id")
            .range(from, to),
        "Could not resolve the store-buyer audience.",
      );
      return [
        ...new Set(
          orders
            .map((row) => (row as { user_id: string | null }).user_id)
            .filter((userId): userId is string => !!userId),
        ),
      ];
    }
    case "club": {
      const { data } = await supabaseAdmin
        .from("club_members")
        .select("user_id")
        .eq("club_id", audience.club_id);
      return (data ?? []).map((r) => (r as { user_id: string }).user_id);
    }
    case "club_members": {
      const members = await readCampaignAudienceRows(
        (from, to) =>
          supabaseAdmin
            .from("club_members")
            .select("id,user_id", { count: "exact" })
            .order("user_id")
            .order("id")
            .range(from, to),
        "Could not resolve the club-members audience.",
      );
      return [...new Set(members.map((row) => (row as { user_id: string }).user_id))];
    }
    case "tournament_participants": {
      // tournament_teams -> roster JSON or session_participants link.
      const { data } = await supabaseAdmin
        .from("tournament_teams")
        .select("captain_id")
        .eq("tournament_id", audience.tournament_id);
      return (data ?? [])
        .map((r) => (r as { captain_id: string | null }).captain_id)
        .filter((x): x is string => !!x);
    }
    case "session": {
      const participants = await readCampaignAudienceRows(
        (from, to) =>
          supabaseAdmin
            .from("session_participants")
            .select("id,user_id", { count: "exact" })
            .eq("session_id", audience.session_id)
            .in("status", ["joined", "waitlist", "attended"])
            .order("user_id")
            .order("id")
            .range(from, to),
        "Could not resolve the selected session audience.",
      );
      return [...new Set(participants.map((row) => (row as { user_id: string }).user_id))];
    }
    default: {
      // FAIL CLOSED: an unrecognized audience shape must never expand to
      // all-users. The discriminatedUnion makes this unreachable at type
      // level, but a corrupted DB row or schema drift could reach it at
      // runtime. Throwing forces the caller to treat it as "send to nobody".
      throw new Error(
        `UNKNOWN_AUDIENCE_TYPE: ${JSON.stringify(audience)} cannot be resolved. Refusing to broadcast.`,
      );
    }
  }
}

export const previewAudienceCount = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => z.object({ audience: AudienceSchema }).parse(input))
  .handler(async ({ data, context }) => {
    await assertAdmin(context.supabase as never, context.userId);

    const result = await supabaseAdmin.rpc(
      "read_push_audience_preview" as never,
      { p_audience: data.audience } as never,
    );
    if (result.error) throw new Error("The complete audience could not be verified.");
    return z
      .object({
        users: z.number().int().nonnegative(),
        devices: z.number().int().nonnegative(),
        type: z.string(),
        complete: z.literal(true),
        within_device_limit: z.boolean(),
      })
      .parse(result.data);
  });

export const dispatchCampaignNow = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    await assertAdmin(context.supabase as never, context.userId);
    // Legacy callers receive a review boundary instead of bypassing approval.
    const { runPushCampaignApproval } = await import("./push-campaign-approval.server");
    return runPushCampaignApproval(context.userId, { id: data.id, scheduled_at: null });
  });

export const sendTestCampaign = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => CampaignTestInputSchema.parse(input))
  .handler(async ({ data, context }) => {
    await assertAdmin(context.supabase as never, context.userId);

    // Do not create an empty test campaign or trust a recipient supplied by the
    // browser. The actor identity is derived only from authenticated context.
    const { count, error: tokenError } = await supabaseAdmin
      .from("fcm_tokens")
      .select("token", { count: "exact", head: true })
      .eq("user_id", context.userId);
    if (tokenError) throw new Error("Could not verify your registered push devices.");
    if (!count) return { ok: false as const, code: "no_registered_devices" as const };

    const payload = buildSelfTargetedTestCampaign(data.campaign, context.userId);
    const { data: inserted, error: insertError } = await supabaseAdmin
      .from("push_campaigns")
      .insert({ ...payload, status: "draft" } as never)
      .select("id")
      .single();
    if (insertError || !inserted) throw new Error("Could not create the test campaign.");

    const campaignId = (inserted as { id: string }).id;
    const traceId = crypto.randomUUID();
    let audit: Awaited<ReturnType<typeof recordAdminAuditWithResult>>;
    try {
      audit = await recordAdminAuditWithResult({
        actorId: context.userId,
        actorEmail: await getActorEmail(context.userId),
        action: "campaign.test_send",
        resourceType: "push_campaign",
        resourceId: campaignId,
        metadata: {
          trace_id: traceId,
          is_test: true,
          audience_type: "self",
          requested_status: "queued",
        },
      });
    } catch {
      audit = { ok: false, error: "audit_unavailable" };
    }
    if (!audit.ok) {
      return {
        ok: false as const,
        code: "audit_failed" as const,
        trace_id: traceId,
        campaign_id: campaignId,
      };
    }

    const { approveExplicitSelfTest } = await import("./push-campaign-approval.server");
    const approval = await approveExplicitSelfTest({ actorId: context.userId, campaignId });
    if (approval.state !== "confirmed")
      throw new Error("The test campaign approval was not confirmed.");

    return {
      ok: true as const,
      campaign_id: campaignId,
      trace_id: traceId,
      dispatch_pinged: await pingCampaignDispatcher(campaignId),
    };
  });

export const cancelCampaign = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    await assertAdmin(context.supabase as never, context.userId);
    const result = await supabaseAdmin.rpc(
      "cancel_push_campaign_v2" as never,
      { p_campaign_id: data.id, p_actor: context.userId } as never,
    );
    if (result.error || !z.object({ cancelled: z.literal(true) }).safeParse(result.data).success)
      throw new Error("Campaign could not be cancelled in its current state.");
    await recordAdminAudit({
      actorId: context.userId,
      actorEmail: await getActorEmail(context.userId),
      action: "campaign.cancel",
      resourceType: "push_campaign",
      resourceId: data.id,
    });
    return { ok: true as const };
  });

export const createCampaign = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) =>
    z
      .object({
        campaign: CampaignWriteSchema,
        sendNow: z.boolean().default(false),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    await assertAdmin(context.supabase as never, context.userId);
    const c = data.campaign;
    const status = "draft" as const;
    const { data: inserted, error } = await supabaseAdmin
      .from("push_campaigns")
      .insert({
        title: c.title,
        body: c.body,
        url: c.url,
        category: c.category,
        audience: c.audience,
        deep_link_target: c.deep_link_target,
        scheduled_at: data.sendNow ? null : (c.scheduled_at ?? null),
        status,
        is_test: c.is_test ?? false,
        created_by: context.userId,
      } as never)
      .select("id")
      .single();
    if (error || !inserted) throw new Error(error?.message ?? "Insert failed");
    const id = (inserted as { id: string }).id;
    await recordAdminAudit({
      actorId: context.userId,
      actorEmail: await getActorEmail(context.userId),
      action: "campaign.create_draft",
      resourceType: "push_campaign",
      resourceId: id,
      metadata: {
        title: c.title,
        category: c.category,
        audience_type: c.audience.type,
        scheduled_at: c.scheduled_at ?? null,
      },
    });
    return { id, status, approval_required: true as const };
  });

export const updateCampaign = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) =>
    z.object({ id: z.string().uuid(), campaign: CampaignWriteSchema }).parse(input),
  )
  .handler(async ({ data, context }) => {
    await assertAdmin(context.supabase as never, context.userId);
    const { data: existing } = await supabaseAdmin
      .from("push_campaigns")
      .select("status")
      .eq("id", data.id)
      .maybeSingle();
    const editable = ["draft"];
    if (!existing || !editable.includes((existing as { status: string }).status)) {
      throw new Error(
        "Only draft campaigns can be edited. Cancel an approved campaign and create a new draft.",
      );
    }
    const c = data.campaign;
    const nextStatus = "draft" as const;
    const { error } = await supabaseAdmin
      .from("push_campaigns")
      .update({
        title: c.title,
        body: c.body,
        url: c.url,
        category: c.category,
        audience: c.audience,
        deep_link_target: c.deep_link_target,
        scheduled_at: c.scheduled_at ?? null,
        status: nextStatus,
        is_test: c.is_test ?? false,
      } as never)
      .eq("id", data.id);
    if (error) throw new Error(error.message);
    await recordAdminAudit({
      actorId: context.userId,
      actorEmail: await getActorEmail(context.userId),
      action: "campaign.update",
      resourceType: "push_campaign",
      resourceId: data.id,
      metadata: {
        title: c.title,
        audience_type: c.audience.type,
        scheduled_at: c.scheduled_at ?? null,
      },
    });
    return { ok: true as const, status: nextStatus };
  });

export const scheduleCampaign = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) =>
    z
      .object({
        id: z.string().uuid(),
        scheduled_at: z
          .string()
          .datetime({ offset: true })
          .refine((v) => new Date(v).getTime() > Date.now() + 30_000, {
            message: "scheduled_at must be at least 30s in the future",
          }),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    await assertAdmin(context.supabase as never, context.userId);
    const { runPushCampaignApproval } = await import("./push-campaign-approval.server");
    return runPushCampaignApproval(context.userId, {
      id: data.id,
      scheduled_at: data.scheduled_at,
    });
  });

export const deleteCampaign = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    await assertAdmin(context.supabase as never, context.userId);
    const { data: existing } = await supabaseAdmin
      .from("push_campaigns")
      .select("status,title")
      .eq("id", data.id)
      .maybeSingle();
    if (!existing) throw new Error("Campaign not found");
    const status = (existing as { status: string }).status;
    if (!["draft", "scheduled", "cancelled"].includes(status)) {
      throw new Error(`Cannot delete a campaign in '${status}' state. Cancel it first if needed.`);
    }
    const { error } = await supabaseAdmin.from("push_campaigns").delete().eq("id", data.id);
    if (error) throw new Error(error.message);
    await recordAdminAudit({
      actorId: context.userId,
      actorEmail: await getActorEmail(context.userId),
      action: "campaign.delete",
      resourceType: "push_campaign",
      resourceId: data.id,
      metadata: { title: (existing as { title: string }).title, prior_status: status },
    });
    return { ok: true as const };
  });

export const logMonitoringExport = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) =>
    z
      .object({
        rowCount: z.number().int().min(0).max(100000),
        filters: z
          .object({
            categories: z.array(z.string().max(64)).max(20).optional(),
            status: z.string().max(32).optional(),
            search: z.string().max(200).optional(),
            sortKey: z.string().max(32).optional(),
            sortDir: z.enum(["asc", "desc"]).optional(),
            hideTests: z.boolean().optional(),
          })
          .default({}),
        filename: z.string().max(200).optional(),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    await assertAdmin(context.supabase as never, context.userId);
    await recordAdminAudit({
      actorId: context.userId,
      actorEmail: await getActorEmail(context.userId),
      action: "monitoring.export_csv",
      resourceType: "delivery_monitoring",
      resourceId: data.filename ?? null,
      metadata: { row_count: data.rowCount, filters: data.filters },
    });
    return { ok: true as const };
  });

export const getCampaignStats = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    await assertAdmin(context.supabase as never, context.userId);
    const result: UnverifiedRpcResponse = await supabaseAdmin.rpc(
      "read_push_campaign_metrics" as never,
      { p_campaign_id: data.id } as never,
    );
    if (result.error || !result.data)
      throw new Error("Campaign receipt evidence could not be loaded.");
    return PushCampaignStatsSchema.parse(result.data);
  });

export const listMonitoring = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) =>
    z.object({ limit: z.number().int().min(1).max(200).default(50) }).parse(input ?? {}),
  )
  .handler(async ({ data, context }) => {
    await assertAdmin(context.supabase as never, context.userId);
    const result: UnverifiedRpcResponse = await supabaseAdmin.rpc(
      "read_push_campaign_monitoring" as never,
      { p_limit: data.limit } as never,
    );
    if (result.error) throw new Error("Campaign receipt monitoring could not be loaded.");
    return PushMonitoringSchema.parse(result.data);
  });

/** Bounded attempt inspection is labeled as recent; it is never an aggregate. */
export const listRecentFailures = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) =>
    z
      .object({
        campaignId: z.string().uuid().optional(),
        limit: z.number().int().min(1).max(100).default(50),
      })
      .parse(input ?? {}),
  )
  .handler(async ({ data, context }) => {
    await assertAdmin(context.supabase as never, context.userId);
    const result = await supabaseAdmin.rpc(
      "read_push_recent_failures" as never,
      { p_campaign_id: data.campaignId ?? null, p_limit: data.limit } as never,
    );
    if (result.error) throw new Error("Recent device attempt outcomes could not be loaded.");
    return z
      .object({
        rows: z
          .array(
            z.object({
              id: z.string().uuid(),
              campaign_id: z.string().uuid(),
              title: z.string().nullable(),
              category: z.string().nullable(),
              status: z.string(),
              error_code: z.string().nullable(),
              created_at: z.string(),
            }),
          )
          .max(100),
      })
      .parse(result.data);
  });

/** Stable recipient pages and full verified aggregates have separate contracts. */
export const listCampaignDeliveries = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) =>
    z
      .object({
        campaignId: z.string().uuid(),
        limit: z.number().int().min(1).max(500).default(200),
        after: z.string().uuid().nullable().optional(),
        status: z
          .enum([
            "all",
            "received",
            "displayed",
            "provider_accepted",
            "failed",
            "uncertain",
            "opened",
            "clicked",
            "legacy_ambiguous",
          ])
          .default("all"),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    await assertAdmin(context.supabase as never, context.userId);
    const result = await supabaseAdmin.rpc(
      "read_push_campaign_deliveries" as never,
      {
        p_campaign_id: data.campaignId,
        p_limit: data.limit,
        p_after: data.after ?? null,
        p_status: data.status,
      } as never,
    );
    if (result.error) throw new Error("Campaign recipient receipts could not be loaded.");
    return PushDeliveryPageSchema.parse(result.data);
  });
