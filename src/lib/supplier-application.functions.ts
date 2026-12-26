import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

/**
 * Supplier applications submitted from /suppliers.
 *
 * Saves the application in `supplier_applications` (service-role write; the
 * table has RLS on and no public policies) and notifies the admin team
 * (in-app + email, best effort) so the owner never misses a new enquiry.
 * Submitting is an enquiry only: no payment and no commitment.
 */

const EMAIL_PATTERN = /^[^@ ]+@[^@. ]+([.][^@. ]{2,})+$/;

const SupplierApplicationSchema = z.object({
  language: z.enum(["en", "ar"]),
  company_name: z.string().trim().min(1).max(160),
  contact_person: z.string().trim().min(1).max(160),
  email: z.string().trim().max(254).regex(EMAIL_PATTERN),
  phone: z.string().trim().min(1).max(60),
  website: z.string().trim().max(400).optional().default(""),
  country_city: z.string().trim().min(1).max(160),
  authorised_brands: z.string().trim().min(1).max(1000),
  product_catalogue: z.string().trim().min(1).max(1500),
  stock_location: z.string().trim().min(1).max(160),
  shipping_destinations: z.string().trim().min(1).max(500),
  dispatch_time: z.number().int().min(1).max(365),
  returns_address: z.string().trim().min(1).max(600),
  proposed_prices: z.string().trim().min(1).max(1500),
  minimum_order: z.string().trim().min(1).max(300),
  shipping_cost: z.string().trim().min(1).max(800),
  returns_damaged_goods_policy: z.string().trim().min(1).max(1000),
  stock_update_method: z.string().trim().min(1).max(800),
  notes: z.string().trim().max(2000).optional().default(""),
  image_use_consent: z.literal(true),
});

export type SupplierApplicationInput = z.infer<typeof SupplierApplicationSchema>;

export const submitSupplierApplication = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => SupplierApplicationSchema.parse(input))
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: saved, error } = await (supabaseAdmin as any)
      .from("supplier_applications")
      .insert({
        company_name: data.company_name,
        contact_person: data.contact_person,
        email: data.email,
        phone: data.phone,
        website: data.website || null,
        country_city: data.country_city,
        authorised_brands: data.authorised_brands,
        product_catalogue: data.product_catalogue,
        stock_location: data.stock_location,
        shipping_destinations: data.shipping_destinations,
        dispatch_time: data.dispatch_time,
        returns_address: data.returns_address,
        proposed_prices: data.proposed_prices,
        minimum_order: data.minimum_order,
        shipping_cost: data.shipping_cost,
        returns_damaged_goods_policy: data.returns_damaged_goods_policy,
        stock_update_method: data.stock_update_method,
        notes: data.notes || null,
        language: data.language,
        image_use_consent: data.image_use_consent,
      })
      .select("id")
      .single();

    if (error) throw new Error(error.message);

    const id = Number(saved?.id ?? 0);
    try {
      const { notifyAdmins } = await import("@/lib/notify-admins.server");
      await notifyAdmins({
        title: "New supplier application",
        body: `${data.company_name} (${data.country_city}) — ${data.contact_person} · ${data.email}`,
        url: "/suppliers",
        dedupeKey: `supplier_application:${id}`,
        event: "supplier_application",
        source: "suppliers-page",
        alsoEmail: true,
      });
    } catch {
      /* best effort: the saved application is the source of truth */
    }

    return { ok: true as const, id };
  });
