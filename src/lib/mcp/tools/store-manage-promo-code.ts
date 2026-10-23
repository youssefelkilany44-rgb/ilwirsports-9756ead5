import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { requireStaff, guardStaffError, STORE_ROLES } from "./_staff";
import { errorResult, jsonResult, supabaseServiceRole } from "./_admin";
import { classifyToolError } from "../_telemetry";

function safeDatabaseError(operation: string, error: unknown) {
  const postgresCode = String((error as { code?: unknown } | null)?.code ?? "");
  const mapped = classifyToolError({ code: postgresCode, message: `Could not ${operation}.` });
  const hint = mapped.hint ?? "Retry once; if it repeats, ask a store admin to check this operation.";
  return errorResult(`store_manage_promo_code: ${mapped.message} — ${hint}`, mapped.code);
}

/**
 * Spec 017 FR-017-30 — promo codes from chat (SELLVIA marketing parity).
 * Mirrors upsertDiscountCode (store-offers.functions.ts): same table, same
 * validation (percent 1–100, amount in sen > 0, free shipping), codes are
 * upper-cased. New codes default to DRAFT; going live is an explicit
 * status=published with confirm=true.
 */
export default defineTool({
  name: "store_manage_promo_code",
  title: "Store: create, edit, publish or pause a promo code",
  description:
    "Staff only. action=list shows existing codes with usage. action=upsert creates or edits a code: kind percent (value 1–100), amount (value in MYR, e.g. 10 = RM10 off) or free_shipping; optional min_spend_myr, max_uses, starts_at/ends_at. New codes are saved as draft unless status='published' AND confirm=true. action=pause sets a code back to draft. Never invent a code the owner didn't ask for.",
  inputSchema: {
    action: z.enum(["list", "upsert", "pause"]),
    id: z.string().uuid().optional(),
    code: z.string().trim().min(3).max(40).regex(/^[A-Za-z0-9_-]+$/).optional(),
    kind: z.enum(["percent", "amount", "free_shipping"]).optional(),
    value: z.number().min(0).max(100000).optional(),
    min_spend_myr: z.number().min(0).max(100000).optional(),
    max_uses: z.number().int().min(1).max(1000000).nullable().optional(),
    starts_at: z.string().max(40).nullable().optional(),
    ends_at: z.string().max(40).nullable().optional(),
    status: z.enum(["draft", "published"]).optional(),
    notes: z.string().max(200).optional(),
    confirm: z.boolean().default(false),
  },
  annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
  handler: async (input, ctx) => {
    const guard = await requireStaff(ctx, STORE_ROLES);
    if (!guard.ok) return guardStaffError(guard);
    const sb = supabaseServiceRole() as any;

    if (input.action === "list") {
      const { data, error } = await sb
        .from("discount_codes")
        .select("id, code, kind, value, status, starts_at, ends_at, max_uses, used_count, min_subtotal_cents")
        .order("created_at", { ascending: false })
        .limit(100);
      if (error) return safeDatabaseError("list promo codes", error);
      return jsonResult({ codes: data ?? [] }, "promo_codes");
    }

    if (input.action === "pause") {
      if (!input.id && !input.code) return errorResult("Give the code or its id.", "missing_code");
      let q = sb.from("discount_codes").update({ status: "draft" });
      q = input.id ? q.eq("id", input.id) : q.eq("code", input.code!.toUpperCase());
      const { data, error } = await q.select("id, code, status").maybeSingle();
      if (error) return safeDatabaseError("pause the promo code", error);
      if (!data) return errorResult("Code not found.", "not_found");
      await sb.from("store_audit_log").insert({ actor: guard.userId, action: "mcp.store_manage_promo_code.pause", entity: "discount_codes", entity_id: data.id, after: data });
      return jsonResult({ paused: true, code: data }, "promo_code");
    }

    if (!input.code) return errorResult("A code is required, e.g. RAMADAN10.", "missing_code");
    const kind = input.kind ?? "percent";
    const raw = input.value ?? 0;
    const value = kind === "percent" ? Math.round(raw) : kind === "amount" ? Math.round(raw * 100) : 0;
    if (kind === "percent" && (value < 1 || value > 100)) return errorResult("Percent codes need a value between 1 and 100.", "bad_value");
    if (kind === "amount" && value < 1) return errorResult("Amount codes need a positive MYR value.", "bad_value");
    const status = input.status === "published" && input.confirm ? "published" : "draft";
    const row: Record<string, unknown> = {
      ...(input.id ? { id: input.id } : {}),
      code: input.code.toUpperCase(),
      kind,
      value,
      status,
      starts_at: input.starts_at ?? null,
      ends_at: input.ends_at ?? null,
      max_uses: input.max_uses ?? null,
      min_subtotal_cents: Math.round((input.min_spend_myr ?? 0) * 100),
      notes: input.notes ?? null,
      created_by: guard.userId,
    };
    const { data, error } = await sb.from("discount_codes").upsert(row, { onConflict: "id" }).select().single();
    if (error) {
      if (String((error as { code?: unknown }).code ?? "") === "23505" || /duplicate|unique/i.test(error.message)) {
        return errorResult(
          "store_manage_promo_code: That code already exists. Edit it by id instead. — Choose a different code or update the existing row.",
          "duplicate_code",
        );
      }
      return safeDatabaseError("save the promo code", error);
    }
    await sb.from("store_audit_log").insert({ actor: guard.userId, action: "mcp.store_manage_promo_code.upsert", entity: "discount_codes", entity_id: data.id, after: data });
    return jsonResult(
      {
        code: data,
        live: status === "published",
        next_step:
          status === "published"
            ? "The code is live at checkout. Share it in your campaign."
            : input.status === "published"
              ? "Saved as DRAFT. To go live, repeat with status='published' and confirm=true after the owner confirms."
              : "Saved as draft.",
      },
      "promo_code",
    );
  },
});
