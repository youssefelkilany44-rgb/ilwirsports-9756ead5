// @vitest-environment node
import {beforeEach,afterEach,describe,expect,it,vi} from "vitest";
import { DEFAULT_PAYMENT_DOMAIN_RULES,HITPAY_GO_LIVE_PHRASE } from "@/lib/hitpay-settings.types";
const a="00000000-0000-4000-8000-000000000001",b="00000000-0000-4000-8000-000000000002",receipt="00000000-0000-4000-8000-000000000003";
const r0="a".repeat(32),r1="b".repeat(32);
const h=vi.hoisted(()=>({rpc:vi.fn(),admin:vi.fn(),from:vi.fn(),mode:vi.fn(),runtime:vi.fn(),probe:vi.fn(),rails:vi.fn()}));
vi.mock("@/integrations/supabase/client.server",()=>({supabaseAdmin:{from:h.from}}));
vi.mock("@/lib/require-admin.server",()=>({assertAdmin:h.admin}));
vi.mock("@/lib/hitpay-runtime.server",()=>({supabaseRuntimeDb:()=>({rpc:h.rpc}),resolveHitpayCurrentMode:h.mode,resolveHitpayRuntime:h.runtime,probeHitpayLiveKey:h.probe,resolvePaymentRailSettings:h.rails,railEnabled:(s:any,d:string,r:string)=>s.domainRules[d][r]&&s[r+"Ready"]}));
vi.mock("@/lib/hitpay-settings.server",()=>({normalizeDomainRules:(r:unknown)=>r}));
import {assertPaymentSettingsWriteAuthority,managePaymentConfiguration,readPaymentConfiguration,readPaymentConfigurationHistory} from "@/lib/store/payment-configuration.server";
let rev:string, enabled:boolean, mode:"sandbox"|"live", deliveries:any[], history:any[], diagnosticsError:boolean;
let prior:{key:string;change:unknown;revision:string}|undefined;
function query(data:unknown,error:unknown=null){const result={data,error};const q:any={select:()=>q,eq:()=>q,order:()=>q,in:()=>q,limit:()=>q,then:(resolve:any)=>Promise.resolve(result).then(resolve)};return q;}
beforeEach(()=>{
 vi.clearAllMocks();vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY","fixture-hmac-only");
 rev=r0;enabled=false;mode="sandbox";deliveries=[];history=[];diagnosticsError=false;prior=undefined;
 h.admin.mockResolvedValue(undefined);h.mode.mockImplementation(async()=>({mode,modeSource:"settings"}));
 h.runtime.mockResolvedValue({credentialSource:"vault",apiKey:"fixture-private",salt:"fixture-private-salt"});
 h.probe.mockResolvedValue({ok:true});h.rails.mockImplementation(async()=>({hitpayReady:true,whatsappReady:enabled,duitnowReady:false,domainRules:DEFAULT_PAYMENT_DOMAIN_RULES}));
 h.from.mockImplementation((t:string)=>t==="webhook_events"?query(deliveries,diagnosticsError?{message:"offline"}:null):t==="orders"?query([{id:b,payment_mode:"live"}]):query(history));
 h.rpc.mockImplementation(async(n:string,args:any)=>{
  if(n==="admin_payment_configuration_authority_v2")return {data:{control_plane_version:"vault-control-v1",accepting_new_payments:false,authority_version:"payment-authority-v2",revision:rev,mode,enabled:{hitpay:true,whatsapp:enabled,duitnow:true},configured:{hitpay:true,whatsapp:true,duitnow:false},ready:{hitpay:true,whatsapp:enabled,duitnow:false},domain_rules:DEFAULT_PAYMENT_DOMAIN_RULES,hitpay_evidence:{source:"vault",mode,revision:rev}},error:null};
  if(n==="admin_payment_readiness_v2")return {data:{authority_version:"payment-authority-v2",accepting_new_payments:false,revision:rev,mode,enabled:{hitpay:true,whatsapp:enabled,duitnow:true},configured:{hitpay:false,whatsapp:false,duitnow:false},ready:{hitpay:false,whatsapp:false,duitnow:false},domain_rules:DEFAULT_PAYMENT_DOMAIN_RULES,hitpay_evidence:null},error:null};
  if(n==="hitpay_config_revision_v1")return {data:rev,error:null};
  if(n==="hitpay_admin_settings_view")return {data:{mode,hitpay_enabled:true,whatsapp_enabled:enabled,duitnow_enabled:true,domain_rules:DEFAULT_PAYMENT_DOMAIN_RULES,slots:{sandbox_api_key:{set_at:"2020-01-01"},sandbox_salt:{set_at:"2020-01-01"},live_api_key:{set_at:"2020-01-01"},live_salt:{set_at:"2020-01-01"}}},error:null};
  if(n==="hitpay_confirm_config_v1"){
   if(prior?.key===args.p_operation_key)return {data:{receipt_id:receipt,revision:r1,replayed:true},error:null};
   if(args.p_revision!==rev)return {data:null,error:{message:"PAYMENT_CONFIG_STALE"}};
   prior={key:args.p_operation_key,change:args.p_change,revision:rev};rev=r1;
   if(args.p_change.kind==="rail")enabled=args.p_change.enabled;
   if(args.p_change.kind==="mode")mode=args.p_change.target;
   return {data:{receipt_id:receipt,revision:r1,replayed:false},error:null};
  }
  throw Error(n);
 });
});
afterEach(()=>vi.unstubAllEnvs());
const change={kind:"rail",rail:"whatsapp",enabled:true} as const;
async function preview(){const p=await managePaymentConfiguration(a,{change});if(p.state!=="preview")throw Error("not preview");return {change,revision:p.revision,confirm_token:p.confirm_token};}
const writes=()=>h.rpc.mock.calls.filter(([n])=>n==="hitpay_confirm_config_v1");
describe("038 payment configuration authority",()=>{
 it("checks role before database access",async()=>{h.admin.mockRejectedValueOnce(Error("forbidden"));await expect(readPaymentConfiguration(a)).rejects.toThrow("forbidden");expect(h.rpc).not.toHaveBeenCalled();});
 it("requires role before any legacy settings writer authority lookup",async()=>{h.admin.mockRejectedValueOnce(Error("forbidden"));await expect(assertPaymentSettingsWriteAuthority(a)).rejects.toThrow("forbidden");expect(h.rpc).not.toHaveBeenCalled();});
 it("refuses legacy settings writes if revision RPC is absent",async()=>{h.rpc.mockResolvedValueOnce({data:null,error:{code:"PGRST202"}});await expect(assertPaymentSettingsWriteAuthority(a)).rejects.toThrow(/revision unavailable/);expect(h.rpc).toHaveBeenCalledTimes(1);expect(writes()).toHaveLength(0);});
 it("refuses legacy settings writes if readiness RPC is absent or revision mismatches",async()=>{h.rpc.mockResolvedValueOnce({data:r0,error:null}).mockResolvedValueOnce({data:null,error:{code:"PGRST202"}});await expect(assertPaymentSettingsWriteAuthority(a)).rejects.toThrow(/authority unavailable/);h.rpc.mockResolvedValueOnce({data:r1,error:null});await expect(assertPaymentSettingsWriteAuthority(a)).rejects.toThrow(/authority unavailable/);expect(writes()).toHaveLength(0);});
 it("permits admin configuration only on the explicit isolated control authority; checkout is still paused",async()=>{
  await expect(assertPaymentSettingsWriteAuthority(a)).resolves.toBe(r0);
  const view=await readPaymentConfiguration(a);
  expect(view).toMatchObject({control_plane_version:"vault-control-v1",accepting_new_payments:false,ready:{hitpay:false,whatsapp:false,duitnow:false}});
  expect(view.effective_domain_rails.store).toEqual({hitpay:false,whatsapp:false,duitnow:false});
  expect(writes()).toHaveLength(0);
 });
 it("keeps Sandbox and Live Vault credential-pair storage status independent of active mode",async()=>{const view=await readPaymentConfiguration(a);expect(view.mode).toBe("sandbox");expect(view.sandbox).toEqual({configured:true,source:"vault"});expect(view.live).toEqual({configured:true,source:"vault"});expect(view.accepting_new_payments).toBe(false);expect(view.ready).toEqual({hitpay:false,whatsapp:false,duitnow:false});});
 it("refuses a readiness-only response as write authority",async()=>{
  h.rpc.mockResolvedValueOnce({data:r0,error:null}).mockResolvedValueOnce({data:{authority_version:"payment-authority-v2",revision:r0},error:null});
  await expect(assertPaymentSettingsWriteAuthority(a)).rejects.toThrow(/authority unavailable/);
  expect(writes()).toHaveLength(0);
 });
 it("previews without mutation; no credentials returned",async()=>{const p=await managePaymentConfiguration(a,{change});expect(p.state).toBe("preview");expect(writes()).toHaveLength(0);expect(JSON.stringify(p)).not.toContain("fixture-private");});
 it("binds exact actor and payload, then returns verified audit readback and replay",async()=>{const p=await preview();await expect(managePaymentConfiguration(b,p)).rejects.toThrow();await expect(managePaymentConfiguration(a,{...p,change:{...change,enabled:false}})).rejects.toThrow();expect(writes()).toHaveLength(0);expect(await managePaymentConfiguration(a,p)).toMatchObject({state:"confirmed",read_back:"verified",replayed:false});expect(await managePaymentConfiguration(a,p)).toMatchObject({state:"confirmed",replayed:true});});
 it("rejects stale uncommitted revision",async()=>{const p=await preview();rev=r1;await expect(managePaymentConfiguration(a,p)).rejects.toThrow(/changed/);expect(prior).toBeUndefined();});
 it("restores live mode through the same revision-bound MCP and UI command without requiring a prior paid order",async()=>{
  const change={kind:"mode",target:"live"} as const;
  const p=await managePaymentConfiguration(a,{change});
  if(p.state!=="preview")throw Error("not preview");
  expect(p.blockers).toEqual([]);
  expect(h.probe).not.toHaveBeenCalled();
  expect(writes()).toHaveLength(0);
  await expect(managePaymentConfiguration(a,{change,revision:p.revision,confirm_token:p.confirm_token,confirm_phrase:HITPAY_GO_LIVE_PHRASE})).resolves.toMatchObject({state:"confirmed",read_back:"verified"});
  expect(h.runtime).toHaveBeenCalledWith(expect.objectContaining({mode:"live"}));
  expect(h.probe).toHaveBeenCalledTimes(1);
  expect(writes()[0][1].p_live_check).toBe("ok");
 });
 it("does not commit live mode when the provider rejects the selected live credentials",async()=>{
  h.probe.mockResolvedValueOnce({ok:false,reason:"Rejected key"});
  const change={kind:"mode",target:"live"} as const;
  const p=await managePaymentConfiguration(a,{change});
  if(p.state!=="preview")throw Error("not preview");
  await expect(managePaymentConfiguration(a,{change,revision:p.revision,confirm_token:p.confirm_token,confirm_phrase:HITPAY_GO_LIVE_PHRASE})).rejects.toThrow(/Rejected key/);
  expect(writes()).toHaveLength(0);
 });
 it("does not use environment fallback for a live configuration switch",async()=>{
  h.runtime.mockResolvedValueOnce({credentialSource:"env",apiKey:"fixture-private"});
  const change={kind:"mode",target:"live"} as const;
  const p=await managePaymentConfiguration(a,{change});
  if(p.state!=="preview")throw Error("not preview");
  await expect(managePaymentConfiguration(a,{change,revision:p.revision,confirm_token:p.confirm_token,confirm_phrase:HITPAY_GO_LIVE_PHRASE})).rejects.toThrow(/Vault/);
  expect(h.probe).not.toHaveBeenCalled();
  expect(writes()).toHaveLength(0);
 });
 it("permits safety preview for sandbox despite webhook diagnostics outage",async()=>{diagnosticsError=true;const p=await managePaymentConfiguration(a,{change:{kind:"mode",target:"sandbox"}});expect(p).toMatchObject({state:"preview",blockers:[],checks:{webhook:{diagnostics_available:false}}});});
 it("keeps the same rail controls in both modes and permanently locks membership rails",async()=>{mode="live";const p=await managePaymentConfiguration(a,{change:{kind:"rail",rail:"hitpay",enabled:true}});expect(p).toMatchObject({state:"preview",blockers:[]});const d=await managePaymentConfiguration(a,{change:{kind:"domain",domain:"memberships",rail:"duitnow",enabled:true}});expect(d).toMatchObject({state:"preview",blockers:[expect.stringMatching(/HitPay-only/)]});});
 it("history strips raw metadata",async()=>{history=[{id:receipt,created_at:"2026-01-01",action:"hitpay.config_confirmed_v1",metadata:{change,before_revision:r0,after_revision:r1,secret:"fixture-private"}}];const v=await readPaymentConfigurationHistory(a,{limit:10});expect(v.items[0].change).toEqual(change);expect(JSON.stringify(v)).not.toContain("fixture-private");});
});
