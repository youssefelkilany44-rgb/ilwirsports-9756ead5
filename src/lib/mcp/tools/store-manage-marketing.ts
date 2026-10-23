import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { requireStaff, guardStaffError, STORE_ROLES } from "./_staff";
import { errorResult, jsonResult, supabaseServiceRole } from "./_admin";
import { classifyToolError } from "../_telemetry";

function safeDatabaseError(operation: string, error: unknown) {
  const postgresCode = String((error as { code?: unknown } | null)?.code ?? "");
  const mapped = classifyToolError({ code: postgresCode, message: `Could not ${operation}.` });
  const hint = mapped.hint ?? "Retry once; if it repeats, ask a store admin to check this operation.";
  return errorResult(`store_manage_marketing: ${mapped.message} — ${hint}`, mapped.code);
}

/**
 * Spec 017 FR-017-32 — store marketing from chat (SELLVIA parity):
 * promo banners, product bundles, volume (buy-more-save-more) tiers, plus a
 * read-only overview with REAL performance numbers. Mirrors the admin server
 * functions (store-offers.functions.ts upsertPromoBanner / upsertVolumeTier,
 * store-bundles.functions.ts upsertBundle) — same tables, same limits.
 * Anything that goes LIVE (active=true) needs confirm=true; otherwise it is
 * saved inactive. Never invents prices, stock or urgency.
 */
const Banner = z.object({
  id: z.string().uuid().optional(),
  headline: z.string().trim().min(3).max(140),
  subtext: z.string().trim().max(200).optional(),
  link_url: z.string().url().max(500).optional(),
  link_label: z.string().trim().max(40).optional(),
  starts_at: z.string().max(40),
  ends_at: z.string().max(40),
  variant: z.enum(["obsidian", "gold", "emerald"]).optional(),
  dismissible: z.boolean().optional(),
  active: z.boolean().default(false),
});
const Bundle = z.object({
  id: z.string().uuid().optional(),
  name: z.string().trim().min(2).max(120),
  product_ids: z.array(z.string().uuid()).min(2).max(10),
  discount_pct: z.number().int().min(0).max(90),
  active: z.boolean().default(false),
});
const Tier = z.object({
  id: z.string().uuid().optional(),
  product_id: z.string().uuid().nullable().optional().describe("null = store-wide"),
  min_qty: z.number().int().min(2).max(50),
  discount_pct: z.number().int().min(1).max(40),
  active: z.boolean().default(false),
});

export default defineTool({
  name: "store_manage_marketing",
  title: "Store: banners, bundles, volume discounts & marketing overview",
  description:
    "Staff only. action=overview → live promo codes, banners, bundles, volume tiers, gift-with-purchase offers and REAL performance (orders, revenue). action=upsert_banner (site-wide promo bar: headline, subtext, link, start/end, style obsidian/gold/emerald). action=upsert_bundle ('Complete the kit': 2–10 products + % off). action=upsert_tier (buy N+ save %, per product or store-wide). action=deactivate (kind + id) takes one offline. Items are saved INACTIVE unless active=true AND confirm=true (owner said yes). Ask the owner for every value — never invent discounts, dates or claims.",
  inputSchema: {
    action: z.enum(["overview", "upsert_banner", "upsert_bundle", "upsert_tier", "deactivate"]),
    banner: Banner.optional(),
    bundle: Bundle.optional(),
    tier: Tier.optional(),
    kind: z.enum(["banner", "bundle", "tier", "promo_code", "gwp"]).optional(),
    id: z.string().uuid().optional(),
    confirm: z.boolean().default(false),
  },
  annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
  handler: async (input, ctx) => {
    const guard = await requireStaff(ctx, STORE_ROLES);
    if (!guard.ok) return guardStaffError(guard);
    const sb = supabaseServiceRole() as any;
    const audit = (action: string, entity: string, id: string | null, after: unknown) =>
      sb.from("store_audit_log").insert({ actor: guard.userId, action: `mcp.store_manage_marketing.${action}`, entity, entity_id: id, after });

    if (input.action === "overview") {
      const since = new Date(Date.now() - 30 * 86400_000).toISOString();
      const [codes, banners, bundles, tiers, gwp, paid] = await Promise.all([
        sb.from("discount_codes").select("id, code, kind, value, status, used_count, max_uses, ends_at").order("created_at", { ascending: false }).limit(50),
        sb.from("store_promo_banners").select("id, headline, active, starts_at, ends_at, variant").order("created_at", { ascending: false }).limit(20),
        sb.from("product_bundles").select("id, name, product_ids, discount_pct, active").limit(50),
        sb.from("store_volume_tiers").select("id, product_id, min_qty, discount_pct, active").limit(50),
        sb.from("store_gwp_offers").select("id, title, active, reward_type, threshold_cents").limit(20),
        sb.from("orders").select("total_cents, payment_mode").eq("status", "paid").gte("created_at", since),
      ]);
      const failedRead = [codes, banners, bundles, tiers, gwp, paid].find((result: any) => result.error);
      if (failedRead) return safeDatabaseError("load the marketing overview", failedRead.error);
      const live = (paid.data ?? []).filter((o: any) => o.payment_mode === "live");
      return jsonResult(
        {
          promo_codes: codes.data ?? [],
          banners: banners.data ?? [],
          bundles: bundles.data ?? [],
          volume_tiers: tiers.data ?? [],
          gift_offers: gwp.data ?? [],
          last_30_days: {
            paid_orders_live: live.length,
            revenue_live_myr: Number((live.reduce((a: number, o: any) => a + (o.total_cents ?? 0), 0) / 100).toFixed(2)),
            paid_orders_sandbox: (paid.data ?? []).length - live.length,
          },
        },
        "marketing_overview",
      );
    }

    const wantLive = (active: boolean | undefined) => Boolean(active) && input.confirm;

    if (input.action === "upsert_banner") {
      if (!input.banner) return errorResult("banner is required.", "missing_banner");
      const b = input.banner;
      if (Date.parse(b.ends_at) <= Date.parse(b.starts_at)) return errorResult("The banner must end after it starts.", "bad_dates");
      const row = {
        ...(b.id ? { id: b.id } : {}),
        headline: b.headline,
        subtext: b.subtext ?? null,
        link_url: b.link_url ?? null,
        link_label: b.link_label ?? null,
        starts_at: b.starts_at,
        ends_at: b.ends_at,
        active: wantLive(b.active),
        dismissible: b.dismissible ?? true,
        variant: b.variant ?? "obsidian",
        created_by: guard.userId,
      };
      const { data, error } = await sb.from("store_promo_banners").upsert(row, { onConflict: "id" }).select().single();
      if (error) return safeDatabaseError("save the promotion banner", error);
      await audit("upsert_banner", "store_promo_banners", data.id, data);
      return jsonResult({ banner: data, live: data.active, note: b.active && !input.confirm ? "Saved inactive — repeat with confirm=true after the owner says go live." : null }, "banner");
    }

    if (input.action === "upsert_bundle") {
      if (!input.bundle) return errorResult("bundle is required.", "missing_bundle");
      const b = input.bundle;
      const { data: prods, error: productReadError } = await sb
        .from("products")
        .select("id, title, is_active")
        .in("id", b.product_ids);
      if (productReadError) return safeDatabaseError("read the bundle products", productReadError);
      if ((prods ?? []).length !== b.product_ids.length) return errorResult("One or more product ids don't exist.", "unknown_product");
      const row = { name: b.name, product_ids: b.product_ids, discount_pct: b.discount_pct, active: wantLive(b.active) };
      const q = b.id
        ? sb.from("product_bundles").update(row).eq("id", b.id).select().single()
        : sb.from("product_bundles").insert(row).select().single();
      const { data, error } = await q;
      if (error) return safeDatabaseError("save the product bundle", error);
      await audit("upsert_bundle", "product_bundles", data.id, data);
      return jsonResult({ bundle: data, products: prods, live: data.active }, "bundle");
    }

    if (input.action === "upsert_tier") {
      if (!input.tier) return errorResult("tier is required.", "missing_tier");
      const t = input.tier;
      const row = { ...(t.id ? { id: t.id } : {}), product_id: t.product_id ?? null, min_qty: t.min_qty, discount_pct: t.discount_pct, active: wantLive(t.active) };
      const { data, error } = await sb.from("store_volume_tiers").upsert(row, { onConflict: "id" }).select().single();
      if (error) return safeDatabaseError("save the volume discount", error);
      await audit("upsert_tier", "store_volume_tiers", data.id, data);
      return jsonResult({ tier: data, live: data.active }, "volume_tier");
    }

    // deactivate
    if (!input.kind || !input.id) return errorResult("kind and id are required.", "missing_target");
    const table = { banner: "store_promo_banners", bundle: "product_bundles", tier: "store_volume_tiers", promo_code: "discount_codes", gwp: "store_gwp_offers" }[input.kind];
    const patch = input.kind === "promo_code" ? { status: "draft" } : { active: false };
    const { data, error } = await sb.from(table).update(patch).eq("id", input.id).select("id").maybeSingle();
    if (error) return safeDatabaseError("deactivate the marketing item", error);
    if (!data) return errorResult("Not found.", "not_found");
    await audit("deactivate", table, input.id, patch);
    return jsonResult({ deactivated: true, kind: input.kind, id: input.id }, "deactivated");
  },
});
