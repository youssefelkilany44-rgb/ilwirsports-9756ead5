import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { errorResult, jsonResult, supabaseForUser } from "./_admin";
import { issueConfirmToken, redeemConfirmTokens, fingerprintConfirmState } from "./_confirm-token";
import {
  SPLIT_HALVES_RELEASE_ENABLED,
  splitHalvesConfigSchema,
  splitHalvesPriceSummary,
  type SplitHalvesConfig,
} from "@/lib/sessions/split-halves";
import {
  loadHostedSplitHalvesForActor,
  saveHostedSplitHalvesForActor,
} from "@/lib/sessions/split-halves-edit.functions";

const NAME = "host_set_split_halves";

export default defineTool({
  name: NAME,
  title: "Host: configure Pay as You Play halves and MYR prices",
  description:
    "Read, preview and then confirm changes to a football/futsal session's optional Split-Halves mode. Default OFF. Ask for 2, 3 or 4 halves, each offered package's MYR price (full match required), and optional descriptive minutes. The host may turn this ON/OFF or change prices only before anyone else joins/pays. Existing bookings never reprice. The admin availability switch may hide new configurations. First call without confirm_token for a read-only preview; require explicit host confirmation for a write. The feature stays disabled until release QA passes.",
  inputSchema: {
    session_id: z.string().uuid(),
    enabled: z.boolean().optional().describe("True to enable/edit, false to disable; omit to inspect current state."),
    halves_count: z.union([z.literal(2),z.literal(3),z.literal(4)]).optional(),
    minutes_per_half_note: z.number().int().min(1).max(120).nullable().optional()
      .describe("Extra text only. Never changes the session start/end."),
    tiers: z.array(z.object({
      halves: z.number().int().min(1).max(4),
      price_myr: z.number().min(0).max(1000),
    }).strict()).min(1).max(4).optional().describe("Explicit MYR prices e.g. 1H=7, 2H=13, FULL=18."),
    confirm_token: z.string().max(400).optional(),
  },
  annotations: {readOnlyHint:false,destructiveHint:false,openWorldHint:false},
  handler: async (input,ctx) => {
    if (!ctx.isAuthenticated()) return errorResult("Sign in first.","unauthenticated");
    if (!SPLIT_HALVES_RELEASE_ENABLED) {
      return errorResult("Pay as You Play is still in protected QA. Existing sessions and fees are unchanged.","SPLIT_HALVES_NOT_RELEASED");
    }
    const actor = ctx.getUserId() as string;
    const sb = supabaseForUser(ctx) as any;
    let state: Awaited<ReturnType<typeof loadHostedSplitHalvesForActor>>;
    try {
      state = await loadHostedSplitHalvesForActor(actor,input.session_id);
    } catch {
      return errorResult("Only the session host can manage this match's package prices.","HOST_ONLY");
    }
    if (input.enabled === undefined) {
      return jsonResult({
        status:"current",
        session_id:input.session_id,
        mode_enabled:!!state.config,
        packages:state.config ? splitHalvesPriceSummary(state.config) : null,
        minutes_per_half_note:state.config?.segment_minutes_note ?? null,
        can_change_packages:state.canChangePackages,
        has_participant_or_payment_history:state.hasHistory,
        hosting_available:state.hostingAvailable,
        started:state.started,
      },"split_halves_settings");
    }
    let proposed: SplitHalvesConfig | null=null;
    if (input.enabled) {
      const count=input.halves_count ?? state.config?.halves_count;
      const tiers=input.tiers?.map(t => ({
        halves:t.halves,price_cents:Math.round(t.price_myr*100),
      })) ?? state.config?.tiers;
      if (!count || !tiers) {
        return jsonResult({
          status:"needs_input",
          questions:[
            ...(!count ? [{field:"halves_count",ask:"How many playing halves: 2, 3 or 4?"}] : []),
            ...(!tiers ? [{field:"tiers",ask:"Give MYR prices for each offered package, including full match."}] : []),
          ],
        },"split_halves_questions");
      }
      if (input.tiers?.some(t =>
        Math.abs(t.price_myr * 100 - Math.round(t.price_myr * 100)) > 0.000001)) {
        return errorResult("Use exact MYR-cent prices.","SPLIT_HALVES_INVALID_CENTS");
      }
      const parsed=splitHalvesConfigSchema.safeParse({
        enabled:true,currency:"MYR",halves_count:count,
        segment_minutes_note:input.minutes_per_half_note !== undefined
          ? input.minutes_per_half_note
          : state.config?.segment_minutes_note ?? null,
        tiers,
      });
      if (!parsed.success) {
        return errorResult("Offer valid unique packages, including full match, with MYR prices.","SPLIT_HALVES_INVALID_CONFIG");
      }
      proposed=parsed.data;
      if (new Set(proposed.tiers.map(t => t.price_cents===0)).size > 1) {
        return errorResult("Do not mix free and paid packages.","SPLIT_HALVES_MIXED_PAYMENT_UNSUPPORTED");
      }
    }

    const comparable=(v: SplitHalvesConfig | null) => v && JSON.stringify({
      halves_count:v.halves_count,
      tiers:[...v.tiers].sort((a,b)=>a.halves-b.halves),
    });
    const packageChanged=comparable(proposed)!==comparable(state.config);
    if (state.started) return errorResult("This session has already started.","SPLIT_HALVES_SESSION_STARTED");
    if (packageChanged && !state.canChangePackages) {
      return errorResult(
        state.hasHistory
          ? "Players already joined or paid. Package prices/mode cannot change."
          : "Split-Halves is not available to edit on this session.",
        "SPLIT_HALVES_LOCKED",
      );
    }
    const fingerprint=fingerprintConfirmState({
      actor,action:NAME,session_id:input.session_id,
      before:state.config,proposed,
    });
    const preview={
      status:"ready_to_confirm",
      session_id:input.session_id,
      before:state.config ? splitHalvesPriceSummary(state.config) : "OFF",
      after:proposed ? splitHalvesPriceSummary(proposed) : "OFF",
      minutes_per_half_note:proposed?.segment_minutes_note ?? null,
      locked_after_first_external_join:true,
      no_automatic_rotation:true,
      existing_player_payment_snapshots_preserved:true,
    };
    if (!input.confirm_token) {
      return jsonResult({
        ...preview,
        confirm_token:issueConfirmToken({
          actorId:actor,tool:NAME,target:input.session_id,fingerprint,
        }),
        next_step:"Show the host this exact before/after summary. Ask for confirmation. Then repeat the same inputs with confirm_token.",
      },"split_halves_preview");
    }
    const redeemed=await redeemConfirmTokens(sb,{
      actorId:actor,tool:NAME,
      entries:[{token:input.confirm_token,target:input.session_id,fingerprint}],
    });
    if (!redeemed.ok) {
      return errorResult("The preview expired or changed. Refresh the options and confirm again.",redeemed.code);
    }
    try {
      const saved=await saveHostedSplitHalvesForActor(actor,sb,{
        session_id:input.session_id,config:proposed,
      });
      return jsonResult({
        ok:true,session_id:input.session_id,enabled:saved.enabled,
        packages:proposed ? splitHalvesPriceSummary(proposed) : null,
        minutes_per_half_note:proposed?.segment_minutes_note ?? null,
        next_step:"Open the session page to verify the card, lineup and booking prices. No player has been automatically moved.",
      },"split_halves_saved");
    } catch {
      return errorResult("Could not verify the host's reusable QR or save package prices. No change was confirmed.","SPLIT_HALVES_UPDATE_FAILED");
    }
  },
});
