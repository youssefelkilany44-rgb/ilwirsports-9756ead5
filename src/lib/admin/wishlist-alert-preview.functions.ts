/**
 * Admin-only: preview and resend sample wishlist alert emails.
 *
 * Renders the three wishlist alert templates (back_in_stock, price_drop,
 * low_stock) with a stub product so an admin can verify layout, copy, and
 * the product link, then resend a sample to their own inbox.
 *
 * Every generated `productUrl` is validated by `isValidProductUrl` before
 * rendering / sending — the shared server-side guard in
 * `sendTransactionalEmailServer` re-checks it as a second line of defence.
 */
import * as React from "react";
import { z } from "zod";
import { render } from "@react-email/components";
import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { TEMPLATES } from "@/lib/email-templates/registry";
import { sendTransactionalEmailServer } from "@/lib/email/send.server";
import { assertProductUrl, productUrl } from "@/lib/product-urls";

export type WishlistAlertKind = "back_in_stock" | "price_drop" | "low_stock";

const TEMPLATE_BY_KIND: Record<WishlistAlertKind, string> = {
  back_in_stock: "wishlist-back-in-stock",
  price_drop: "wishlist-price-drop",
  low_stock: "wishlist-low-stock",
};

const KindSchema = z.enum(["back_in_stock", "price_drop", "low_stock"]);

async function assertAdmin(userId: string) {
  const { data } = await supabaseAdmin
    .from("user_roles")
    .select("role")
    .eq("user_id", userId)
    .in("role", ["admin"])
    .maybeSingle();
  if (!data) throw new Error("Admin access required");
}

function buildSampleData(kind: WishlistAlertKind, slug: string, title: string) {
  const url = productUrl(slug);
  // Guard: refuse to generate preview data with a bad URL — the same
  // invariant sendTransactionalEmailServer enforces at send time.
  assertProductUrl(url, "preview.productUrl");
  const base = {
    productTitle: title,
    productSlug: slug,
    productUrl: url,
    currency: "MYR" as const,
    unsubscribeUrl: "https://ilwirsports.app/wishlist/manage?token=preview",
  };
  switch (kind) {
    case "back_in_stock":
      return { ...base, newPrice: "MYR 129.00" };
    case "price_drop":
      return { ...base, oldPrice: "MYR 199.00", newPrice: "MYR 129.00" };
    case "low_stock":
      return { ...base, newPrice: "MYR 129.00", stockLeft: 3 };
  }
}

export interface PreviewResult {
  kind: WishlistAlertKind;
  templateName: string;
  subject: string;
  html: string;
  productUrl: string;
}

/** Render a wishlist alert email to HTML for admin preview. */
export const renderWishlistAlertPreview = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { kind: WishlistAlertKind; slug?: string; title?: string }) =>
    z
      .object({
        kind: KindSchema,
        slug: z.string().min(1).max(200).optional(),
        title: z.string().min(1).max(200).optional(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }): Promise<PreviewResult> => {
    const { userId } = context as { userId: string };
    await assertAdmin(userId);
    const slug = data.slug?.trim() || "sample-product";
    const title = data.title?.trim() || "Sample product";
    const templateName = TEMPLATE_BY_KIND[data.kind];
    const entry = TEMPLATES[templateName];
    if (!entry) throw new Error(`Template not found: ${templateName}`);
    const templateData = buildSampleData(data.kind, slug, title);
    const subject =
      typeof entry.subject === "function" ? entry.subject(templateData) : entry.subject;
    const html = await render(React.createElement(entry.component, templateData));
    await supabaseAdmin.from("wishlist_alert_preview_audit").insert({
      actor_user_id: userId,
      action: "preview",
      kind: data.kind,
      template_name: templateName,
      product_slug: slug,
      product_url: templateData.productUrl,
      recipient_email: null,
      result: "rendered",
    });
    return {
      kind: data.kind,
      templateName,
      subject,
      html,
      productUrl: templateData.productUrl,
    };
  });


export interface ResendResult {
  sent: boolean;
  reason?: string;
  messageId?: string;
  productUrl: string;
  templateName: string;
}

/** Send a sample wishlist alert to a chosen recipient (admin-only). */
export const sendWishlistAlertPreview = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    (d: {
      kind: WishlistAlertKind;
      recipientEmail: string;
      slug?: string;
      title?: string;
    }) =>
      z
        .object({
          kind: KindSchema,
          recipientEmail: z.string().email(),
          slug: z.string().min(1).max(200).optional(),
          title: z.string().min(1).max(200).optional(),
        })
        .parse(d),
  )
  .handler(async ({ data, context }): Promise<ResendResult> => {
    const { userId } = context as { userId: string };
    await assertAdmin(userId);
    const slug = data.slug?.trim() || "sample-product";
    const title = data.title?.trim() || "Sample product";
    const templateName = TEMPLATE_BY_KIND[data.kind];
    const templateData = buildSampleData(data.kind, slug, title);
    const result = await sendTransactionalEmailServer({
      templateName,
      recipientEmail: data.recipientEmail,
      idempotencyKey: `wishlist-preview:${data.kind}:${slug}:${Date.now()}`,
      templateData,
    });
    return {
      sent: result.sent,
      reason: result.sent ? undefined : result.reason,
      messageId: result.sent ? result.messageId : undefined,
      productUrl: templateData.productUrl,
      templateName,
    };
  });
