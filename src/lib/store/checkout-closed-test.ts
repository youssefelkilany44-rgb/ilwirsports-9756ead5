import type {CheckoutRecoveryResult} from "./checkout-recovery-contract";
type ClosedOrder = {id?:unknown;user_id?:unknown;status?:unknown;payment_mode?:unknown;reservation_released?:unknown;total_cents?:unknown;currency?:unknown};
export function isClosedIsolatedTestOrder(receipt:CheckoutRecoveryResult,actor:string|null,order:ClosedOrder|null,isolated:unknown,attemptModes:readonly unknown[]|null):boolean {
 return receipt.state==="ready"&&receipt.payment_mode==="sandbox"&&isolated===true&&!!order&&order.id===receipt.order_id&&order.user_id===actor&&
   order.payment_mode==="sandbox"&&order.total_cents===receipt.total_cents&&order.currency===receipt.currency&&
   order.reservation_released===true&&["abandoned","cancelled","failed"].includes(String(order.status))&&
   Array.isArray(attemptModes)&&attemptModes.every(mode=>mode==="sandbox");
}
