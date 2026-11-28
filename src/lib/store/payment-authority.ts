// Nonsecret authority v2. No credential values or provider calls.
export const authorityRails=["hitpay","whatsapp","duitnow"] as const;
export const authorityDomains=["store","memberships","boosts","flex_league","team_league"] as const;
type Rail=typeof authorityRails[number];type Domain=typeof authorityDomains[number];
export type AuthorityFlags=Record<Rail,boolean>;
export type AuthorityDomainRules=Record<Domain,AuthorityFlags>;
const off=():AuthorityFlags=>({hitpay:false,whatsapp:false,duitnow:false});
const locked=():AuthorityFlags=>({hitpay:true,whatsapp:false,duitnow:false});
function obj(x:unknown):x is Record<string,unknown>{return !!x&&typeof x==="object"&&!Array.isArray(x);}
export function exactAuthorityFlags(x:unknown):x is AuthorityFlags{return obj(x)&&Object.keys(x).length===3&&authorityRails.every(r=>typeof x[r]==="boolean");}
export function strictAuthorityDomains(raw:unknown):AuthorityDomainRules{
 const row=obj(raw)?raw:{};return Object.fromEntries(authorityDomains.map(d=>{const f=row[d];return [d,d==="memberships"||d==="boosts"?locked():exactAuthorityFlags(f)?{...f}:off()];})) as AuthorityDomainRules;
}
/** Undefined preserves the legacy v2 contract; an explicit scoped release must be exact. */
export function parseAcceptanceDomains(value:unknown):Domain[]|undefined{
 if(value===undefined)return undefined;
 if(!Array.isArray(value)||value.some(v=>typeof v!=="string"||!authorityDomains.includes(v as Domain))||new Set(value).size!==value.length)throw Error("Verified payment authority domain scope unavailable");
 return [...value] as Domain[];
}
export interface PaymentAuthority{acceptingDomains?:Domain[];acceptingNewPayments?:boolean;revision:string;mode:"sandbox"|"live";enabled:AuthorityFlags;configured:AuthorityFlags;ready:AuthorityFlags;domainRules:AuthorityDomainRules;source:"vault"|"env"|null;expiresAt:string|null;}
const revOk=(x:unknown):x is string=>typeof x==="string"&&/^[a-f0-9]{32}$/.test(x);
const time=(x:unknown)=>typeof x==="string"?Date.parse(x):NaN;
export function parsePaymentAuthority(raw:unknown,now=Date.now(),expectedRevision?:string):PaymentAuthority{
 const fail=()=>{throw Error("Verified payment authority unavailable; refresh after the required migration.");};
 if(!obj(raw)||raw.authority_version!=="payment-authority-v2"||!revOk(raw.revision)||(expectedRevision!==undefined&&raw.revision!==expectedRevision)||(raw.mode!=="sandbox"&&raw.mode!=="live"))return fail();
 const enabled=raw.enabled,configured=raw.configured,ready=raw.ready;
 if(!exactAuthorityFlags(enabled)||!exactAuthorityFlags(configured)||!exactAuthorityFlags(ready)||!authorityRails.every(r=>ready[r]===(enabled[r]&&configured[r])))return fail();
 if(!obj(raw.domain_rules))return fail();const domainRules=strictAuthorityDomains(raw.domain_rules);
 for(const d of authorityDomains){const f=raw.domain_rules[d];if(!exactAuthorityFlags(f)||!authorityRails.every(r=>f[r]===domainRules[d][r]))return fail();}
 let source:PaymentAuthority["source"]=null,expiresAt:string|null=null;
 if(configured.hitpay){const e=raw.hitpay_evidence;if(!obj(e)||e.mode!==raw.mode||e.revision!==raw.revision)return fail();
  if(e.source==="vault")source="vault";
  else if(e.source==="env"){const i=time(e.issued_at),t=time(e.expires_at);if(raw.mode!=="sandbox"||e.issuer!=="ilwir_payment_readiness_issuer"||typeof e.expires_at!=="string"||!Number.isFinite(i)||!Number.isFinite(t)||!(i<=now&&now<t&&t<=i+86400000))return fail();source="env";expiresAt=e.expires_at;}
  else return fail();
 }else if(raw.hitpay_evidence!==null)return fail();
 const acceptingDomains=parseAcceptanceDomains(raw.accepting_domains);
 if(acceptingDomains!==undefined&&(typeof raw.accepting_new_payments!=="boolean"||(raw.accepting_new_payments!==true&&acceptingDomains.length>0)))return fail();
 return {acceptingDomains,acceptingNewPayments:typeof raw.accepting_new_payments==="boolean"?raw.accepting_new_payments:undefined,revision:raw.revision,mode:raw.mode,enabled:{...enabled},configured:{...configured},ready:{...ready},domainRules,source,expiresAt};
}
export interface AuthorityReader{rpc(name:string,args?:Record<string,unknown>):Promise<{data:unknown;error:unknown}>;}
export async function readPaymentAuthority(db:AuthorityReader,expectedRevision?:string){const {data,error}=await db.rpc("admin_payment_readiness_v2");if(error)throw Error("Verified payment authority unavailable; refresh after the required migration.");return parsePaymentAuthority(data,Date.now(),expectedRevision);}
/** Control-plane readiness is deliberately not customer payment readiness. */
export async function readPaymentControlAuthority(db:AuthorityReader,expectedRevision?:string){
 const fail=()=>{throw Error("Verified payment configuration authority unavailable; refresh after the required migration.");};
 const {data,error}=await db.rpc("admin_payment_configuration_authority_v2");
 if(error||!obj(data)||data.control_plane_version!=="vault-control-v1"||data.accepting_new_payments!==false)return fail();
 const a=parsePaymentAuthority(data,Date.now(),expectedRevision);
 if(a.source==="env")return fail();
 return {...a,acceptingNewPayments:false as const};
}
interface TransitionView{product_id:string;revision:string;configuration_revision:string;paid:boolean;active:boolean;boost:boolean;saved:unknown;}
export function safeEmergencyRailRemoval(current:TransitionView|undefined,proposed:TransitionView):boolean{
 if(!current||current.product_id!==proposed.product_id||current.revision!==proposed.revision||current.configuration_revision!==proposed.configuration_revision||!current.active||!proposed.active||!current.paid||!proposed.paid||current.boost||proposed.boost)return false;
 const x=current.saved,y=proposed.saved;if(!exactAuthorityFlags(x)||!exactAuthorityFlags(y))return false;
 return authorityRails.every(r=>!y[r]||x[r])&&authorityRails.some(r=>x[r]&&!y[r]);
}
export function authorityAllows(a:PaymentAuthority,d:Domain,r:Rail){return a.acceptingNewPayments!==false&&(a.acceptingDomains===undefined||a.acceptingDomains.includes(d))&&a.ready[r]===true&&a.domainRules[d][r]===true;}
export function publicHitpayNotExpired(expires:unknown,now=Date.now()){return expires===null?true:typeof expires==="string"&&Number.isFinite(Date.parse(expires))&&Date.parse(expires)>now;}
