import { z } from "zod";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import {
  processMarketingCampaignRecipient,
  type CampaignWorkerDeps,
} from "@/lib/email/marketing-campaign-worker.server";
import { marketingTransport } from "@/lib/email/marketing-transport.server";
import { runPushCampaignApproval } from "@/lib/push-campaign-approval.server";
import {
  freeProductJourneyDueSchema,
  freeProductJourneySettleSchema,
  FREE_PRODUCT_JOURNEY_TICK_LIMIT,
} from "@/lib/free-product-journey-contract";

const content = z
  .object({
    title: z.string().min(1).max(80),
    body: z.string().min(1).max(240),
    link: z.literal("https://ilwirsports.app/library"),
    locale: z.literal("en"),
  })
  .strict();
const pushLease = z
  .object({
    state: z.literal("push_ready"),
    contact_id: z.string().uuid(),
    campaign_id: z.string().uuid(),
    user_id: z.string().uuid(),
    actor_id: z.string().uuid(),
    lease_token: z.string().uuid(),
    payload: content,
  })
  .strict();
const pushPreview = z
  .object({
    state: z.literal("preview"),
    confirm_token: z.string().min(1).max(512),
    preview: z
      .object({
        campaign_id: z.string().uuid(),
        candidate_recipients: z.literal(1),
        eligible_recipients: z.literal(1),
        excluded_recipients: z.literal(0),
        activation: z.literal("enabled"),
        payload: z
          .object({
            title: z.string(),
            body: z.string(),
            url: z.string(),
            icon_url: z.null(),
            image_url: z.null(),
            audience: z
              .object({ type: z.literal("tokens"), user_ids: z.array(z.string().uuid()).length(1) })
              .strict(),
            category: z.literal("store"),
            deep_link_target: z.null(),
            is_test: z.literal(false),
            created_by: z.string().uuid(),
            scheduled_at: z.null(),
          })
          .strict(),
      })
      .passthrough(),
  })
  .strict();
const pushConfirmed = z
  .object({
    state: z.literal("confirmed"),
    campaign_id: z.string().uuid(),
    approved_recipients: z.literal(1),
    campaign_status: z.enum(["queued", "scheduled", "sending", "sent", "completed", "done"]),
    scheduled_at: z.null(),
  })
  .passthrough();
const pushFinished = z
  .object({
    state: z.literal("queued_for_dispatch"),
    contact_id: z.string().uuid(),
    campaign_id: z.string().uuid(),
    provider_accepted: z.null(),
    device_delivered: z.null(),
  })
  .strict();
const observation = z
  .object({
    state: z.enum([
      "idle",
      "busy",
      "disabled",
      "quiet_hours",
      "unapproved",
      "changed",
      "done",
      "skipped",
      "cancelled",
      "approver_revoked",
      "awaiting_push",
      "accepted",
      "failed",
      "ambiguous",
    ]),
  })
  .passthrough();

export type FreeJourneyWorkerDeps = {
  claim(id: string): Promise<unknown>;
  email: Omit<CampaignWorkerDeps, "claim">;
  approvePush(
    actor: string,
    input: { id: string; scheduled_at: null; confirm_token?: string },
  ): Promise<unknown>;
  validatePush(contact: string, campaign: string, token: string): Promise<boolean>;
  finishPush(contact: string, campaign: string, token: string): Promise<unknown>;
};

/** One durable stage per call. Email uses the existing transport/receipt worker;
 * push only records canonical approval for root's existing FCM dispatcher. */
export async function processFreeProductJourneyContact(id: string, deps: FreeJourneyWorkerDeps) {
  z.string().uuid().parse(id);
  const raw = await deps.claim(id);
  const state = z.object({ state: z.string() }).safeParse(raw);
  if (!state.success) throw new Error("free_journey_claim_unavailable");
  if (state.data.state === "ready") {
    return processMarketingCampaignRecipient(id, { ...deps.email, claim: async () => raw });
  }
  if (state.data.state !== "push_ready") {
    const result = observation.safeParse(raw);
    if (!result.success) throw new Error("free_journey_claim_unavailable");
    // Preserve no more than observed state. Neither queue nor provider receipt
    // proves device delivery; detailed evidence stays in the account read RPC.
    return { state: result.data.state };
  }
  const parsed = pushLease.safeParse(raw);
  if (!parsed.success || parsed.data.contact_id !== id)
    throw new Error("free_journey_claim_mismatch");
  const lease = parsed.data;
  const preview = pushPreview.safeParse(
    await deps.approvePush(lease.actor_id, { id: lease.campaign_id, scheduled_at: null }),
  );
  if (!preview.success) throw new Error("free_journey_push_preview_unavailable");
  const p = preview.data.preview;
  if (
    p.campaign_id !== lease.campaign_id ||
    p.payload.created_by !== lease.actor_id ||
    p.payload.audience.user_ids[0] !== lease.user_id ||
    p.payload.title !== lease.payload.title ||
    p.payload.body !== lease.payload.body ||
    p.payload.url !== lease.payload.link
  ) {
    throw new Error("free_journey_push_preview_changed");
  }
  // Standing authorization is the exact enabled owner policy and immutable
  // stage; the same source/consent/reward fence is repeated by root at send.
  if (!(await deps.validatePush(id, lease.campaign_id, lease.lease_token))) {
    return { state: "approval_blocked" };
  }
  const confirmed = pushConfirmed.safeParse(
    await deps.approvePush(lease.actor_id, {
      id: lease.campaign_id,
      scheduled_at: null,
      confirm_token: preview.data.confirm_token,
    }),
  );
  if (!confirmed.success || confirmed.data.campaign_id !== lease.campaign_id)
    throw new Error("free_journey_push_confirmation_unavailable");
  const finished = pushFinished.safeParse(
    await deps.finishPush(id, lease.campaign_id, lease.lease_token),
  );
  if (
    !finished.success ||
    finished.data.contact_id !== id ||
    finished.data.campaign_id !== lease.campaign_id
  )
    throw new Error("free_journey_push_receipt_unavailable");
  return finished.data;
}

export type JourneyTickDeps = {
  enabled: boolean;
  emailReady: boolean;
  pushReady: boolean;
  due(limit: number, emailReady: boolean, pushReady: boolean): Promise<unknown>;
  process(id: string): Promise<{ state: string }>;
};
export async function runFreeProductJourneyTick(limit: number, deps: JourneyTickDeps) {
  if (!Number.isInteger(limit) || limit < 1 || limit > FREE_PRODUCT_JOURNEY_TICK_LIMIT)
    throw new Error("free_journey_tick_limit_invalid");
  if (!deps.enabled) return { state: "disabled", enrolled: 0, processed: 0, results: [] };
  if (!deps.emailReady && !deps.pushReady)
    return { state: "provider_unavailable", enrolled: 0, processed: 0, results: [] };
  const parsed = freeProductJourneyDueSchema.safeParse(
    await deps.due(limit, deps.emailReady, deps.pushReady),
  );
  if (!parsed.success || parsed.data.contacts.length > limit)
    throw new Error("free_journey_due_receipt_unavailable");
  const due = parsed.data;
  if (due.state === "disabled")
    return { state: "disabled", enrolled: 0, processed: 0, results: [] };
  const results: Array<{ id: string; state: string }> = [];
  // Deliberately serial and hard-bounded. Never perform a new claim/send after
  // an unavailable receipt for that stage; recovery reads the same durable row.
  for (const id of due.contacts) {
    try {
      results.push({ id, state: (await deps.process(id)).state });
    } catch {
      results.push({ id, state: "receipt_unavailable" });
    }
  }
  return { state: "processed", enrolled: due.enrolled, processed: results.length, results };
}

async function rpc(name: string, args: Record<string, unknown>) {
  let result: { data: unknown; error: unknown };
  try {
    result = await supabaseAdmin.rpc(name as never, args as never);
  } catch {
    throw new Error("free_journey_service_unavailable");
  }
  if (result.error || result.data === null) throw new Error("free_journey_service_unavailable");
  return result.data;
}
/** Integration contract: invoke from existing broadcast-dispatch cron only.
 * This function adds no schedule, cron, direct FCM send or runtime activation. */
export async function drainFreeProductJourneys(limit = FREE_PRODUCT_JOURNEY_TICK_LIMIT) {
  const secret = process.env.SIGNED_ACTION_SECRET;
  const secretReady = typeof secret === "string" && secret.length >= 32;
  const emailReady =
    secretReady &&
    process.env.ILWIR_OMNI_EMAIL_CAMPAIGNS_ENABLED === "1" &&
    Boolean(process.env.LOVABLE_API_KEY);
  const pushReady = secretReady && process.env.ILWIR_PUSH_RECEIPTS_V2_ENABLED === "1";
  const worker: FreeJourneyWorkerDeps = {
    claim: (id) => rpc("omni_claim_free_journey_contact", { p_id: id }),
    email: {
      secret,
      transport: marketingTransport,
      async verifiedEmail(userId) {
        const result = await supabaseAdmin.auth.admin.getUserById(userId);
        if (result.error) throw new Error("free_journey_address_unavailable");
        return result.data.user?.email_confirmed_at ? (result.data.user.email ?? null) : null;
      },
      async begin(id, token, userId, email) {
        const enabled =
          process.env.ILWIR_FREE_PRODUCT_JOURNEYS_ENABLED === "1" &&
          process.env.ILWIR_OMNI_EMAIL_CAMPAIGNS_ENABLED === "1";
        return (
          (await rpc("omni_begin_free_journey_email", {
            p_id: id,
            p_token: token,
            p_user: userId,
            p_email: email,
            p_runtime_enabled: enabled,
          })) === true
        );
      },
      async settle(id, token, userId, outcome, providerId) {
        const raw = await rpc("omni_settle_free_journey_email", {
          p_id: id,
          p_token: token,
          p_user: userId,
          p_outcome: outcome,
          p_provider_id: providerId,
        });
        const receipt = freeProductJourneySettleSchema.safeParse(raw);
        if (!receipt.success || receipt.data.provider_accepted !== (outcome === "accepted"))
          throw new Error("free_journey_receipt_unavailable");
      },
    },
    approvePush: (actor, input) => runPushCampaignApproval(actor, input),
    async validatePush(id, campaign, token) {
      if (
        process.env.ILWIR_FREE_PRODUCT_JOURNEYS_ENABLED !== "1" ||
        process.env.ILWIR_PUSH_RECEIPTS_V2_ENABLED !== "1"
      )
        return false;
      return (
        (await rpc("omni_validate_free_journey_push_draft", {
          p_id: id,
          p_campaign_id: campaign,
          p_token: token,
        })) === true
      );
    },
    finishPush: (id, campaign, token) =>
      rpc("omni_finish_free_journey_push_approval", {
        p_id: id,
        p_campaign_id: campaign,
        p_token: token,
      }),
  };
  return runFreeProductJourneyTick(limit, {
    enabled: process.env.ILWIR_FREE_PRODUCT_JOURNEYS_ENABLED === "1",
    emailReady,
    pushReady,
    due: (count, email, push) =>
      rpc("omni_free_journey_due_contacts", {
        p_limit: count,
        p_email_ready: email,
        p_push_ready: push,
      }),
    process: (id) => processFreeProductJourneyContact(id, worker),
  });
}
