// @vitest-environment happy-dom
import React from "react";
import {afterEach,describe,it,expect,vi,beforeEach} from "vitest";
import {cleanup,fireEvent,render,screen,waitFor,within} from "@testing-library/react";
import {QueryClient,QueryClientProvider} from "@tanstack/react-query";
import {PaymentConfigurationPanel} from "@/components/admin/payments/PaymentConfigurationPanel";
import {GlobalRailMasterSwitches} from "@/components/admin/payments/DomainMatrix";
import {DEFAULT_PAYMENT_DOMAIN_RULES,HITPAY_GO_LIVE_PHRASE} from "@/lib/hitpay-settings.types";
import type {PaymentConfigView} from "@/lib/store/payment-configuration";
const h=vi.hoisted(()=>({command:vi.fn(),revision:1}));
vi.mock("@tanstack/react-start",()=>({useServerFn:(fn:unknown)=>fn}));
vi.mock("@/lib/auth-boot",()=>({authBoot:{getState:()=>({authConfirmed:true,user:{id:"owner"},session:{user:{id:"owner"}},actorRevision:h.revision})}}));
vi.mock("@/lib/store/payment-configuration.functions",()=>({confirmPaymentConfiguration:h.command,getPaymentConfigurationHistory:vi.fn()}));
vi.mock("@/components/admin/HitpaySettingsPanel",()=>({HITPAY_SETTINGS_QUERY_KEY:["hitpay-settings"]}));
const flags={hitpay:true,whatsapp:true,duitnow:true};
const ready={hitpay:true,whatsapp:false,duitnow:false};
const rev="a".repeat(32);
const fixture={control_plane_version:"vault-control-v1",accepting_new_payments:true,accepting_domains:["store"],revision:rev,mode:"sandbox",mode_source:"settings",sandbox:{configured:true,source:"vault"},live:{configured:true,source:"vault"},enabled:flags,configured:flags,ready,domain_rules:DEFAULT_PAYMENT_DOMAIN_RULES,effective_domain_rails:Object.fromEntries(Object.keys(DEFAULT_PAYMENT_DOMAIN_RULES).map(d=>[d,d==="store"?ready:{hitpay:false,whatsapp:false,duitnow:false}])),webhook:{diagnostics_available:true,configured_url_matches:true,recent_valid:0,recent_invalid:0,live_order_deliveries:0,scope:"recent_100_local_deliveries_not_provider_proof"},live_probe:"not_run"} as PaymentConfigView;
let client:QueryClient;
function mount(fetching=false){
 client=new QueryClient({defaultOptions:{queries:{retry:false}}});
 const view={data:fixture,isSuccess:true,isPending:false,isFetching:fetching,isPlaceholderData:false,refetch:vi.fn()} as any;
 return render(<QueryClientProvider client={client}><PaymentConfigurationPanel scope="owner:1" view={view}/></QueryClientProvider>);
}
beforeEach(()=>{h.revision=1;h.command.mockReset().mockImplementation(async({data})=>data.confirm_token?{state:"confirmed",receipt_id:"00000000-0000-4000-8000-000000000001",revision:rev,replayed:false,read_back:"verified"}:{state:"preview",change:data.change,revision:rev,confirm_token:"fixture",blockers:[],checks:fixture});});
afterEach(()=>{cleanup();client?.clear();});
describe("R104 Spec028 global mode owner confirmation",()=>{
 it("one red Live action only previews; exact owner typing is required for the second command",async()=>{
  mount();
  const live=screen.getByRole("button",{name:/^Live$/i});
  fireEvent.click(live);
  await waitFor(()=>expect(h.command).toHaveBeenCalledTimes(1));
  const dialog=await screen.findByRole("dialog",{name:"Go Live?"});
  const field=within(dialog).getByRole("textbox",{name:"Confirmation phrase"});
  const confirm=screen.getByRole("button",{name:/Confirm exact change/i});
  expect(confirm).toBeDisabled();
  expect(h.command.mock.calls[0][0].data).toEqual({change:{kind:"mode",target:"live"}});
  fireEvent.change(field,{target:{value:"go live real money"}});
  expect(confirm).toBeDisabled();
  fireEvent.change(field,{target:{value:HITPAY_GO_LIVE_PHRASE}});
  expect(confirm).toBeEnabled();
  fireEvent.click(confirm);
  await waitFor(()=>expect(h.command).toHaveBeenCalledTimes(2));
  expect(h.command.mock.calls[1][0].data).toEqual({change:{kind:"mode",target:"live"},revision:rev,confirm_token:"fixture",confirm_phrase:HITPAY_GO_LIVE_PHRASE});
 });
 it("normal background fetching does not display a verification warning or disable current controls",()=>{
  mount(true);
  expect(screen.queryByRole("alert")).toBeNull();
  expect(screen.getByRole("switch",{name:"Global WhatsApp"})).toBeEnabled();
 });
 it("a master toggle commits the revision-bound request with one click and no dialog",async()=>{
  mount();
  fireEvent.click(screen.getByRole("switch",{name:"Global WhatsApp"}));
  await waitFor(()=>expect(h.command).toHaveBeenCalledTimes(2));
  const change={kind:"rail",rail:"whatsapp",enabled:false};
  expect(h.command.mock.calls[0][0].data).toEqual({change});
  expect(h.command.mock.calls[1][0].data).toEqual({change,revision:rev,confirm_token:"fixture"});
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  await screen.findByText("Payment settings saved.");
 });
 it("a domain toggle saves independently and still respects locked domain cells",async()=>{
  mount();
  const toggle=screen.getByRole("switch",{name:"Store Physical & Digital Products WhatsApp"});
  fireEvent.click(toggle);
  await waitFor(()=>expect(h.command).toHaveBeenCalledTimes(2));
  expect(h.command.mock.calls[1][0].data).toEqual({change:{kind:"domain",domain:"store",rail:"whatsapp",enabled:false},revision:rev,confirm_token:"fixture"});
  expect(screen.getByRole("switch",{name:"Tier Memberships WhatsApp"})).toBeDisabled();
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
 });
 it("a stale preview refuses the second command",async()=>{
  h.command.mockResolvedValueOnce({state:"preview",change:{kind:"rail",rail:"whatsapp",enabled:false},revision:"b".repeat(32),confirm_token:"fixture",blockers:[]});
  mount();fireEvent.click(screen.getByRole("switch",{name:"Global WhatsApp"}));
  await screen.findByText("Payment configuration changed");
  expect(h.command).toHaveBeenCalledTimes(1);
 });
 it("cancel Live in the modal leaves the setting unchanged",async()=>{
  mount();fireEvent.click(screen.getByRole("button",{name:/^Live$/i}));
  const dialog=await screen.findByRole("dialog",{name:"Go Live?"});
  const cancel=await within(dialog).findByRole("button",{name:"Cancel"});
  fireEvent.click(cancel);
  await waitFor(()=>expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  expect(h.command).toHaveBeenCalledTimes(1);
  expect(screen.getByRole("button",{name:"Sandbox"})).toHaveAttribute("aria-pressed","true");
 });
 it("truthfully distinguishes a configured manual rail held by the runtime release",()=>{
  render(<GlobalRailMasterSwitches view={fixture} disabled={false} onPreview={vi.fn()}/>);
  expect(screen.getAllByText("Configured · release held")).toHaveLength(2);
  expect(screen.getByRole("switch",{name:"Global WhatsApp"})).toHaveAttribute("aria-checked","true");
 });
});
