/**
 * A102 host-only Split-Halves editor. Additive/opt-in only.
 * Package price edits or enabling/disabling an existing session are refused
 * after player history/payments; optional per-segment minutes remain descriptive.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import {
  SPLIT_HALVES_RELEASE_ENABLED,
  splitHalvesPriceForChoice,
  splitHalvesHasMixedPaymentClasses,
  splitHalvesConfigSchema,
  type SplitHalvesConfig,
} from "@/lib/sessions/split-halves";

const sessionIdSchema = z.object({ session_id: z.string().uuid() });
const saveSchema = sessionIdSchema.extend({
  config: splitHalvesConfigSchema.nullable(),
});

export async function loadHostedSplitHalvesForActor(userId: string, sessionId: string) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data: session, error } = await supabaseAdmin.from("sessions")
    .select("id,host_id,start_at,status,sport_id,fee_cents,currency,payment_qr_url,recurrence_rule")
    .eq("id",sessionId).maybeSingle();
  if (error || !session || session.host_id !== userId) {
    throw new Error("HOST_ONLY: only the session host may edit Split-Halves.");
  }
  const [{data: existing, error: configError},
    {data: players, error: playerError},
    {data: payments, error: paymentError},
    {data: flags, error: flagError}] = await Promise.all([
      supabaseAdmin.from("session_split_halves" as never)
        .select("halves_count,segment_minutes_note,tiers_cents")
        .eq("session_id",sessionId).maybeSingle(),
      supabaseAdmin.from("session_participants")
        .select("user_id").eq("session_id",sessionId)
        .neq("user_id",userId).limit(1),
      supabaseAdmin.from("participant_payments")
        .select("id").eq("session_id",sessionId).limit(1),
      supabaseAdmin.from("feature_flags").select("enabled")
        .eq("key","split_halves_hosting").maybeSingle(),
  ]);
  if (configError || playerError || paymentError || flagError) {
    throw new Error("SPLIT_HALVES_READ_FAILED: verify the session settings before editing.");
  }
  const mode = existing as {
    halves_count:number;segment_minutes_note:number|null;
    tiers_cents:Record<string,number>;
  } | null;
  let config: SplitHalvesConfig | null = null;
  if (mode) {
    const result = splitHalvesConfigSchema.safeParse({
      enabled:true,currency:"MYR",halves_count:mode.halves_count,
      segment_minutes_note:mode.segment_minutes_note,
      tiers:Object.entries(mode.tiers_cents).map(([halves,price_cents]) => ({
        halves:Number(halves),price_cents,
      })),
    });
    if (!result.success) throw new Error("SPLIT_HALVES_BAD_PERSISTED_CONFIG");
    config = result.data;
  }
  const started = new Date(session.start_at).getTime() <= Date.now() ||
    ["cancelled","ended","completed"].includes(session.status ?? "");
  const hasHistory = (players?.length ?? 0) > 0 || (payments?.length ?? 0) > 0;
  const hostingAvailable = flags?.enabled === true;
  const canChangePackages = !started && !hasHistory &&
    !session.recurrence_rule && hostingAvailable;
  return { session,config,started,hasHistory,hostingAvailable,canChangePackages };
}

export const getHostedSplitHalvesSettings = createServerFn({method:"GET"})
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => sessionIdSchema.parse(input))
  .handler(async ({data,context}) => {
    const {userId} = context as {userId:string};
    const state = await loadHostedSplitHalvesForActor(userId,data.session_id);
    return {
      config:state.config, started:state.started,
      hasHistory:state.hasHistory, hostingAvailable:state.hostingAvailable,
      canChangePackages:state.canChangePackages,
      recurrenceBlocked:!!state.session.recurrence_rule,
    };
  });

export async function saveHostedSplitHalvesForActor(
  userId: string,
  supabase: any,
  data: { session_id: string; config: SplitHalvesConfig | null },
) {
    if (!SPLIT_HALVES_RELEASE_ENABLED) {
      throw new Error("SPLIT_HALVES_NOT_RELEASED");
    }
    if (data.config && splitHalvesHasMixedPaymentClasses(data.config)) {
      throw new Error("SPLIT_HALVES_MIXED_PAYMENT_UNSUPPORTED: each package must be paid, or all free.");
    }
    const state = await loadHostedSplitHalvesForActor(userId,data.session_id);
    if (state.started) throw new Error("SPLIT_HALVES_SESSION_STARTED");
    if (data.config && !state.canChangePackages && !state.config) {
      throw new Error("SPLIT_HALVES_HOSTING_DISABLED_OR_LOCKED");
    }
    if (state.hasHistory &&
      ((data.config === null) ||
       !state.config ||
       data.config.halves_count !== state.config.halves_count ||
       JSON.stringify([...data.config.tiers].sort((a,b) => a.halves-b.halves)) !==
         JSON.stringify([...state.config.tiers].sort((a,b) => a.halves-b.halves)))) {
      throw new Error("SPLIT_HALVES_LOCKED_AFTER_JOIN_OR_PAYMENT");
    }
    if (data.config && !state.hasHistory && !state.hostingAvailable) {
      throw new Error("SPLIT_HALVES_HOSTING_DISABLED");
    }
    // The single-use certificate below already decodes the host's private QR
    // when paid. Avoid fetching/decoding the same image twice per edit.
    const config = data.config;
    // No browser or direct SQL caller may opt into split pricing by forging
    // payment_qr_verified. A trusted server decodes and hashes the actual
    // host-owned QR, then binds the proof to user/session/fee/URL for 2 minutes.
    const { issueSplitHalvesAttestation } = await import(
      "@/lib/sessions/split-halves-attestation.server"
    );
    const fullAmountCents = config
      ? splitHalvesPriceForChoice(config, config.halves_count)
      : state.session.fee_cents;
    const editArgs = {
      p_session_id: data.session_id,
      p_halves_count: config?.halves_count ?? null,
      p_segment_minutes_note: config?.segment_minutes_note ?? null,
      p_tiers_cents: config
        ? Object.fromEntries(config.tiers.map(t => [String(t.halves), t.price_cents]))
        : null,
    };
    const attestationId = await issueSplitHalvesAttestation({
      actorUserId: userId,
      action: "edit",
      sessionId: data.session_id,
      paymentQrUrl: state.session.payment_qr_url ?? null,
      fullAmountCents,
      requestArgs: editArgs,
    });
    const {data:result,error} = await supabase.rpc(
      "update_session_split_halves_attested" as never,
      { ...editArgs, p_attestation_id: attestationId } as never,
    );
    if (error) throw new Error(error.message);
    return {enabled:result === true};
}

export const updateHostedSplitHalvesSettings = createServerFn({method:"POST"})
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => saveSchema.parse(input))
  .handler(async ({data,context}) => {
    const {userId,supabase} = context as {userId:string;supabase:any};
    return saveHostedSplitHalvesForActor(userId,supabase,data);
  });
