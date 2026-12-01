import { supabaseAdmin } from "@/integrations/supabase/client.server";
import * as staffGuard from "@/lib/staff-guard.server";
import { notifyCustomerBestEffort } from "@/lib/notify-best-effort";
import { restockOrderItemsOrThrow } from "@/lib/restock-reconciliation.server";
import { ADMIN_AUTHORITY_ROLES } from "@/lib/admin-authority-roles";
import { dedupeAdminRecipients } from "@/lib/admin-recipients";

import { finishManualPaymentApproval } from "@/lib/admin-order-paid.server";
export { markOrderPaidWithFallback } from "@/lib/admin-order-paid.server";

export function assertManualPaymentApproval(
  payment: {
    provider?: string | null;
    status?: string | null;
    provider_ref?: string | null;
    order_id?: string | null;
    amount_cents?: number | null;
    currency?: string | null;
  },
  order: { status?: string | null; total_cents?: number | null; currency?: string | null } | null,
): void {
  const isManualProvider = payment.provider === "duitnow" || payment.provider === "whatsapp";
  if (
    !isManualProvider ||
    payment.status !== "pending_review" ||
    !payment.provider_ref?.trim() ||
    !payment.order_id ||
    order?.status !== "pending_review" ||
    typeof payment.amount_cents !== "number" ||
    !Number.isInteger(payment.amount_cents) ||
    payment.amount_cents <= 0 ||
    payment.amount_cents !== order.total_cents ||
    payment.currency !== order.currency
  ) {
    throw new Error("Receipt and payment/order amount must be verified before approval");
  }
}

export async function updatePaymentStatusCore(
  data: {
    id: string;
    status: "pending" | "succeeded" | "failed" | "refunded" | "pending_review";
    provider_ref?: string;
    restock?: boolean;
  },
  context: { userId: string; supabase: any; providerRefundVerified?: boolean },
): Promise<{ ok: true }> {
  const { userId } = context;
  await staffGuard.assertStaff(userId, ["admin", "store_manager"]);
  if (data.status === "succeeded" || data.status === "refunded") {
    await staffGuard.assertStaff(userId, ["admin"]);
  }
  // Read the prior status first so the write below is a compare-and-set.
  // Without it, two staff refunding at once — or one double-click — each ran
  // the refund side effects (restock, commission reversal) a second time.
  const { data: priorPayment, error: priorError } = await supabaseAdmin
    .from("payments")
    .select("status, provider, provider_ref, order_id, user_id, amount_cents, currency")
    .eq("id", data.id)
    .maybeSingle();
  if (priorError) throw new Error(priorError.message);
  if (!priorPayment) throw new Error("This payment could not be found.");
  const previousStatus = (priorPayment as any).status as typeof data.status;
  if(data.status==="succeeded"&&priorPayment.order_id&&["duitnow","whatsapp"].includes(String(priorPayment.provider))){
    const {data:bound,error:boundError}=await supabaseAdmin.from("orders").select("payment_mode,commerce_quote").eq("id",priorPayment.order_id).maybeSingle();
    if(boundError)throw Error(boundError.message);
    if(bound?.commerce_quote!=null){
      if(data.provider_ref!==undefined)throw Error("Receipt reference cannot be replaced during approval");
      const {data:approved,error}=await (supabaseAdmin.rpc as any)("approve_store_manual_payment_v1",{p_payment_id:data.id,p_actor:userId});
      if(error||approved?.ok!==true||approved.mode!==bound.payment_mode)throw Error("Manual approval not confirmed; reconcile order before retrying");
      if(approved.created===true&&approved.mode==="live"){
        try{
          const {recordStoreEvent}=await import("@/lib/store-events.server");
          await recordStoreEvent({event:"payment_success",order_id:priorPayment.order_id,user_id:priorPayment.user_id??null,amount_cents:priorPayment.amount_cents??null,currency:priorPayment.currency??null,mode:"live",event_id:priorPayment.order_id});
        }catch{console.warn("Store manual approval committed; analytics event unavailable.");}
        try{
          const {fulfilOrderCompetitionEntitlement}=await import("@/lib/order-paid-fulfilment.server");
          await fulfilOrderCompetitionEntitlement(priorPayment.order_id, null, data.id, userId);
        }catch{console.warn("Store manual approval committed; competition entitlement convergence skipped.");}
        try{
          const [{dispatchServerPurchaseConversions},{catalogVariantItemId}]=await Promise.all([
            import("@/lib/commerce-capi.server"),
            import("@/lib/store-catalog-event-id"),
          ]);
          const [{data:ordRow},{data:itemRows}]=await Promise.all([
            (supabaseAdmin as any).from("orders").select("id,user_id,total_cents,currency,guest_email,shipping_phone,attribution").eq("id",priorPayment.order_id).maybeSingle(),
            (supabaseAdmin as any).from("order_items").select("variant_id,product_variants(product_id)").eq("order_id",priorPayment.order_id),
          ]);
          const contentIds: string[] = Array.isArray(itemRows)
            ? itemRows
                .map((r: any) => {
                  const vid = String(r?.variant_id ?? "").trim();
                  const pid = String(r?.product_variants?.product_id ?? "").trim();
                  return (pid && vid ? catalogVariantItemId(pid, vid) : vid) || "";
                })
                .filter((id): id is string => Boolean(id))
            : [];
          let buyerEmail: string | null = ordRow?.guest_email ?? null;
          if (!buyerEmail && ordRow?.user_id) {
            try {
              const { data: u } = await supabaseAdmin.auth.admin.getUserById(String(ordRow.user_id));
              buyerEmail = u?.user?.email ?? null;
            } catch (emailErr) {
              console.warn("Store manual approval CAPI email lookup skipped.", emailErr);
            }
          }
          const attr=(ordRow?.attribution??{}) as Record<string,any>;
          await dispatchServerPurchaseConversions({
            orderId:priorPayment.order_id,
            value:Number(ordRow?.total_cents??priorPayment.amount_cents??0)/100,
            currency:String(ordRow?.currency??priorPayment.currency??"MYR"),
            email:buyerEmail,
            phone:ordRow?.shipping_phone??null,
            externalId:ordRow?.user_id??priorPayment.user_id??null,
            fbc:typeof attr.fbc==="string"?attr.fbc:null,
            fbp:typeof attr.fbp==="string"?attr.fbp:null,
            ttclid:typeof attr.ttclid==="string"?attr.ttclid:null,
            ttp:typeof attr.ttp==="string"?attr.ttp:null,
            contentIds,
            eventSourceUrl:"https://ilwirsports.app/checkout/success",
          });
        }catch{console.warn("Store manual approval committed; server CAPI dispatch skipped.");}
        try{await notifyCustomerBestEffort(supabaseAdmin as any,{userId:priorPayment.user_id??null,type:"payment_update",title:"Payment succeeded",body:"Your payment was marked as succeeded.",link:"/orders",logTag:"storeManualApproval"});}catch{console.warn("Store manual approval committed; customer notification unavailable.");}
      }
      return {ok:true};
    }
  }
  if (previousStatus === data.status) {
    // The payment CAS may have won while the subsequent order update failed.
    // Reconcile ONLY a receipt-bound manual payment; do not touch a closed
    // order or invent a new provider success on retry.
    if (
      data.status === "succeeded" &&
      (String(priorPayment.provider) === "duitnow" ||
        String(priorPayment.provider) === "whatsapp") &&
      priorPayment.order_id
    ) {
      const { data: pendingOrder, error: pendingErr } = await supabaseAdmin
        .from("orders")
        .select("status, total_cents, currency")
        .eq("id", priorPayment.order_id)
        .maybeSingle();
      if (pendingErr) throw new Error(pendingErr.message);
      if (pendingOrder?.status === "paid") {
        // A prior approval may have paid the order before fulfilment failed.
        // Recheck the original manual evidence before converging that effect.
        assertManualPaymentApproval(
          { ...priorPayment, status: "pending_review" },
          { ...pendingOrder, status: "pending_review" },
        );
        const { fulfilOrderCompetitionEntitlement } =
          await import("@/lib/order-paid-fulfilment.server");
        await fulfilOrderCompetitionEntitlement(priorPayment.order_id, null, data.id, userId);
        return { ok: true };
      }
      assertManualPaymentApproval({ ...priorPayment, status: "pending_review" }, pendingOrder);
      await finishManualPaymentApproval(priorPayment, userId);
      if (priorPayment.user_id) {
        await notifyCustomerBestEffort(supabaseAdmin as any, {
          userId: priorPayment.user_id,
          type: "payment_update",
          title: "Payment succeeded",
          body: "Your payment was marked as succeeded.",
          link: "/orders",
          logTag: "updatePaymentStatus",
        });
        try {
          const { notifyUsers } = await import("@/lib/notify.server");
          await notifyUsers({
            userIds: [priorPayment.user_id],
            category: "general",
            title: "Payment succeeded",
            body: "Your payment was marked as succeeded.",
            url: "/orders",
            source: "admin.updatePaymentStatus",
            dedupeKey: `payment_status:${data.id}:succeeded`,
          });
        } catch (e) {
          console.warn("[updatePaymentStatus] retry notify failed", (e as Error).message);
        }
      }
      return { ok: true };
    }
    throw new Error(`This payment is already marked ${data.status}. No change was made.`);
  }
  if (
    previousStatus === "refunded" ||
    (previousStatus === "succeeded" && data.status !== "refunded")
  ) {
    throw new Error("Verified payment state cannot be changed by a staff status edit");
  }
  if (
    data.provider_ref !== undefined &&
    !(data.status === "refunded" && context.providerRefundVerified === true)
  ) {
    throw new Error("Receipt reference is immutable through payment status edits");
  }
  if (data.status === "succeeded") {
    if (data.provider_ref !== undefined)
      throw new Error("Receipt reference cannot be replaced during approval");
    if (!priorPayment.order_id)
      throw new Error("Receipt and payment/order amount must be verified before approval");
    const { data: order, error: orderError } = await supabaseAdmin
      .from("orders")
      .select("status, total_cents, currency")
      .eq("id", priorPayment.order_id)
      .maybeSingle();
    if (orderError) throw new Error(orderError.message);
    assertManualPaymentApproval(priorPayment, order);
  }
  if (data.status === "refunded" && context.providerRefundVerified !== true) {
    throw new Error("Refunds require the verified provider refund workflow");
  }
  const update: any = { status: data.status };
  // provider_ref is the ORIGINAL purchase receipt/payment request. The
  // refund reference lives in refund_requests, never overwrites this row.
  const { data: payment, error } = await supabaseAdmin
    .from("payments")
    .update(update)
    .eq("id", data.id)
    .eq("status", previousStatus)
    .select("order_id, user_id, amount_cents, currency")
    .maybeSingle();
  if (error) throw new Error(error.message);
  // CAS lost: someone else changed this payment between the read and write.
  if (!payment) {
    throw new Error("This payment was changed by someone else. Reload before trying again.");
  }
  // Durable "who did what" record for every staff-driven money transition,
  // matching what the HitPay webhook already writes for provider-driven ones.
  try {
    const { logPaymentAudit } = await import("@/lib/payment-audit.server");
    await logPaymentAudit({
      payment_id: data.id,
      actor_id: userId,
      action: "admin_payment_status_change",
      previous_status: previousStatus,
      new_status: data.status,
      reason: data.restock ? "staff update (restock requested)" : "staff update",
    });
  } catch (e) {
    console.warn("[updatePaymentStatus] audit write failed", (e as Error).message);
  }
  let restockError: Error | null = null;
  // auto-sync order status when payment succeeds/refunds
  if (payment?.order_id) {
    if (data.status === "succeeded") {
      await finishManualPaymentApproval(payment, userId);
    } else if (data.status === "refunded") {
      // Read the order's current status BEFORE flipping to refunded so we know
      // whether stock was ever consumed (only paid/packed decremented it).
      const { data: ordPrev, error: ordPrevError } = await supabaseAdmin
        .from("orders")
        .select("status")
        .eq("id", payment.order_id)
        .maybeSingle();
      if (ordPrevError || !ordPrev) {
        restockError = new Error(
          `ORDER_RESTOCK_RECONCILIATION_REQUIRED: could not read the order before refund settlement (${ordPrevError?.message ?? "order not found"}).`,
        );
      } else {
        const { error: orderStatusError } = await supabaseAdmin
          .from("orders")
          .update({ status: "refunded" })
          .eq("id", payment.order_id);
        if (orderStatusError) {
          restockError = new Error(
            `ORDER_RESTOCK_RECONCILIATION_REQUIRED: payment was refunded but order status could not be updated (${orderStatusError.message}).`,
          );
        }

        // Opt-in restock (Shopify-style): only when asked AND the units were
        // actually consumed and not yet shipped (paid/packed). Shipped/delivered
        // refunds do NOT auto-restock — the goods are with the customer; an admin
        // restocks manually once they physically return. Latched in the RPC.
        const prevOrdStatus = (ordPrev as any).status as string;
        if (
          !restockError &&
          data.restock &&
          (prevOrdStatus === "paid" || prevOrdStatus === "packed")
        ) {
          try {
            await restockOrderItemsOrThrow(supabaseAdmin as any, {
              orderId: payment.order_id,
              actorUserId: userId,
              source: "refund",
            });
          } catch (e) {
            restockError = e instanceof Error ? e : new Error(String(e));
            console.error(
              "[updatePaymentStatus] restock reconciliation required",
              restockError.message,
            );
          }
        }
      }
      // Refund-aware commission: insert idempotent negative reversal row so
      // organizer_earnings + next payout batch reflect the refund.
      try {
        await supabaseAdmin.rpc("create_order_refund_reversal" as any, {
          _order_id: payment.order_id,
        });
      } catch (e) {
        const msg = (e as Error)?.message ?? "unknown";
        console.warn("[adminUpdatePayment] reversal failed", msg);
        // Best-effort alert pipeline — never block the refund itself.
        let recipients: string[] = [];
        try {
          const { data: admins } = await supabaseAdmin
            .from("user_roles")
            .select("user_id, role")
            .in("role", ADMIN_AUTHORITY_ROLES);
          recipients = dedupeAdminRecipients(
            (admins ?? []) as Array<{ user_id: string; role: string }>,
          );
          if (recipients.length) {
            await supabaseAdmin.from("notifications").insert(
              recipients.map((uid: string) => ({
                user_id: uid,
                type: "admin.reversal_failure",
                title: "Refund reversal failed",
                body: `Order ${payment.order_id} was refunded but the commission reversal did not write. Organizer earnings may overstate. Reason: ${msg}`,
                link: "/admin",
              })) as any,
            );
          }
        } catch (notifyErr) {
          console.warn("[adminUpdatePayment] alert notify failed", notifyErr);
        }
        try {
          const { writeAdminAudit } = await import("@/lib/admin-audit.server");
          await writeAdminAudit({
            actorUserId: userId,
            action: "order.reversal_failed",
            targetTable: "orders",
            targetId: payment.order_id,
            before: null,
            after: null,
            metadata: { paymentId: data.id, reason: msg },
          });
        } catch (auditErr) {
          console.warn("[adminUpdatePayment] alert audit failed", auditErr);
        }
        // Email alert — best effort, respects per-admin opt-out.
        try {
          const { sendTransactionalEmailServer } = await import("@/lib/email/send.server");
          const { data: optRows } = await supabaseAdmin
            .from("profiles_private")
            .select("id, notif_reversal_failure_email")
            .in("id", recipients);
          const optedOut = new Set(
            (optRows ?? [])
              .filter((r: any) => r.notif_reversal_failure_email === false)
              .map((r: any) => r.id as string),
          );
          const targets = recipients.filter((uid: string) => !optedOut.has(uid));
          for (const uid of targets) {
            try {
              const { data: u } = await (supabaseAdmin as any).auth.admin.getUserById(uid);
              const email = u?.user?.email;
              if (!email) continue;
              await sendTransactionalEmailServer({
                templateName: "reversal-failure-alert",
                recipientEmail: email,
                idempotencyKey: `reversal-fail-${payment.order_id}`,
                templateData: {
                  orderId: payment.order_id,
                  paymentId: data.id,
                  reason: msg,
                  adminUrl: "https://ilwirsports.app/admin",
                },
              });
            } catch (perUserErr) {
              console.warn("[adminUpdatePayment] alert email failed", perUserErr);
            }
          }
        } catch (emailErr) {
          console.warn("[adminUpdatePayment] alert email pipeline failed", emailErr);
        }
      }
    }
  }
  if (payment?.user_id) {
    // Same rule as cancelOrder: the payment row above is already written;
    // a failed notification must degrade to a log, never a 500.
    await notifyCustomerBestEffort(supabaseAdmin as any, {
      userId: payment.user_id as string,
      type: "payment_update",
      title: `Payment ${data.status}`,
      body: `Your payment was marked as ${data.status}.`,
      link: "/orders",
      logTag: "updatePaymentStatus",
    });
    try {
      const { notifyUsers } = await import("@/lib/notify.server");
      await notifyUsers({
        userIds: [payment.user_id as string],
        category: "general",
        title: `Payment ${data.status}`,
        body: `Your payment was marked as ${data.status}.`,
        url: "/orders",
        source: "admin.updatePaymentStatus",
        dedupeKey: `payment_status:${data.id}:${data.status}`,
      });
    } catch (e) {
      console.warn("[updatePaymentStatus] notify failed", (e as Error).message);
    }
  }
  if (restockError) throw restockError;
  return { ok: true };
}
