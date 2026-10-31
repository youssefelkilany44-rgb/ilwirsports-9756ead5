/**
 * Admin: export the catalogue as a marketplace batch-upload workbook.
 *
 * Guarded by staff roles (admin / store_manager) — this is the full catalogue,
 * not a public feed. The existing public CSV feed (`api.public.store-feed.tiktok`)
 * is untouched: this is the seller-centre upload, which needs parcel data.
 *
 * Scope: a non-empty `product_ids` selection exports those products; otherwise
 * every active, published, non-archived product. Both paths keep the same
 * eligibility filters — a selection narrows the set, it does not unlock drafts.
 *
 * Degrades honestly before its migration is applied: if the parcel columns are
 * missing (and only then), the export still runs and every physical SKU lands in
 * the rejected sheet with "Parcel columns not applied yet" instead of failing
 * the request. Any other query failure is surfaced.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { assertStaff, STORE_WRITE_ROLES } from "@/lib/staff-guard.server";
import {
  buildParcelExport,
  formatRejectionReasons,
  type ParcelExportFormat,
  type ParcelExportItem,
} from "./parcel-export";
import { buildXlsx, rowsFromObjects } from "./xlsx-lite";

const Input = z
  .object({
    format: z.enum(["tiktok", "shopee"]),
    /** Optional selection from the admin list. Empty/omitted means all-active. */
    product_ids: z.array(z.string().uuid()).max(500).optional(),
  })
  .strict();

const PRODUCT_COLUMNS =
  "id, title, slug, description, price_cents, currency, fulfillment_type, requires_package, primary_media, product_images(url, position)";
const PRODUCT_PARCEL_COLUMNS = "weight_g, length_cm, width_cm, height_cm";
const VARIANT_COLUMNS = "product_variants(id, sku, size, color, stock, price_cents)";
const VARIANT_PARCEL_COLUMNS =
  "product_variants(id, sku, size, color, stock, price_cents, weight_g, length_cm, width_cm, height_cm)";

const PARCEL_SCHEMA_REASON =
  "Parcel columns not applied yet — apply 20261030100000_product_parcels.sql";

/**
 * True only for a missing column, so the fallback never hides a real failure
 * (RLS, network, bad filter) behind “apply the migration”.
 */
function isMissingColumnError(error: { code?: string; message?: string } | null | undefined) {
  const code = String(error?.code ?? "");
  const message = String(error?.message ?? "");
  return (
    code === "42703" ||
    code === "PGRST204" ||
    /column .* does not exist|could not find the '.*' column/i.test(message)
  );
}

function bytesToBase64(bytes: Uint8Array): string {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  let out = "";
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i]!;
    const b = i + 1 < bytes.length ? bytes[i + 1]! : 0;
    const c = i + 2 < bytes.length ? bytes[i + 2]! : 0;
    out += alphabet[a >> 2];
    out += alphabet[((a & 3) << 4) | (b >> 4)];
    out += i + 1 < bytes.length ? alphabet[((b & 15) << 2) | (c >> 6)] : "=";
    out += i + 2 < bytes.length ? alphabet[c & 63] : "=";
  }
  return out;
}

function stamp(): string {
  return new Date().toISOString().slice(0, 10);
}

export const exportStoreParcels = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => Input.parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as { supabase: any; userId: string };
    await assertStaff(userId, STORE_WRITE_ROLES);

    const selectedIds = data.product_ids ?? [];
    const scopeToSelection = selectedIds.length > 0;

    /** Same eligibility for both scopes: published, active, not archived. */
    const applyScope = (query: any) => {
      let scoped = query
        .eq("status", "published")
        .eq("is_active", true)
        .is("archived_at", null);
      if (scopeToSelection) scoped = scoped.in("id", selectedIds);
      return scoped;
    };

    // Prefer the full select; fall back only when the parcel columns are absent.
    let rows: any[] | null = null;
    let parcelColumns = true;
    const full = await applyScope(
      supabase
        .from("products")
        .select(`${PRODUCT_COLUMNS}, ${PRODUCT_PARCEL_COLUMNS}, ${VARIANT_PARCEL_COLUMNS}`),
    ).order("title");
    if (!full.error) {
      rows = full.data ?? [];
    } else if (isMissingColumnError(full.error)) {
      const basic = await applyScope(
        supabase.from("products").select(`${PRODUCT_COLUMNS}, ${VARIANT_COLUMNS}`),
      ).order("title");
      if (basic.error) throw new Error(basic.error.message);
      rows = basic.data ?? [];
      parcelColumns = false;
    } else {
      throw new Error(full.error.message);
    }

    const items: ParcelExportItem[] = (rows ?? []).map((p: any) => ({
      product: {
        id: p.id,
        title: p.title,
        slug: p.slug,
        description: p.description,
        price_cents: p.price_cents,
        currency: p.currency,
        fulfillment_type: p.fulfillment_type,
        requires_package: p.requires_package,
        product_images: p.product_images ?? [],
        weight_g: p.weight_g ?? null,
        length_cm: p.length_cm ?? null,
        width_cm: p.width_cm ?? null,
        height_cm: p.height_cm ?? null,
      },
      variants: (p.product_variants ?? []).map((v: any) => ({
        id: v.id,
        sku: v.sku,
        size: v.size,
        color: v.color,
        stock: v.stock,
        price_cents: v.price_cents,
        weight_g: v.weight_g ?? null,
        length_cm: v.length_cm ?? null,
        width_cm: v.width_cm ?? null,
        height_cm: v.height_cm ?? null,
      })),
    }));

    const format = data.format as ParcelExportFormat;
    const result = buildParcelExport(items, format);

    const rejected = parcelColumns
      ? result.rejected
      : result.rejected.map((r) => ({
          ...r,
          reasons: r.reasons.filter((reason) => reason !== "parcel"),
          reason: [PARCEL_SCHEMA_REASON, formatRejectionReasons(r.reasons.filter((x) => x !== "parcel"))]
            .filter(Boolean)
            .join(" · "),
        }));

    const dataSheet = {
      name: format === "tiktok" ? "TikTok Upload" : "Shopee Upload",
      rows: rowsFromObjects(result.columns, result.rows),
      widths: result.columns.map((c) => (c.length > 18 ? 32 : 18)),
    };
    const rejectedSheet = {
      name: "Rejected",
      rows: [
        ["Product", "SKU", "Reason"],
        ...rejected.map((r) => [r.product, r.sku, r.reason]),
      ],
      widths: [36, 24, 52],
    };

    const bytes = buildXlsx([dataSheet, rejectedSheet]);
    const filename = `ilwir-${format}-parcels-${stamp()}.xlsx`;

    return {
      ok: true as const,
      filename,
      format,
      version: result.version,
      templateStatus: result.templateStatus,
      scope: result.scope,
      selected: scopeToSelection,
      rowCount: result.rows.length,
      rejectedCount: rejected.length,
      rejected: rejected.slice(0, 50),
      base64: bytesToBase64(bytes),
    };
  });
