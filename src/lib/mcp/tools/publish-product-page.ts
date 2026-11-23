/**
 * Spec037 merchant PDP release: reuse the shared product authority's atomic
 * preview/confirm/audit RPC. A Boolean confirm by itself can NEVER publish.
 * Supports the existing SEO FAQ/pillar draft, typed product AI page layouts,
 * and guarded restoration of a previously audited layout.
 */
import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { requireAdmin, guardError, errorResult, jsonResult, supabaseForUser, supabaseServiceRole } from "./_admin";
import { CANONICAL_PILLAR_KEYS } from "@/lib/store-product-truth";
import { PdpSectionsSchema, mergePdpSectionsMetadata, readPdpSections, validatePdpSectionMedia } from "@/lib/store/pdp-sections";
import { canonicalJson, mutationKey } from "@/lib/store/mutation-protocol.server";
import { previewMutation, confirmMutation, StaffAccessError } from "@/lib/store/product-authority.server";
import { issueConfirmToken, fingerprintConfirmState, redeemConfirmTokens, verifyConfirmToken } from "./_confirm-token";
import { classifyToolError } from "../_telemetry";

const TOOL = "publish_product_page";
const MAX_REASON = 300;
function dbError(label: string, err: unknown) {
  const code = String((err as any)?.code ?? "");
  const mapped = classifyToolError({code, message: "Could not " + label});
  return errorResult(`${TOOL}: ${mapped.message}`,
    mapped.code === "uncaught" ? "read_failed" : mapped.code);
}
const publicInput = {
  product_id: z.string().uuid(),
  draft_id: z.string().uuid().optional().describe(
    "A saved product_ai_drafts id from save_product_draft.page_sections. Uses exact order of sections.",
  ),
  rollback_audit_id: z.string().uuid().optional().describe(
    "An earlier store_audit_log receipt from this product's audited layout release.",
  ),
  reason: z.string().trim().max(MAX_REASON).optional().describe(
    "Why the owner approved this page release or rollback; at least 8 characters on confirmation.",
  ),
  confirm: z.boolean().default(false),
  diff_hash: z.string().regex(/^[a-f0-9]{64}$/).optional(),
  confirm_token: z.string().max(512).optional(),
};
export default defineTool({
  name: TOOL,
  title: "Preview, publish or roll back approved product page sections/SEO",
  description:
    "Admin only. Existing product AI draft snapshots from save_product_draft can hold rearrangeable custom PDP sections. Supply draft_id, or rollback_audit_id from a prior audited page release; omit both for the existing FAQ/pillars product_seo_drafts path. First preview is read-only and returns an actor/product/source/state-bound short-lived confirm_token plus diff_hash. A consequential publish requires confirm=true, reason >=8 chars, matching diff_hash and confirm_token; uses the exact product authority transaction and returns audit/read-back. This copies content only; activation remains store_publish_product_with_confirmation. QA/private products never become visible from this operation.",
  inputSchema: publicInput,
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  handler: async (input, ctx) => {
    const guard = await requireAdmin(ctx);
    if (!guard.ok) return guardError(guard);
    if (input.draft_id && input.rollback_audit_id)
      return errorResult("Select a draft OR rollback audit, never both.", "invalid_input");
    const sb = supabaseServiceRole();
    const {data: product, error: prodError} = await sb.from("products")
      .select("id,updated_at,metadata,video_url,faq,pillars,is_active,status")
      .eq("id", input.product_id).maybeSingle();
    if (prodError) return dbError("read product",prodError);
    if (!product) return errorResult("Product not found", "not_found");
    const p = product as any;
    let source = "legacy_seo";
    let patch: Record<string, unknown>;
    let selectedSections: z.infer<typeof PdpSectionsSchema> | null = null;
    let draftVersionStale = false;

    if (input.draft_id) {
      const {data: saved, error: draftError} = await sb.from("product_ai_drafts")
        .select("id,product_id,snapshot,created_by").eq("id", input.draft_id)
        .eq("product_id",input.product_id).maybeSingle();
      if (draftError) return dbError("read the page layout draft",draftError);
      if (!saved) return errorResult("The page layout draft belongs to another product or does not exist.", "not_found");
      if ((saved as any).created_by !== guard.userId)
        return errorResult("Only the author may publish this page section draft.", "forbidden");
      const snap = (saved as any).snapshot ?? {};
      if (snap.kind !== "pdp_sections_v1") return errorResult("This is not a typed page section draft.", "invalid_draft");
      const parsed = PdpSectionsSchema.safeParse(snap.pdp_sections);
      if (!parsed.success) return errorResult("Saved section layout is malformed.", "invalid_draft");
      draftVersionStale = !snap.product_updated_at || snap.product_updated_at !== p.updated_at;
      selectedSections = parsed.data;
      source = "draft:" + input.draft_id;
    } else if (input.rollback_audit_id) {
      const {data: history, error: auditError} = await sb.from("store_audit_log")
        .select("id,action,entity,entity_id,before,after")
        .eq("id",input.rollback_audit_id).eq("entity_id",input.product_id)
        .eq("entity","products").eq("action","mcp.store_update_live_product").maybeSingle();
      if (auditError) return dbError("read the release audit",auditError);
      if (!history) return errorResult("No qualifying audited product mutation found.", "not_found");
      const before = (history as any).before;
      const after = (history as any).after;
      if (!after?.metadata || !Object.hasOwn(after.metadata,"pdp_sections_v1"))
        return errorResult("This audit did not release PDP sections.", "not_a_layout_release");
      const parsed = PdpSectionsSchema.safeParse(before?.metadata?.pdp_sections_v1 ?? []);
      if (!parsed.success) return errorResult("Prior section layout is invalid; cannot safely restore.", "invalid_rollback");
      selectedSections = parsed.data;
      source = "rollback:" + input.rollback_audit_id;
    } else {
      // Existing product SEO path remains; errors must not turn into empty FAQ/pillars writes.
      const {data: draft, error: draftError} = await sb.from("product_seo_drafts")
        .select("*").eq("product_id",input.product_id).maybeSingle();
      if (draftError) return dbError("read product content draft",draftError);
      if (!draft) return errorResult("No draft to publish", "no_draft");
      const rawFaq = Array.isArray((draft as any).faq) ? (draft as any).faq : null;
      const faq = z.array(z.object({q:z.string().trim().min(1).max(300),a:z.string().trim().min(1).max(1200)}))
        .max(12).nullable().safeParse(rawFaq);
      if (!faq.success) return errorResult("FAQ content is not valid for publication.", "invalid_draft");
      const rawPillars = (draft as any).pillars;
      const parsedPillars: Record<string,string|null> = {};
      for (const key of CANONICAL_PILLAR_KEYS) {
        const value = rawPillars && typeof rawPillars === "object" ? (rawPillars as any)[key] : null;
        parsedPillars[key] = typeof value === "string" && value.trim() ? value.trim().slice(0,400) : null;
      }
      const pillars = Object.values(parsedPillars).some(Boolean) ? parsedPillars : null;
      patch = {faq:faq.data,pillars};
      source = "legacy_seo";
    }
    if (selectedSections !== null) {
      const imageIds = selectedSections.filter((s) => s.kind === "image").map((s) => s.image_id!);
      if (imageIds.length) {
        const {data: media,error: mediaErr} = await sb.from("product_images")
          .select("id").eq("product_id",input.product_id).in("id",imageIds);
        if (mediaErr) return dbError("validate product-owned media",mediaErr);
        const validated = validatePdpSectionMedia(selectedSections,
          (media??[]).map((m:any)=>m.id), p.video_url ?? null);
        if (!validated.ok) return errorResult("A section references media not attached to this product.",validated.reason);
      } else {
        const validated = validatePdpSectionMedia(selectedSections,[],p.video_url ?? null);
        if (!validated.ok) return errorResult("A video section requires a verified product video.", validated.reason);
      }
      patch = {metadata:mergePdpSectionsMetadata(p.metadata,selectedSections)};
    }
    if ((input.reason ?? "").trim().length < 8)
      return errorResult("A reason of at least 8 characters is required for preview and approval.", "reason_required");
    const authority = {supabase:supabaseForUser(ctx),userId:guard.userId};
    const mutation = {productId:input.product_id,tool:"store_update_live_product" as const,patch:patch!};
    try {
      const target = input.product_id + ":" + source;
      if (input.confirm) {
        if (!input.diff_hash || !input.confirm_token)
          return errorResult("Approval needs both diff_hash and confirm_token from the previous preview.", "confirmation_required");
        const signedFingerprint = fingerprintConfirmState({
          source, reason:input.reason??null, product_id:input.product_id,diff_hash:input.diff_hash,
        });
        const signed = verifyConfirmToken({
          token:input.confirm_token,actorId:guard.userId,tool:TOOL,target,fingerprint:signedFingerprint,
        });
        if (!signed.ok) return errorResult("Signed approval was invalid or expired: "+signed.code,signed.code);
        const key = mutationKey("store_update_live_product",input.product_id,input.diff_hash);
        const {data: prior,error: priorError} = await sb.from("store_audit_log")
          .select("id,action,actor,entity,entity_id,created_at")
          .eq("idempotency_key",key).maybeSingle();
        if (priorError) return dbError("read prior product page receipt",priorError);
        if (prior) {
          if ((prior as any).actor !== guard.userId ||
              (prior as any).entity !== "products" ||
              (prior as any).entity_id !== input.product_id ||
              (prior as any).action !== "mcp.store_update_live_product")
            return errorResult("A different operation claimed this idempotency key.", "idempotency_conflict");
          const currentMatches = selectedSections !== null
            ? canonicalJson(p.metadata?.pdp_sections_v1) === canonicalJson(selectedSections)
            : canonicalJson(p.faq) === canonicalJson((patch! as any).faq) &&
                canonicalJson(p.pillars) === canonicalJson((patch! as any).pillars);
          if (!currentMatches) return errorResult(
            "This operation was already applied, but current content has since changed. Inspect before any new action.",
            "stale_preview");
          return jsonResult({
            ok:true,mode:"replayed",changed:false,product_id:input.product_id,
            audit_id:prior.id,actor_user_id:guard.userId,
            receipt_at:prior.created_at,updated_at:p.updated_at,
            activation_unchanged:true,source,
          },"result");
        }
      }
      if (draftVersionStale) return errorResult(
        "Product changed since the layout draft was saved. Review current content and create a fresh draft.",
        "stale_preview");
      const preview = await previewMutation(mutation,authority);
      const fingerprint = fingerprintConfirmState({
        source, reason:input.reason??null, product_id:input.product_id,diff_hash:preview.diffHash,
      });
      if (!input.confirm) {
        const token = issueConfirmToken({actorId:guard.userId,tool:TOOL,target,fingerprint});
        return jsonResult({
          mode:"preview",product_id:input.product_id,source,section_count:selectedSections?.length??null,
          diff:preview.diff,diff_hash:preview.diffHash,confirm_token:token,
          requires_confirmation:true,activation_unchanged:true,
          next_action:"Review the exact diff, then call publish_product_page with confirm=true, same reason, diff_hash and confirm_token.",
        },"draft");
      }
      if (!input.diff_hash || !input.confirm_token || (input.reason??"").trim().length<8)
        return errorResult("Confirmation requires reason >=8 characters, diff_hash and confirm_token.", "confirmation_required");
      if (input.diff_hash !== preview.diffHash)
        return errorResult("Product changed after the preview. Start a fresh preview.", "stale_preview");
      const redeemed = await redeemConfirmTokens(sb,{
        actorId:guard.userId,tool:TOOL,entries:[{token:input.confirm_token,target,fingerprint}],
      });
      if (!redeemed.ok) return errorResult("Page release refused: "+redeemed.code,redeemed.code);
      const applied = await confirmMutation({...mutation,diffHash:input.diff_hash},authority);
      const {data: after,error: readError} = await sb.from("products")
        .select("id,updated_at,metadata,faq,pillars,is_active,status")
        .eq("id",input.product_id).maybeSingle();
      if (readError || !after) return jsonResult({
        ok:false,mode:"applied_but_unverified",changed:applied.changed,
        audit_id:applied.audit_id,product_id:input.product_id,error:"readback_unavailable",
      });
      const key = selectedSections !== null ? "metadata" : "faq";
      const stored = selectedSections !== null
        ? (after as any)?.metadata?.pdp_sections_v1
        : (after as any).faq;
      const expected = selectedSections !== null ? selectedSections : (patch! as any)[key];
      if (canonicalJson(stored) !== canonicalJson(expected))
        return jsonResult({ok:false,mode:"applied_but_unverified",audit_id:applied.audit_id,
          product_id:input.product_id,error:"readback_mismatch"});
      if (!applied.audit_id) return jsonResult({ok:false,mode:"applied_but_unverified",
        changed:applied.changed,product_id:input.product_id,error:"audit_id_unavailable"});
      const {data: auditReceipt,error: receiptError} = await sb.from("store_audit_log")
        .select("id,actor,action,entity,entity_id,created_at")
        .eq("id",applied.audit_id).maybeSingle();
      if (receiptError || !auditReceipt ||
          auditReceipt.actor !== guard.userId ||
          auditReceipt.action !== "mcp.store_update_live_product" ||
          auditReceipt.entity !== "products" ||
          auditReceipt.entity_id !== input.product_id)
        return jsonResult({ok:false,mode:"applied_but_unverified",changed:applied.changed,
          audit_id:applied.audit_id,product_id:input.product_id,error:"audit_receipt_unverified"});
      return jsonResult({
        ok:true,mode:"confirmed",product_id:input.product_id,source,changed:applied.changed,
        audit_id:applied.audit_id,actor_user_id:guard.userId,receipt_at:auditReceipt.created_at,
        updated_at:(after as any).updated_at,
        previous_updated_at:p.updated_at,is_active:(after as any).is_active,
        status:(after as any).status,page_sections:selectedSections,
        next_action:selectedSections!==null?
          "To roll back this change, preview publish_product_page with rollback_audit_id set to this audit_id.":
          "Content updated without activating product. Review readiness separately.",
      },"result");
    } catch (err) {
      if (err instanceof StaffAccessError) return errorResult("Admin role verification failed.", "forbidden");
      const message = err instanceof Error ? err.message : "";
      if (message.includes("stale_preview")) return errorResult("Product changed; obtain a fresh preview.", "stale_preview");
      if (message.includes("idempotency_conflict")) return errorResult("The operation conflicts with a previous request.", "idempotency_conflict");
      return dbError("publish approved product page content",err);
    }
  },
});
