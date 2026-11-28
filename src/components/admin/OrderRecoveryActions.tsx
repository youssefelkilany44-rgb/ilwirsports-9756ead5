import { OrderFulfilmentRecovery } from "@/components/admin/payments/OrderFulfilmentRecovery";
import { LicenseCodeRecovery } from "@/components/admin/payments/LicenseCodeRecovery";
import type { OrderRecoveryAvailability } from "@/lib/store/order-recovery-availability";

export function OrderRecoveryActions({orderId, availability}:{orderId:string;availability?:OrderRecoveryAvailability}) {
  if (!availability || (availability.competition === "none" && availability.license === "none")) return null;
  return <div className="space-y-3" aria-label="Order recovery actions">
    {availability.competition === "eligible" && <OrderFulfilmentRecovery key={"competition:"+orderId} orderId={orderId}/>}
    {availability.license === "eligible" && <LicenseCodeRecovery key={"license:"+orderId} orderId={orderId}/>}
    {(availability.competition === "unavailable" || availability.license === "unavailable") &&
      <p role="status" className="rounded-lg border border-amber-400/30 p-3 text-xs text-amber-200">Registration or license recovery could not be checked. Refresh the order before attempting recovery.</p>}
  </div>;
}
