// LES guest order server functions. All money math happens in the RPCs
// (service_role); the client never sets prices. Rate-limited on the server.
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import type { Json } from "@/integrations/supabase/types";

const ContactSchema = z.object({
  guest_email: z.string().email().max(200),
  guest_token: z.string().uuid(),
  shipping_name: z.string().max(120).default(""),
  shipping_phone: z.string().max(40).default(""),
  shipping_address: z.string().max(300).default(""),
  shipping_city: z.string().max(120).default(""),
  shipping_postcode: z.string().max(20).default(""),
  shipping_country: z.string().max(8).default("MY"),
  delivery_method: z.enum(["delivery", "pickup"]).default("delivery"),
  notes: z.string().max(500).default(""),
  lines: z
    .array(
      z.object({
        product_id: z.string().uuid(),
        variant_id: z.string().uuid().nullable().optional(),
        quantity: z.number().int().min(1).max(99),
        // A custom line must carry real measurements; " / cm" is not an order.
        custom_label: z
          .string()
          .max(200)
          .optional()
          .refine((v) => v === undefined || v.trim() === "" || /\d+\s*x\s*\d+/.test(v), {
            message: "custom_size_required",
          }),
      }),
    )
    .min(1)
    .max(50),
});

export const createLesWhatsappOrder = createServerFn({ method: "POST" })
  // Throw the code, not the Zod payload: the framework serializes whatever we
  // throw, and a raw issue array must never reach a customer screen.
  .inputValidator((input: unknown) => {
    const parsed = ContactSchema.safeParse(input);
    if (parsed.success) return parsed.data;
    const codes = parsed.error.issues.map((i) => i.message);
    if (codes.includes("custom_size_required")) throw new Error("custom_size_required");
    throw new Error("invalid_order_details");
  })
  .handler(async ({ data }) => {
    const { checkRateLimit } = await import("@/lib/rate-limit.server");
    const rl = checkRateLimit(`les_order:${data.guest_email}`, { limit: 10, windowMs: 60_000 });
    if (!rl.ok) throw new Error("Too many attempts. Please try again in a minute.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: result, error } = await supabaseAdmin.rpc("les_create_whatsapp_order_v1", {
      _guest_email: data.guest_email,
      _guest_token: data.guest_token,
      _shipping_name: data.shipping_name,
      _shipping_phone: data.shipping_phone,
      _shipping_address: data.shipping_address,
      _shipping_city: data.shipping_city,
      _shipping_postcode: data.shipping_postcode,
      _shipping_country: data.shipping_country,
      _delivery_method: data.delivery_method,
      _notes: data.notes,
      _lines: data.lines,
    });
    if (error) {
      console.error("[LES] create order RPC failed:", error.message, error.details ?? "", error.hint ?? "");
      // Known RPC raise codes are safe, actionable messages (no SQL internals).
      const known = /^(guest_email_required|guest_token_required|order_lines_required|shipping_address_required|product_unavailable|whatsapp_rail_disabled|product_variant_missing)/;
      const msg = typeof error.message === "string" ? error.message : "";
      if (known.test(msg)) throw new Error(msg);
      throw new Error("Your order could not be placed. Please try WhatsApp instead.");
    }
    return result;
  });

const LookupSchema = z.object({
  order_ref: z.string().min(4).max(12),
  contact: z.string().min(5).max(200),
});

export const lookupLesGuestOrder = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => LookupSchema.parse(input))
  .handler(async ({ data }) => {
    const { checkRateLimit } = await import("@/lib/rate-limit.server");
    const rl = checkRateLimit(`les_lookup:${data.contact}`, { limit: 5, windowMs: 60_000 });
    if (!rl.ok) throw new Error("Too many attempts. Please try again in a minute.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: result, error } = await supabaseAdmin.rpc("les_lookup_guest_order_v1", {
      _order_ref: data.order_ref,
      _contact: data.contact,
    });
    if (error) throw new Error("Lookup failed. Please try again.");
    // The RPC answers one jsonb object (or null when nothing matches); the
    // orders page renders a list, so normalise to a single-row array and give
    // the row the field names the UI and the receipt path expect.
    const row = (Array.isArray(result) ? result[0] : result) as {
      order_id: string;
      guest_token?: string | null;
      order_ref?: string;
      status: string;
      payment_method?: string | null;
      subtotal_cents: number;
      shipping_cents: number;
      total_cents: number;
      currency: string;
      created_at: string;
      items?: Json[];
    } | null | undefined;
    if (!row) return [];
    return [
      {
        order_id: row.order_id,
        guest_token: row.guest_token ?? null,
        ref: row.order_ref ?? String(row.order_id ?? "").slice(0, 8).toUpperCase(),
        status: row.status,
        payment_method: row.payment_method ?? null,
        subtotal_cents: row.subtotal_cents,
        shipping_cents: row.shipping_cents,
        total_cents: row.total_cents,
        currency: row.currency,
        created_at: row.created_at,
        items: row.items ?? [],
      },
    ];
  });

const ReceiptSchema = z.object({
  order_id: z.string().uuid(),
  guest_token: z.string().uuid(),
});

export const getLesGuestOrderReceipt = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => ReceiptSchema.parse(input))
  .handler(async ({ data }) => {
    const { checkRateLimit } = await import("@/lib/rate-limit.server");
    const rl = checkRateLimit(`les_receipt:${data.order_id}`, { limit: 30, windowMs: 60_000 });
    if (!rl.ok) throw new Error("Too many attempts. Please try again in a minute.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: order, error } = await supabaseAdmin
      .from("orders")
      .select("id, status, payment_method, subtotal_cents, shipping_cents, total_cents, currency, created_at, guest_expires_at, shipping_name, shipping_city, order_items(id, product_title, variant_label, unit_price_cents, quantity)")
      .eq("id", data.order_id)
      .eq("guest_token", data.guest_token)
      .eq("store_slug", "littleegyptshop")
      .maybeSingle();
    if (error || !order) throw new Error("Receipt lookup failed. Please try again.");
    // Shape matches the receipt UI: order header (with derived ref + payment
    // label) plus its line items.
    return {
      order: {
        id: order.id,
        ref: order.id.slice(0, 8).toUpperCase(),
        status: order.status,
        payment_status: order.payment_method ?? "pending",
        currency: order.currency,
        subtotal_cents: order.subtotal_cents,
        shipping_cents: order.shipping_cents,
        total_cents: order.total_cents,
        created_at: order.created_at,
        shipping_name: order.shipping_name,
        shipping_city: order.shipping_city,
      },
      items: order.order_items ?? [],
    };
  });
