import {describe,it,expect,vi} from "vitest";
import {parsePaymentAuthority,strictAuthorityDomains,safeEmergencyRailRemoval,readPaymentAuthority,readPaymentControlAuthority,publicHitpayNotExpired,authorityAllows} from "@/lib/store/payment-authority";
const rev="a".repeat(32),now=Date.parse("2026-11-26T12:00:00Z"),yes={hitpay:true,whatsapp:true,duitnow:true},off={hitpay:false,whatsapp:false,duitnow:false};
const base=()=>({authority_version:"payment-authority-v2",revision:rev,mode:"sandbox",enabled:{...yes},configured:{...yes},ready:{...yes},domain_rules:strictAuthorityDomains({store:yes,flex_league:yes,team_league:yes}),hitpay_evidence:{source:"vault",mode:"sandbox",revision:rev}});
describe("R45 payment authority companion",()=>{
 it("accepts only exact versioned evidence and locked domains",()=>{const a=parsePaymentAuthority(base(),now,rev);expect(authorityAllows(a,"store","duitnow")).toBe(true);expect(authorityAllows(a,"memberships","duitnow")).toBe(false);expect(a.source).toBe("vault");});
 it("denies missing/legacy/contradictory, revision drift and extra flags",()=>{for(const v of [null,{hitpay_ready:true},{...base(),revision:"b".repeat(32)},{...base(),ready:off},{...base(),enabled:{...yes,x:true}},{...base(),domain_rules:{store:{hitpay:true}}}])expect(()=>parsePaymentAuthority(v,now,rev)).toThrow();});
 it("uses bounded sandbox issuer and exact expiry",()=>{const e={source:"env",mode:"sandbox",revision:rev,issuer:"ilwir_payment_readiness_issuer",issued_at:new Date(now-1000).toISOString(),expires_at:new Date(now+1000).toISOString()};expect(parsePaymentAuthority({...base(),hitpay_evidence:e},now).source).toBe("env");for(const x of [{...e,issuer:"service_role"},{...e,expires_at:new Date(now).toISOString()},{...e,expires_at:new Date(now+86400000).toISOString()},{...e,mode:"live"}])expect(()=>parsePaymentAuthority({...base(),hitpay_evidence:x},now)).toThrow();expect(publicHitpayNotExpired(e.expires_at,now+1000)).toBe(false);});
 it("does not infer provider readiness from enabled flags",()=>{const a=parsePaymentAuthority({...base(),configured:off,ready:off,hitpay_evidence:null},now);expect(a.enabled.hitpay).toBe(true);expect(a.ready.hitpay).toBe(false);});
 it("denies partial domain shapes while preserving locked policy",()=>{expect(strictAuthorityDomains({store:{hitpay:true}}).store).toEqual(off);expect(strictAuthorityDomains({}).memberships).toEqual({hitpay:true,whatsapp:false,duitnow:false});});
 it("allows only strict nonexpanding removal on same ordinary paid active revision",()=>{const a={product_id:"a",revision:rev,configuration_revision:rev,paid:true,active:true,boost:false,saved:yes},b={...a,saved:off};expect(safeEmergencyRailRemoval(a,b)).toBe(true);for(const x of [a,{...b,boost:true},{...b,active:false},{...b,revision:"b"},{...b,product_id:"b"},{...b,saved:{...off,extra:true}}])expect(safeEmergencyRailRemoval(a,x)).toBe(false);expect(safeEmergencyRailRemoval({...a,saved:off},{...a,saved:yes})).toBe(false);});
 it("requires v2 read before use, and never invokes another RPC",async()=>{const rpc=vi.fn().mockResolvedValue({data:null,error:{code:"PGRST202"}});await expect(readPaymentAuthority({rpc})).rejects.toThrow();expect(rpc.mock.calls).toEqual([["admin_payment_readiness_v2"]]);});
 it("requires an explicit control-plane receipt and does not use customer readiness to unlock configuration",async()=>{
  const rpc=vi.fn().mockResolvedValue({data:{...base(),control_plane_version:"vault-control-v1",accepting_new_payments:false},error:null});
  const a=await readPaymentControlAuthority({rpc},rev);
  expect(a.configured.hitpay).toBe(true);
  expect(a.acceptingNewPayments).toBe(false);
  expect(rpc.mock.calls).toEqual([["admin_payment_configuration_authority_v2"]]);
 });
 it("rejects absent control-plane version, missing gate and contradictory or untrusted evidence",async()=>{
  const valid={...base(),control_plane_version:"vault-control-v1",accepting_new_payments:false};
  for(const v of [base(),{...valid,accepting_new_payments:true},{...valid,accepting_new_payments:"false"},{...valid,revision:"b".repeat(32)},{...valid,hitpay_evidence:{source:"env",mode:"sandbox",revision:rev}}]){
   await expect(readPaymentControlAuthority({rpc:async()=>({data:v,error:null})},rev)).rejects.toThrow(/authority unavailable/i);
  }
 });

});
