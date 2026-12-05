/**
 * Owner decision: refunds are issued ONLY in the HitPay dashboard. The in-app
 * HitPay refund call is off unless HITPAY_API_REFUNDS_ENABLED=true is set on the
 * server. It is unset in production. Record a dashboard refund with
 * recordDashboardRefund ("Mark as refunded") instead.
 */
export function hitpayApiRefundsEnabled(): boolean {
  return process.env.HITPAY_API_REFUNDS_ENABLED === "true";
}

export const REFUND_DASHBOARD_ONLY_MESSAGE =
  'REFUND_DASHBOARD_ONLY: refunds are issued in the HitPay dashboard, not from here. Issue the refund there, then use "Mark as refunded" with the HitPay refund reference to record it.';
