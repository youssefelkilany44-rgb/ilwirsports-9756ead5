import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { requireStaff, guardStaffError, STORE_ROLES } from "./_staff";
import { errorResult, jsonResult, supabaseServiceRole } from "./_admin";
import { classifyToolError } from "../_telemetry";
import {
  fingerprintConfirmState, issueConfirmToken, redeemConfirmTokens, verifyConfirmToken,
} from "./_confirm-token";

const TOOL = "store_manage_promo_code";
const OWNER_ROLES = ["admin", "super_admin"] as const;
type PromoRow = {
  id: string; code: string; status: string; updated_at: string;
  kind?: string; value?: number; starts_at?: string | null; ends_at?: string | null;
  max_uses?: number | null; min_subtotal_cents?: number; notes?: string | null;
};

function safeDatabaseError(operation: string, error: unknown) {
  const postgresCode = String((error as { code?: unknown } | null)?.code ?? "");
  const mapped = classifyToolError({ code: postgresCode, message: `Could not ${operation}.` });
  const hint = mapped.hint ?? "Check the current promo state before retrying.";
  return errorResult(`store_manage_promo_code: ${mapped.message} — ${hint}`, mapped.code);
}

function confirmationFor(actor: string, action: "publish" | "pause", target: string, before: PromoRow | null, after: unknown) {
  const fingerprint = fingerprintConfirmState({ schema_version: 1, action, target, before, after });
  return { target, fingerprint, actor };
}

/**
 * The existing discount values, conversion rules and checkout evaluator remain
 * authoritative. This MCP adapter only guards high-impact publishing/pausing.
 * Legacy draft creates and reads remain supported for connected assistants.
 */
export default defineTool({
  name: TOOL,
  title: "Store: create, edit, preview, publish or pause a promo code",
  description:
    "Staff list/draft editing; admin/super_admin approval for live activation and pausing live offers. action=upsert with status=draft saves an inactive draft. status=published first returns an actor-bound, short-lived preview token; activation requires confirm=true AND the exact confirm_token, consumed once before writing. Published-code edits and pause operations also require preview/confirm. Uses existing discount table and checkout authority without duplicating pricing. Never invent discounts or claim revenue from orders in an unverified payment mode.",
  inputSchema: {
    action: z.enum(["list", "upsert", "pause"]),
    id: z.string().uuid().optional(),
    code: z.string().trim().min(3).max(40).regex(/^[A-Za-z0-9_-]+$/).optional(),
    kind: z.enum(["percent", "amount", "free_shipping"]).optional(),
    value: z.number().min(0).max(100000).optional(),
    min_spend_myr: z.number().min(0).max(100000).optional(),
    max_uses: z.number().int().min(1).max(1000000).nullable().optional(),
    starts_at: z.string().datetime({ offset: true }).nullable().optional(),
    ends_at: z.string().datetime({ offset: true }).nullable().optional(),
    status: z.enum(["draft", "published"]).optional(),
    notes: z.string().max(200).optional(),
    confirm: z.boolean().default(false),
    confirm_token: z.string().max(512).optional(),
  },
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  handler: async (input, ctx) => {
    const guard = await requireStaff(ctx, STORE_ROLES);
    if (!guard.ok) return guardStaffError(guard);
    const sb = supabaseServiceRole() as any;

    if (input.action === "list") {
      const { data, error } = await sb.from("discount_codes")
        .select("id,code,kind,value,status,starts_at,ends_at,max_uses,used_count,min_subtotal_cents")
        .order("created_at", { ascending: false }).limit(100);
      if (error) return safeDatabaseError("list promo codes", error);
      return jsonResult({ codes: data ?? [] }, "promo_codes");
    }

    if (!input.id && !input.code) return errorResult("Supply a promo code or its ID.", "missing_code");
    const code = input.code?.toUpperCase();
    const { data: existing, error: existingError } = await (
      input.id
        ? sb.from("discount_codes").select("id,code,kind,value,status,updated_at,starts_at,ends_at,max_uses,min_subtotal_cents,notes").eq("id", input.id)
        : sb.from("discount_codes").select("id,code,kind,value,status,updated_at,starts_at,ends_at,max_uses,min_subtotal_cents,notes").eq("code", code)
    ).maybeSingle() as { data: PromoRow | null; error: unknown };
    if (existingError) return safeDatabaseError("read the current promo code", existingError);

    const auditReceipt = async (action: string, row: PromoRow) => {
      const { data: receipt, error } = await sb.from("store_audit_log")
        .insert({ actor: guard.userId, action: `mcp.${TOOL}.${action}`, entity: "discount_codes", entity_id: row.id, after: row })
        .select("id,created_at").single();
      return error
        ? { verified: false, warning: "audit_failed_after_write" }
        : { verified: true, receipt_id: receipt.id, at: receipt.created_at };
    };

    // Deactivation is reversible but consequential. A confirmed pause MUST be
    // tied to the exact status/updated_at seen during the preview.
    if (input.action === "pause") {
      if (!existing) return errorResult("Code not found.", "not_found");
      if (existing.status !== "published") {
        return jsonResult({ paused: false, changed: false, code: { id: existing.id, code: existing.code, status: existing.status } }, "promo_code");
      }
      const elevated = await requireStaff(ctx, OWNER_ROLES);
      if (!elevated.ok) return guardStaffError(elevated);
      const decision = confirmationFor(guard.userId, "pause", existing.id, existing, { status: "draft" });
      if (!input.confirm) {
        return jsonResult({
          mode: "preview", would_pause: { id: existing.id, code: existing.code, before: existing.status, after: "draft" },
          confirm_token: issueConfirmToken({ actorId: guard.userId, tool: TOOL, target: decision.target, fingerprint: decision.fingerprint }),
          expires_in_seconds: 900, confirmation_required: true,
        }, "promo_code");
      }
      if (!input.confirm_token) return errorResult("Preview and confirmation token required.", "confirm_token_required");
      const check = verifyConfirmToken({ token: input.confirm_token, actorId: guard.userId, tool: TOOL, target: decision.target, fingerprint: decision.fingerprint });
      if (!check.ok) return errorResult("Promo status changed or confirmation expired. Request a fresh preview.", check.code);
      const redeem = await redeemConfirmTokens(sb, { actorId: guard.userId, tool: TOOL, entries: [{ token: input.confirm_token, target: decision.target, fingerprint: decision.fingerprint }] });
      if (!redeem.ok) return errorResult("Confirmation already used or unavailable; read the promo before retrying.", redeem.code);
      const { data: saved, error } = await sb.from("discount_codes").update({ status: "draft" })
        .eq("id", existing.id).eq("updated_at", existing.updated_at).select().maybeSingle();
      if (error) return safeDatabaseError("pause the promo", error);
      if (!saved) return errorResult("Promo changed concurrently. Read current status before trying again.", "stale_preview");
      return jsonResult({ paused: true, code: saved, audit: await auditReceipt("pause", saved) }, "promo_code");
    }

    if (!code) return errorResult("A code is required for upsert.", "missing_code");
    if (existing && !input.id) return errorResult("Code already exists. To edit, supply its exact ID.", "duplicate_code");
    if (input.id && !existing) return errorResult("Existing code not found. No new code created.", "not_found");
    if (existing?.status === "published" && input.status !== "published") {
      return errorResult("A published code cannot be silently paused by an edit. Use action=pause with preview/confirmation.", "published_code_protected");
    }

    const kind = input.kind ?? existing?.kind ?? "percent";
    // Existing values are stored in canonical units (MYR cents for amount).
    // Omitting value must preserve the current value, never silently zero it.
    if (existing && input.kind && input.kind !== existing.kind && input.value === undefined && kind !== "free_shipping") {
      return errorResult("A value is required when changing discount kind.", "missing_value");
    }
    const raw = input.value;
    const value = raw === undefined && existing ? existing.value ?? 0
      : kind === "percent" ? Math.round(raw ?? 0)
      : kind === "amount" ? Math.round((raw ?? 0) * 100)
      : 0;
    if (kind === "percent" && (value < 1 || value > 100)) return errorResult("Percent codes need 1–100.", "bad_value");
    if (kind === "amount" && value < 1) return errorResult("Amount codes need positive MYR.", "bad_value");
    const effectiveStart = input.starts_at === undefined ? existing?.starts_at ?? null : input.starts_at;
    const effectiveEnd = input.ends_at === undefined ? existing?.ends_at ?? null : input.ends_at;
    if (effectiveStart && effectiveEnd && Date.parse(effectiveEnd) <= Date.parse(effectiveStart)) {
      return errorResult("Promotion end must be after start.", "bad_dates");
    }

    const requestedLive = input.status === "published";
    const row: Record<string, unknown> = {
      ...(existing ? { id: existing.id } : {}),
      code,
      kind,
      value,
      status: requestedLive ? "published" : "draft",
      starts_at: input.starts_at === undefined ? existing?.starts_at ?? null : input.starts_at,
      ends_at: input.ends_at === undefined ? existing?.ends_at ?? null : input.ends_at,
      max_uses: input.max_uses === undefined ? existing?.max_uses ?? null : input.max_uses,
      min_subtotal_cents: input.min_spend_myr === undefined ? existing?.min_subtotal_cents ?? 0 : Math.round(input.min_spend_myr * 100),
      notes: input.notes === undefined ? existing?.notes ?? null : input.notes,
      ...(!existing ? { created_by: guard.userId } : {}),
    };
    if (requestedLive) {
      const elevated = await requireStaff(ctx, OWNER_ROLES);
      if (!elevated.ok) return guardStaffError(elevated);
      const decision = confirmationFor(guard.userId, "publish", existing?.id ?? code, existing, row);
      if (!input.confirm) {
        return jsonResult({
          mode: "preview", before: existing, after: row, confirmation_required: true,
          confirm_token: issueConfirmToken({ actorId: guard.userId, tool: TOOL, target: decision.target, fingerprint: decision.fingerprint }),
          expires_in_seconds: 900,
        }, "promo_code");
      }
      if (!input.confirm_token) return errorResult("Preview and confirmation token required.", "confirm_token_required");
      const check = verifyConfirmToken({ token: input.confirm_token, actorId: guard.userId, tool: TOOL, target: decision.target, fingerprint: decision.fingerprint });
      if (!check.ok) return errorResult("Promotion changed or approval expired; get a fresh preview.", check.code);
      const redeemed = await redeemConfirmTokens(sb, { actorId: guard.userId, tool: TOOL, entries: [{ token: input.confirm_token, target: decision.target, fingerprint: decision.fingerprint }] });
      if (!redeemed.ok) return errorResult("Approval token used or unavailable; read the code before retrying.", redeemed.code);
    }

    const write = existing
      ? sb.from("discount_codes").update(row).eq("id", existing.id).eq("updated_at", existing.updated_at).select().maybeSingle()
      : sb.from("discount_codes").insert(row).select().single();
    const { data: saved, error } = await write;
    if (error) {
      if (String(error.code ?? "") === "23505") return errorResult("Duplicate promo code; inspect the existing row before retry.", "duplicate_code");
      return safeDatabaseError("save promo code", error);
    }
    if (!saved) return errorResult("Promo changed concurrently; inspect current state before retry.", "stale_preview");
    const audit = await auditReceipt("upsert", saved);
    return jsonResult({
      code: saved, live: requestedLive, audit,
      next_step: requestedLive ? "Activation requested; verify checkout quote and provider state." : "Saved as a private promo draft.",
    }, "promo_code");
  },
});
