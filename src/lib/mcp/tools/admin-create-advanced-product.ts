import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { requireStaff, guardStaffError, STORE_ROLES } from "./_staff";
import { errorResult, jsonResult, supabaseServiceRole } from "./_admin";
import { fingerprintConfirmState, issueConfirmToken, redeemConfirmTokens } from "./_confirm-token";
import { slugifyProductTitle } from "./store-create-product-from-json";
import { saveProductPaymentRails } from "@/lib/store/product-payment-rails.server";

const TOOL_NAME = "admin_create_advanced_product";

const digitalTypeEnum = z.enum([
  "pdf",
  "ebook",
  "photo",
  "photo_pack",
  "audio",
  "video",
  "template",
  "font",
  "preset",
  "link",
  "license_code",
  "bundle",
]);

const paymentRailsSchema = z
  .object({
    hitpay: z.boolean(),
    whatsapp: z.boolean(),
    duitnow: z.boolean(),
  })
  .strict();

const rawInputShape = {
  title: z.string().trim().min(1).max(150),
  slug: z
    .string()
    .trim()
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "slug must be lowercase-kebab-case")
    .max(120)
    .optional(),
  product_type: z.enum(["physical", "digital", "free"]).default("physical"),
  price_cents: z.number().int().min(0),
  compare_at_price_cents: z.number().int().min(0).optional(),
  inventory_count: z.number().int().min(0).optional(),
  tier_restriction: z.enum(["none", "plus_only", "pro_only", "elite_only"]).default("none"),
  digital_download_url: z
    .string()
    .url()
    .max(2048)
    .refine((u) => /^https:\/\//i.test(u), "Digital download URL must be https://")
    .optional(),
  is_published: z.boolean().default(false),
  payment_rails: paymentRailsSchema.optional(),
  digital_type: digitalTypeEnum.optional(),
  description: z.string().trim().max(5000).optional(),
  category: z.string().trim().max(80).optional(),
  confirm_token: z.string().max(512).optional(),
};

export default defineTool({
  name: TOOL_NAME,
  title: "Admin: create advanced product (preview & confirm)",
  description:
    "Staff only (admin/super_admin/store_manager). Two-step creation of a private product draft with tier restriction, inventory, payment preferences, and digital assets. First call returns a plan and a 15-minute confirm_token; second call creates the draft. is_published requests a separate publication preview of the persisted product; creation approval never activates it.",
  inputSchema: rawInputShape,
  annotations: {
    readOnlyHint: false,
    destructiveHint: false,
    idempotentHint: false,
    openWorldHint: false,
  },
  handler: async (input: unknown, ctx) => {
    const strictValidator = z.object(rawInputShape).strict();
    const parsed = strictValidator.safeParse(input);
    if (!parsed.success) {
      return errorResult(
        `Invalid input: ${parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join(", ")} — check parameters`,
        "invalid_input",
      );
    }
    const val = parsed.data;

    const guard = await requireStaff(ctx, STORE_ROLES);
    if (!guard.ok) return guardStaffError(guard);

    const sb = supabaseServiceRole();

    // Mapping product_type -> product_kind
    let kind: "physical" | "digital_download" | "external_link";
    if (val.product_type === "digital") {
      kind = val.digital_type === "link" ? "external_link" : "digital_download";
    } else if (val.product_type === "free") {
      kind = val.digital_type || val.digital_download_url ? "digital_download" : "physical";
    } else {
      kind = "physical";
    }

    const effectivePriceCents = val.product_type === "free" ? 0 : val.price_cents;
    const isFree = val.product_type === "free" || effectivePriceCents === 0;
    const defaultRails = { hitpay: true, whatsapp: true, duitnow: true };
    const rails = val.payment_rails ?? defaultRails;

    // SSRF verification on digital_download_url if provided
    if (val.digital_download_url) {
      try {
        const { assertSafeUrl } = await import("@/lib/ssrf-guard.server");
        await assertSafeUrl(val.digital_download_url);
      } catch (err) {
        return errorResult(
          "Digital download URL cannot be fetched safely — provide a public HTTPS URL from a trusted host",
          "url_blocked",
        );
      }
    }

    const slug = val.slug || slugifyProductTitle(val.title);
    const previewState = {
      action: "create_advanced_product" as const,
      title: val.title,
      slug,
      product_type: val.product_type,
      product_kind: kind,
      price_cents: effectivePriceCents,
      compare_at_price_cents: val.compare_at_price_cents ?? null,
      inventory_count: val.inventory_count ?? 0,
      tier_restriction: val.tier_restriction,
      digital_download_url: val.digital_download_url ?? null,
      digital_type: val.digital_type ?? null,
      is_published: val.is_published,
      payment_rails: rails,
      description: val.description ?? null,
      category: val.category ?? null,
    };
    const fingerprint = fingerprintConfirmState(previewState);

    // Plan / Preview step
    if (!val.confirm_token) {
      const confirm_token = issueConfirmToken({
        actorId: guard.userId,
        tool: TOOL_NAME,
        target: slug,
        fingerprint,
      });
      return jsonResult(
        {
          mode: "preview",
          plan: previewState,
          confirm_token,
          publishes_product: false,
          next: `Review the draft-creation plan. Call ${TOOL_NAME} again with identical inputs and confirm_token to create it. Publication requires its own fresh preview and approval.`,
        },
        "advanced_product_plan",
      );
    }

    // Execution step: redeem confirm token
    const redeemed = await redeemConfirmTokens(sb, {
      actorId: guard.userId,
      tool: TOOL_NAME,
      entries: [{ token: val.confirm_token, target: slug, fingerprint }],
    });
    if (!redeemed.ok) {
      return errorResult(
        `Token expired or used — request a new plan (${redeemed.code})`,
        redeemed.code,
      );
    }

    const { createProductDraft, previewProductPublication, setVariants } =
      await import("@/lib/store/product-authority.server");
    const metadata: Record<string, unknown> = {
      tier_restriction: val.tier_restriction,
    };
    if (val.digital_type) {
      metadata.digital_type = val.digital_type;
    }
    if (val.digital_download_url && kind === "external_link") {
      metadata.external_url = val.digital_download_url;
    }
    if (val.category) {
      metadata.category = val.category;
    }

    const draftPayload: Record<string, unknown> = {
      title: val.title,
      slug,
      description: val.description,
      price_cents: effectivePriceCents,
      compare_at_price_cents: val.compare_at_price_cents,
      currency: "MYR",
      product_kind: kind,
      billing_model: isFree ? "free" : "one_time",
      ...(kind === "external_link" && val.digital_download_url
        ? { external_url: val.digital_download_url }
        : {}),
      metadata,
    };
    if (val.category) {
      draftPayload.category = val.category;
    }

    let row: any;
    try {
      row = await createProductDraft(draftPayload, { supabase: sb as never, userId: guard.userId });
    } catch (err: any) {
      return errorResult(
        `Could not create product draft: ${err?.message || "database error"} — check title and slug`,
        "product_create_failed",
      );
    }

    // The draft remains inactive until its requested rails and audit are confirmed.
    try {
      await saveProductPaymentRails(sb, guard.userId, row.id, rails);
    } catch {
      return errorResult(
        `Draft ${row.id} was created, but its payment rails could not be confirmed. It remains unpublished — reload the draft and review its rails before retrying.`,
        "product_rails_update_failed",
      );
    }

    if (val.inventory_count != null) {
      try {
        await setVariants(
          {
            productId: row.id,
            variants: [{ stock: val.inventory_count, price_cents: effectivePriceCents }],
          },
          { supabase: sb as never, userId: guard.userId },
        );
      } catch {
        return errorResult(
          `Draft ${row.id} was created, but its variants could not be confirmed. It remains unpublished — open the draft and retry saving its variants.`,
          "draft_variants_unconfirmed",
        );
      }
    }

    // Attach digital download asset if binary URL provided
    let attachedAsset: Record<string, unknown> | null = null;
    if (val.digital_download_url && kind === "digital_download") {
      try {
        const {
          DIGITAL_BUCKET,
          MAX_DIGITAL_ASSET_BYTES,
          buildDigitalAssetPath,
          digitalAssetExt,
          validateDigitalAssetFile,
          verifyDigitalAssetMagicBytes,
        } = await import("@/lib/store/digital-asset-upload");
        const { attachDigitalAsset } = await import("@/lib/store/product-authority.server");

        const fetchRes = await fetch(val.digital_download_url, {
          redirect: "error",
          signal: AbortSignal.timeout(60_000),
        });
        if (!fetchRes.ok) {
          throw new Error(`fetch failed with status ${fetchRes.status}`);
        }
        const buf = new Uint8Array(await fetchRes.arrayBuffer());
        if (buf.byteLength > MAX_DIGITAL_ASSET_BYTES) {
          throw new Error("File exceeds 200 MB limit");
        }
        const filename = decodeURIComponent(
          new URL(val.digital_download_url).pathname.split("/").pop() || "asset",
        );
        const ext = digitalAssetExt(filename);
        const check = validateDigitalAssetFile({
          filename: ext ? `file.${ext}` : filename,
          bytes: buf.byteLength,
        });
        if (!check.ok) throw new Error(check.message);
        const magicCheck = verifyDigitalAssetMagicBytes(ext, buf.subarray(0, 512));
        if (!magicCheck.ok) throw new Error(magicCheck.message);

        const assetPath = buildDigitalAssetPath(row.id, ext);
        const { error: upErr } = await sb.storage.from(DIGITAL_BUCKET).upload(assetPath, buf, {
          contentType: fetchRes.headers.get("content-type") || undefined,
          upsert: false,
        });
        if (upErr) throw new Error(upErr.message);

        attachedAsset = (await attachDigitalAsset(
          {
            productId: row.id,
            storage_path: assetPath,
            filename,
            mime: fetchRes.headers.get("content-type"),
            bytes: buf.byteLength,
          },
          { supabase: sb as never, userId: guard.userId },
        )) as Record<string, unknown>;
      } catch (attachErr: any) {
        console.warn(
          "[admin_create_advanced_product] digital asset attach skipped:",
          attachErr?.message,
        );
      }
    }

    // Fetched media and current payment settings were not part of creation approval.
    // The persisted draft must receive a new publication-specific confirmation.
    const publishedNow = false;
    let publicationPreview: Awaited<ReturnType<typeof previewProductPublication>> | undefined;
    let publishBlockedReason: string | undefined;
    if (val.is_published) {
      try {
        publicationPreview = await previewProductPublication(
          { productId: row.id },
          { supabase: sb as never, userId: guard.userId },
        );
      } catch {
        publishBlockedReason =
          "Draft created. Publication readiness is unavailable; request a fresh publication preview.";
      }
    }

    // Insert audit row into store_audit_log
    try {
      await sb.from("store_audit_log").insert({
        actor: guard.userId,
        action: "mcp.admin_create_advanced_product",
        entity: "products",
        entity_id: row.id,
        after: {
          id: row.id,
          title: val.title,
          slug: row.slug || slug,
          product_kind: kind,
          price_cents: effectivePriceCents,
          is_active: publishedNow,
          payment_rails: rails,
          digital_type: val.digital_type ?? null,
          tier_restriction: val.tier_restriction,
        },
      });
    } catch (auditErr: any) {
      console.warn("[admin_create_advanced_product] audit log write skipped:", auditErr?.message);
    }

    return jsonResult(
      {
        product_id: row.id,
        slug: row.slug || slug,
        status: publishedNow ? "published" : "draft",
        is_active: publishedNow,
        requires_publish_confirmation: val.is_published && !publishedNow,
        ...(publicationPreview ? { publication_preview: publicationPreview } : {}),
        ...(publishBlockedReason ? { publish_blocked_reason: publishBlockedReason } : {}),
        product_kind: kind,
        price_cents: effectivePriceCents,
        payment_rails: rails,
        digital_asset: attachedAsset ? { attached: true } : undefined,
        next: publishedNow
          ? "Product passed catalog truth checks and is live in the store catalog."
          : val.is_published
            ? "Draft created; attach required primary media and call store_publish_product_with_confirmation."
            : "Product draft created. Review and publish with store_publish_product_with_confirmation.",
      },
      "advanced_product",
    );
  },
});
