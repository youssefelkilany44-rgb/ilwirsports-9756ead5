// Local fixture only: actual React components, real Chromium and CDP, fake server functions.
import { createRequire } from "node:module";
// Vite declares esbuild; resolve from its own dependency tree (not incidental hoisting).
const { build } = createRequire(import.meta.resolve("vite"))("esbuild");
import { chromium } from "playwright";
import { resolve } from "node:path";
import assert from "node:assert/strict";
const root=resolve("src");
const flags={hitpay:true,whatsapp:false,duitnow:true};
const domains=Object.fromEntries(["store","memberships","boosts","flex_league","team_league"].map(d=>[d,flags]));
const id="00000000-0000-4000-8000-000000000001";
const view={revision:"a".repeat(32),mode:"sandbox",mode_source:"settings",sandbox:{configured:true,source:"vault"},live:{configured:false,source:null},enabled:flags,ready:{...flags,duitnow:false},domain_rules:domains,effective_domain_rails:domains,webhook:{diagnostics_available:true,configured_url_matches:true,recent_valid:0,recent_invalid:0,live_order_deliveries:0,scope:"recent_100_local_deliveries_not_provider_proof"},live_probe:"not_run"};
const timeline={order_id:id,order_state:"pending_review",payment_mode:"sandbox",payment_states:[{id,state:"pending",provider:"duitnow",amount_cents:1000,currency:"MYR",manual_evidence_present:true}],refund_states:[],fulfillment:{recorded_order_state:"pending_review",carrier:null,tracking_present:false,provider_delivery_verified:false},events:[],truncated:false,scope:"current_records_and_recorded_order_transitions_not_full_event_history"};
const mocks={
 "@tanstack/react-start":"export const useServerFn=fn=>fn;",
 "@/components/admin/HitpaySettingsPanel":'export const HITPAY_SETTINGS_QUERY_KEY=["legacy-settings"];',
 "@/lib/store/payment-configuration.functions":`
 const view=${JSON.stringify(view)};
 export async function getPaymentConfiguration(){return view}
 export async function getPaymentConfigurationHistory(){return {items:[],truncated:false}}
 export async function confirmPaymentConfiguration({data}){window.commands.push(data);
 if(!data.confirm_token)return {state:"preview",revision:view.revision,change:data.change,checks:view,blockers:data.change.target==="live"?["Provider readiness required"]:[],confirm_token:"fixture-token"};
 return {state:"confirmed",receipt_id:"${id}",revision:view.revision,replayed:false,read_back:"verified"};}
 `,
 "@/lib/store/order-operational-timeline.functions":`export async function getOrderOperationalTimeline(){return ${JSON.stringify(timeline)}}`
};
const result=await build({stdin:{contents:`
 import React from "react";import {createRoot} from "react-dom/client";import {QueryClient,QueryClientProvider} from "@tanstack/react-query";
 import {PaymentConfigurationPanel} from "@/components/admin/payments/PaymentConfigurationPanel";
 import {OrderOperationalTimeline} from "@/components/admin/OrderOperationalTimeline";
 window.commands=[];createRoot(document.getElementById("root")).render(<QueryClientProvider client={new QueryClient({defaultOptions:{queries:{retry:false},mutations:{retry:false}}})}><PaymentConfigurationPanel/><OrderOperationalTimeline orderId="${id}"/></QueryClientProvider>);
 `,loader:"tsx",resolveDir:process.cwd()},bundle:true,write:false,format:"iife",platform:"browser",jsx:"automatic",define:{"process.env.NODE_ENV":'"production"'},plugins:[{name:"fixture-only",setup(b){b.onResolve({filter:/.*/},a=>Object.hasOwn(mocks,a.path)?{path:a.path,namespace:"mock"}:undefined);b.onLoad({filter:/.*/,namespace:"mock"},a=>({contents:mocks[a.path],loader:"js",resolveDir:process.cwd()}));b.onResolve({filter:/^@\//},a=>b.resolve(resolve(root,a.path.slice(2)),{kind:a.kind,resolveDir:root}));}}]});
let browser;
try{browser=await chromium.launch({headless:true,channel:"chrome"});}catch{browser=await chromium.launch({headless:true});}
try{
 for(const width of [320,390,768,1280]){
  const page=await browser.newPage({viewport:{width,height:900}});
  const errors=[];page.on("pageerror",e=>errors.push(String(e)));
  const cdp=await page.context().newCDPSession(page);await cdp.send("Runtime.enable");
  // Minimal fixture CSS only; this is an interaction check, not production theme acceptance.
  await page.setContent('<html><head><style>body{margin:8px;font-family:sans-serif}button{margin:3px;max-width:100%;white-space:normal}section{padding:8px;border:1px solid #aaa;overflow-wrap:anywhere}input{max-width:100%}</style></head><body><div id="root"></div></body></html>');
  await page.addScriptTag({content:result.outputFiles[0].text});
  await page.getByText("Effective mode:").waitFor();
  await page.getByText(/evidence on file, not approval/).waitFor();
  await page.getByRole("button",{name:"Preview live"}).click();
  await page.getByText("Provider readiness required").waitFor();
  assert(await page.getByRole("button",{name:"Confirm exact change"}).isDisabled());
  await page.getByRole("button",{name:"Cancel"}).click();
  await page.getByRole("button",{name:"Preview sandbox"}).click();
  await page.getByRole("button",{name:"Confirm exact change"}).waitFor();
  await page.getByRole("button",{name:"Confirm exact change"}).click();
  await page.getByText(/read-back verified/).waitFor();
  const cmds=await page.evaluate(()=>window.commands);
  assert.equal(cmds.length,3);assert.equal(cmds[0].confirm_token,undefined);assert.equal(cmds[2].confirm_token,"fixture-token");
  const metrics=await cdp.send("Page.getLayoutMetrics");
  assert.equal(errors.length,0,errors.join("\n"));assert(metrics.cssContentSize.width<=width+1);
  console.log("PASS Chrome/CDP",width,"live blocker, exact sandbox confirmation, independent order state, no page errors");
  await page.close();
 }
}finally{await browser.close();}
