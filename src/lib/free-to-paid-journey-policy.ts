/**
 * R5-05/06/07. Pure promotional decision boundary; never issues a reward,
 * sends a message or treats a free claim as consent. One channel per contact.
 * The commerce lane supplies the committed, account-bound reward facts.
 * A ready result is a PREVIEW, never a send authorization. Dispatch requires a
 * transactionally reserved account/family/stage slot and fresh consent.
 */
export type JourneyChannel = "email" | "push";
export type JourneyReward = { id:string; userId:string; freeOrderId:string; issuedAt:string; expiresAt:string; state:"active"|"redeemed"|"revoked"|"expired"; discountPercent:number; eligiblePaidPurchase:boolean };
export type JourneyPolicy = { enabled:boolean; revision:number; days:readonly number[]; maxContacts:number; preferredChannel:JourneyChannel };
export const DEFAULT_JOURNEY_POLICY:JourneyPolicy={enabled:false,revision:1,days:[0,3,7],maxContacts:3,preferredChannel:"email"};
export type JourneyObservation = { accessReady:boolean|null; reward:JourneyReward|null; accountId:string; paidConversion:boolean|null; emailConsent:boolean|null; pushConsent:boolean|null; suppressed:boolean|null; permanentFailure:boolean|null; dailyContactCount:number|null; contacts:readonly {day:number;channel:JourneyChannel;state:"reserved"|"accepted"|"ambiguous"|"failed"}[]; now:string };
export type JourneyDecision = {state:"wait"|"stop"|"ready";reason:string;day?:number;channel?:JourneyChannel;nextAt?:string};
export function validJourneyPolicy(p:JourneyPolicy){
 return Number.isInteger(p.revision)&&p.revision>0&&Number.isInteger(p.maxContacts)&&p.maxContacts>=1&&p.maxContacts<=3&&p.days.length>=1&&p.days.length<=4&&p.days.every((n,i)=>Number.isInteger(n)&&n>=0&&n<=20&&(i===0||n>p.days[i-1]))&&["email","push"].includes(p.preferredChannel);
}
const dayMs=86400000;
export const JOURNEY_WINDOW_DAYS=21;
export function decideJourney(p:JourneyPolicy,o:JourneyObservation):JourneyDecision {
 const stop=(reason:string):JourneyDecision=>({state:"stop",reason});
 const wait=(reason:string,nextAt?:string):JourneyDecision=>({state:"wait",reason,...(nextAt?{nextAt}:{})});
 if(!validJourneyPolicy(p))return stop("invalid_policy");
 if(!p.enabled)return wait("owner_paused");
 if(o.accessReady!==true)return wait("access_not_verified");
 const r=o.reward;
 if(!r||r.userId!==o.accountId||!r.id||!r.freeOrderId)return wait("reward_authority_unavailable");
 const now=Date.parse(o.now),start=Date.parse(r.issuedAt),expiry=Date.parse(r.expiresAt);
 if(![now,start,expiry].every(Number.isFinite)||start>now||expiry<=start||!Number.isFinite(r.discountPercent)||r.discountPercent<=0||r.discountPercent>100)return stop("invalid_reward");
 const end=Math.min(expiry,start+JOURNEY_WINDOW_DAYS*dayMs);
 if(now>=end)return stop("journey_window_elapsed");
 if(r.state!=="active"||now>=expiry||!r.eligiblePaidPurchase)return stop("reward_not_eligible");
 if(o.paidConversion===true)return stop("paid_conversion");
 if(o.permanentFailure===true||o.suppressed===true)return stop("delivery_suppressed");
 if(o.paidConversion!==false||o.permanentFailure!==false||o.suppressed!==false||o.dailyContactCount===null||!Number.isSafeInteger(o.dailyContactCount)||o.dailyContactCount<0)return wait("eligibility_unknown");
 if(o.emailConsent===false&&o.pushConsent===false)return stop("no_marketing_permission");
 const channel=p.preferredChannel==="email"?(o.emailConsent===true?"email":o.pushConsent===true?"push":null):(o.pushConsent===true?"push":o.emailConsent===true?"email":null);
 if(!channel)return wait("consent_unknown");
 if(!Array.isArray(o.contacts)||o.contacts.some(c=>!Number.isInteger(c.day)||c.day<0||c.day>=JOURNEY_WINDOW_DAYS||!["email","push"].includes(c.channel)||!["reserved","accepted","ambiguous","failed"].includes(c.state)||start+c.day*dayMs>now)||new Set(o.contacts.map(c=>c.day)).size!==o.contacts.length)return wait("contact_history_unverified");
 if(o.contacts.length>=p.maxContacts)return stop("contact_cap");
 if(o.contacts.some(c=>c.state==="reserved"||c.state==="ambiguous"))return wait("prior_delivery_unresolved");
 if(o.dailyContactCount>=1)return wait("global_frequency_cap");
 const hour=new Date(now+8*3600000).getUTCHours();
 if(hour>=22||hour<8){const local=new Date(now+8*3600000);const next=Date.UTC(local.getUTCFullYear(),local.getUTCMonth(),local.getUTCDate()+(hour>=22?1:0),0);return next>=end?stop("expires_during_quiet_hours"):wait("quiet_hours",new Date(next).toISOString());}
 const due=p.days.filter(d=>start+d*dayMs<=now&&start+d*dayMs<end&&!o.contacts.some(c=>c.day===d));
 // Never catch up missed day 0/day 3 together: newest due stage only.
 const day=due.at(-1);
 if(day!==undefined && !o.contacts.some(c=>c.day>day))return {state:"ready",reason:"eligible_preview_only",day,channel};
 const next=p.days.find(d=>start+d*dayMs>now&&start+d*dayMs<end);
 return next===undefined?stop("journey_finished"):wait("scheduled",new Date(start+next*dayMs).toISOString());
}