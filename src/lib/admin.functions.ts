import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { supabaseAdmin } from "@/integrations/supabase/client.server";

async function assertAdmin(supabase: any, userId: string) {
  const { data, error } = await supabase
    .from("user_roles")
    .select("role")
    .eq("user_id", userId)
    .eq("role", "admin")
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) throw new Error("Admin access required");
}

export const listPendingManualPayments = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context as any;
    await assertAdmin(supabase, userId);

    const { data: payments, error } = await supabaseAdmin
      .from("payments")
      .select(
        "id, order_id, user_id, amount_cents, currency, provider_ref, status, created_at, orders:order_id(id, status, shipping_name, shipping_phone, shipping_address, shipping_city, shipping_postcode, shipping_country, total_cents, currency, notes, order_items(id, quantity, product_title, variant_label, unit_price_cents))",
      )
      .eq("provider", "duitnow")
      .eq("status", "pending_review")
      .order("created_at", { ascending: false });
    if (error) throw new Error(error.message);

    // Sign each receipt
    const results = await Promise.all(
      (payments ?? []).map(async (p: any) => {
        let receipt_url: string | null = null;
        if (p.provider_ref) {
          const { data: signed } = await supabaseAdmin.storage
            .from("manual-payments")
            .createSignedUrl(p.provider_ref, 60 * 30);
          receipt_url = signed?.signedUrl ?? null;
        }
        return { ...p, receipt_url };
      }),
    );
    return results;
  });

export const approveManualPayment = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { payment_id: string }) =>
    z.object({ payment_id: z.string().uuid() }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as any;
    await assertAdmin(supabase, userId);

    const { data: payment } = await supabaseAdmin
      .from("payments")
      .select("id, order_id, user_id, amount_cents, currency")
      .eq("id", data.payment_id)
      .maybeSingle();
    if (!payment) throw new Error("Payment not found");

    const { error: pErr } = await supabaseAdmin
      .from("payments")
      .update({ status: "succeeded" })
      .eq("id", payment.id);
    if (pErr) throw new Error(pErr.message);

    const { error: oErr } = await supabaseAdmin
      .from("orders")
      .update({ status: "paid" })
      .eq("id", payment.order_id!);
    if (oErr) throw new Error(oErr.message);

    await supabaseAdmin.rpc("create_notification", {
      _user_id: payment.user_id,
      _type: "payment_approved",
      _title: "Payment approved ✅",
      _body: `Your DuitNow payment has been verified. Your order is being prepared.`,
      _link: `/orders`,
    });

    return { ok: true };
  });

export const rejectManualPayment = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { payment_id: string; reason?: string }) =>
    z
      .object({ payment_id: z.string().uuid(), reason: z.string().max(300).optional() })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as any;
    await assertAdmin(supabase, userId);

    const { data: payment } = await supabaseAdmin
      .from("payments")
      .select("id, order_id, user_id")
      .eq("id", data.payment_id)
      .maybeSingle();
    if (!payment) throw new Error("Payment not found");

    await supabaseAdmin
      .from("payments")
      .update({ status: "failed" })
      .eq("id", payment.id);

    await supabaseAdmin
      .from("orders")
      .update({ status: "pending" })
      .eq("id", payment.order_id!);

    await supabaseAdmin.rpc("create_notification", {
      _user_id: payment.user_id,
      _type: "payment_rejected",
      _title: "Payment needs another look",
      _body: data.reason
        ? `Your receipt was not accepted: ${data.reason}. Please re-upload.`
        : "Your receipt was not accepted. Please re-upload a clearer image.",
      _link: `/orders`,
    });

    return { ok: true };
  });

// DuitNow QR management
const QR_KEY = "duitnow-qr.png";

export const getDuitnowQrUrl = createServerFn({ method: "GET" }).handler(async () => {
  const { data } = supabaseAdmin.storage.from("store-assets").getPublicUrl(QR_KEY);
  return { url: data.publicUrl ? `${data.publicUrl}?v=${Date.now()}` : null };
});

export const getDuitnowQrUploadUrl = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context as any;
    await assertAdmin(supabase, userId);
    const { data, error } = await supabaseAdmin.storage
      .from("store-assets")
      .createSignedUploadUrl(QR_KEY, { upsert: true } as any);
    if (error) throw new Error(error.message);
    return { signedUrl: data.signedUrl, path: data.path, token: data.token };
  });
