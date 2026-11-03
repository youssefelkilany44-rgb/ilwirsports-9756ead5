/**
 * Store & Competition DuitNow receipt submission + AI OCR analysis (T014, T113).
 *
 * Accepts DuitNow proof in the private `manual-payments` bucket for `store`,
 * `flex_league`, and `team_league` orders (verified via `assertOrderRailAllowed`),
 * sets payment + order to `pending_review`, and runs an 8-second bounded AI vision
 * OCR scan. Timeout or gateway failure marks `receipt_status = 'ocr_failed'` while
 * keeping the payment reviewable by an admin. Never sets `paid`.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { supabaseAdmin } from "@/integrations/supabase/client.server";

export const analyzeDuitNowReceipt = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => z.object({ payment_id: z.string().uuid() }).strict().parse(input))
  .handler(async ({ data, context }) => {
    const { userId } = context as { userId: string };

    const { data: payment, error: paymentError } = await supabaseAdmin
      .from("payments")
      .select("id, user_id")
      .eq("id", data.payment_id)
      .maybeSingle();
    if (paymentError || !payment) throw new Error("[payment_not_found] Payment not found — refresh and retry");

    if (payment.user_id !== userId) {
      const { hasAdminAuthority } = await import("@/lib/require-admin.server");
      const { data: roles } = await supabaseAdmin.from("user_roles").select("role").eq("user_id", userId);
      const isAdmin = hasAdminAuthority((roles ?? []).map((r: any) => String(r.role)));
      if (!isAdmin) throw new Error("[payment_not_found] Payment not found — refresh and retry");
    }

    const { runDuitNowReceiptOcr } = await import("@/lib/duitnow-ocr.server");
    return runDuitNowReceiptOcr(payment.id, userId);
  });

const CreateDuitNowUploadSchema = z
  .object({
    order_id: z.string().uuid(),
    ext: z.string().regex(/^(png|jpe?g|webp|heic|heif)$/i).default("jpg"),
    guest_token: z.string().uuid().optional(),
  })
  .strict();

export const createDuitNowProofUploadUrl = createServerFn({ method: "POST" })
  .inputValidator((input: z.input<typeof CreateDuitNowUploadSchema>) => {
    const parsed = CreateDuitNowUploadSchema.safeParse(input);
    if (!parsed.success) {
      throw new Error(`[invalid_input] ${parsed.error.issues[0]?.message ?? "Invalid upload request"} — upload a PNG, JPG, WEBP, or HEIC receipt`);
    }
    return parsed.data;
  })
  .handler(async ({ data }) => {
    const { resolveOptionalRequestUserId, assertOrderBuyerAccess } =
      await import("@/lib/duitnow-ocr.server");
    const callerUserId = await resolveOptionalRequestUserId();
    const order = await assertOrderBuyerAccess({
      orderId: data.order_id,
      callerUserId,
      guestToken: data.guest_token ?? null,
    });
    if (order.status === "paid") {
      throw new Error("[already_paid] This order is already paid — no receipt upload needed");
    }
    const { assertOrderRailAllowed } = await import("@/lib/payment-rails.server");
    await assertOrderRailAllowed(order.id, "duitnow");

    const cleanExt = data.ext.toLowerCase();
    const filePath = `receipts/${order.id}/${crypto.randomUUID()}.${cleanExt}`;
    const { data: signed, error } = await supabaseAdmin.storage
      .from("manual-payments")
      .createSignedUploadUrl(filePath);
    if (error || !signed) {
      throw new Error(`[upload_grant_failed] ${error?.message ?? "Could not create upload URL"} — retry once`);
    }
    return {
      signedUrl: signed.signedUrl,
      file_path: signed.path ?? filePath,
      token: signed.token,
    };
  });

const SubmitDuitNowProofSchema = z
  .object({
    order_id: z.string().uuid(),
    file_path: z.string().trim().min(3).max(500),
    guest_token: z.string().uuid().optional(),
  })
  .strict();

export const submitDuitNowProof = createServerFn({ method: "POST" })
  .inputValidator((input: z.input<typeof SubmitDuitNowProofSchema>) => {
    const parsed = SubmitDuitNowProofSchema.safeParse(input);
    if (!parsed.success) {
      throw new Error(`[invalid_input] ${parsed.error.issues[0]?.message ?? "Invalid DuitNow proof payload"} — check order_id and file_path`);
    }
    return parsed.data;
  })
  .handler(async ({ data }) => {
    if (
      /^https?:\/\//i.test(data.file_path) ||
      data.file_path.includes("..") ||
      !/\.(png|jpe?g|webp|heic|heif)$/i.test(data.file_path)
    ) {
      throw new Error("[invalid_file_path] Receipt must be uploaded into the private manual-payments bucket — upload an image first");
    }

    const { resolveOptionalRequestUserId, assertOrderBuyerAccess, runDuitNowReceiptOcr } =
      await import("@/lib/duitnow-ocr.server");
    const callerUserId = await resolveOptionalRequestUserId();
    const order = await assertOrderBuyerAccess({
      orderId: data.order_id,
      callerUserId,
      guestToken: data.guest_token ?? null,
    });

    if (order.status === "paid") {
      throw new Error("[already_paid] Order is already paid — view your order confirmation");
    }

    const { assertOrderRailAllowed } = await import("@/lib/payment-rails.server");
    await assertOrderRailAllowed(order.id, "duitnow");

    // Confirm the object exists in the private `manual-payments` bucket and belongs to this order or user.
    const expectedOrderPrefix = `receipts/${order.id}/`;
    const expectedUserPrefix = order.user_id ? `${order.user_id}/${order.id}-` : null;
    if (
      !data.file_path.startsWith(expectedOrderPrefix) &&
      !(expectedUserPrefix && data.file_path.startsWith(expectedUserPrefix))
    ) {
      throw new Error("[invalid_file_path] Receipt path is not bound to this order — upload the receipt through checkout");
    }

    const slashIdx = data.file_path.lastIndexOf("/");
    const folder = slashIdx > 0 ? data.file_path.slice(0, slashIdx) : "";
    const objectName = slashIdx > 0 ? data.file_path.slice(slashIdx + 1) : data.file_path;
    const { data: listed, error: listErr } = await supabaseAdmin.storage
      .from("manual-payments")
      .list(folder, { search: objectName, limit: 10 });
    if (listErr || !(listed ?? []).some((obj: { name: string }) => obj.name === objectName)) {
      throw new Error("[receipt_missing] Uploaded receipt was not found in private storage — upload the screenshot and submit again");
    }

    const { data: paymentRow, error: payErr } = await supabaseAdmin
      .from("payments")
      .insert({
        user_id: order.user_id,
        order_id: order.id,
        provider: "duitnow",
        amount_cents: order.total_cents,
        currency: order.currency,
        status: "pending_review",
        provider_ref: data.file_path,
        receipt_status: "pending",
      } as any)
      .select("id")
      .single();
    if (payErr || !paymentRow) {
      throw new Error(`[payment_create_failed] ${payErr?.message ?? "Could not create manual payment"} — retry submission`);
    }

    const { error: orderUpdateErr } = await supabaseAdmin
      .from("orders")
      .update({ status: "pending_review" })
      .eq("id", order.id)
      .in("status", ["pending", "pending_review"]);
    if (orderUpdateErr) {
      throw new Error(`[order_update_failed] ${orderUpdateErr.message} — contact support if this persists`);
    }

    const { error: auditErr } = await supabaseAdmin.from("payment_audit_logs").insert({
      payment_id: paymentRow.id,
      actor_id: callerUserId ?? order.user_id,
      action: "receipt_submitted",
      previous_status: "pending",
      new_status: "pending_review",
      reason: "duitnow receipt submitted",
    } as any);
    if (auditErr) {
      console.warn("[duitnow-ocr] receipt_submitted audit failed", auditErr.message);
    }

    const ocrOutcome = await runDuitNowReceiptOcr(paymentRow.id, callerUserId ?? order.user_id);

    if (order.user_id) {
      const { error: custNotifyErr } = await supabaseAdmin.rpc("create_notification", {
        _user_id: order.user_id,
        _type: "payment_submitted",
        _title: "Receipt received — pending review",
        _body: "We've received your DuitNow receipt. An admin will confirm it shortly.",
        _link: "/orders",
      });
      if (custNotifyErr) {
        console.warn("[duitnow-ocr] buyer notification failed", custNotifyErr.message);
      }
    }

    try {
      const { ADMIN_AUTHORITY_ROLES } = await import("@/lib/admin-authority-roles");
      const { dedupeAdminRecipients } = await import("@/lib/admin-recipients");
      const { data: admins } = await supabaseAdmin
        .from("user_roles")
        .select("user_id, role")
        .in("role", ADMIN_AUTHORITY_ROLES);
      for (const adminId of dedupeAdminRecipients((admins ?? []) as Array<{ user_id: string; role: string }>)) {
        await supabaseAdmin.rpc("create_notification", {
          _user_id: adminId,
          _type: "payment_to_review",
          _title: "New DuitNow receipt to review",
          _body: `Order ${order.id.slice(0, 8)} (${order.currency} ${(order.total_cents / 100).toFixed(2)}) is awaiting verification.`,
          _link: "/admin/payments",
        });
      }
    } catch (notifyErr) {
      console.warn("[duitnow-ocr] admin notification failed", (notifyErr as Error).message);
    }

    return {
      payment_id: paymentRow.id,
      receipt_status: ocrOutcome.receipt_status,
      confidence: ocrOutcome.confidence,
    };
  });
