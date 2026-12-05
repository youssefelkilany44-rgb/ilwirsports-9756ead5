import { sanitizePushUrl } from "@/lib/safe-push-url";
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { recordAdminAudit, recordAdminAuditWithResult } from "./admin-audit.server";
import { ADMIN_AUTHORITY_ROLES } from "@/lib/admin-authority-roles";
import { dedupeAdminRecipients } from "@/lib/admin-recipients";
import { resolveDeepLink, type DeepLinkTargetType } from "@/lib/deep-link";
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
  z.object({ type: z.literal("tokens"), user_ids: z.array(z.string().uuid()).min(1).max(5000) }),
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
    tiers: z.array(z.enum(["free", "plus", "pro", "elite"])).min(1).max(4),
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
    audience: { type: "tokens", user_ids: [actorId] } as { [key: string]: Json },
    deep_link_target: target as unknown as { [key: string]: Json },
    scheduled_at: null,
    status: "queued",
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
  url: z
    .string()
    .min(1)
    .max(2048)
    .refine((value) => sanitizePushUrl(value) !== null, {
      message: "url must be an in-app path or an https link on ilwirsports.app",
    }),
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
    supabase as { rpc: (fn: string, args: Record<string, unknown>) => Promise<{ data: unknown }> }
  ).rpc.bind(supabase);
  const { data } = await rpc("has_role", { _user_id: userId, _role: "admin" });
  if (!data) throw new Error("Forbidden");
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
  fetchPage: (from: number, to: number) => PromiseLike<{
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
    const expectedPageSize = Math.max(0, Math.min(CAMPAIGN_AUDIENCE_PAGE_SIZE, expectedCount - from));
    if (page.length !== expectedPageSize) {
      throw new Error("The campaign audience query returned an incomplete page. Retry the preview.");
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
      const { data } = await supabaseAdmin.from("user_roles").select("user_id, role").in("role", ADMIN_AUTHORITY_ROLES);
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
            supabaseAdmin.from("profiles").select("id", { count: "exact" }).order("id").range(from, to),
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

    if (data.audience.type === "topic") {
      const { count } = await supabaseAdmin
        .from("fcm_topic_subscriptions")
        .select("token", { count: "exact", head: true })
        .eq("topic", data.audience.topic);
      return { users: null as number | null, devices: count ?? 0, type: "topic" as const };
    }

    const ids = await resolveAudienceUserIds(data.audience);
    if (ids === null) {
      // null = all tokens
      const { count: u } = await supabaseAdmin
        .from("fcm_tokens")
        .select("user_id", { count: "exact", head: true });
      return { users: u ?? 0, devices: u ?? 0, type: data.audience.type };
    }
    if (ids.length === 0) return { users: 0, devices: 0, type: data.audience.type };
    const { count } = await supabaseAdmin
      .from("fcm_tokens")
      .select("token", { count: "exact", head: true })
      .in("user_id", ids);
    return { users: ids.length, devices: count ?? 0, type: data.audience.type };
  });

export const dispatchCampaignNow = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    await assertAdmin(context.supabase as never, context.userId);
    const { error } = await supabaseAdmin
      .from("push_campaigns")
      .update({ status: "queued", scheduled_at: null } as never)
      .eq("id", data.id);
    if (error) throw new Error(error.message);

    await recordAdminAudit({
      actorId: context.userId,
      actorEmail: await getActorEmail(context.userId),
      action: "campaign.dispatch_now",
      resourceType: "push_campaign",
      resourceId: data.id,
    });

    if (!(await pingCampaignDispatcher(data.id))) {
      console.warn("[campaigns] dispatch ping failed (will be picked up by cron)");
    }

    return { ok: true as const };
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

    const { data: queued, error: queueError } = await supabaseAdmin
      .from("push_campaigns")
      .update({ status: "queued", scheduled_at: null } as never)
      .eq("id", campaignId)
      .eq("status", "draft")
      .select("id")
      .maybeSingle();
    if (queueError || !queued) {
      return {
        ok: false as const,
        code: "queue_failed" as const,
        trace_id: traceId,
        campaign_id: campaignId,
      };
    }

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
    const { error } = await supabaseAdmin
      .from("push_campaigns")
      .update({ status: "cancelled", cancelled_at: new Date().toISOString() } as never)
      .eq("id", data.id)
      .in("status", ["draft", "queued", "scheduled"]);
    if (error) throw new Error(error.message);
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
    const status = data.sendNow ? "queued" : c.scheduled_at ? "scheduled" : "draft";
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
      action: data.sendNow
        ? "campaign.create_and_queue"
        : c.scheduled_at
          ? "campaign.create_scheduled"
          : "campaign.create_draft",
      resourceType: "push_campaign",
      resourceId: id,
      metadata: {
        title: c.title,
        category: c.category,
        audience_type: c.audience.type,
        scheduled_at: c.scheduled_at ?? null,
      },
    });
    return { id, status };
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
    const editable = ["draft", "scheduled"];
    if (!existing || !editable.includes((existing as { status: string }).status)) {
      throw new Error(
        "Only draft or scheduled campaigns can be edited (current status blocks the change).",
      );
    }
    const c = data.campaign;
    const nextStatus = c.scheduled_at ? "scheduled" : "draft";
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
    const { data: existing } = await supabaseAdmin
      .from("push_campaigns")
      .select("status")
      .eq("id", data.id)
      .maybeSingle();
    if (!existing || !["draft", "scheduled"].includes((existing as { status: string }).status)) {
      throw new Error("Only draft or scheduled campaigns can be (re)scheduled.");
    }
    const { error } = await supabaseAdmin
      .from("push_campaigns")
      .update({ scheduled_at: data.scheduled_at, status: "scheduled" } as never)
      .eq("id", data.id);
    if (error) throw new Error(error.message);
    await recordAdminAudit({
      actorId: context.userId,
      actorEmail: await getActorEmail(context.userId),
      action: "campaign.schedule",
      resourceType: "push_campaign",
      resourceId: data.id,
      metadata: { scheduled_at: data.scheduled_at },
    });
    return { ok: true as const };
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
    const [{ data: campaign }, { data: history }] = await Promise.all([
      supabaseAdmin
        .from("push_campaigns")
        .select(
          "id,title,body,status,audience,scheduled_at,sent_at,sent_count,delivered_count,opened_count,clicked_count,failed_count,error,category,created_at,cancelled_at",
        )
        .eq("id", data.id)
        .maybeSingle(),
      supabaseAdmin
        .from("notification_history")
        .select("status,opened_at,clicked_at")
        .eq("campaign_id", data.id)
        .limit(10000),
    ]);
    const rows = (history ?? []) as Array<{
      status: string;
      opened_at: string | null;
      clicked_at: string | null;
    }>;
    return {
      campaign,
      historyAggregates: {
        delivered: rows.filter((r) => r.status === "delivered").length,
        failed: rows.filter((r) => r.status === "failed").length,
        opened: rows.filter((r) => r.opened_at).length,
        clicked: rows.filter((r) => r.clicked_at).length,
        total: rows.length,
      },
    };
  });

export const listMonitoring = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) =>
    z.object({ limit: z.number().int().min(1).max(200).default(50) }).parse(input ?? {}),
  )
  .handler(async ({ data, context }) => {
    await assertAdmin(context.supabase as never, context.userId);
    const { data: campaigns, error: campaignError } = await supabaseAdmin
      .from("push_campaigns")
      .select(
        // body/url/deep_link_target must travel with the row: the campaign
        // editor re-saves what it loads, and omitting them silently wiped
        // the message body and rewrote the deep link on every edit.
        "id,title,body,url,deep_link_target,status,audience,scheduled_at,sent_at,sent_count,delivered_count,opened_count,clicked_count,failed_count,category,created_at,cancelled_at,is_test",
      )
      .order("created_at", { ascending: false })
      .limit(data.limit);

    // 24h trend
    const since = new Date(Date.now() - 24 * 3600_000).toISOString();
    const { data: trend, error: trendError } = await supabaseAdmin
      .from("notification_history")
      .select("delivered_at")
      .gte("delivered_at", since)
      .limit(20000);

    if (campaignError) throw new Error("Campaign list could not be loaded.");
    if (trendError) throw new Error("Campaign delivery trend could not be loaded.");

    const buckets = new Array(24).fill(0) as number[];
    const now = Date.now();
    for (const r of (trend ?? []) as Array<{ delivered_at: string }>) {
      const ageHrs = Math.floor((now - new Date(r.delivered_at).getTime()) / 3600_000);
      const idx = 23 - ageHrs;
      if (idx >= 0 && idx < 24) buckets[idx]++;
    }
    return { campaigns: campaigns ?? [], trend24h: buckets };
  });

/** List recent failed deliveries for the failure inspector. */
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
    let q = supabaseAdmin
      .from("notification_history")
      .select("id,user_id,campaign_id,title,category,status,delivered_at")
      .eq("status", "failed")
      .order("delivered_at", { ascending: false })
      .limit(data.limit);
    if (data.campaignId) q = q.eq("campaign_id", data.campaignId);
    const { data: rows, error: failuresError } = await q;
    if (failuresError) throw new Error("Recent delivery failures could not be loaded.");
    return { rows: rows ?? [] };
  });

/**
 * Per-campaign delivery rows for the admin tracking drill-down.
 * Returns notification_history rows joined with the recipient's display name
 * so admins can audit delivered → opened → clicked progression per user.
 */
export const listCampaignDeliveries = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) =>
    z
      .object({
        campaignId: z.string().uuid(),
        limit: z.number().int().min(1).max(500).default(200),
        status: z.enum(["all", "delivered", "failed", "opened", "clicked"]).default("all"),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    await assertAdmin(context.supabase as never, context.userId);

    let q = supabaseAdmin
      .from("notification_history")
      .select("id,user_id,title,body,url,category,status,delivered_at,opened_at,clicked_at")
      .eq("campaign_id", data.campaignId)
      .order("delivered_at", { ascending: false })
      .limit(data.limit);

    if (data.status === "delivered") q = q.eq("status", "delivered");
    else if (data.status === "failed") q = q.eq("status", "failed");
    else if (data.status === "opened") q = q.not("opened_at", "is", null);
    else if (data.status === "clicked") q = q.not("clicked_at", "is", null);

    const { data: rows, error } = await q;
    if (error) throw error;

    const userIds = Array.from(new Set((rows ?? []).map((r) => r.user_id))).slice(0, 500);
    let nameMap: Record<string, string> = {};
    if (userIds.length > 0) {
      const { data: profs } = await supabaseAdmin
        .from("profiles")
        .select("id,display_name,username")
        .in("id", userIds);
      nameMap = Object.fromEntries(
        (profs ?? []).map(
          (p: { id: string; display_name: string | null; username: string | null }) => [
            p.id,
            p.display_name || p.username || p.id.slice(0, 8),
          ],
        ),
      );
    }

    const enriched = (rows ?? []).map((r) => ({
      ...r,
      recipient_name: nameMap[r.user_id] ?? r.user_id.slice(0, 8),
    }));

    // Funnel for the progression header.
    const totals = {
      total: enriched.length,
      delivered: enriched.filter((r) => r.status === "delivered").length,
      failed: enriched.filter((r) => r.status === "failed").length,
      opened: enriched.filter((r) => r.opened_at).length,
      clicked: enriched.filter((r) => r.clicked_at).length,
    };

    return { rows: enriched, totals };
  });
