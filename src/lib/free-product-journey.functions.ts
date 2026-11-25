import type { UnverifiedRpcResponse } from "@/lib/rpc-response";
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { ADMIN_AUTHORITY_ROLES } from "@/lib/admin-authority-roles";
import { freeProductJourneyPolicySchema } from "@/lib/free-product-journey-contract";
import { checkNoPii } from "@/lib/notification-matrix";

type AdminContext = {
  userId: string;
  supabase: {
    rpc(name: string, args: Record<string, unknown>): Promise<{ data: unknown; error: unknown }>;
  };
};
async function assertAdmin(context: AdminContext) {
  if (!context.userId) throw new Error("Forbidden");
  for (const role of ADMIN_AUTHORITY_ROLES) {
    const result = await context.supabase.rpc("has_role", {
      _user_id: context.userId,
      _role: role,
    });
    if (result.error) throw new Error("Role check failed.");
    if (result.data === true) return;
  }
  throw new Error("Forbidden");
}
async function rpc(name: string, args: Record<string, unknown>) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const result: UnverifiedRpcResponse = await supabaseAdmin.rpc(name as never, args as never);
  if (result.error || result.data === null)
    throw new Error(
      "The journey authority is unavailable. Verify the candidate migration and policy before continuing.",
    );
  return result.data;
}

/** Saves exact configuration disabled. Activation remains an explicit operator
 * review of this returned revision and the shared provider-start integration. */
export const saveFreeProductJourneyPolicy = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => freeProductJourneyPolicySchema.parse(input))
  .handler(async ({ context, data }) => {
    const auth = context as unknown as AdminContext;
    await assertAdmin(auth);
    for (const stage of data.stages) {
      if (
        !checkNoPii({
          title: stage.title,
          body: stage.body,
          url: "https://ilwirsports.app/library",
        }).ok
      )
        throw new Error("Remove personal information from the journey copy.");
    }
    const { source_product_id, expected_revision, ...policy } = data;
    const raw = await rpc("omni_configure_free_journey", {
      p_actor: auth.userId,
      p_source: source_product_id,
      p_expected_revision: expected_revision,
      p_policy: policy,
    });
    const receipt = z
      .object({
        state: z.literal("saved_disabled"),
        policy: z
          .object({
            source_product_id: z.string().uuid(),
            enabled: z.literal(false),
            revision: z.string().uuid(),
            channel: z.enum(["email", "push"]),
            locale: z.literal("en"),
            stages: freeProductJourneyPolicySchema.shape.stages,
            configured_by: z.string().uuid(),
            configured_at: z.string().datetime({ offset: true }),
            activated_at: z.null(),
          })
          .strict(),
        physical_fulfilment: z.literal("unsupported_without_authoritative_receipt"),
      })
      .strict()
      .parse(raw);
    if (
      receipt.policy.source_product_id !== source_product_id ||
      receipt.policy.configured_by !== auth.userId ||
      receipt.policy.channel !== policy.channel ||
      JSON.stringify(receipt.policy.stages) !== JSON.stringify(policy.stages)
    )
      throw new Error("The saved journey policy receipt does not match this draft.");
    return receipt;
  });

export const getFreeProductJourney = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z.object({ user_id: z.string().uuid() }).strict().parse(input),
  )
  .handler(async ({ context, data }) => {
    const auth = context as unknown as AdminContext;
    await assertAdmin(auth);
    const raw = await rpc("omni_read_free_journey", { p_actor: auth.userId, p_user: data.user_id });
    const absent = z
      .object({
        state: z.literal("not_enrolled"),
        physical_fulfilment: z.literal("unsupported_without_authoritative_receipt"),
      })
      .strict()
      .safeParse(raw);
    if (absent.success) return absent.data;
    const receipt = z
      .object({
        state: z.enum(["active", "stopped", "review", "cancelled", "completed"]),
        reason: z.string().nullable(),
        journey_id: z.string().uuid(),
        user_id: z.string().uuid(),
        grant_id: z.string().uuid(),
        source_claim_id: z.string().uuid(),
        entitlement_id: z.string().uuid(),
        access_at: z.string().datetime({ offset: true }),
        ends_at: z.string().datetime({ offset: true }),
        policy_revision: z.string().uuid(),
        channel: z.enum(["email", "push"]),
        stop_receipt: z
          .object({
            journey_id: z.string().uuid(),
            reason: z.string(),
            recorded_at: z.string().datetime({ offset: true }),
          })
          .nullable(),
        contacts: z
          .array(
            z
              .object({
                id: z.string().uuid(),
                stage: z.number().int().min(1).max(3),
                day: z.number().int().min(0).max(20),
                channel: z.enum(["email", "push"]),
                state: z.enum([
                  "waiting",
                  "claimed",
                  "awaiting_push",
                  "provider_started",
                  "accepted",
                  "suppressed",
                  "skipped",
                  "failed",
                  "ambiguous",
                  "missed",
                ]),
                reason: z.string().nullable(),
                due_at: z.string().datetime({ offset: true }),
                next_attempt_at: z.string().datetime({ offset: true }),
                provider_started_at: z.string().datetime({ offset: true }).nullable(),
                provider_accepted_at: z.string().datetime({ offset: true }).nullable(),
                push_campaign_id: z.string().uuid().nullable(),
                inbox_or_device_delivered: z.null(),
              })
              .strict(),
          )
          .max(3),
      })
      .strict()
      .parse(raw);
    if (
      receipt.user_id !== data.user_id ||
      Date.parse(receipt.ends_at) - Date.parse(receipt.access_at) > 21 * 86400_000 ||
      new Set(receipt.contacts.map((c) => c.stage)).size !== receipt.contacts.length
    )
      throw new Error("The journey receipt could not be verified.");
    return receipt;
  });

export const cancelFreeProductJourney = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z.object({ journey_id: z.string().uuid() }).strict().parse(input),
  )
  .handler(async ({ context, data }) => {
    const auth = context as unknown as AdminContext;
    await assertAdmin(auth);
    const raw = await rpc("omni_cancel_free_journey", {
      p_actor: auth.userId,
      p_journey: data.journey_id,
    });
    return z
      .union([
        z.object({ state: z.literal("not_found") }).strict(),
        z
          .object({
            state: z.enum(["cancelled", "stopped", "review", "completed"]),
            in_flight_outcome_pending: z.boolean(),
          })
          .strict(),
      ])
      .parse(raw);
  });
