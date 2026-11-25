/** Legacy proposal workflow plus explicit preview/confirmed working-copy edit. */
import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { requireAdmin, guardError, errorResult, jsonResult, supabaseServiceRole } from "./_admin";
import { classifyToolError } from "../_telemetry";
import { HomepagePatchSchema, validateHomepagePatch } from "@/lib/store/homepage-theme";
import { fingerprintConfirmState, issueConfirmToken, verifyConfirmToken } from "./_confirm-token";
import { canonicalJson } from "@/lib/store/mutation-protocol.server";

const TOOL = "draft_edit_store_section";
function safeDatabaseError(operation: string, error: unknown) {
  const e = error as {code?: string; message?: string} | null;
  for (const code of ["theme_stale_preview","theme_idempotency_conflict","theme_not_found","theme_forbidden","theme_invalid_patch","theme_schedule_required"]) {
    if (e?.message?.includes(code)) return errorResult("Section edit refused. Refresh and preview the current working copy.",code);
  }
  const mapped = classifyToolError({ code: String(e?.code ?? ""), message: "Could not "+operation+"." });
  return errorResult(mapped.message+" — "+(mapped.hint ?? "Retry once; if it repeats, ask an admin."), mapped.code);
}
const fingerprint = (section_id:string, expected_updated_at:string, patch:unknown) =>
  fingerprintConfirmState(canonicalJson({section_id,expected_updated_at,patch}));
export default defineTool({
  name: TOOL,
  title: "Draft: edit store homepage section",
  description: "Admin only. operation=proposal (default) retains the legacy audit-only proposal. operation=preview validates the exact working-copy patch and returns a confirm_token and expected_updated_at. operation=confirm with identical patch, token and version atomically stages the change and returns its durable audit receipt; the active published Store Version is unchanged. dry_run never writes. To feature a published product use kind=hero_banner and payload.featured_product_id with the real active product UUID, preserving other payload fields; the released storefront resolves current product artwork, title, price and link.",
  inputSchema: {
    section_id: z.string().uuid(),
    patch: HomepagePatchSchema,
    reason: z.string().max(400).optional(),
    dry_run: z.boolean().default(false),
    trace_id: z.string().max(128).optional().nullable(),
    operation:z.enum(["proposal","preview","confirm"]).default("proposal"),
    expected_updated_at:z.string().datetime({offset:true}).optional(),
    confirm_token:z.string().max(512).optional(),
  },
  annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
  handler: async ({ section_id, patch, reason, dry_run, trace_id, operation, expected_updated_at, confirm_token }, ctx) => {
    const g = await requireAdmin(ctx);
    if (!g.ok) return guardError(g);
    const sb = supabaseServiceRole();
    if (operation === "confirm" && !dry_run) {
      if (!expected_updated_at || !confirm_token) return errorResult("Preview first, then confirm with the same patch, token and expected_updated_at.","confirmation_required");
      const fp=fingerprint(section_id,expected_updated_at,patch);
      const verified=verifyConfirmToken({token:confirm_token,actorId:g.userId,tool:TOOL,target:section_id,fingerprint:fp});
      if(!verified.ok)return errorResult("Confirmation refused; preview again.",verified.code);
      // Key derived from the signed one-use nonce, not caller-controlled. The RPC
      // checks replay identity and commits the receipt in the same transaction.
      const key="theme-section:"+fingerprintConfirmState(verified.nonce);
      const {data,error}=await sb.rpc("confirm_store_homepage_section_edit" as never,{
        p_actor:g.userId,p_section_id:section_id,p_expected_updated_at:expected_updated_at,p_patch:patch,p_receipt_key:key,
      } as never);
      if(error)return safeDatabaseError("confirm section edit",error);
      if(!data)return errorResult("Section edit returned no receipt.","receipt_missing");
      return jsonResult({mode:"confirmed",published:false,receipt:data},"draft");
    }
    const { data: section, error: readErr } = await sb
      .from("store_homepage_sections")
      .select("id, title, sort, kind, status, payload, publish_at, updated_at")
      .eq("id", section_id)
      .maybeSingle();
    if (readErr) return safeDatabaseError("read the store section", readErr);
    if (!section) return errorResult("Store section not found", "not_found");
    let staged;
    try {
      const { updated_at: _updatedAt, ...current } = section;
      staged=validateHomepagePatch(current,{...patch,status:patch.status??(current.status==="published"?"draft":current.status)});
    } catch {
      return errorResult("Section settings are invalid or unsupported. Check the typed fields and public artwork/link URLs.", "invalid_section_settings");
    }
    if (dry_run || operation === "preview") {
      const token=operation==="preview"&&!dry_run
        ? issueConfirmToken({actorId:g.userId,tool:TOOL,target:section_id,fingerprint:fingerprint(section_id,section.updated_at,patch)})
        : null;
      return jsonResult({
        mode:dry_run?"dry_run":"preview", dry_run, section_id, would_patch:patch, current:section, staged,
        expected_updated_at:section.updated_at, confirm_token:token, published:false, trace_id:trace_id??null,
      },"draft");
    }
    const { data, error } = await sb.from("store_audit_log").insert({
        actor:g.userId, action:"draft.store_section_edit", entity:"store_homepage_sections", entity_id:section_id,
        after:{kind:"draft.store_section_edit",section_id,patch,reason:reason??null,trace_id:trace_id??null},
      }).select("id, created_at").single();
    if(error)return safeDatabaseError("save the store section draft",error);
    return jsonResult({draft_id:data.id,created_at:data.created_at,section_id,patch},"draft");
  },
});
