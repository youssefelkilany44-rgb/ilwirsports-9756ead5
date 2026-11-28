import { hasAdminAuthority } from "@/lib/require-admin.server";
import { isPaidFulfillmentStatus } from "@/lib/store/order-status";
import type { RecoveryAvailability, OrderRecoveryAvailability } from "./order-recovery-availability";

type Order = {id:string;status:string;order_items?:unknown[]|null;order_entitlements?:{kind?:string|null}[]|null};
type ReadChecks = {competition:(id:string)=>Promise<{eligible:boolean}>;license:(id:string)=>Promise<{eligible:boolean}>};
const competitionKinds = new Set(["flex_entry","league_entry","tournament_entry"]);

async function check(read:()=>Promise<{eligible:boolean}>):Promise<RecoveryAvailability>{
  try {
    const result = await read();
    return result?.eligible === true ? "eligible" : result?.eligible === false ? "none" : "unavailable";
  } catch { return "unavailable"; }
}

/** Only called after the order-detail staff guard. The roles are server-resolved.
 * Both checks share the same authority as the eventual preview and retry. */
export async function readOrderRecoveryAvailability(order:Order,roles:readonly string[],checks?:ReadChecks):Promise<OrderRecoveryAvailability>{
  if (!hasAdminAuthority(roles) || !isPaidFulfillmentStatus(order.status)) return {competition:"none",license:"none"};
  const competition = order.status === "paid" && Array.isArray(order.order_entitlements) &&
    order.order_entitlements.some(row=>competitionKinds.has(row.kind??""));
  const license = Array.isArray(order.order_items) && order.order_items.length>0;
  if(!competition && !license) return {competition:"none",license:"none"};
  const [competitionState,licenseState] = await Promise.all([
    competition ? check(()=>checks ? checks.competition(order.id) : import("@/lib/order-recovery.server").then(m=>m.readCompetitionRecoverySummary(order.id))) : Promise.resolve("none" as const),
    license ? check(()=>checks ? checks.license(order.id) : import("@/lib/license-code-recovery.server").then(m=>m.readLicenseRecoverySummary(order.id))) : Promise.resolve("none" as const),
  ]);
  return {competition:competitionState,license:licenseState};
}
