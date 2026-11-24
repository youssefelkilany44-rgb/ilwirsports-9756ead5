import { z } from "zod";
export const buckets=["sessions","clubs","rewards","payments_orders","other"] as const;
export type Bucket=(typeof buckets)[number];
export const notificationScanLimit=500;
export function bucketFor(type:string):Bucket {
  const t=(type??"").toLowerCase();
  if(t.startsWith("session")||t==="plan_reminder"||t==="weather_alert")return "sessions";
  if(t.startsWith("club")||t.includes("membership"))return "clubs";
  if(t==="discount"||t.includes("reward")||t.includes("xp")||t.includes("boost"))return "rewards";
  if(t.startsWith("payment")||t.includes("order"))return "payments_orders";
  return "other";
}
export const countSchema=z.object({
  sessions:z.number().int().nonnegative(),clubs:z.number().int().nonnegative(),
  rewards:z.number().int().nonnegative(),payments_orders:z.number().int().nonnegative(),
  other:z.number().int().nonnegative(),total:z.number().int().nonnegative(),
}).strict();
export const notificationIdentity=z.object({id:z.string().uuid(),type:z.string()}).strict();
const fallback:Record<Bucket,string>={sessions:"/sessions",clubs:"/clubs",rewards:"/rewards",payments_orders:"/orders",other:"/notifications"};
// Only same-origin app navigation, never a script, protocol-relative URL, or external origin.
export function safeNotificationLink(link:string|null,type:string):string {
  if(typeof link==="string"&&link.trim()){
    try{
      const raw=link.trim();
      if(!raw.includes("\\")&&!/[\u0000-\u001f\u007f]/.test(raw)&&(raw.startsWith("/")&&!raw.startsWith("//")||raw.startsWith("https://ilwirsports.app/"))){
        const target=new URL(raw,"https://ilwirsports.app");
        if(target.origin==="https://ilwirsports.app"&&!target.username&&!target.password&&
           target.pathname.startsWith("/")&&!target.pathname.startsWith("//"))return target.pathname+target.search+target.hash;
      }
    }catch{/* use safe fallback */}
  }
  return fallback[bucketFor(type)];
}
