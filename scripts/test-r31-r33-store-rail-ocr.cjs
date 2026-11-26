"use strict";
// Exact actual source handlers/resolvers with synthetic DB, storage and
// provider boundaries. No network, database, customer notifications or SQL.
const a=require("node:assert/strict"),fs=require("node:fs"),p=require("node:path"),M=require("node:module"),crypto=require("node:crypto");
const {test,beforeEach}=require("node:test"),root=p.resolve(__dirname,"..");
const deps=M.createRequire(p.join(process.env.RELEASE_TEST_DEPS??root,"package.json"));
const ts=deps("typescript"),z=deps("zod").z;
const U="11111111-1111-4111-8111-111111111111",P="22222222-2222-4222-8222-222222222222",V="33333333-3333-4333-8333-333333333333",O="44444444-4444-4444-8444-444444444444",I="55555555-5555-4555-8555-555555555555",PAY="66666666-6666-4666-8666-666666666666",P2="77777777-7777-4777-8777-777777777777",V2="88888888-8888-4888-8888-888888888888";
const RECUR="fixture-subscription",URL="https://sandbox.hit-pay.com/fixture/subscription",PATH=U+"/"+O+"-123.png",EXP="2099-01-01T00:00:00Z";
const every=()=>({hitpay:true,whatsapp:true,duitnow:true});
const baseSettings=()=>({mode:"sandbox",hitpay_enabled:true,whatsapp_enabled:true,duitnow_enabled:true,whatsapp_number:"60123456789",duitnow_qr_image_url:"https://fixture.invalid/qr",duitnow_qr_verified_at:"2026-01-01T00:00:00Z",duitnow_account_name:"Fixture Merchant",domain_rules:{store:every(),memberships:every(),boosts:every(),flex_league:every(),team_league:every()},slots:{}});
let settings,settingsError,rows,errors,calls,posts,gets,deletes,ocrCalls,signs,updates,receipts,audits,claimState,completeFail,completeNoLedger,providerStatus,providerReply,listReply,returnReply,ocrReply,ocrFail,ocrRace,disableAfterClaim,adminRole,providerDeleteStatus,proofReceipt,proofWrites,notices;
const captured=new Map(),loaded=new Map();
const context=()=>({userId:U,claims:{email:"fixture@example.invalid"},supabase:db});
function sf(){let validator=x=>x;const chain={middleware:()=>chain,inputValidator:f=>(validator=f,chain),handler:f=>async arg=>f({data:validator(arg?.data),context:arg?.context??context()})};return chain;}
function fail(message="fixture failure"){return {data:null,error:{message}};}
function success(data){return {data,error:null};}
const db={
 rpc:async(name,args={})=>{
  calls.push({name,args:{...args}});
  switch(name){
   case"hitpay_admin_settings_view":return settingsError?fail("settings absent"):success(settings);
   case"hitpay_runtime_mode":return success("sandbox");
   case"hitpay_runtime_credentials":return success({api_key:"fixture-key",salt:"fixture-salt"});
   case"claim_membership_checkout_slot":
    if(disableAfterClaim)settings.hitpay_enabled=false;
    return success(claimState);
   case"resolve_provider_creation":{
    if(completeFail)return fail();
    const i=rows.membership_billing_intents;
    if(args._outcome==="created"||args._outcome==="recovered"){
      Object.assign(i,{provider_creation_state:"ready",recurring_billing_id:args._recurring_id,provider_ref:args._recurring_id,checkout_url:args._checkout_url});
      if(!completeNoLedger)rows.membership_provider_subscriptions={intent_id:I,user_id:U,tier:i.tier,recurring_billing_id:args._recurring_id,status:"active"};
    }
    return success({ok:true,state:i.provider_creation_state,intent_id:i.id});
   }
   case"has_role":return success(adminRole);
   case"apply_membership_event":return success({ok:true});
   case"cancel_membership_autorenew":return success({ok:true});
   case"submit_store_duitnow_proof_v1":
    if(proofReceipt)return success({...proofReceipt,created:false});
    if(!args.p_allow_create)return success({state:"absent",order_id:O,actor_id:U});
    proofWrites++;
    proofReceipt={order_id:O,actor_id:U,payment_id:PAY,receipt_path:PATH,created:true,payment_status:"pending_review",order_status:"pending_review"};
    rows.orders.status="pending_review";
    return success({...proofReceipt});
   case"create_notification":notices++;return success(true);
   case"claim_whatsapp_order":return success({payment_id:PAY,created:true});
   case"begin_store_payment_attempt":return fail("unplanned write");
   default:throw Error("Unexpected RPC "+name);
  }
 },
 auth:{admin:{getUserById:async()=>({data:{user:{email:"fixture@example.invalid"}}})}},
 storage:{from:bucket=>({createSignedUrl:async(path)=>{a.equal(bucket,"manual-payments");signs.push(path);return success({signedUrl:"https://fixture.invalid/private-receipt"});}})},
 from(table){
  let filters=[],action="select",payload=null,count=false;
  const selectResult=single=>{
   if(errors[table])return fail(errors[table]);
   let data=rows[table]??null;
   const match=x=>x&&filters.every(([k,v,op])=>op==="in"?v.includes(x[k]):op==="neq"?x[k]!==v:x[k]===v);
   if(action==="insert"){updates.push({table,action,payload});return success({id:I});}
   if(action==="update"){
    updates.push({table,action,payload,filters:[...filters]});
    if(table==="payments"&&ocrRace)rows.payments.status="succeeded";
    if(!data||!match(data))return success(null);
    Object.assign(data,payload);
    return success(single?{id:data.id}:data);
   }
   if(Array.isArray(data)){const result=data.filter(match);return {data:single?(result[0]??null):result,count:count?result.length:null,error:null};}
   if(!data||!match(data))return {data:null,count:count?0:null,error:null};
   return {data,count:count?1:null,error:null};
  };
  const q={select:(c,o)=>(count=o?.count==="exact",q),eq:(k,v)=>(filters.push([k,v,"eq"]),q),is:(k,v)=>(filters.push([k,v,"eq"]),q),neq:(k,v)=>(filters.push([k,v,"neq"]),q),in:(k,v)=>(filters.push([k,v,"in"]),q),limit:()=>q,order:()=>q,
   update:v=>(action="update",payload=v,q),insert:v=>(action="insert",payload=v,q),maybeSingle:async()=>selectResult(true),single:async()=>selectResult(true),then:(resolve,reject)=>Promise.resolve(selectResult(false)).then(resolve,reject)};
  return q;
 }
};
const mocks={
 "@tanstack/react-start":{createServerFn:sf},
 "@tanstack/react-start/server":{getRequest:()=>({url:"https://fixture.invalid",headers:new Headers({authorization:"Bearer fixture"})})},
 "@supabase/supabase-js":{createClient:()=>({auth:{getClaims:async()=>success({claims:{sub:U}})}})},
 "@/integrations/supabase/client.server":{supabaseAdmin:db},
 "@/integrations/supabase/auth-middleware":{requireSupabaseAuth:()=>{}},
 "@/lib/notify-admins.server":{notifyAdmins:async()=>{notices++;}},
 "@/lib/membership-emails.server":{sendMembershipReceipt:async v=>receipts.push(v)},
 "@/lib/payment-audit.server":{reportNonFatalPaymentStep:async(...x)=>audits.push(x)},
 "@/lib/error-reporter.server":{reportServerError:async()=>{}},
 "zod":deps("zod"),
};
function getSource(f){const bytes=fs.readFileSync(f);captured.set(p.relative(root,f).replaceAll("\\","/"),crypto.createHash("sha256").update(bytes).digest("hex"));return bytes.toString("utf8");}
function compile(code,f,extra={}){
 const mod=new M(f,module);mod.filename=f;mod.paths=module.paths;
 mod.require=(name)=>Object.hasOwn(extra,name)?extra[name]:load(name,f);
 const result=ts.transpileModule(code,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022},fileName:f,reportDiagnostics:true});
 const errs=result.diagnostics.filter(d=>d.category===ts.DiagnosticCategory.Error);a.equal(errs.length,0,JSON.stringify(errs.map(x=>x.messageText)));
 mod._compile(result.outputText,f);return mod.exports;
}
function load(name,parent){
 if(Object.hasOwn(mocks,name))return mocks[name];
 if(name.startsWith("node:"))return require(name);
 if(!name.startsWith("@/")&&!name.startsWith("."))throw Error("Unapproved external module "+name);
 let base=name.startsWith("@/")?p.join(root,"src",name.slice(2)):p.resolve(p.dirname(parent),name);
 let f=[base,base+".ts",base+".tsx",p.join(base,"index.ts")].find(x=>fs.existsSync(x)&&fs.statSync(x).isFile());
 if(!f)throw Error("Unresolved source "+name);
 if(!loaded.has(f))loaded.set(f,compile(getSource(f),f));
 return loaded.get(f);
}
const runtime=load("@/lib/hitpay-runtime.server"),rails=load("@/lib/payment-rails.server"),quoteModule=load("@/lib/commerce-quote"),store=load("@/lib/commerce-payment.server"),member=load("@/lib/membership-billing.functions"),ocr=load("@/lib/duitnow-ocr.server");
const orderFile=p.join(root,"src/lib/orders.functions.ts"),orderSource=getSource(orderFile);
const from=orderSource.indexOf("export const submitStoreDuitNowProof"),end=orderSource.indexOf("export const",orderSource.indexOf("export const submitWhatsAppOrderClaim")+12);
a.ok(from>=0&&end>from);
const orderSnippet=orderSource.slice(from,end);
const orderFns=compile('import {createServerFn} from "@tanstack/react-start";import {z} from "zod";import {getRequest} from "@tanstack/react-start/server";import {supabaseAdmin} from "@/integrations/supabase/client.server";import {requireSupabaseAuth} from "@/integrations/supabase/auth-middleware";import {assertQuotedStoreManualPaymentMode} from "@/lib/store/order-effect-mode";\n'+orderSnippet,orderFile);
const tier=(tier="plus",cycle="monthly")=>({tier,cycle});
const userArg=data=>({data,context:context()});
function pendingIntent(t="plus",cycle="monthly",price=1500){return {id:I,user_id:U,tier:t,cycle,amount_cents:price,currency:"MYR",provider:"hitpay",provider_ref:null,recurring_billing_id:null,checkout_url:null,status:"pending",payment_mode:"sandbox",provider_creation_state:"in_progress"};}
function readyIntent(){Object.assign(rows.membership_billing_intents,{provider_creation_state:"ready",recurring_billing_id:RECUR,provider_ref:RECUR,checkout_url:URL});rows.membership_provider_subscriptions={intent_id:I,user_id:U,tier:rows.membership_billing_intents.tier,recurring_billing_id:RECUR,status:"active"};claimState={ok:true,state:"ready",intent_id:I};}
beforeEach(async()=>{
 settings=baseSettings();settingsError=false;calls=[];posts=[];gets=[];deletes=[];ocrCalls=[];signs=[];updates=[];receipts=[];audits=[];errors={};adminRole=true;
 claimState={ok:true,state:"create_provider",intent_id:I,lease_token:"fixture-token"};completeFail=false;completeNoLedger=false;providerStatus=200;providerReply={id:RECUR,checkout_url:URL};listReply=[];returnReply={id:RECUR,reference:"mem_"+I,status:"active",amount:"15.00",currency:"MYR"};ocrReply={amount_cents:1500,currency:"MYR",receiver_name:"Fixture Merchant",txn_id:"synthetic-txn",confidence:0.95};ocrFail=false;ocrRace=false;disableAfterClaim=false;providerDeleteStatus=204;proofReceipt=null;proofWrites=0;notices=0;
 process.env.PUBLIC_APP_ORIGIN="https://fixture.invalid";process.env.LOVABLE_API_KEY="fixture-ai-key";process.env.HITPAY_MODE="sandbox";process.env.HITPAY_SANDBOX_API_KEY="fixture-env-key";process.env.HITPAY_SANDBOX_SALT="fixture-env-salt";process.env.SUPABASE_URL="https://fixture.invalid";process.env.SUPABASE_PUBLISHABLE_KEY="fixture-pub";
 const quote=await quoteModule.hashCommerceQuote(quoteModule.calculateCommerceQuote({lines:[{variant_id:V,product_id:P,product_kind:"physical",delivery_method:"shipping",quantity:1,unit_price_cents:1500,currency:"MYR",preorder:false}],membership:{tier:"free",welcome_eligible:false},product_rules:[],shipping:{region:"MY",rate_cents:0,free_above_cents:null,currency:"MYR"},tax_cents:0}));
 rows={orders:{id:O,user_id:U,status:"pending",total_cents:1500,currency:"MYR",guest_expires_at:null,reservation_expires_at:EXP,reservation_released:false,commerce_quote:quote,payment_mode:"live"},order_entitlements:null,order_items:[{order_id:O,variant_id:V,quantity:1,unit_price_cents:1500,line_key:quote.lines[0].line_key??null}],products:[{id:P,title:"Fixture Kit",price_cents:1500,product_kind:"physical",payment_rails:every()}],product_variants:[{id:V,product_id:P,price_cents:1500}],membership_tiers:{tier:"plus",active:true,price_monthly_cents:1500,price_yearly_cents:15000,currency:"MYR",hitpay_plan_monthly_id:null,hitpay_plan_yearly_id:null},membership_billing_intents:pendingIntent(),membership_provider_subscriptions:null,memberships:{user_id:U,tier:"plus",recurring_billing_id:RECUR,provider:"hitpay",payment_mode:"sandbox",status:"active",period_end:EXP},payments:{id:PAY,order_id:O,user_id:U,provider:"duitnow",provider_ref:PATH,amount_cents:1500,currency:"MYR",status:"pending_review",orders:{id:O,user_id:U,status:"pending_review",total_cents:1500,currency:"MYR",payment_mode:"live"}},public_payment_methods:{id:1,whatsapp_number:"60123456789"}};
 global.fetch=async(endpoint,opts={})=>{
  if(endpoint==="https://ai.gateway.lovable.dev/v1/chat/completions"){
   ocrCalls.push({endpoint});if(ocrFail)throw Error("synthetic OCR timeout");
   return new Response(JSON.stringify({choices:[{message:{tool_calls:[{function:{name:"report_receipt",arguments:JSON.stringify(ocrReply)}}]}}]}));
  }
  a.ok(String(endpoint).startsWith("https://api.sandbox.hit-pay.com/"),"NO LIVE OR EXTERNAL PROVIDER "+endpoint);
  if(opts.method==="POST"){posts.push({endpoint,body:JSON.parse(opts.body),opts});return new Response(JSON.stringify(providerReply),{status:providerStatus});}
  if(opts.method==="DELETE"){deletes.push(endpoint);return new Response(null,{status:providerDeleteStatus});}
  gets.push(endpoint);return new Response(JSON.stringify(String(endpoint).includes("?reference=")?listReply:returnReply));
 };
});
const rpcCount=name=>calls.filter(x=>x.name===name).length;
const denied=p=>a.rejects(p,/rail_not_allowed_for_domain|no_common_payment_rail|hitpay_not_configured/);
const orderRail=rail=>rails.assertOrderRailAllowed(O,rail);
test("actual resolver: all three globally and per-product enabled on a live manual-compatible Store order",async()=>{
 a.deepEqual((await rails.resolveOrderCheckoutRails(O)).resolved.rails,["hitpay","whatsapp","duitnow"]);
});
for(const rail of ["hitpay","whatsapp","duitnow"]){
 test("actual server gate denies explicit global "+rail+" false",async()=>{settings[rail+"_enabled"]=false;await denied(orderRail(rail));});
 test("actual server gate denies explicit Store domain "+rail+" false",async()=>{settings.domain_rules.store[rail]=false;await denied(orderRail(rail));});
 test("actual server gate denies product "+rail+" false",async()=>{rows.products[0].payment_rails[rail]=false;await denied(orderRail(rail));});
}
test("mixed cart uses intersection of every paid product",async()=>{
 rows.products.push({id:P2,title:"Other",price_cents:2000,product_kind:"physical",payment_rails:{hitpay:false,whatsapp:true,duitnow:false}});
 rows.product_variants.push({id:V2,product_id:P2,price_cents:2000});
 const x=await rails.resolveCheckoutRails({domain:"store",items:[{variant_id:V,quantity:1},{variant_id:V2,quantity:1}]});a.deepEqual(x.rails,["whatsapp"]);
});
test("missing or malformed global switch is not enablement",async()=>{delete settings.hitpay_enabled;settings.duitnow_enabled="true";settings.whatsapp_enabled=1;a.deepEqual((await rails.resolveOrderCheckoutRails(O)).resolved.rails,[]);});
test("missing settings RPC is fail closed even with synthetic credentials",async()=>{settingsError=true;await denied(orderRail("hitpay"));});
test("missing Store domain policy is not default enablement",async()=>{delete settings.domain_rules.store;a.deepEqual((await rails.resolveOrderCheckoutRails(O)).resolved.rails,[]);});
test("missing, invalid QR verification prevents DuitNow",async()=>{delete settings.duitnow_qr_verified_at;settings.duitnow_account_number="123";await denied(orderRail("duitnow"));settings.duitnow_qr_verified_at="bad";await denied(orderRail("duitnow"));});
test("sandbox-stamped Store orders never offer real manual rails",async()=>{rows.orders.payment_mode="sandbox";a.deepEqual((await rails.resolveOrderCheckoutRails(O)).resolved.rails,["hitpay"]);});
test("corrupt product rail JSON refuses; variant-parent mismatch refuses",async()=>{rows.products[0].payment_rails={hitpay:true};await a.rejects(orderRail("hitpay"),/rail_resolution_failed/);rows.products[0].payment_rails=every();rows.product_variants[0].product_id=P2;await a.rejects(orderRail("hitpay"),/rail_resolution_failed/);});
test("actual Store HitPay initiation refuses disabled global or product rail before begin RPC or POST",async()=>{rows.orders.payment_mode="sandbox";settings.hitpay_enabled=false;await denied(store.startQuotedStorePayment(rows.orders,"fixture@example.invalid","https://fixture.invalid/success"));settings.hitpay_enabled=true;rows.products[0].payment_rails.hitpay=false;await denied(store.startQuotedStorePayment(rows.orders,"fixture@example.invalid","https://fixture.invalid/success"));a.equal(rpcCount("begin_store_payment_attempt"),0);a.equal(posts.length,0);});
test("actual Store DuitNow new proof refuses disabled before creating receipt or OCR",async()=>{settings.duitnow_enabled=false;await denied(orderFns.submitStoreDuitNowProof(userArg({order_id:O,receipt_path:PATH})));a.equal(calls.filter(x=>x.name==="submit_store_duitnow_proof_v1"&&x.args.p_allow_create).length,0);a.equal(ocrCalls.length,0);});
test("actual Store WhatsApp new claim refuses disabled before RPC",async()=>{settings.whatsapp_enabled=false;await denied(orderFns.submitWhatsAppOrderClaim(userArg({order_id:O})));a.equal(rpcCount("claim_whatsapp_order"),0);});
test("actual Store proof creates one pending review receipt and runs OCR only on new proof; disabled replay is read-only",async()=>{
 const input={order_id:O,receipt_path:PATH};
 const r=await orderFns.submitStoreDuitNowProof(userArg(input));
 a.equal(r.created,true);a.equal(r.receipt_status,"analyzed");a.equal(proofWrites,1);a.equal(ocrCalls.length,1);a.equal(rows.payments.status,"pending_review");a.equal(notices,2);
 settings.duitnow_enabled=false;
 const again=await orderFns.submitStoreDuitNowProof(userArg({...input,reconcile_only:true}));
 a.equal(again.created,false);a.equal(again.payment_id,PAY);a.equal(proofWrites,1);a.equal(ocrCalls.length,1);a.equal(notices,2);
});
test("actual Store proof and WhatsApp claims deny per-product rail toggles",async()=>{
 rows.products[0].payment_rails.duitnow=false;
 await denied(orderFns.submitStoreDuitNowProof(userArg({order_id:O,receipt_path:PATH})));
 rows.products[0].payment_rails.whatsapp=false;
 await denied(orderFns.submitWhatsAppOrderClaim(userArg({order_id:O})));
 a.equal(proofWrites,0);a.equal(rpcCount("claim_whatsapp_order"),0);a.equal(ocrCalls.length,0);
});
test("memberships locked to HitPay even if saved policy tries manual rails",async()=>{a.deepEqual((await rails.resolveCheckoutRails({domain:"memberships"})).rails,["hitpay"]);await denied(rails.assertCheckoutRailAllowed({domain:"memberships",rail:"duitnow"}));await denied(rails.assertCheckoutRailAllowed({domain:"memberships",rail:"whatsapp"}));});
test("global HitPay off rejects actual membership start before claim",async()=>{settings.hitpay_enabled=false;await denied(member.startMembershipCheckout(userArg(tier())));a.equal(rpcCount("claim_membership_checkout_slot"),0);a.equal(posts.length,0);});
test("R33 debug response logs metadata only",()=>{const s=getSource(p.join(root,"src/lib/membership-billing.functions.ts"));a.ok(s.includes('JSON.stringify({ status: res.status, ok: res.ok })'));a.ok(!s.includes('body: redactHitpayBody(parsedBody)'));});
test("OCR exact amount and currency remains advisory pending review, not payment confirmation",async()=>{const r=await ocr.runDuitNowReceiptOcr(PAY,U);a.equal(r.confidence,"high_confidence");a.equal(rows.payments.status,"pending_review");a.equal(rows.payments.receipt_status,"analyzed");a.equal(signs[0],PATH);a.equal(ocrCalls.length,1);});
test("OCR one-cent difference or different currency produces mismatch",async()=>{ocrReply.amount_cents=1501;let r=await ocr.runDuitNowReceiptOcr(PAY,U);a.equal(r.confidence,"mismatch");ocrReply.amount_cents=1500;ocrReply.currency="SGD";r=await ocr.runDuitNowReceiptOcr(PAY,U);a.equal(r.confidence,"mismatch");a.equal(rows.payments.status,"pending_review");});
test("OCR malformed numeric and missing currency evidence not high confidence",async()=>{ocrReply.amount_cents=1500.5;ocrReply.confidence=50;delete ocrReply.currency;const r=await ocr.runDuitNowReceiptOcr(PAY,U);a.equal(r.confidence,"needs_review");});
test("OCR wrong rail, foreign storage path and terminal receipt never sign",async()=>{rows.payments.provider="whatsapp";await a.rejects(ocr.runDuitNowReceiptOcr(PAY,U),/invalid_receipt/);rows.payments.provider="duitnow";rows.payments.provider_ref="foreign/path.jpg";await a.rejects(ocr.runDuitNowReceiptOcr(PAY,U),/invalid_receipt/);rows.payments.provider_ref=PATH;rows.payments.status="succeeded";await a.rejects(ocr.runDuitNowReceiptOcr(PAY,U),/invalid_receipt/);a.equal(signs.length,0);});
test("OCR timeout stays pending and records failure; no automatic approval",async()=>{ocrFail=true;const r=await ocr.runDuitNowReceiptOcr(PAY,U);a.equal(r.receipt_status,"ocr_failed");a.equal(rows.payments.status,"pending_review");a.equal(rows.payments.receipt_status,"ocr_failed");});
test("OCR concurrent approval cannot overwrite terminal payment evidence or report analyzed success",async()=>{ocrRace=true;const r=await ocr.runDuitNowReceiptOcr(PAY,U);a.equal(r.ok,false);a.equal(rows.payments.status,"succeeded");a.equal(rows.payments.receipt_status,undefined);});
process.on("beforeExit",()=>{
 const target=process.env.RELEASE_TEST_EVIDENCE;
 if(target&&!fs.existsSync(target))fs.writeFileSync(target,JSON.stringify({scope:"R33 actual Store handlers/resolvers and OCR plus membership disabled gate and log source check; synthetic DB/storage/HitPay/OCR; no external network or native SQL",source_pins:Object.fromEntries(captured),harness_sha256:crypto.createHash("sha256").update(fs.readFileSync(__filename)).digest("hex")},null,2)+"\n",{flag:"wx"});
});
