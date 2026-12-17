/**
 * Admin broadcast (announcement) center.
 *
 * Compose a notification, target an audience, optionally schedule it,
 * then fan it out through the central enqueueNotification pipeline
 * (which still enforces per-user prefs / quiet hours / dedupe / caps).
 *
 * Audience filters (all AND-combined):
 *   - roles: string[]              -> users with ANY of these app_roles
 *   - sportIds: uuid[]             -> users in user_sports for ANY of these
 *   - onboardedOnly: boolean       -> profiles.onboarded = true
 *   - everyone: true               -> ignore the above, target every profile
 *
 * Status machine:
 *   draft  -> queued (on schedule) -> sending -> sent | failed
 *   any non-terminal -> cancelled
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { validateBroadcastAudience } from "@/lib/broadcast-lifecycle";
import { recordAdminAudit } from "./admin-audit.server";
import { ADMIN_AUTHORITY_ROLES } from "@/lib/admin-authority-roles";

// 021 T026 — the one admin set: admin + super_admin, shared with the server gates.
const ADMIN_ROLES = ADMIN_AUTHORITY_ROLES;

async function assertAdmin(supabase: any, userId: string) {
  const { data, error } = await supabase.from("user_roles").select("role").eq("user_id", userId);
  if (error) throw new Error(error.message);
  const roles = (data ?? []).map((r: any) => r.role);
  if (!roles.some((r: string) => (ADMIN_ROLES as readonly string[]).includes(r))) {
    throw new Error("Admin access required");
  }
}

const AudienceSchema = z
  .object({
    everyone: z.boolean().optional(),
    onboardedOnly: z.boolean().optional(),
    roles: z.array(z.string().min(1).max(40)).max(10).optional(),
    sportIds: z.array(z.string().uuid()).max(20).optional(),
  })
  .strict();

export type BroadcastAudience = z.infer<typeof AudienceSchema>;

async function resolveAudience(audience: BroadcastAudience): Promise<string[]> {
  // Always start from a profiles set so we never push to users without a row.
  let q = supabaseAdmin.from("profiles").select("id");
  if (audience.onboardedOnly) q = q.eq("onboarded", true);
  const { data: profiles, error } = await q.limit(50_000);
  if (error) throw new Error(error.message);
  let ids = new Set<string>((profiles ?? []).map((p: any) => p.id));

  if (!audience.everyone) {
    if (audience.roles?.length) {
      const { data: roleRows } = await supabaseAdmin
        .from("user_roles")
        .select("user_id, role")
        .in("role", audience.roles as any);
      const roleSet = new Set<string>((roleRows ?? []).map((r: any) => r.user_id));
      ids = new Set([...ids].filter((id) => roleSet.has(id)));
    }
    if (audience.sportIds?.length) {
      const { data: sportRows } = await supabaseAdmin
        .from("user_sports")
        .select("user_id")
        .in("sport_id", audience.sportIds);
      const sportSet = new Set<string>((sportRows ?? []).map((r: any) => r.user_id));
      ids = new Set([...ids].filter((id) => sportSet.has(id)));
    }
  }
  return [...ids];
}

// ──────────────────────────────────────────────────────────────────────────
// LIST
// ──────────────────────────────────────────────────────────────────────────
export const listBroadcasts = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context as any;
    await assertAdmin(supabase, userId);
    const { data, error } = await supabaseAdmin
      .from("notification_campaigns")
      .select(
        "id, title, body, link, audience, priority, scheduled_for, status, recipient_count, sent_count, skipped_count, error, started_at, finished_at, created_at",
      )
      .neq("campaign_type","marketing_email")
      .neq("category","promos")
      .order("created_at", { ascending: false })
      .limit(100);
    if (error) throw new Error(error.message);
    return { campaigns: data ?? [] };
  });

// ──────────────────────────────────────────────────────────────────────────
// PREVIEW AUDIENCE
// ──────────────────────────────────────────────────────────────────────────
export const previewAudience = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => z.object({ audience: AudienceSchema }).parse(input))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as any;
    await assertAdmin(supabase, userId);
    const ids = await resolveAudience(data.audience);
    return { count: ids.length };
  });

// ──────────────────────────────────────────────────────────────────────────
// CREATE
// ──────────────────────────────────────────────────────────────────────────
const CreateSchema = z.object({
  title: z.string().min(1).max(120),
  body: z.string().max(500).optional().nullable(),
  // A broadcast link becomes a toast action that every recipient can tap, so it
  // must be a path inside this app. An absolute URL here is how an admin account
  // - or anyone who gets one - sends readers to a page of their choosing from
  // inside a notification they already trust.
  link: z
    .string()
    .max(500)
    .refine((v) => v === "" || (v.startsWith("/") && !v.startsWith("//")), {
      message: "Broadcast links must be a path inside the app, starting with a single /.",
    })
    .optional()
    .nullable(),
  audience: AudienceSchema,
  priority: z.number().int().min(1).max(10).default(5),
  scheduledFor: z.string().datetime().optional().nullable(),
  sendNow: z.boolean().optional(),
  /**
   * Explicit mass-send confirmation. Required when `audience.everyone` is
   * true — that selector names every profile in the database, so the send
   * needs an estimate + preview + confirm (the composer shows the live
   * preview count and arms a second tap). Enforced here, not just in the
   * UI, so a forged request cannot skip the confirm step.
   */
  confirmMassSend: z.boolean().optional(),
});

export const createBroadcast = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => CreateSchema.parse(input))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as any;
    await assertAdmin(supabase, userId);

    // A blank audience resolves to every profile — reject it before any
    // authoritative row exists. `everyone: true` stays available for the
    // deliberate, confirmed mass send (preview step first).
    const audienceCheck = validateBroadcastAudience(data.audience);
    if (!audienceCheck.ok) throw new Error(audienceCheck.reason);
    if (data.audience.everyone === true && data.confirmMassSend !== true) {
      throw new Error(
        "Confirm the mass send first — an everyone broadcast targets every profile.",
      );
    }

    // Pre-resolve count so the admin sees what was queued.
    const recipients = await resolveAudience(data.audience);

    const status = data.sendNow ? "queued" : data.scheduledFor ? "queued" : "draft";
    const scheduled_for = data.sendNow ? new Date().toISOString() : (data.scheduledFor ?? null);

    const { data: row, error } = await supabaseAdmin
      .from("notification_campaigns")
      .insert({
        title: data.title,
        body: data.body ?? null,
        link: data.link ?? null,
        audience: data.audience as any,
        priority: data.priority,
        scheduled_for,
        status,
        recipient_count: recipients.length,
        created_by: userId,
      })
      .select("id")
      .single();
    if (error) throw new Error(error.message);
    await recordAdminAudit({
      actorId: userId,
      action: "broadcast.create",
      resourceType: "notification_campaign",
      resourceId: row.id,
    });
    return { id: row.id, recipient_count: recipients.length, status };
  });

// ──────────────────────────────────────────────────────────────────────────
// CANCEL
// ──────────────────────────────────────────────────────────────────────────
export const cancelBroadcast = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as any;
    await assertAdmin(supabase, userId);
    const { error } = await supabaseAdmin
      .from("notification_campaigns")
      .update({ status: "cancelled", finished_at: new Date().toISOString() })
      .eq("id", data.id)
      .neq("campaign_type","marketing_email")
      .neq("category","promos")
      .in("status", ["draft", "queued"]);
    if (error) throw new Error(error.message);
    await recordAdminAudit({
      actorId: userId,
      action: "broadcast.cancel",
      resourceType: "notification_campaign",
      resourceId: data.id,
    });
    return { ok: true };
  });

// ──────────────────────────────────────────────────────────────────────────
// DISPATCH (single campaign) — invoked by cron hook + admin "Send now"
// ──────────────────────────────────────────────────────────────────────────
export async function dispatchCampaign(id: string): Promise<{
  sent: number;
  skipped: number;
  status: "sent" | "failed";
}> {
  // Claim it.
  const { data: claim, error: claimErr } = await supabaseAdmin
    .from("notification_campaigns")
    .update({ status: "sending", started_at: new Date().toISOString() })
    .eq("id", id)
    .eq("status", "queued")
    .neq("campaign_type","marketing_email")
    .neq("category","promos")
    .select("id, title, body, link, audience, priority")
    .maybeSingle();
  if (claimErr) throw new Error(claimErr.message);
  if (!claim) return { sent: 0, skipped: 0, status: "failed" }; // no claim, never assert a delivery

  try {
    const audience = AudienceSchema.parse(claim.audience ?? {});
    const recipients = await resolveAudience(audience);
    const dedup = `broadcast:${claim.id}`;
    const { enqueueMany } = await import("@/lib/notify.server");
    const { sent, skipped } = await enqueueMany(recipients, {
      category: "admin_broadcast",
      type: "announcement",
      title: claim.title,
      body: claim.body,
      link: claim.link,
      dedupKey: dedup,
      priority: claim.priority ?? 5,
      campaignId: claim.id,
      metadata: { campaign_id: claim.id },
    });
    await supabaseAdmin
      .from("notification_campaigns")
      .update({
        status: "sent",
        sent_count: sent,
        skipped_count: skipped,
        recipient_count: recipients.length,
        finished_at: new Date().toISOString(),
      })
      .eq("id", id);
    return { sent, skipped, status: "sent" };
  } catch (e: any) {
    await supabaseAdmin
      .from("notification_campaigns")
      .update({
        status: "failed",
        error: String(e?.message ?? e),
        finished_at: new Date().toISOString(),
      })
      .eq("id", id);
    return { sent: 0, skipped: 0, status: "failed" };
  }
}

export const sendBroadcastNow = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as any;
    await assertAdmin(supabase, userId);
    // Ensure queued before dispatching.
    await supabaseAdmin
      .from("notification_campaigns")
      .update({ status: "queued", scheduled_for: new Date().toISOString() })
      .eq("id", data.id)
      .neq("campaign_type","marketing_email")
      .neq("category","promos")
      .in("status", ["draft", "queued"]);
    await recordAdminAudit({
      actorId: userId,
      action: "broadcast.dispatch_now",
      resourceType: "notification_campaign",
      resourceId: data.id,
    });
    return dispatchCampaign(data.id);
  });

// ──────────────────────────────────────────────────────────────────────────
// SPORTS (for audience builder)
// ──────────────────────────────────────────────────────────────────────────
export const listSportsForBroadcast = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context as any;
    await assertAdmin(supabase, userId);
    const { data, error } = await supabaseAdmin
      .from("sports")
      .select("id, name, slug")
      .order("name");
    if (error) throw new Error(error.message);
    return { sports: data ?? [] };
  });

