import { createHash } from "node:crypto";
import { matchesShippingReceipt } from "@/lib/store/merchant-audit-replay";
import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { requireStaff, guardStaffError, STORE_ROLES } from "./_staff";
import { errorResult, jsonResult, supabaseServiceRole } from "./_admin";

const REGIONS = ["MY", "SG", "ID", "TH", "BN", "INTL"] as const;
type Region = (typeof REGIONS)[number];
type Rate = {
  id: string; region: string; label: string | null; currency: string;
  rate_cents: number; free_above_cents: number | null;
};
type Change = { region: Region; rate_cents: number; free_above_cents: number | null };
const labels: Record<Region, string> = {
  MY: "Malaysia", SG: "Singapore", ID: "Indonesia", TH: "Thailand",
  BN: "Brunei", INTL: "Other / International",
};

export function shippingPolicyFingerprint(actor: string, rates: Rate[], change: Change) {
  return createHash("sha256").update(JSON.stringify({
    tool: "store_manage_shipping_policy", actor, before: rates, change,
  })).digest("hex");
}
async function readRates(): Promise<{ rates: Rate[] } | { error: string }> {
  const { data, error } = await supabaseServiceRole().from("shipping_rates")
    .select("id,region,label,currency,rate_cents,free_above_cents")
    .order("region", { ascending: true }).order("id", { ascending: true }).limit(51);
  if (error) return { error: "Could not read configured shipping regions." };
  if ((data ?? []).length > 50) return { error: "Shipping table exceeds 50 rows; cannot preview every row." };
  return { rates: (data ?? []) as Rate[] };
}

export default defineTool({
  name: "store_manage_shipping_policy",
  title: "List, preview, or change a shipping region rate",
  description:
    "Staff only (admin/super_admin/store_manager). action=list returns current MY, SG, ID, TH, BN, INTL shipping rates in MYR cents and free-shipping thresholds. action=preview takes region, rate_cents, free_above_cents (null = no threshold), shows before/after WITHOUT writing and returns a diff_hash. action=confirm requires the identical inputs and that hash; it atomically upserts exactly ONE region rate, validates a fresh all-region snapshot, audits and supports safe retries. Example: MY rate_cents=0, free_above_cents=null means FREE Malaysian delivery; future MY rate_cents=500 is RM5; SG/ID/TH rate_cents=2000 is RM20 and INTL=5000 is RM50. Existing other regions, completed orders, cart item prices, payment settings and inventory are never changed. Does not change product prices. Use price tool separately. Do not invent owner decisions or use arbitrary SQL when refused.",
  inputSchema: {
    action: z.enum(["list", "preview", "confirm"]).default("list"),
    region: z.enum(REGIONS).optional(),
    rate_cents: z.number().int().min(0).max(50000).optional(),
    free_above_cents: z.number().int().min(0).max(10000000).nullable().optional(),
    diff_hash: z.string().regex(/^[a-f0-9]{64}$/).optional(),
  },
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  handler: async (input, ctx) => {
    const guard = await requireStaff(ctx, STORE_ROLES);
    if (!guard.ok) return guardStaffError(guard);
    const sb = supabaseServiceRole();
    try {
      if (input.action !== "list" && (input.region === undefined || input.rate_cents === undefined ||
        input.free_above_cents === undefined)) {
        return errorResult("For preview/confirm supply region, rate_cents, and free_above_cents (null = no threshold).",
          "missing_rate_details");
      }
      const change: Change | null = input.region !== undefined && input.rate_cents !== undefined &&
        input.free_above_cents !== undefined
        ? { region: input.region, rate_cents: input.rate_cents, free_above_cents: input.free_above_cents }
        : null;
      if (input.action === "confirm" && !input.diff_hash) {
        return errorResult("Preview the exact region/rate first; supply its diff_hash to confirm.", "diff_hash_required");
      }
      const replay = async () => {
        if (input.action !== "confirm" || !input.diff_hash) return null;
        const key = createHash("sha256").update("mcp-shipping-rate:" + input.diff_hash).digest("hex");
        const { data: prior, error } = await sb.from("store_audit_log")
          .select("id,actor,action,entity,after").eq("idempotency_key", key).maybeSingle();
        if (error) return errorResult("Could not verify past shipping changes.", "audit_read_failed");
        if (prior) {
          if (prior.actor === guard.userId && prior.action === "mcp.store_manage_shipping_policy" &&
              prior.entity === "shipping_rates" && change && matchesShippingReceipt(prior.after, change)) {
            return jsonResult({ mode: "already_applied", changed: false, audit_id: prior.id }, "shipping_policy");
          }
          return errorResult("This confirmation key was used for a different or unverifiable rate. Preview the requested rate again.", "idempotency_conflict");
        }
        return null;
      };
      const prior=await replay();
      if(prior)return prior;
      const snapshot = await readRates();
      if ("error" in snapshot) return (await replay()) ?? errorResult(snapshot.error, "read_failed");
      if (input.action === "list") {
        return jsonResult({
          mode: "list", regions: snapshot.rates,
          supported_region_codes: REGIONS,
          currency: "MYR", units: "integer cents",
          note: "Rates are editable independently; Malaysia can be free now without disabling international destinations.",
        }, "shipping_policy");
      }
      if (!change) return errorResult("Missing rate details.", "missing_rate_details");
      const before = snapshot.rates.find(row => row.region === change.region) ?? null;
      const next = {
        ...(before ?? { id: null, currency: "MYR" }),
        region: change.region, label: labels[change.region],
        rate_cents: change.rate_cents, free_above_cents: change.free_above_cents,
      };
      const hash = shippingPolicyFingerprint(guard.userId, snapshot.rates, change);
      if (input.action === "preview") {
        return jsonResult({
          mode: "preview", region: change.region, before, after: next, all_rates_unchanged_except: change.region,
          diff_hash: hash, confirmation_required: true, currency: "MYR", units: "cents",
          note: "Changes only one region; no other region is disabled or removed. Any shipping checkout must use the authoritative server quote.",
        }, "shipping_policy");
      }
      if (hash !== input.diff_hash) return (await replay()) ?? errorResult("Rates changed since preview; preview again.", "stale_preview");
      const key = createHash("sha256").update("mcp-shipping-rate:" + hash).digest("hex");
      const { data, error } = await sb.rpc("mcp_confirm_shipping_rate", {
        p_actor: guard.userId, p_expected: snapshot.rates, p_region: change.region,
        p_rate_cents: change.rate_cents, p_free_above_cents: change.free_above_cents, p_key: key,
      });
      if (error) {
        const message = String(error.message ?? "");
        if (message.includes("MERCHANT_IDEMPOTENCY_CONFLICT")) {
          return errorResult("This confirmation key belongs to a different operation. Preview again.", "idempotency_conflict");
        }
        const stale = message.includes("MERCHANT_STALE");
        return errorResult(stale ? "Shipping rates changed; preview again." :
          "Could not apply shipping rate safely; no partial policy change was committed.",
          stale ? "stale_preview" : "apply_failed");
      }
      return jsonResult({ mode: (data as {already_applied?:boolean})?.already_applied?"already_applied":"applied", region: change.region, ...data }, "shipping_policy");
    } catch {
      return errorResult("Could not process shipping policy safely.", "tool_error");
    }
  },
});
