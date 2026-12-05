import { notifyAdmins } from "@/lib/notify-admins.server";

/**
 * Admin alert for a refund REQUEST (order appeal, participant payment request,
 * host-recorded refund owed). Alert only: it never moves money and never throws.
 * Refunds are settled by an admin in the HitPay dashboard, then recorded here.
 */
export type RefundRequestKind = "order_appeal" | "session_payment" | "host_request";

const COPY: Record<RefundRequestKind, { title: string; lead: string }> = {
  order_appeal: { title: "Refund requested: store order", lead: "A customer submitted a refund appeal on a store order." },
  session_payment: { title: "Refund requested: session payment", lead: "A player requested a refund on a session payment." },
  host_request: { title: "Refund owed: host request", lead: "A host recorded a refund owed on a session payment." },
};

export function refundRequestAlert(kind: RefundRequestKind, refId: string, reason?: string | null) {
  const copy = COPY[kind];
  const r = (reason ?? "").replace(/\s+/g, " ").trim().slice(0, 140);
  return {
    title: copy.title,
    body: `${copy.lead}${r ? ` Reason: ${r}` : ""} Review it and settle in the HitPay dashboard; no refund is issued automatically.`,
    url: kind === "order_appeal" ? `/admin/orders/${refId}` : "/admin/payments",
    dedupeKey: `admin_refund_request:${kind}:${refId}`,
  };
}

export async function notifyAdminsOfRefundRequest(
  kind: RefundRequestKind,
  refId: string,
  reason?: string | null,
): Promise<void> {
  try {
    const a = refundRequestAlert(kind, refId, reason);
    await notifyAdmins({
      title: a.title,
      body: a.body,
      url: a.url,
      dedupeKey: a.dedupeKey,
      event: "admin_refund_request",
      source: `refund-request.${kind}`,
      alsoEmail: true,
    });
  } catch (e) {
    console.warn("[refund-request-notify] admin alert failed", (e as Error).message);
  }
}
