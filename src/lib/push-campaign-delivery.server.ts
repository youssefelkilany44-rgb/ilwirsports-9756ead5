import { z } from "zod";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { AudienceSchema } from "./campaigns.functions";
import {
  evaluatePushCampaignRecipient,
  isPromotionalPushCategory,
  type PushCampaignPreferences,
} from "./campaign-delivery-policy";
import {
  reservePromoDeliverySlots,
  type PromoReservationInput,
  type PromoReservationResult,
} from "./promo-reservations.server";
import { signPushTrackCapability } from "./push-track-token.server";
import { sendFcmMessage, type FcmSendInput, type FcmSendResult } from "./fcm.server";

type Db = {
  rpc: (
    name: never,
    args: never,
  ) => PromiseLike<{ data: unknown; error: { message?: string } | null }>;
};
type Dependencies = {
  db: Db;
  send: (input: FcmSendInput) => Promise<FcmSendResult>;
  reserve: (input: PromoReservationInput) => Promise<PromoReservationResult[]>;
  now: () => number;
};
const defaults: Dependencies = {
  db: supabaseAdmin,
  send: sendFcmMessage,
  reserve: reservePromoDeliverySlots,
  now: Date.now,
};
const Id = z.string().uuid();
const Campaign = z.object({
  id: Id,
  title: z.string(),
  body: z.string(),
  url: z.string().nullable(),
  image_url: z.string().nullable(),
  icon_url: z.string().nullable(),
  category: z.string().nullable(),
  deep_link_target: z.unknown(),
  audience: AudienceSchema,
});
const Snapshot = z.object({
  state: z.literal("ready"),
  campaign: Campaign,
  devices: z.number().int().min(0).max(20000),
  recipients: z.number().int().min(0).max(20000),
  prepared: z.boolean(),
  preparation_token: Id.nullable(),
});
const Member = z.object({
  id: Id,
  registration_id: Id,
  registration_version: Id,
  user_id: Id,
  platform: z.string(),
  preferences: z.record(z.string(), z.unknown()).nullable(),
  registration_current: z.boolean(),
});
const Claim = z.object({
  id: Id,
  campaign_id: Id,
  notification_id: Id,
  user_id: Id,
  registration_id: Id,
  registration_version: Id,
  platform: z.string(),
  claim_token: Id,
  preferences: z.record(z.string(), z.unknown()).nullable(),
  token: z.string().nullable(),
});
const Summary = z.object({
  id: Id,
  state: z.string(),
  provider_accepted: z.number().int().min(0),
  failed: z.number().int().min(0),
  uncertain: z.number().int().min(0),
  received: z.number().int().min(0),
  displayed: z.number().int().min(0),
  opened: z.number().int().min(0),
  clicked: z.number().int().min(0),
  skipped: z.number().int().min(0),
  pending: z.number().int().min(0),
  audience_complete: z.literal(true),
  metrics_version: z.literal(2),
});
export type PushCampaignSummary = z.infer<typeof Summary>;
const SAFE_SQL_ERRORS = [
  "push_audience_exceeds_20000_devices",
  "push_audience_invalid",
  "push_legacy_or_not_due",
  "push_preparation_lease_lost",
  "push_campaign_not_ready",
  "push_outcome_already_final",
];
async function rpc(db: Db, name: string, args: Record<string, unknown>): Promise<unknown> {
  const result = await db.rpc(name as never, args as never);
  if (result.error)
    throw new Error(
      SAFE_SQL_ERRORS.find((code) => result.error?.message?.includes(code)) ??
        `${name}_unavailable`,
    );
  return result.data;
}

/** Frozen membership pages: a count mismatch, duplicate or skipped page aborts
 * before the first provider request. The database snapshot is immutable. */
export async function readPushAudienceSnapshot(
  db: Db,
  campaignId: string,
  expected: number,
): Promise<Array<z.infer<typeof Member>>> {
  const members: Array<z.infer<typeof Member>> = [];
  const seen = new Set<string>();
  let after: string | null = null;
  for (let page = 0; page < 41; page++) {
    const result = z
      .object({
        items: z.array(Member).max(500),
        total: z.number().int().min(0),
        complete: z.literal(true),
      })
      .parse(
        await rpc(db, "read_push_campaign_snapshot_page", {
          p_campaign_id: campaignId,
          p_after: after,
        }),
      );
    if (
      result.total !== expected ||
      result.items.length !== Math.min(500, expected - members.length)
    )
      throw new Error("push_audience_page_incomplete");
    for (const row of result.items) {
      if (seen.has(row.registration_id) || (after !== null && row.registration_id <= after))
        throw new Error("push_audience_page_invalid");
      seen.add(row.registration_id);
      after = row.registration_id;
      members.push(row);
    }
    if (members.length === expected) return members;
  }
  throw new Error("push_audience_page_limit");
}

function categoryOf(campaign: z.infer<typeof Campaign>): {
  category: string | null;
  promotional: boolean;
  store: boolean;
  eventKey: string;
} {
  const target =
    campaign.deep_link_target && typeof campaign.deep_link_target === "object"
      ? (campaign.deep_link_target as { type?: unknown; id?: unknown })
      : null;
  const store = target?.type === "store";
  const promotional = store || isPromotionalPushCategory(campaign.category);
  return {
    category: store && !isPromotionalPushCategory(campaign.category) ? "store" : campaign.category,
    promotional,
    store,
    eventKey:
      store && typeof target?.id === "string" && target.id.trim()
        ? `store_launch:${target.id}`
        : `campaign:${campaign.id}`,
  };
}

/** One existing cron tick performs at most twenty device submissions for this
 * campaign. Durable claims recover only calls that never reached provider-start. */
export async function dispatchPushCampaign(
  campaignId: string,
  overrides: Partial<Dependencies> = {},
): Promise<PushCampaignSummary | { id: string; state: string; reason?: string }> {
  const deps = { ...defaults, ...overrides };
  const initial = await rpc(deps.db, "prepare_push_campaign_snapshot", {
    p_campaign_id: campaignId,
  });
  const state = z.object({ state: z.string(), reason: z.string().optional() }).parse(initial);
  if (state.state !== "ready") return { id: campaignId, ...state };
  const snapshot = Snapshot.parse(initial);
  if (snapshot.campaign.id !== campaignId) throw new Error("push_campaign_binding_invalid");
  const { category, promotional, store, eventKey } = categoryOf(snapshot.campaign);
  if (!snapshot.prepared) {
    if (!snapshot.preparation_token) throw new Error("push_preparation_lease_missing");
    const members = await readPushAudienceSnapshot(deps.db, campaignId, snapshot.devices);
    if (new Set(members.map((m) => m.user_id)).size !== snapshot.recipients)
      throw new Error("push_audience_recipient_count_invalid");
    let eligible = members.filter(
      (m) =>
        m.registration_current &&
        evaluatePushCampaignRecipient(
          m.preferences as PushCampaignPreferences | undefined,
          category,
          new Date(deps.now()),
        ).allowed,
    );
    if (promotional) {
      const users = [...new Set(eligible.map((m) => m.user_id))].sort();
      const reserved = new Set<string>();
      for (let i = 0; i < users.length; i += 200) {
        const batch = users.slice(i, i + 200);
        const receipts = await deps.reserve({
          p_user_ids: batch,
          p_event_key: eventKey,
          p_source: "campaign_dispatch",
          p_campaign_id: campaignId,
          p_require_store_drops: store || category === "store" || category === "drops",
        });
        const seen = new Set<string>();
        for (const receipt of receipts) {
          if (
            !batch.includes(receipt.user_id) ||
            seen.has(receipt.user_id) ||
            typeof receipt.allowed !== "boolean" ||
            (receipt.allowed && receipt.reason !== "reserved")
          )
            throw new Error("push_reservation_receipt_invalid");
          seen.add(receipt.user_id);
          if (receipt.allowed) reserved.add(receipt.user_id);
        }
        if (seen.size !== batch.length) throw new Error("push_reservation_receipt_incomplete");
      }
      eligible = eligible.filter((m) => reserved.has(m.user_id));
    }
    const prepared = z.object({ prepared: z.literal(true), replayed: z.boolean() }).parse(
      await rpc(deps.db, "prepare_push_campaign_recipients", {
        p_campaign_id: campaignId,
        p_preparation_token: snapshot.preparation_token,
        p_registration_ids: eligible.map((m) => m.registration_id),
        p_category: category,
        p_dedupe_key: promotional ? eventKey : null,
      }),
    );
    if (!prepared.prepared) throw new Error("push_preparation_unverified");
  }
  const claims = z
    .array(Claim)
    .max(20)
    .parse(
      await rpc(deps.db, "claim_push_delivery_batch", { p_campaign_id: campaignId, p_limit: 20 }),
    );
  if (
    new Set(claims.map((c) => c.id)).size !== claims.length ||
    claims.some((c) => c.campaign_id !== campaignId)
  )
    throw new Error("push_claim_binding_invalid");
  // Claims are independent; cancellation/policy/registration is checked again
  // immediately before each provider request. No network retry occurs here.
  const outcomes = await Promise.allSettled(
    claims.map(async (claim) => {
      const allowed =
        claim.token !== null &&
        evaluatePushCampaignRecipient(
          claim.preferences as PushCampaignPreferences | undefined,
          category,
          new Date(deps.now()),
        ).allowed;
      if (!allowed) {
        await rpc(deps.db, "settle_push_delivery", {
          p_id: claim.id,
          p_claim_token: claim.claim_token,
          p_outcome: "skipped",
          p_error_code: "recipient_policy_or_registration",
        });
        return;
      }
      const capability = signPushTrackCapability({
        v: 2,
        deliveryId: claim.id,
        notificationId: claim.notification_id,
        campaignId,
        recipientId: claim.user_id,
        registrationId: claim.registration_id,
        registrationVersion: claim.registration_version,
        exp: Math.floor(deps.now() / 1000) + 7 * 86400,
      });
      if (!capability) throw new Error("push_tracking_secret_unavailable");
      const started = await rpc(deps.db, "start_push_delivery", {
        p_id: claim.id,
        p_claim_token: claim.claim_token,
      });
      if (started === false) return;
      if (started !== true) throw new Error("push_start_receipt_invalid");
      let result: FcmSendResult;
      try {
        result = await deps.send({
          token: claim.token!,
          title: snapshot.campaign.title,
          body: snapshot.campaign.body,
          url: snapshot.campaign.url,
          imageUrl: snapshot.campaign.image_url,
          iconUrl: snapshot.campaign.icon_url,
          campaignId,
          notificationId: claim.notification_id,
          category,
          platform: claim.platform,
          trackingCapability: capability,
        });
      } catch {
        result = { ok: false, status: 0, outcome: "unknown", error: "provider_outcome_unknown" };
      }
      const accepted =
        result.ok === true && result.outcome === "accepted" && typeof result.messageId === "string";
      const outcome = accepted
        ? "accepted"
        : result.outcome === "not_attempted"
          ? "not_attempted"
          : result.outcome === "rejected"
            ? "rejected"
            : "unknown";
      const invalid =
        result.invalidToken === true &&
        outcome === "rejected" &&
        result.status === 404 &&
        result.error === "fcm_unregistered";
      const settled = z
        .object({
          settled: z.literal(true),
          replayed: z.boolean(),
          registration_removed: z.boolean(),
        })
        .parse(
          await rpc(deps.db, "settle_push_delivery", {
            p_id: claim.id,
            p_claim_token: claim.claim_token,
            p_outcome: outcome,
            p_message_id: accepted ? result.messageId : null,
            p_error_code: accepted
              ? null
              : /^[a-z0-9_]{1,100}$/.test(result.error ?? "")
                ? result.error
                : "provider_outcome_unknown",
            p_invalid_token: invalid,
            p_token: invalid ? claim.token : null,
          }),
        );
      if (!settled.settled) throw new Error("push_settlement_unverified");
    }),
  );
  const failed = outcomes.find((outcome) => outcome.status === "rejected");
  if (failed?.status === "rejected") throw failed.reason;
  const summary = Summary.parse(
    await rpc(deps.db, "finish_push_campaign", { p_campaign_id: campaignId }),
  );
  if (summary.id !== campaignId) throw new Error("push_summary_binding_invalid");
  return summary;
}
