"use strict";
// Exact actual source handlers/resolvers with synthetic DB, storage and
// provider boundaries. No network, database, customer notifications or SQL.
const a=require("node:assert/strict"),fs=require("node:fs"),p=require("node:path"),M=require("node:module"),crypto=require("node:crypto");
const {test,beforeEach}=require("node:test"),root=p.resolve(__dirname,"..");
const deps=M.createRequire(p.join(process.env.RELEASE_TEST_DEPS??root,"package.json"));
const ts=deps("typescript"),z=deps("zod").z;
const U="11111111-1111-4111-8111-111111111111",P="22222222-2222-4222-8222-222222222222",V="33333333-3333-4333-8333-333333333333",O="44444444-4444-4444-8444-444444444444",I="55555555-5555-4555-8555-555555555555",PAY="66666666-6666-4666-8666-666666666666",P2="77777777-7777-4777-8777-777777777777",V2="88888888-8888-4888-8888-888888888888";
const RECUR="99999999-9999-4999-8999-999999999999",TOKEN="aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",URL="https://sandbox.hit-pay.com/fixture/subscription",PATH=U+"/"+O+"-123.png",EXP="2099-01-01T00:00:00Z";
const every=()=>({hitpay:true,whatsapp:true,duitnow:true});
const baseSettings=()=>({mode:"sandbox",hitpay_enabled:true,whatsapp_enabled:true,duitnow_enabled:true,whatsapp_number:"+60123456789",duitnow_qr_image_url:"https://fixture.invalid/qr",duitnow_qr_verified_at:"2026-01-01T00:00:00Z",duitnow_account_name:"Fixture Merchant",domain_rules:{store:every(),memberships:every(),boosts:every(),flex_league:every(),team_league:every()},slots:{}});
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
   case"admin_payment_readiness_v2":{
    if(settingsError)return fail("authority unavailable");
    const railNames=["hitpay","whatsapp","duitnow"];
    if(!railNames.every(r=>typeof settings[r+"_enabled"]==="boolean"))return success(null);
    const enabled=Object.fromEntries(railNames.map(r=>[r,settings[r+"_enabled"]]));
    const configured={hitpay:true,whatsapp:/^[+][1-9][0-9]{9,14}$/.test(settings.whatsapp_number??""),duitnow:!!settings.duitnow_qr_image_url&&!!settings.duitnow_account_name&&Number.isFinite(Date.parse(settings.duitnow_qr_verified_at))&&Date.parse(settings.duitnow_qr_verified_at)<=Date.now()};
    const ready=Object.fromEntries(railNames.map(r=>[r,enabled[r]&&configured[r]]));
    const domain_rules=Object.fromEntries(["store","memberships","boosts","flex_league","team_league"].map(d=>{
     const flags=settings.domain_rules?.[d];
     return [d,d==="memberships"||d==="boosts"?{hitpay:true,whatsapp:false,duitnow:false}:flags&&Object.keys(flags).length===3&&railNames.every(r=>typeof flags[r]==="boolean")?flags:{hitpay:false,whatsapp:false,duitnow:false}];
    }));
    const revision="a".repeat(32);
    return success({authority_version:"payment-authority-v2",revision,mode:settings.mode,enabled,configured,ready,domain_rules,hitpay_evidence:{source:"vault",mode:settings.mode,revision}});
   }
   case"hitpay_admin_settings_view":return settingsError?fail("settings absent"):success(settings);
   case"hitpay_runtime_mode":return success("sandbox");
   case"hitpay_runtime_credentials":return success({api_key:"fixture-key",salt:"fixture-salt"});
   case"claim_membership_checkout_slot_v2":
    if(disableAfterClaim)settings.hitpay_enabled=false;
    return success(claimState);
   case"resolve_membership_checkout_slot_v2":{
    if(completeFail)return fail();
    const i=rows.membership_billing_intents;
    {
      Object.assign(i,{provider_creation_state:"ready",recurring_billing_id:args.p_subscription_id,provider_ref:args.p_subscription_id,checkout_url:args.p_checkout_url});
      if(!completeNoLedger)rows.membership_provider_subscriptions={intent_id:I,user_id:U,tier:i.tier,recurring_billing_id:args.p_subscription_id,status:"active"};
    }
    return success({ok:true,state:i.provider_creation_state,intent_id:i.id});
   }
   case"has_role":return success(adminRole);
   case"membership_paid_return_v2":return success(returnReply);
   case"approve_historical_membership_receipt_v2":return success({ok:true,duplicate:false});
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
const orderFns=compile('import {createServerFn} from "@tanstack/react-start";import {z} from "zod";import {getRequest} from "@tanstack/react-start/server";import {supabaseAdmin} from "@/integrations/supabase/client.server";import {requireSupabaseAuth} from "@/integrations/supabase/auth-middleware";import {assertQuotedStoreManualPaymentMode} from "@/lib/store/order-effect-mode";import {checkoutPaymentBindingSchema,hasCheckoutPaymentBinding} from "@/lib/store/checkout-payment-binding";\n'+orderSnippet,orderFile);
const tier=(tier="plus",cycle="monthly")=>({tier,cycle});
const userArg=data=>({data,context:context()});
function pendingIntent(t="plus",cycle="monthly",price=1500){return {id:I,user_id:U,tier:t,cycle,amount_cents:price,currency:"MYR",provider:"hitpay",provider_ref:null,recurring_billing_id:null,checkout_url:null,status:"pending",payment_mode:"sandbox",provider_creation_state:"in_progress",provider_creation_token:TOKEN};}
function readyIntent(){Object.assign(rows.membership_billing_intents,{provider_creation_state:"ready",recurring_billing_id:RECUR,provider_ref:RECUR,checkout_url:URL});rows.membership_provider_subscriptions={intent_id:I,user_id:U,tier:rows.membership_billing_intents.tier,recurring_billing_id:RECUR,status:"active"};claimState={ok:true,state:"ready",intent_id:I};}
beforeEach(async()=>{
 settings=baseSettings();settingsError=false;calls=[];posts=[];gets=[];deletes=[];ocrCalls=[];signs=[];updates=[];receipts=[];audits=[];errors={};adminRole=true;
 claimState={ok:true,state:"create_provider",intent_id:I,lease_token:TOKEN};completeFail=false;completeNoLedger=false;providerStatus=200;providerReply={id:RECUR,checkout_url:URL,reference:"mem_"+I,customer_email:"fixture@example.invalid",amount:"15.00",currency:"MYR",cycle:"monthly",status:"pending"};listReply=[];returnReply={id:RECUR,reference:"mem_"+I,status:"active",amount:"15.00",currency:"MYR"};ocrReply={amount_cents:1500,currency:"MYR",receiver_name:"Fixture Merchant",txn_id:"synthetic-txn",confidence:0.95};ocrFail=false;ocrRace=false;disableAfterClaim=false;providerDeleteStatus=204;proofReceipt=null;proofWrites=0;notices=0;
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
test("missing or malformed global switch is not enablement",async()=>{delete settings.hitpay_enabled;settings.duitnow_enabled="true";settings.whatsapp_enabled=1;await a.rejects(rails.resolveOrderCheckoutRails(O),/authority/);});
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
test("global HitPay off rejects actual membership start before claim",async()=>{settings.hitpay_enabled=false;await denied(member.startMembershipCheckout(userArg(tier())));a.equal(rpcCount("claim_membership_checkout_slot_v2"),0);a.equal(posts.length,0);});
test("R33 debug response logs metadata only",()=>{const s=getSource(p.join(root,"src/lib/membership-billing.functions.ts"));a.ok(s.includes('JSON.stringify({ status: res.status, ok: res.ok })'));a.ok(!s.includes('body: redactHitpayBody(parsedBody)'));});
test("OCR exact amount and currency remains advisory pending review, not payment confirmation",async()=>{const r=await ocr.runDuitNowReceiptOcr(PAY,U);a.equal(r.confidence,"high_confidence");a.equal(rows.payments.status,"pending_review");a.equal(rows.payments.receipt_status,"analyzed");a.equal(signs[0],PATH);a.equal(ocrCalls.length,1);});
test("OCR one-cent difference or different currency produces mismatch",async()=>{ocrReply.amount_cents=1501;let r=await ocr.runDuitNowReceiptOcr(PAY,U);a.equal(r.confidence,"mismatch");ocrReply.amount_cents=1500;ocrReply.currency="SGD";r=await ocr.runDuitNowReceiptOcr(PAY,U);a.equal(r.confidence,"mismatch");a.equal(rows.payments.status,"pending_review");});
test("OCR malformed numeric and missing currency evidence not high confidence",async()=>{ocrReply.amount_cents=1500.5;ocrReply.confidence=50;delete ocrReply.currency;const r=await ocr.runDuitNowReceiptOcr(PAY,U);a.equal(r.confidence,"needs_review");});
test("OCR wrong rail, foreign storage path and terminal receipt never sign",async()=>{rows.payments.provider="whatsapp";await a.rejects(ocr.runDuitNowReceiptOcr(PAY,U),/invalid_receipt/);rows.payments.provider="duitnow";rows.payments.provider_ref="foreign/path.jpg";await a.rejects(ocr.runDuitNowReceiptOcr(PAY,U),/invalid_receipt/);rows.payments.provider_ref=PATH;rows.payments.status="succeeded";await a.rejects(ocr.runDuitNowReceiptOcr(PAY,U),/invalid_receipt/);a.equal(signs.length,0);});
test("OCR timeout stays pending and records failure; no automatic approval",async()=>{ocrFail=true;const r=await ocr.runDuitNowReceiptOcr(PAY,U);a.equal(r.receipt_status,"ocr_failed");a.equal(rows.payments.status,"pending_review");a.equal(rows.payments.receipt_status,"ocr_failed");});
test("OCR concurrent approval cannot overwrite terminal payment evidence or report analyzed success",async()=>{ocrRace=true;const r=await ocr.runDuitNowReceiptOcr(PAY,U);a.equal(r.ok,false);a.equal(rows.payments.status,"succeeded");a.equal(rows.payments.receipt_status,undefined);});

const charge=load("@/lib/membership-charge.server"),cancel=load("@/lib/membership-payment-evidence");
const chargeBody=()=>({id:PAY,channel:"recurrent",status:"succeeded",recurring_billing_id:RECUR,reference:"mem_"+I,amount:"15.00",currency:"MYR",closed_at:"2026-11-26T01:00:01.123456Z"});
const raw=JSON.stringify(chargeBody()),secret="synthetic-endpoint-secret",sig=crypto.createHmac("sha256",secret).update(raw).digest("hex");
test("explicit endpoint HMAC binds sandbox",()=>a.equal(charge.strictMembershipSignedMode(raw,sig,[{mode:"sandbox",value:secret,endpoint:true}]),"sandbox"));
test("same salt in both modes is ambiguous",()=>a.equal(charge.strictMembershipSignedMode(raw,sig,[{mode:"sandbox",value:secret,endpoint:true},{mode:"live",value:secret,endpoint:true}]),null));
test("shared salt alias cannot grant",()=>a.equal(charge.strictMembershipSignedMode(raw,sig,[{mode:"unknown",value:secret,endpoint:false}]),null));
test("API salt alone cannot grant",()=>a.equal(charge.strictMembershipSignedMode(raw,sig,[{mode:"sandbox",value:secret,endpoint:false}]),null));
test("body tamper rejected",()=>a.equal(charge.strictMembershipSignedMode(raw+" ",sig,[{mode:"sandbox",value:secret,endpoint:true}]),null));
test("signed successful charge preserves exact cents and timestamp",()=>{const x=charge.parseMembershipCharge(chargeBody(),"sandbox","charge","created");a.equal(x.amountCents,1500);a.equal(x.subscriptionId,RECUR);a.equal(x.chargeId,PAY);a.equal(x.occurredAt,"2026-11-26T01:00:01.123456Z");});
for(const [label,mut] of [
 ["setup",x=>x.status="active"],["no subscription",x=>delete x.recurring_billing_id],["same charge and subscription",x=>x.recurring_billing_id=PAY],["alias conflict",x=>x.subscription_id=I],["wrong reference",x=>x.reference="club_"+I],["ref alias conflict",x=>x.reference_number="mem_"+U],["no currency",x=>delete x.currency],["fractional cent",x=>x.amount="15.001"],["negative money",x=>x.amount="-15"],["no settlement timestamp",x=>delete x.closed_at],["refunded charge",x=>x.refunded_amount="15.00"],["payment request alias",x=>x.payment_request_id=O],["wrong channel",x=>x.channel="online"]]){
 test("charge refuses "+label,()=>{const x=chargeBody();mut(x);a.equal(charge.parseMembershipCharge(x,"sandbox","charge","created"),null);});
}
test("pending or setup delivery routed to membership hold; Store unmarked does not match",()=>{a.equal(charge.isMembershipDelivery({channel:"recurrent"},"charge"),true);a.equal(charge.isMembershipDelivery({reference:"mem_"+I},"payment_request"),true);a.equal(charge.isMembershipDelivery({reference:"order_"+O},"payment_request"),false);});
test("failed charge evidence cannot masquerade as successful",()=>{const x=chargeBody();x.status="failed";a.equal(charge.parseMembershipCharge(x,"sandbox","charge","created"),null);a.equal(charge.parseMembershipCharge(x,"sandbox","charge","failed").status,"failed");});
test("charge calls exactly v2 RPC with exact bound fields",async()=>{const e=charge.parseMembershipCharge(chargeBody(),"sandbox","charge","created");let n=0;const r=await charge.applyBoundMembershipCharge(e,async(name,args)=>{n++;a.equal(name,"apply_membership_charge_v2");a.deepEqual(args,{p_mode:"sandbox",p_subscription_id:RECUR,p_charge_id:PAY,p_reference:"mem_"+I,p_amount_cents:1500,p_currency:"MYR",p_occurred_at:e.occurredAt,p_status:"succeeded"});return success({state:"applied",phase:"initial",user_id:U,tier:"plus",event_id:"hitpay:membership-initial:"+I})});a.equal(r.state,"applied");a.equal(n,1);});
test("malformed RPC result not a successful grant",async()=>{const e=charge.parseMembershipCharge(chargeBody(),"sandbox","charge","created");await a.rejects(charge.applyBoundMembershipCharge(e,async()=>success({ok:true})),/unverified/);});
test("database held result remains held",async()=>{const e=charge.parseMembershipCharge(chargeBody(),"sandbox","charge","created");a.equal((await charge.applyBoundMembershipCharge(e,async()=>success({state:"held",reason:"charge_binding_mismatch"}))).state,"held");});
for(const t of ["plus","pro","elite"])for(const c of ["monthly","yearly"]){
 test("actual checkout "+t+" "+c+" binds exactly once",async()=>{const amount=c==="yearly"?15000:1500;rows.membership_tiers.tier=t;rows.membership_billing_intents=pendingIntent(t,c,amount);providerReply.cycle=c;providerReply.amount=String(amount/100);const result=await member.startMembershipCheckout(userArg(tier(t,c)));a.equal(result.url,URL);a.deepEqual([result.actor_id,result.tier,result.cycle,result.mode,result.provider_ref,result.recurring_billing_id],[U,t,c,"sandbox",RECUR,RECUR]);a.equal(posts.length,1);a.equal(rpcCount("resolve_membership_checkout_slot_v2"),1);a.equal(posts[0].body.amount,amount/100);a.equal(posts[0].body.reference,"mem_"+I);});
}
test("existing ready checkout returns canonical ledger URL without POST",async()=>{readyIntent();a.equal((await member.startMembershipCheckout(userArg(tier()))).url,URL);a.equal(posts.length,0);});
test("ready with missing ledger rejects",async()=>{readyIntent();rows.membership_provider_subscriptions=null;await a.rejects(member.startMembershipCheckout(userArg(tier())),/ready_unverified/);a.equal(posts.length,0);});
test("in progress does not POST",async()=>{claimState={ok:true,state:"in_progress",intent_id:I};const x=await member.startMembershipCheckout(userArg(tier()));a.deepEqual([x.state,x.url,x.actor_id,x.tier,x.cycle,x.mode],["in_progress",null,U,"plus","monthly","sandbox"]);a.equal(posts.length,0);});
test("uncertain 5xx followed by recover empty never reposts",async()=>{providerStatus=503;await a.rejects(member.startMembershipCheckout(userArg(tier())),/outcome_unverified/);claimState={ok:true,state:"recover",intent_id:I,lease_token:TOKEN};listReply={data:[],meta:{total:0},links:{next:null}};await a.rejects(member.startMembershipCheckout(userArg(tier())),/recovery_requires/);a.equal(posts.length,1);a.equal(gets.length,1);});
test("exact recovery adopts complete result without POST",async()=>{claimState={ok:true,state:"recover",intent_id:I,lease_token:TOKEN};listReply={data:[providerReply],meta:{total:1},links:{next:null}};a.equal((await member.startMembershipCheckout(userArg(tier()))).url,URL);a.equal(posts.length,0);a.equal(gets.length,1);});
test("recovery with additional page holds",async()=>{claimState={ok:true,state:"recover",intent_id:I,lease_token:TOKEN};listReply={data:[providerReply],meta:{total:2},links:{next:"https://fixture.invalid/next"}};await a.rejects(member.startMembershipCheckout(userArg(tier())),/recovery_requires/);a.equal(posts.length,0);});
test("provider mismatch refuses commit",async()=>{providerReply.amount="14.99";await a.rejects(member.startMembershipCheckout(userArg(tier())),/provider_binding_unverified/);a.equal(rpcCount("resolve_membership_checkout_slot_v2"),0);});
test("claim token mismatch refuses POST",async()=>{rows.membership_billing_intents.provider_creation_token=U;await a.rejects(member.startMembershipCheckout(userArg(tier())),/lease_unverified/);a.equal(posts.length,0);});
test("disabled after claim refuses POST",async()=>{disableAfterClaim=true;await denied(member.startMembershipCheckout(userArg(tier())));a.equal(posts.length,0);});
test("browser active return without charge receipt is pending read only",async()=>{const r=await member.confirmMembershipCheckoutReturn(userArg({intent_id:I,status:"active",reference:RECUR}));a.equal(r.ok,false);a.equal(rpcCount("membership_paid_return_v2"),1);a.equal(posts.length+gets.length+updates.length,0);});
test("committed return receipt read succeeds, no provider or entitlement mutation",async()=>{returnReply={ok:true,tier:"plus",payment_mode:"live"};const r=await member.confirmMembershipCheckoutReturn(userArg({intent_id:I}));a.equal(r.ok,true);a.equal(posts.length+gets.length+updates.length,0);});

test("sandbox return confirms simulation only, no paid tier or mutation",async()=>{
 returnReply={ok:true,tier:"elite",payment_mode:"sandbox"};
 const r=await member.confirmMembershipCheckoutReturn(userArg({intent_id:I,status:"active"}));
 a.deepEqual(r,{ok:false,tier:null,state:"sandbox_confirmed",reason:"sandbox_no_entitlement"});
 a.equal(posts.length+gets.length+updates.length,0);
});
test("missing or malformed mode refuses live activation",async()=>{
 for(const payment_mode of [undefined,null,"test","LIVE"]){
  returnReply={ok:true,tier:"elite",payment_mode};
  const r=await member.confirmMembershipCheckoutReturn(userArg({intent_id:I,status:"active"}));
  a.equal(r.ok,false);a.equal(r.tier,null);a.equal(r.state,"pending");
 }
 a.equal(posts.length+gets.length+updates.length,0);
});

test("new manual membership receipt blocked; historical staff receipt still approves atomically",async()=>{await a.rejects(member.submitMembershipDuitnowReceipt(userArg({tier:"plus",cycle:"yearly"})),/Existing manual/);rows.membership_billing_intents.provider="manual";const r=await member.approveMembershipIntent(userArg({intent_id:I}));a.equal(r.ok,true);a.equal(rpcCount("approve_historical_membership_receipt_v2"),1);a.equal(receipts.length,1);});
test("manual approval denies nonboolean admin and HitPay intent",async()=>{adminRole="true";await a.rejects(member.approveMembershipIntent(userArg({intent_id:I})),/Forbidden/);adminRole=true;await a.rejects(member.approveMembershipIntent(userArg({intent_id:I})),/manual_receipt_unverified/);a.equal(rpcCount("approve_historical_membership_receipt_v2"),0);});
const snapshot=()=>({operation_id:O,intent_id:I,user_id:U,tier:"plus",provider:"hitpay",recurring_billing_id:RECUR,payment_mode:"sandbox",state:"pending"});
test("cancel provider before finalization",async()=>{const trace=[];const r=await cancel.cancelBoundMembership(U,"plus",{snapshot:async()=>snapshot(),cancelProvider:async(id,mode)=>{trace.push("provider");a.equal(id,RECUR);a.equal(mode,"sandbox");return true},finalize:async()=>{trace.push("finalize");return true}});a.equal(r.ok,true);a.deepEqual(trace,["provider","finalize"]);});
test("cancel failure does not finalize",async()=>{let n=0;await a.rejects(cancel.cancelBoundMembership(U,"plus",{snapshot:async()=>snapshot(),cancelProvider:async()=>false,finalize:async()=>{n++;return true}}),/provider_cancel_failed/);a.equal(n,0);});
test("thrown provider error stays held and does not expose provider text or finalize",async()=>{let n=0;await a.rejects(cancel.cancelBoundMembership(U,"plus",{snapshot:async()=>snapshot(),cancelProvider:async()=>{throw Error("synthetic private provider response")},finalize:async()=>{n++;return true}}),e=>/provider_cancel_failed/.test(e.message)&&!e.message.includes("private"));a.equal(n,0);});
test("thrown finalization error reports reconciliation without leaking private details",async()=>{let n=0;await a.rejects(cancel.cancelBoundMembership(U,"plus",{snapshot:async()=>snapshot(),cancelProvider:async()=>{n++;return true},finalize:async()=>{throw Error("synthetic private database response")}}),e=>/membership_cancel_reconciliation_required/.test(e.message)&&!e.message.includes("private"));a.equal(n,1);});
test("confirmed cancel replay no provider call",async()=>{let n=0;await cancel.cancelBoundMembership(U,"plus",{snapshot:async()=>({...snapshot(),state:"confirmed"}),cancelProvider:async()=>{n++;return true},finalize:async()=>{n++;return true}});a.equal(n,0);});
test("wrong mode cancel rejected before provider",async()=>{let n=0;await a.rejects(cancel.cancelBoundMembership(U,"plus",{snapshot:async()=>snapshot(),cancelProvider:async()=>{n++;return true},finalize:async()=>true},{mode:"live"}),/unverified/);a.equal(n,0);});
test("actual provider 404 without positive cancellation proof stays false",async()=>{providerDeleteStatus=404;returnReply={id:RECUR,status:"active"};a.equal(await member.hitpayCancelRecurring(RECUR,"sandbox"),false);a.equal(deletes.length,1);});
test("actual provider 404 plus bound cancelled GET recovers",async()=>{providerDeleteStatus=404;returnReply={id:RECUR,status:"cancelled"};a.equal(await member.hitpayCancelRecurring(RECUR,"sandbox"),true);});
test("actual provider 204 confirms; no ambient or live call",async()=>{a.equal(await member.hitpayCancelRecurring(RECUR,"sandbox"),true);await a.rejects(member.hitpayCancelRecurring(RECUR),/mode_unknown/);a.equal(deletes.length,1);});
for(const url of ["https://evil.hit-pay.com/a","https://hit-pay.com/a","https://sandbox.hit-pay.com:444/a","https://bad@sandbox.hit-pay.com/a","https://sandbox.hit-pay.com/a#fragment","https://sandbox.hit-pay.com/a b"]){
 test("checkout refuses unbound hosted URL "+url,async()=>{providerReply.checkout_url=url;await a.rejects(member.startMembershipCheckout(userArg(tier())),/checkout_url_unverified/);a.equal(rpcCount("resolve_membership_checkout_slot_v2"),0);});
}
test("malformed recovery lookup never becomes proof of absence",async()=>{claimState={ok:true,state:"recover",intent_id:I,lease_token:TOKEN};listReply={data:null};await a.rejects(member.startMembershipCheckout(userArg(tier())),/recovery_requires/);a.equal(posts.length,0);a.equal(rpcCount("resolve_membership_checkout_slot_v2"),0);});
test("successful resolve response without durable ledger refuses URL",async()=>{completeNoLedger=true;await a.rejects(member.startMembershipCheckout(userArg(tier())),/ready_unverified/);a.equal(posts.length,1);});
test("ready replay with ledger owned by different intent refuses URL",async()=>{readyIntent();rows.membership_provider_subscriptions.intent_id=O;await a.rejects(member.startMembershipCheckout(userArg(tier())),/ready_unverified/);a.equal(posts.length,0);});
test("wrong actor or stale plan snapshot refuses provider request",async()=>{rows.membership_billing_intents.user_id=O;await a.rejects(member.startMembershipCheckout(userArg(tier())),/intent_unverified/);rows.membership_billing_intents.user_id=U;rows.membership_billing_intents.amount_cents=1499;await a.rejects(member.startMembershipCheckout(userArg(tier())),/intent_unverified/);a.equal(posts.length,0);});
test("truthy malformed claim does not authorize provider POST",async()=>{claimState.ok="true";await a.rejects(member.startMembershipCheckout(userArg(tier())),/claim_unverified/);a.equal(posts.length,0);});
test("failed initial payment resumes existing ready subscription, no POST",async()=>{readyIntent();rows.membership_billing_intents.status="failed";const x=await member.startMembershipCheckout(userArg(tier()));a.equal(x.provider_ref,RECUR);a.equal(posts.length,0);});
test("failed initial and later renewal use different charge identities at RPC boundary",async()=>{const e=charge.parseMembershipCharge(chargeBody(),"sandbox","charge","created");const renewal={...e,chargeId:P2};const out=await charge.applyBoundMembershipCharge(renewal,async(name,args)=>{a.equal(args.p_charge_id,P2);return success({state:"applied",phase:"renewal",user_id:U,tier:"plus",event_id:"hitpay:membership-charge-v2:sandbox:"+P2})});a.equal(out.phase,"renewal");});
test("scheduled cancellation preserves active access before paid end and not after",()=>{const tr=load("@/lib/membership-transitions");const row={tier:"plus",status:"active",period_end:"2026-11-26T02:00:00Z"};a.equal(tr.effectiveTier([row],new Date("2026-11-26T01:00:00Z")),"plus");a.equal(tr.effectiveTier([row],new Date("2026-11-26T02:00:00Z")),"free");a.equal(tr.effectiveTier([{...row,period_end:"invalid"}],new Date("2026-11-26T01:00:00Z")),"free");a.equal(tr.effectiveTier([{...row,period_end:null}],new Date("2026-11-26T01:00:00Z")),"plus");});
test("cancel SQL retains paid status and finite period, expiry is time-bounded",()=>{const sql=getSource(p.join(root,"docs/agentic/omnicommerce/r34-membership-authority-v2-candidate.sql"));const cancel=sql.slice(sql.indexOf("CREATE FUNCTION public.membership_finalize_cancel_v2"),sql.indexOf("CREATE FUNCTION public.approve_historical_membership_receipt_v2"));a.ok(cancel.includes("UPDATE public.memberships SET cancel_at_period_end=true"));a.ok(!cancel.includes("status=CASE WHEN status='active'"));a.ok(sql.includes("AND isfinite(period_end) AND period_end<=statement_timestamp()"));a.ok(sql.includes("WHERE status IN ('active','cancelled','past_due') AND period_end IS NOT NULL"));});
test("SQL source guards are present (not native execution)",()=>{const sql=getSource(p.join(root,"docs/agentic/omnicommerce/r34-membership-authority-v2-candidate.sql"));for(const marker of ["PRIMARY KEY(payment_mode,charge_id)","membership_charge_receipts_v2_one_initial","charge_binding_mismatch","renewal_binding_or_history_unverified","membership_cancel_operations_v2_pending_user","legacy effective EXECUTE remains","unexpected effective DML","approve_historical_membership_receipt_v2","COMMIT;"])a.ok(sql.includes(marker),marker);});
test("actual webhook membership branch precedes general Store idempotency",()=>{const source=getSource(p.join(root,"src/routes/api.public.webhooks.hitpay.ts"));a.ok(source.indexOf("if(isMembershipDelivery(payload,headerObject))")<source.indexOf("// ---- Idempotency gate"));a.ok(!source.includes('rpc("apply_membership_event"'));a.ok(source.includes('result.state==="applied"&&mode==="live"'));});

const transitions=load("@/lib/membership-transitions");
const boundary=new Date("2026-11-26T12:00:00.000Z");
const membershipRow=(status,end,tier="elite")=>({id:O,user_id:U,tier,status,period_start:"2026-10-26T12:00:00.000Z",period_end:end});
test("R4 historical cancelled null denies actual TS entitlement",()=>a.equal(transitions.effectiveTier([membershipRow("cancelled",null)],boundary),"free"));
test("R4 historical cancelled null preserves valid lower tier",()=>a.equal(transitions.effectiveTier([membershipRow("cancelled",null),membershipRow("active","2026-11-27T12:00:00Z","pro")],boundary),"pro"));
test("R4 actual TS expiry never manufactures date or event for null cancelled",()=>{const row=membershipRow("cancelled",null);const result=transitions.applyExpiry([row],boundary);a.deepEqual(result.rows,[row]);a.deepEqual(result.newEvents,[]);a.equal(result.effective,"free");});
test("R4 actual TS finite cancellation at boundary; replay idempotent",()=>{const row=membershipRow("cancelled",boundary.toISOString());a.equal(transitions.effectiveTier([row],new Date(boundary.getTime()-1)),"elite");a.equal(transitions.effectiveTier([row],boundary),"free");const first=transitions.applyExpiry([row],boundary);a.equal(first.rows[0].status,"expired");a.equal(first.newEvents.length,1);a.equal(transitions.applyExpiry(first.rows,boundary).newEvents.length,0);});
test("R4 active null remains established policy; malformed/infinite finite dates deny",()=>{a.equal(transitions.effectiveTier([membershipRow("active",null)],boundary),"elite");for(const status of ["active","cancelled"])for(const end of ["infinity","-infinity","invalid"])a.equal(transitions.effectiveTier([membershipRow(status,end)],boundary),"free");});
test("R4 SQL exact entitlement and monthly boost predicates, preimage and no invented expiry (static only)",()=>{const sql=getSource(p.join(root,"docs/agentic/omnicommerce/r34-membership-authority-v2-candidate.sql"));a.ok(sql.includes("OR (status = 'cancelled' AND period_end IS NOT NULL AND isfinite(period_end) AND period_end > now())"));a.ok(sql.includes("OR (m.status = 'cancelled' AND m.period_end IS NOT NULL AND isfinite(m.period_end) AND m.period_end > now())"));a.ok(sql.includes("status = 'active' AND (period_end IS NULL OR (isfinite(period_end) AND period_end > now()))"));a.ok(sql.includes("WHERE status IN ('active','cancelled','past_due') AND period_end IS NOT NULL\n AND isfinite(period_end) AND period_end<=statement_timestamp()"));a.ok(sql.includes("membership tier preimage drift"));a.ok(sql.includes("membership internal tier effective EXECUTE drift"));});
process.on("beforeExit",()=>{
 const target=process.env.RELEASE_TEST_EVIDENCE;
 if(target&&!fs.existsSync(target))fs.writeFileSync(target,JSON.stringify({scope:"R34 exact source Store/OCR and membership charge/checkout/cancel/receipt boundary controls; synthetic DB/provider; SQL assertions only; no network or native SQL",source_pins:Object.fromEntries(captured),harness_sha256:crypto.createHash("sha256").update(fs.readFileSync(__filename)).digest("hex")},null,2)+"\n",{flag:"wx"});
});
