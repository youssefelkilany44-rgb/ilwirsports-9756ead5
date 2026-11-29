/**
 * DEEN-12 held server-side authority client. Not mounted until the reviewed
 * transactional RPC and client-write/legacy-trigger cutover pass native gates.
 * Never fall back to the old multi-transaction XP or generation path here.
 */
import { z } from "zod";
const uuid=z.string().uuid();
const category=z.enum(["sport","deen"]);
const title=z.string().min(1).max(120).refine(v=>v.trim()===v);
const mission=z.object({title,detail:z.string().max(240),xp:z.number().int().min(15).max(25),pillar:z.enum(["Iman","Leadership","Workrate","Ikhlas","Respect"])}).strict();
const plan=z.object({headline:z.string().max(80),summary:z.string().max(240),why:z.string().max(320),sport:z.array(mission).length(3),deen:z.array(mission).length(3)}).strict().refine(p=>[p.sport,p.deen].every(ms=>new Set(ms.map(m=>m.title)).size===3));
const source=z.enum(["ai","fallback"]);
const identity=z.object({actor:uuid,week:z.string(),month:z.string()});
const claim=identity.extend({state:z.literal("claimed"),fence:uuid,expires_at:z.string().datetime({offset:true})});
const stored=identity.extend({state:z.literal("stored"),plan_id:uuid,plan,source});
const held=identity.extend({state:z.enum(["held","capped","in_progress","legacy_held"])});
const completion=identity.extend({state:z.enum(["completed","already_done"]),plan_id:uuid,category,title,completion_id:uuid,xp_awarded:z.number().int().min(0).max(175),milestone_unlocked:z.boolean(),stored_plan:plan,completed_before:z.number().int().min(0).max(6),completed_after:z.number().int().min(1).max(6),new_milestone_id:uuid.nullable()});
type Identity=z.infer<typeof identity>;
type Call=(args:{p_user_id:string;p_week_start:string;p_action:"claim"|"persist"|"complete";p_payload:Record<string,unknown>})=>PromiseLike<{data:unknown;error:unknown}>;
export type MomentumPlan=z.infer<typeof plan>;
export function momentumWindow(now:Date) {
  if(!Number.isFinite(now.getTime()))throw Error("invalid_clock");
  const monday=new Date(Date.UTC(now.getUTCFullYear(),now.getUTCMonth(),now.getUTCDate()-(now.getUTCDay()+6)%7));
  return {week:monday.toISOString().slice(0,10),month:now.toISOString().slice(0,7)};
}
const bound=(r:Identity,i:Identity)=>r.actor===i.actor&&r.week===i.week&&r.month===i.month;
export async function generateMomentumWithAuthority(call:Call,authenticatedActor:string,generate:()=>Promise<{plan:unknown;source:unknown}>,clock=()=>new Date()) {
  try{
    const started=clock();
    const i={actor:uuid.parse(authenticatedActor),...momentumWindow(started)};
    const request=(p_action:"claim"|"persist",p_payload:Record<string,unknown>)=>call({p_user_id:i.actor,p_week_start:i.week,p_action,p_payload});
    const current=()=>bound({...momentumWindow(clock()),actor:i.actor},i);
    const first=await request("claim",{month:i.month});
    if(first.error!==null)throw Error("claim_unconfirmed");
    const c=z.union([claim,stored,held]).parse(first.data);
    if(!bound(c,i)||!current())throw Error("identity_mismatch");
    if(c.state==="stored")return {state:"stored" as const,plan:c.plan,source:c.source,planId:c.plan_id};
    if(c.state!=="claimed")return {state:c.state};
    // The authority issues a five-minute lease. Reject malformed or excessively long leases.
    const expiry=Date.parse(c.expires_at),observed=clock().getTime();
    if(expiry<=observed||expiry-observed>300000||!current())throw Error("lease_expired");
    const generated=await generate();
    const p=plan.parse(generated.plan),s=source.parse(generated.source);
    if(Date.parse(c.expires_at)<=clock().getTime()||!bound({...momentumWindow(clock()),actor:i.actor},i))throw Error("lease_expired");
    const last=await request("persist",{month:i.month,fence:c.fence,plan:p,source:s});
    if(last.error!==null)throw Error("persist_unconfirmed");
    const receipt=stored.parse(last.data);
    if(!current()||!bound(receipt,i)||receipt.source!==s||JSON.stringify(receipt.plan)!==JSON.stringify(p))throw Error("persist_mismatch");
    return {state:"stored" as const,plan:receipt.plan,source:receipt.source,planId:receipt.plan_id};
  }catch{return {state:"held" as const};}
}
export async function completeMomentumWithAuthority(call:Call,authenticatedActor:string,requested:{week:string;planId:string;category:"sport"|"deen";title:string},clock=()=>new Date()) {
  try{
    const i={actor:uuid.parse(authenticatedActor),...momentumWindow(clock())};
    const req=z.object({week:z.string(),planId:uuid,category,title}).parse(requested);
    if(req.week!==i.week)return {state:"held" as const};
    const response=await call({p_user_id:i.actor,p_week_start:i.week,p_action:"complete",p_payload:{month:i.month,plan_id:req.planId,category:req.category,title:req.title}});
    if(response.error!==null)throw Error("completion_unconfirmed");
    const r=completion.parse(response.data);
    if(!bound({...momentumWindow(clock()),actor:i.actor},i)||!bound(r,i)||r.plan_id!==req.planId||r.category!==req.category||r.title!==req.title)throw Error("completion_mismatch");
    // All three fields come from the same locked transaction: the stored plan,
    // verified completion counts and the new milestone receipt, if any.
    // Never accept a caller-provided reward or a merely plausible XP range.
    const mission=r.stored_plan[req.category].find(m=>m.title===req.title);
    if(!mission)throw Error("mission_mismatch");
    if(r.state==="already_done"){
      if(r.completed_before!==r.completed_after||r.xp_awarded!==0||r.milestone_unlocked||r.new_milestone_id!==null)throw Error("replay_reward_mismatch");
    }else{
      const sixth=r.completed_after===6;
      if(r.completed_after!==r.completed_before+1||r.milestone_unlocked!==sixth||(r.new_milestone_id!==null)!==sixth||r.xp_awarded!==mission.xp+(sixth?150:0))throw Error("reward_mismatch");
    }
    return {state:r.state,alreadyDone:r.state==="already_done",xpAwarded:r.xp_awarded,milestoneUnlocked:r.milestone_unlocked};
  }catch{return {state:"held" as const};}
}
