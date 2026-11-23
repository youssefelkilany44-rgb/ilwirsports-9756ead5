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
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { assertStaff, STORE_WRITE_ROLES } from "@/lib/staff-guard.server";
import {
  buildParcelExport,
  formatRejectionReasons,
  type ParcelExportFormat,
  type ParcelExportItem,
} from "./parcel-export";
import { buildMarketplaceWorkbook } from "./marketplace-template";
import { loadMarketplaceTemplateBytes } from "./marketplace-template.server";
import { isPublishedMarketplaceCandidate } from "./marketplace-catalog-scope";

const Input = z
  .object({
    format: z.enum(["tiktok", "shopee"]),
    /** Optional selection from the admin list. Empty/omitted means all-active. */
    product_ids: z.array(z.string().uuid()).max(500).optional(),
    delivery: z.enum(["browser", "legacy"]).optional(),
  })
  .strict();

const PRODUCT_COLUMNS =
  "id, title, slug, description, price_cents, currency, status, is_active, archived_at, draft_of, publish_at, catalog_visible, product_kind, fulfillment_type, requires_package, primary_media, metadata, product_images(url, position)";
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

/** Only an absent override relation permits using the product's own parcel data. */
function isMissingParcelRelation(error: unknown): boolean {
  const code = (error as { code?: string } | null)?.code;
  return code === "42P01" || code === "PGRST205";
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
    const { userId } = context as { userId: string };
    await assertStaff(userId, STORE_WRITE_ROLES);

    const selectedIds = data.product_ids ?? [];
    const scopeToSelection = selectedIds.length > 0;

    // The service client bypasses RLS. Repeat the public catalogue visibility
    // conditions explicitly, and never use it before the staff check above.
    const now = new Date().toISOString();
    const applyScope = (query: any) => {
      let scoped = query
        .eq("status", "published")
        .eq("is_active", true)
        .is("archived_at", null)
        .is("draft_of", null)
        .or(`publish_at.is.null,publish_at.lte.${now}`)
        .eq("catalog_visible", true)
        .in("product_kind", ["physical", "digital_download"]);
      if (scopeToSelection) scoped = scoped.in("id", selectedIds);
      return scoped;
    };

    // Prefer the full select; fall back only when the parcel columns are absent.
    let rows: any[] | null = null;
    let parcelColumns = true;
    const full = await applyScope(
      supabaseAdmin
        .from("products")
        .select(`${PRODUCT_COLUMNS}, ${PRODUCT_PARCEL_COLUMNS}, ${VARIANT_PARCEL_COLUMNS}`),
    ).order("title");
    if (!full.error) {
      rows = full.data ?? [];
    } else if (isMissingColumnError(full.error)) {
      const basic = await applyScope(
        supabaseAdmin.from("products").select(`${PRODUCT_COLUMNS}, ${VARIANT_COLUMNS}`),
      ).order("title");
      if (basic.error) throw new Error(basic.error.message);
      rows = basic.data ?? [];
      parcelColumns = false;
    } else {
      throw new Error(full.error.message);
    }

    // Match actual public-store truth and exclude QA/test products even when marked published.
    // This second check is essential because the query uses a privileged server client.
    rows = (rows ?? []).filter((row: any) => isPublishedMarketplaceCandidate(row));

    // T083: check product_parcels table when present live, scoped strictly to fetched products
    const productParcelsMap = new Map<string, { weight_g: number; length_cm: number; width_cm: number; height_cm: number }>();
    const fetchedProductIds = (rows ?? [])
      .map((p: any) => (typeof p?.id === "string" ? p.id : null))
      .filter((id: string | null): id is string => Boolean(id));
    if (fetchedProductIds.length > 0) {
      try {
        // The optional relation is absent from the generated database types.
        const ppRes = await (supabaseAdmin as any)
          .from("product_parcels")
          .select("product_id, variant_id, weight_g, length_cm, width_cm, height_cm")
          .in("product_id", fetchedProductIds);
        if (ppRes.error && !isMissingParcelRelation(ppRes.error)) {
          throw new Error("Parcel overrides could not be loaded — retry the export.");
        }
        if (!ppRes.error && !Array.isArray(ppRes.data)) {
          throw new Error("Parcel overrides could not be loaded — retry the export.");
        }
        if (!ppRes.error && Array.isArray(ppRes.data)) {
          for (const pp of ppRes.data) {
            const key = pp.variant_id ? `v:${pp.variant_id}` : `p:${pp.product_id}`;
            if (pp.weight_g && pp.length_cm && pp.width_cm && pp.height_cm) {
              productParcelsMap.set(key, {
                weight_g: Number(pp.weight_g),
                length_cm: Number(pp.length_cm),
                width_cm: Number(pp.width_cm),
                height_cm: Number(pp.height_cm),
              });
            }
          }
        }
      } catch (error) {
        if (!isMissingParcelRelation(error)) {
          throw new Error("Parcel overrides could not be loaded — retry the export.");
        }
      }
    }

    const items: ParcelExportItem[] = (rows ?? []).map((p: any) => {
      const prodParcelOverride = productParcelsMap.get(`p:${p.id}`);
      const primaryMediaUrl =
        typeof p.primary_media === "string"
          ? p.primary_media
          : typeof p.primary_media?.url === "string"
            ? p.primary_media.url
            : null;
      return {
        product: {
          id: p.id,
          title: p.title,
          slug: p.slug,
          description: p.description,
          price_cents: p.price_cents,
          currency: p.currency,
          fulfillment_type:
            p.fulfillment_type ?? (p.product_kind === "physical" ? "physical" : "digital"),
          requires_package: p.requires_package,
          metadata: p.metadata ?? null,
          primary_image: primaryMediaUrl,
          product_images: p.product_images ?? [],
          weight_g: prodParcelOverride?.weight_g ?? p.weight_g ?? null,
          length_cm: prodParcelOverride?.length_cm ?? p.length_cm ?? null,
          width_cm: prodParcelOverride?.width_cm ?? p.width_cm ?? null,
          height_cm: prodParcelOverride?.height_cm ?? p.height_cm ?? null,
        },
        variants: (p.product_variants ?? []).map((v: any) => {
          const varParcelOverride = productParcelsMap.get(`v:${v.id}`);
          return {
            id: v.id,
            sku: v.sku,
            size: v.size,
            color: v.color,
            stock: v.stock,
            price_cents: v.price_cents,
            weight_g: varParcelOverride?.weight_g ?? v.weight_g ?? null,
            length_cm: varParcelOverride?.length_cm ?? v.length_cm ?? null,
            width_cm: varParcelOverride?.width_cm ?? v.width_cm ?? null,
            height_cm: varParcelOverride?.height_cm ?? v.height_cm ?? null,
          };
        }),
      };
    });

    const format = data.format as ParcelExportFormat;
    // Seller Centre requires category-selected template attributes and actual
    // merchant media/shipping confirmations. Local XLSX parity alone is never
    // enough to mark a row exportable or provider accepted.
    const result = buildParcelExport(items, format, { requireSellerCategoryReview: true });

    const hasAnyParcelTruth = parcelColumns || productParcelsMap.size > 0;
    const rejected = hasAnyParcelTruth
      ? result.rejected
      : result.rejected.map((r) => ({
          ...r,
          reasons: r.reasons.filter((reason) => reason !== "parcel"),
          reason: [PARCEL_SCHEMA_REASON, formatRejectionReasons(r.reasons.filter((x) => x !== "parcel"))]
            .filter(Boolean)
            .join(" · "),
        }));

    // Web clients fill the exact bundled official XLSX in the browser.
    // Worker node:fs cannot read the repo's binary assets at runtime.
    const bytes = data.delivery === "browser"
      ? new Uint8Array()
      : buildMarketplaceWorkbook(
          format, result.rawRows, rejected,
          loadMarketplaceTemplateBytes(format), result.keyedRows,
        );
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
      rawRows: data.delivery === "browser" ? result.rawRows : [],
      keyedRows: data.delivery === "browser" ? result.keyedRows : [],
      base64: bytesToBase64(bytes),
    };
  });
