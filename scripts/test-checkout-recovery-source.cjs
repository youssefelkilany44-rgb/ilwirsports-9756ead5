"use strict";
// Bounded source/DOM + actual server-function handlers against synthetic RPCs.
// No Vite, full typecheck, native database, real network, or provider.
const fs=require("node:fs"),path=require("node:path"),assert=require("node:assert/strict"),Module=require("node:module"),crypto=require("node:crypto"),{test,beforeEach,afterEach}=require("node:test");
const root=path.resolve(__dirname,".."),depRoot=path.resolve(process.env.CHECKOUT_TEST_DEPS??root),dep=Module.createRequire(path.join(depRoot,"package.json")),ts=dep("typescript");
(async()=>{
 const {Window}=await import(require("node:url").pathToFileURL(path.join(depRoot,"node_modules/happy-dom/lib/index.js")).href);
 const window=new Window({url:"https://fixture.invalid/",settings:{disableJavaScriptEvaluation:true,disableCSSFileLoading:true,disableIframePageLoading:true,disableJavaScriptFileLoading:true}});
 for(const [name,value] of Object.entries({window,document:window.document,navigator:window.navigator,HTMLElement:window.HTMLElement,Node:window.Node,Event:window.Event,MouseEvent:window.MouseEvent,MutationObserver:window.MutationObserver,CustomEvent:window.CustomEvent,IS_REACT_ACT_ENVIRONMENT:true}))Object.defineProperty(globalThis,name,{value,writable:true,configurable:true});
 const React=dep("react"),rq=dep("@tanstack/react-query"),{render,screen,act,fireEvent,cleanup,waitFor}=dep("@testing-library/react"),h=React.createElement;
 const id="11111111-1111-4111-8111-111111111111",variant="22222222-2222-4222-8222-222222222222",variant2="33333333-3333-4333-8333-333333333333",token="44444444-4444-4444-8444-444444444444",actor="55555555-5555-4555-8555-555555555555",draft="66666666-6666-4666-8666-666666666666",q="a".repeat(64),q2="c".repeat(64),secret="b".repeat(64);
 const key="ilwir:checkout-creation:v1:guest:anonymous";
 const basket=[{variant_id:variant,quantity:2,customization:{config_revision:draft,values:{name:"Fixture"}}},{variant_id:variant2,quantity:1}];
 let search,auth,client,quote,serverQuote,entry,loseCreate,events,rpcs,creates,proofReads,replays,payCalls,railCalls,net,nav,notices,embed,forceState,delayReplay,manualState,manualReads,mode,providerCalls,attemptState,providerLoss,allowFixtureProvider,orderReads,uploadCalls,notifications,cartEmpty,railDomain,competitionWrites,competitionState,competitionReads,loseCompetition,foreignLedger,attemptQuote,attemptOverride,completionConflict,recheckOrder;
 const makeQuote=(hash=q)=>({shipping_region:null,quote_hash:hash,grand_total_cents:3000,currency:"MYR",membership_snapshot:{tier:"free"},lines:basket.map((x)=>({...x,product_id:id,unit_price_cents:1000,line_key:"",gift_offer_id:null})),base_subtotal_cents:3000,payable_shipping_cents:0,product_discounts:[],order_discounts:[],tax_cents:0});
 const historical=(state="ready")=>({state,request_id:entry.binding.p_request_id,order_id:id,quote_hash:entry.binding.p_quote_hash,total_cents:3000,currency:"MYR",payment_mode:entry.order.payment_mode,receipt_at:"2026-11-26T00:00:00Z",evidence_hash:q});
 const full=()=>({created:false,request_id:entry.binding.p_request_id,evidence_hash:q,order:entry.order});
 const supabaseAdmin={rpc:async(n,b)=>{
   rpcs.push([n,{...b}]);
   if(n==="recover_store_checkout_journey_v1"){
     proofReads.push(b);
     if(!entry)return {data:{proof:null,disposition:"recorded",body_text:null},error:null};
     for(const k of ["p_request_id","p_actor","p_secret_hash","p_quote_hash"])if(b[k]!==entry.binding[k])return {data:null,error:{message:"scope mismatch"}};
     const state=forceState??"ready";
     return {data:{proof:historical(state),disposition:state==="ready"?"resume":"recorded",body_text:state==="ready"?entry.body_text:null},error:null};
   }
   if(n==="recover_store_checkout_creation_v1"){
    if(b.p_request_hash===null)proofReads.push(b);else replays.push(b);
    if(delayReplay&&entry&&b.p_request_hash!==null){const d=delayReplay;delayReplay=null;await d;}
    if(!entry)return {data:null,error:null};
    for(const k of ["p_request_id","p_actor","p_secret_hash","p_quote_hash"])if(b[k]!==entry.binding[k])return {data:null,error:{message:"scope mismatch"}};
    if(b.p_request_hash===null)return {data:historical(forceState??"ready"),error:null};
    if(b.p_request_hash!==entry.binding.p_request_hash)return {data:null,error:{message:"exact digest mismatch"}};
    return {data:forceState&&forceState!=="ready"?historical(forceState):full(),error:null};
   }
   if(n==="create_store_checkout_once_v1"||n==="create_store_checkout_once_v2"){
    creates.push(b);
    if(entry){
     for(const k of ["p_request_id","p_actor","p_secret_hash","p_request_hash","p_quote_hash"])if(b[k]!==entry.binding[k])return {data:null,error:{message:"scope mismatch"}};
     return {data:full(),error:null};
    }
    const binding=Object.fromEntries(["p_request_id","p_actor","p_secret_hash","p_request_hash","p_quote_hash"].map(k=>[k,b[k]]));
    entry={binding,body_text:b.p_request_text,order:{...b.p_order,id,user_id:b.p_actor,guest_token:b.p_actor?null:token,guest_expires_at:b.p_actor?null:"2099-01-01T00:00:00Z",status:"pending",total_cents:b.p_quote.grand_total_cents,currency:b.p_quote.currency,payment_mode:"sandbox",commerce_quote:b.p_quote,guest_email:b.p_order.guest_email??"fixture@example.invalid"}};
    if(loseCreate)return {data:null,error:{message:"synthetic committed response lost"}};
    return {data:{...full(),created:true},error:null};
   }
   if(n==="begin_store_payment_attempt"){
    assert.equal(b._mode,"sandbox");assert.equal(b._quote_hash,entry.order.commerce_quote.quote_hash);
    // Synthetic serialized ledger model, not a PostgreSQL concurrency proof.
    if(foreignLedger||attemptState&&attemptQuote!==b._quote_hash)return {data:null,error:{message:"PAYMENT_RECONCILIATION_REQUIRED"}};
    if(attemptOverride)return {data:attemptOverride,error:null};
    const common={order_id:id,mode:b._mode,quote_hash:b._quote_hash,attempt_token:token};
    if(!attemptState){attemptState="creating";attemptQuote=b._quote_hash;return {data:{...common,claimed:true,state:"creating",payment_id:null,provider_ref:null,url:null},error:null};}
    if(attemptState==="ready")return {data:{...common,claimed:false,state:"ready",payment_id:id,provider_ref:"fixture-request",url:"https://sandbox.hit-pay.com/payment-request/fixture"},error:null};
    return {data:{...common,claimed:false,state:attemptState,payment_id:null,provider_ref:null,url:null},error:null};
   }
   if(n==="complete_store_payment_attempt"){
     assert.equal(attemptState,"creating");assert.equal(b._attempt_token,token);
     if(completionConflict||foreignLedger)return {data:null,error:{message:"PAYMENT_RECONCILIATION_REQUIRED"}};
     attemptState="ready";return {data:id,error:null};
   }
   if(n==="submit_store_duitnow_proof_v1"){
     manualReads.push(b.p_allow_create);
     assert.equal(b.p_order_id,id);assert.equal(b.p_actor,actor);
     if(manualState)return {data:manualState,error:null};
     if(!b.p_allow_create)return {data:{state:"absent",order_id:id,actor_id:actor},error:null};
     assert.equal(entry.order.payment_mode,"live");
     manualState={payment_id:variant2,order_id:id,actor_id:actor,receipt_path:b.p_path,created:false,payment_status:"pending_review",order_status:"pending_review"};
     entry.order.status="pending_review";return {data:{...manualState,created:true},error:null};
   }
   if(n==="submit_competition_duitnow_proof_v1"){
     competitionReads.push(b.p_allow_create);
     if(!["flex_league","team_league"].includes(railDomain)||entry.order.commerce_quote!==null||b.p_order_id!==id||b.p_actor!==actor)return {data:null,error:{message:"competition_order_unverified"}};
     if(competitionState){
       if(competitionState.receipt_path!==b.p_path)return {data:null,error:{message:"payment_reconciliation_required"}};
       return {data:competitionState,error:null};
     }
     if(!b.p_allow_create)return {data:{state:"absent",order_id:id,actor_id:actor},error:null};
     competitionWrites.push("payment","order","audit");entry.order.status="pending_review";
     competitionState={payment_id:variant2,order_id:id,actor_id:actor,receipt_path:b.p_path,created:false,payment_status:"pending_review",order_status:"pending_review"};
     if(loseCompetition){loseCompetition=false;return {data:null,error:{message:"synthetic committed response lost"}};}
     return {data:{...competitionState,created:true},error:null};
   }
   if(n==="commerce_free_reward_quote_v1"){assert.equal(b.p_user,actor);return {data:{status:"none",amount_cents:0},error:null};}
   if(n==="create_notification"){notifications.push(n);return {data:null,error:null};}
   throw Error("unmocked RPC "+n);
 },from:n=>{
   if(n==="product_variants")return{select:()=>({in:async(_col,ids)=>({data:ids.map(id=>({id,products:{title:"Fixture item"},product_packages:null,size:null,color:null})),error:null})})};
   if(n==="orders"){
     const query={select:()=>query,eq:()=>query,maybeSingle:async()=>{orderReads++;return {data:entry?.order??null,error:null}},single:async()=>{orderReads++;return {data:recheckOrder??entry?.order??null,error:null}},update:(patch)=>({eq:async(_k,oid)=>{assert.equal(oid,id);competitionWrites.push("order");Object.assign(entry.order,patch);return{error:null}}})};return query;
   }
   if(n==="payments")return{insert:(row)=>({select:()=>({single:async()=>{assert.equal(row.order_id,id);competitionWrites.push("payment");return{data:{id:variant2},error:null}}})})};
   if(n==="payment_audit_logs")return{insert:async()=>{competitionWrites.push("audit");return {error:null}}};
   if(n==="user_roles")return{select:()=>({in:async()=>({data:[],error:null})})};
   if(n==="carts"){const query={select:()=>query,eq:()=>query,maybeSingle:async()=>({data:{id:variant2},error:null})};return query;}
   if(n==="cart_items")return{select:()=>({eq:async()=>({data:cartEmpty?[]:[{id:variant2,variant_id:variant,quantity:1,customer_input_snapshot:null}],error:null})})};
   if(n==="store_deployment")return{select:()=>({eq:()=>({maybeSingle:async()=>{notifications.push("contact");return {data:{whatsapp_order_number:"+60000000000"},error:null}}})})};
   if(n==="public_payment_methods")return{select:()=>({eq:()=>({maybeSingle:async()=>{notifications.push("contact");return {data:{whatsapp_number:"+60000000000"},error:null}}})})};
   throw Error("unmocked table "+n);
 },storage:{from:()=>({createSignedUploadUrl:async path=>{uploadCalls.push(path);return {data:{signedUrl:"https://fixture.invalid/upload",path,token:"fixture"},error:null}}})},auth:{admin:{getUserById:async()=>({data:{user:{email:"member@example.invalid"}}})}}};
 function createServerFn(){let validator=x=>x;const chain={middleware(){return chain},inputValidator(fn){validator=fn;return chain},handler(fn){return async({data}={})=>fn({data:validator(data),context:{userId:auth.user?.id,claims:{email:"member@example.invalid"},supabase:supabaseAdmin}})}};return chain}
 const mocks={
 "@tanstack/react-start":{useServerFn:fn=>fn,createServerFn},
 "@tanstack/react-start/server":{getRequest:()=>({url:"https://fixture.invalid/checkout"})},
 "@tanstack/react-router":{createFileRoute:()=>c=>({...c,useSearch:()=>search}),useNavigate:()=>async v=>{nav.push(v)},Link:({children,to,...p})=>h("a",{href:to,...p},children)},
 "@/lib/auth":{useAuth:()=>auth},"@/lib/auth-boot":{authBoot:{getState:()=>auth}},
 "@/integrations/supabase/client.server":{supabaseAdmin},"@/integrations/supabase/auth-middleware":{requireSupabaseAuth:()=>{}},
 "@/lib/commerce-quote.server":{resolveCommerceQuote:async()=>serverQuote},
 "@/lib/commerce-quote":{memberStoreDiscountPercent:()=>0,parseQuoteRefusal:()=>null},
 "@/lib/hitpay-runtime.server":{resolveHitpayCurrentMode:async()=>({mode:"sandbox"}),resolveHitpayRuntime:async()=>({mode,apiKey:"fixture-key"})},
 "@/lib/store-events.server":{recordStoreEvent:async e=>events.push(e)},
 "@/lib/rate-limit.server":{checkRateLimit:()=>({ok:true})},
 "@/lib/payment-rails.server":{assertOrderRailAllowed:async(...args)=>{railCalls.push(args);return {domain:railDomain,resolved:{rails:["hitpay","duitnow","whatsapp"],limited_by:[],free:false}}}},
 "@/lib/commerce-payment.server":{startQuotedStorePayment:async(o,email,redirect)=>{payCalls.push({o,email,redirect});return{url:"https://sandbox.hit-pay.com/payment-request/fixture",id:"fixture-pay",payment_request_id:"fixture-pay",order_id:id,mode:"sandbox"}}},
 "@/lib/duitnow-ocr.server":{runDuitNowReceiptOcr:async()=>{notifications.push("ocr");return{receipt_status:"analyzed"}}},
 "@/lib/notify-admins.server":{notifyAdmins:async()=>{notifications.push("admins")}},
 "@/lib/rewards-catalog":{REWARDS_CATALOG:[]},"@/lib/store/order-quote-lines":{cardOrderItems:()=>[],quoteLinesForCard:()=>[]},"@/lib/admin-authority-roles":{ADMIN_AUTHORITY_ROLES:["admin"]},"@/lib/admin-recipients":{dedupeAdminRecipients:x=>x},
 "@/lib/store.functions":{getProduct:async()=>({product:{title:"Fixture",product_variants:[]}})},
 "@/lib/ucp/guest-cart.functions":{readUcpGuestCart:async()=>({items:basket,shipping_country:"Malaysia"})},
 "@/lib/store-offers.functions":{getStoreOffersPublic:async()=>[]},
 "@/hooks/useCommerceQuote":{useCommerceQuote:()=>({data:quote,isFetching:false,isError:false,refetch:async()=>{}}),parseQuoteLineIssues:()=>[]},
 "@/components/navigation/BackButton":{BackButton:()=>null},
 "@/components/store/CommerceQuoteSummary":{CommerceQuoteSummary:()=>null},
 "@/components/store/GwpGiftPicker":{GwpGiftPicker:()=>null},
 "@/components/payments/HitPayEmbed":{HitPayEmbed:p=>{embed=p;return h("div",{"data-testid":"fixture-embed"},p.mode+":"+p.paymentRequestId)}},
 "@/components/ui/ilwir/DiamondIcon":{DiamondIcon:()=>null},
 "@/components/ui/async-button":{AsyncButton:({children,...p})=>h("button",p,children)},
 "@/components/ui/button":{Button:React.forwardRef(({children,variant,size,...p},ref)=>h("button",{...p,ref},children))},
 "@/components/ui/input":{Input:React.forwardRef((p,ref)=>h("input",{...p,ref}))},
 "@/components/ui/label":{Label:React.forwardRef((p,ref)=>h("label",{...p,ref}))},
 "@/components/ui/textarea":{Textarea:React.forwardRef((p,ref)=>h("textarea",{...p,ref}))},
 "@/lib/store/product-media-resolver":{resolveProductMedia:()=>({cart:null}),publicMediaUrl:()=>null},
 "@/lib/cart.functions":{getCart:async()=>({items:cartEmpty?[]:[{id:variant2,variant_id:variant,quantity:1,product_variants:{price_cents:3000,products:{title:"Fixture item"}}}],subtotal:3000,shipping:0,currency:"MYR",all_digital:true,shipping_rates:[]})},
 "@/lib/store-preview.functions":{getPreviewCart:async()=>({}),createPreviewCheckout:async()=>{},simulatePreviewPayment:async()=>{}},
 "@/lib/external-open":{openWhatsAppChat:()=>{notifications.push("chat");return{ok:true}},openWhatsAppShare:()=>{notifications.push("share");return{ok:true}}},
 "@/lib/store/receipt-upload-origin":{configuredReceiptStorageOrigin:()=>"https://fixture.invalid"},
 "@/lib/use-realtime-payment-methods":{useRealtimePaymentMethods:()=>({isLive:true,isOnline:true,isRefreshing:false,isError:false,refetch:async()=>{},hitpayReady:true,hitpayEnabled:true})},
 "@/lib/payment-methods.functions":{getOrderCheckoutRails:async()=>({rails:["hitpay","duitnow","whatsapp"],limited_by:[],free:false})},
 "@/lib/commerce-events":{trackBeginCheckout:()=>{},trackAddShippingInfo:()=>{},trackAddPaymentInfo:()=>{}},
 "@/lib/store-catalog-event-id":{catalogItemIdFromQuote:()=>null},
 "@/lib/store-pricing":{formatPriceCents:(n,c)=>c+" "+(n/100).toFixed(2)},
 "@/lib/i18n":{useI18n:()=>({t:k=>k})},
 "sonner":{toast:Object.fromEntries(["error","success","message","info"].map(k=>[k,(...a)=>notices.push(a)]))}
 };
 const origLoad=Module._load,cache=new Map(),pins=new Map();
 function loadSrc(spec){
   const base=path.join(root,"src",spec.slice(2)),filename=[base+".ts",base+".tsx",path.join(base,"index.ts")].find(p=>fs.existsSync(p));assert(filename,"unresolved "+spec);
   if(cache.has(filename))return cache.get(filename).exports;
   const m=new Module(filename,module);m.filename=filename;m.paths=Module._nodeModulePaths(path.dirname(filename));cache.set(filename,m);
   const source=fs.readFileSync(filename,"utf8");pins.set(path.relative(root,filename).replaceAll("\\","/"),crypto.createHash("sha256").update(fs.readFileSync(filename)).digest("hex"));
   m._compile(ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true,target:ts.ScriptTarget.ES2022}}).outputText,filename);return m.exports;
 }
 Module._load=function(spec,parent,isMain){
  if(Object.hasOwn(mocks,spec))return mocks[spec];
  if(spec.startsWith("@/"))return loadSrc(spec);
  if(spec.startsWith("./")&&parent?.filename?.startsWith(path.join(root,"src"))){const alias="@/"+path.relative(path.join(root,"src"),path.resolve(path.dirname(parent.filename),spec)).replaceAll("\\","/");return Object.hasOwn(mocks,alias)?mocks[alias]:loadSrc(alias)}
  if(parent?.filename?.startsWith(path.join(root,"src")+path.sep)&&!spec.startsWith(".")&&!path.isAbsolute(spec)&&!spec.startsWith("node:"))return dep(spec);
  return origLoad.apply(this,arguments)
 };
 const {Route}=loadSrc("@/routes/checkout.guest");
 const {Checkout}=loadSrc("@/components/store/Checkout");
 const actualQuote=loadSrc("@/lib/commerce-quote"),actualPayment=loadSrc("@/lib/commerce-payment.server");
 Object.assign(mocks["@/lib/commerce-quote"],actualQuote); mocks["@/lib/commerce-payment.server"].requirePayableQuote=actualPayment.requirePayableQuote;
 // Preserve the R26 DOM fixtures' fake quote only for the stubbed quote resolver.
 // Real payment/receipt tests below use the actual canonical quote hash.
 const memberPage=()=>h(rq.QueryClientProvider,{client},h(Checkout,{source:"live",mode:"real"}));
 const signedIn=()=>{auth={user:{id:actor,email:"fixture@example.invalid"},authConfirmed:true,loading:false,actorRevision:1,session:{user:{id:actor},access_token:"fixture"}}};
 const manualPath=actor+"/"+id+"-1790000000000.png";
 const realQuote=async()=>{const {quote_hash,...contents}=makeQuote();return actualQuote.hashCommerceQuote({...contents,quote_version:actualQuote.PERSONALIZED_COMMERCE_QUOTE_VERSION});};
 const {CheckoutCreationRecovery}=loadSrc("@/components/store/CheckoutCreationRecovery");
 const guest=loadSrc("@/lib/guest-checkout.functions"),member=loadSrc("@/lib/orders.functions");
 const {parseGuestCheckoutCreation,parseGuestCheckoutReplay,parseMemberCheckoutCreation,parseMemberCheckoutReplay}=loadSrc("@/lib/store/checkout-request-contract");
 const {bindCheckoutCreation}=loadSrc("@/lib/store/checkout-creation-binding.server");
 const {guestOriginalInput,guestReentryRequest,matchesOriginalCheckoutRequest}=loadSrc("@/lib/store/checkout-exact-reentry");
 const page=()=>h(rq.QueryClientProvider,{client},h(Route.component));
 const press=async name=>{const b=await screen.findByRole("button",{name});await act(async()=>fireEvent.click(b));};
 const fill=async(label,value)=>{const el=await screen.findByLabelText(label);await act(async()=>fireEvent.change(el,{target:{value}}));};
 const submitForm=async name=>{const b=await screen.findByRole("button",{name});assert.equal(b.disabled,false);await act(async()=>fireEvent.submit(b.closest("form")));};
 async function initialLoss(){
   const v=render(page());
   await fill("Email","Fixture@Example.Invalid");await fill("Full name","Fixture Customer");await fill("Phone","0123456789");
   await submitForm("Continue to secure payment");
   await screen.findByRole("button",{name:"Check saved checkout"});
   assert.equal(creates.length,1);assert.equal(payCalls.length,0);
   return v;
 }
 async function checkReady(){
   await press("Check saved checkout");await screen.findByText("Verified historical checkout receipt");
   assert.equal(payCalls.length,0);
 }
 async function reenter(phone="0123456789"){
   await press("Verify original request");
   const checkbox=await screen.findByLabelText("Original order contained digital items only");await act(async()=>fireEvent.click(checkbox));
   await fill("Original email","Fixture@Example.Invalid");await fill("Original name","Fixture Customer");await fill("Original phone",phone);
 }
 const stored=()=>JSON.parse(window.sessionStorage.getItem(key));
 const resetClient=()=>{client.clear();client=new rq.QueryClient({defaultOptions:{queries:{retry:false,gcTime:0},mutations:{retry:false,gcTime:0}}})};
 beforeEach(()=>{
   window.localStorage.clear();window.sessionStorage.clear();window.localStorage.setItem("ilwir_guest_cart",JSON.stringify(basket));
   search={};auth={user:null,authConfirmed:true,loading:false,actorRevision:1,session:null};
   client=new rq.QueryClient({defaultOptions:{queries:{retry:false,gcTime:0},mutations:{retry:false,gcTime:0}}});
   quote=makeQuote();serverQuote=makeQuote();entry=null;loseCreate=true;events=[];rpcs=[];creates=[];proofReads=[];replays=[];payCalls=[];railCalls=[];net=[];nav=[];notices=[];embed=null;forceState=null;delayReplay=null;manualState=null;manualReads=[];mode="sandbox";providerCalls=[];attemptState=null;providerLoss=false;allowFixtureProvider=false;orderReads=0;uploadCalls=[];notifications=[];cartEmpty=false;railDomain="store";competitionWrites=[];competitionState=null;competitionReads=[];loseCompetition=false;foreignLedger=null;attemptQuote=null;attemptOverride=null;completionConflict=false;recheckOrder=null;
   globalThis.fetch=async(...args)=>{
     if(allowFixtureProvider&&args[0]==="https://api.sandbox.hit-pay.com/v1/payment-requests"){
       providerCalls.push(args);if(providerLoss)throw Error("synthetic provider loss");
       return new Response(JSON.stringify({id:"fixture-request",url:"https://sandbox.hit-pay.com/payment-request/fixture"}),{status:200});
     }
     net.push(args);throw Error("network prohibited")
   };
 });
 afterEach(()=>{cleanup();client.clear();assert.equal(net.length,0,"real network prohibited");});
 test("actual guest lost committed response: known body one-click lookup, explicit pay only after fresh exact replay",async()=>{
   await initialLoss();const pin=stored();assert.equal(pin.order_id,undefined);assert.deepEqual(Object.keys(pin).sort(),["creation_request_id","creation_secret","quote_hash"]);
   await checkReady();assert.equal(stored().order_id,id);
   assert.equal(screen.queryByLabelText("Original email"),null);
   await press("Verify saved original request");
   await screen.findByRole("button",{name:"Continue to secure payment"});assert.equal(creates.length,1);assert.equal(payCalls.length,0);
   assert.equal(replays.at(-1).p_request_hash,entry.binding.p_request_hash);
   await press("Continue to secure payment");await screen.findByTestId("fixture-embed");
   assert.equal(creates.length,1);assert.equal(payCalls.length,1);assert.equal(payCalls[0].o.id,id);assert.equal(embed.mode,"sandbox");
 });
 test("actual guest reload: restored original multi-item personalized basket and old quote; changed input refused then exact input accepted",async()=>{
   const v=await initialLoss();const old=stored();v.unmount();resetClient();quote=makeQuote(q2);
   render(page());await checkReady();
   assert.equal(screen.queryByRole("button",{name:"Verify saved original request"}),null);
   await reenter("9999999");await submitForm("Verify original request");await screen.findByText(/original request could not be verified/i);
   assert.equal(creates.length,1);assert.equal(payCalls.length,0);assert.equal(stored().creation_request_id,old.creation_request_id);
   await fill("Original phone","0123456789");await submitForm("Verify original request");await screen.findByRole("button",{name:"Continue to secure payment"});
   assert.equal(replays.at(-1).p_request_hash,entry.binding.p_request_hash);assert.equal(replays.at(-1).p_quote_hash,q);
   assert.equal(payCalls.length,0);await press("Continue to secure payment");await screen.findByTestId("fixture-embed");
   assert.equal(creates.length,1);assert.equal(payCalls.length,1);assert.equal(payCalls[0].o.commerce_quote.quote_hash,q);
 });
 test("reload missing original basket holds manual form, cannot create or pay",async()=>{
   const v=await initialLoss();v.unmount();resetClient();window.localStorage.removeItem("ilwir_guest_cart");
   render(page());await checkReady();await press("Verify original request");assert(await screen.findByText(/Restore your original guest basket/));
   assert.equal(screen.getByRole("button",{name:"Verify original request"}).disabled,true);assert.equal(creates.length,1);assert.equal(payCalls.length,0);
 });
 test("proof-only linked and expired cannot mount retry or start payment",async()=>{
   await initialLoss();for(const state of ["expired","linked"]){forceState=state;await press("Check saved checkout");await screen.findByText(state==="expired"?/guest access has expired/:/linked to an account/);
    assert.equal(screen.queryByRole("button",{name:"Verify saved original request"}),null);assert.equal(screen.queryByRole("button",{name:"Verify original request"}),null);}
   assert.equal(payCalls.length,0);assert.equal(creates.length,1);
 });
 test("actual recovery component reacts when matching original state arrives after manual UI render",async()=>{
   const saved={creation_request_id:draft,creation_secret:secret,quote_hash:q,order_id:id},result={state:"ready",request_id:draft,order_id:id,quote_hash:q,total_cents:3000,currency:"MYR",payment_mode:"sandbox",receipt_at:"2026-11-26T00:00:00Z"};
   let retain,called=0,manual=0;const body={creation_request_id:draft,creation_secret:secret,expected_quote_hash:q};
   function Host(){const [known,setKnown]=React.useState(null);retain=setKnown;return h(CheckoutCreationRecovery,{recovery:{stored:saved,result,storageFailed:false,busy:false,guest:true,check:async()=>{},retrySame:()=>false},onRetry:()=>{},onReplay:async()=>{manual++},canReplayKnown:matchesOriginalCheckoutRequest(saved,known),onReplayKnown:async()=>{called++}})}
   render(h(Host));await press("Verify original request");assert(await screen.findByLabelText("Original email"));
   await act(async()=>retain(body));assert.equal(screen.queryByLabelText("Original email"),null);await press("Verify saved original request");await waitFor(()=>assert.equal(called,1));assert.equal(manual,0);
 });
 test("known lookup failure offers explicit manual re-entry, no implicit or concurrent replay",async()=>{
   const saved={creation_request_id:draft,creation_secret:secret,quote_hash:q,order_id:id},result={state:"ready",request_id:draft,order_id:id,quote_hash:q,total_cents:3000,currency:"MYR",payment_mode:"sandbox",receipt_at:"2026-11-26T00:00:00Z"};
   let reject,calls=0,manual=0,checks=0;const d=new Promise((r,j)=>{reject=j;});
   render(h(CheckoutCreationRecovery,{recovery:{stored:saved,result,storageFailed:false,busy:false,guest:true,check:async()=>{checks++},retrySame:()=>false},onRetry:()=>{},onReplay:async(_saved,fields)=>{manual++;assert.equal(fields.email,"fixture@example.invalid")},canReplayKnown:true,onReplayKnown:async()=>{calls++;await d}}));
   await press("Verify saved original request");assert.equal(calls,1);assert.equal(screen.getByRole("button",{name:"Check saved checkout"}).disabled,true);
   await act(async()=>reject(Error("synthetic lookup failure")));await screen.findByRole("alert");
   await press("Re-enter original details instead");const checkbox=await screen.findByLabelText("Original order contained digital items only");await act(async()=>fireEvent.click(checkbox));
   await fill("Original email","fixture@example.invalid");await fill("Original name","Fixture Customer");await fill("Original phone","0123456789");
   await submitForm("Verify original request");assert.equal(manual,1);assert.equal(calls,1);assert.equal(checks,0);
 });
 test("late exact replay after stored attempt replacement cannot mount payment",async()=>{
   await initialLoss();await checkReady();let release;delayReplay=new Promise(r=>{release=r});
   await press("Verify saved original request");await waitFor(()=>assert.equal(screen.getByRole("button",{name:"Check saved checkout"}).disabled,true));
   window.sessionStorage.setItem(key,JSON.stringify({...stored(),creation_request_id:draft}));
   await act(async()=>release());await screen.findByText(/saved original request could not be verified/i);
   assert.equal(screen.queryByRole("button",{name:"Continue to secure payment"}),null);assert.equal(payCalls.length,0);assert.equal(creates.length,1);
 });
 test("older-client payloads fail before RPC or provider at real endpoint validators",async()=>{
   for(const [fn,data] of [[guest.startHitpayGuestCheckout,{order_id:id,guest_token:token}],[guest.replayGuestCheckoutCreation,{order_id:id}],[guest.createGuestOrder,{email:"old@example.invalid"}],[member.startHitpayCheckout,{order_id:id}],[member.replayMemberCheckoutCreation,{order_id:id}],[member.createOrderFromCart,{expected_quote_hash:q,shipping_name:"Legacy"}]]){
    await assert.rejects(()=>fn({data}),/CHECKOUT_CLIENT_UPDATE_REQUIRED/);
   }
   assert.equal(rpcs.length,0);assert.equal(payCalls.length,0);assert.equal(railCalls.length,0);
 });
 test("real guest current endpoint normalization matches exact replay; wrong proof/order/body/token rejected before payment",async()=>{
   const saved={creation_request_id:draft,creation_secret:secret,quote_hash:q,order_id:id},f={digital:true,email:"  Fixture@Example.Invalid  ",name:" Fixture Customer ",phone:"0123456789",address:"",city:"",postcode:"",country:"Malaysia",notes:"Original note",reward:" QA-REWARD ",gift:actor};
   const init={...guestOriginalInput(q,f,basket),creation_request_id:draft,creation_secret:secret};
   const normalized=parseGuestCheckoutCreation(init),rebuilt=parseGuestCheckoutReplay({order_id:id,checkout_request:guestReentryRequest(saved,f,basket)}).checkout_request;
   assert.deepEqual(normalized,rebuilt);const binding=bindCheckoutCreation(normalized,null,normalized);
   entry={binding,order:{id,user_id:null,guest_token:token,guest_expires_at:"2099-01-01T00:00:00Z",status:"pending",total_cents:3000,currency:"MYR",payment_mode:"sandbox",commerce_quote:serverQuote,guest_email:normalized.email}};
   const proof=await guest.recoverGuestCheckoutCreation({data:{creation_request_id:draft,creation_secret:secret,expected_quote_hash:q}});assert.deepEqual(Object.keys(proof).sort(),["currency","order_id","payment_mode","quote_hash","receipt_at","request_id","state","total_cents"]);
   for(const bad of [{order_id:id,guest_token:token,checkout_request:proof},{order_id:variant,guest_token:token,checkout_request:rebuilt},{order_id:id,guest_token:actor,checkout_request:rebuilt},{order_id:id,guest_token:token,checkout_request:{...rebuilt,creation_secret:q}},{order_id:id,guest_token:token,checkout_request:{...rebuilt,notes:"Changed"}},{order_id:id,guest_token:token,checkout_request:{...rebuilt,items:[...rebuilt.items].reverse()}}]){
    await assert.rejects(()=>guest.startHitpayGuestCheckout({data:bad}));
   }
   assert.equal(payCalls.length,0);assert.equal(creates.length,0);
   const existing=await guest.replayGuestCheckoutCreation({data:{order_id:id,checkout_request:rebuilt}});assert.equal(existing.guest_token,token);assert.equal(payCalls.length,0);
   await guest.startHitpayGuestCheckout({data:{order_id:id,guest_token:token,checkout_request:rebuilt}});assert.equal(payCalls.length,1);
 });
 test("real member validators and endpoint require current actor and exact original body",async()=>{
   auth={user:{id:actor},authConfirmed:true,actorRevision:1,session:{user:{id:actor},access_token:"fixture"}};
   const body=parseMemberCheckoutCreation({creation_request_id:draft,expected_quote_hash:q,shipping_name:" Member Fixture ",shipping_phone:"0123456789",notes:"",reward_code:null,selected_gift_variant_id:null});
   assert.deepEqual(parseMemberCheckoutReplay({order_id:id,checkout_request:body}).checkout_request,body);
   entry={binding:bindCheckoutCreation(body,actor,body),order:{id,user_id:actor,guest_token:null,status:"pending",total_cents:3000,currency:"MYR",payment_mode:"sandbox",commerce_quote:serverQuote}};
   await assert.rejects(()=>member.startHitpayCheckout({data:{order_id:id,checkout_request:{...body,shipping_phone:"9999999"}}}));assert.equal(payCalls.length,0);
   auth.user.id=variant;await assert.rejects(()=>member.startHitpayCheckout({data:{order_id:id,checkout_request:body}}));assert.equal(payCalls.length,0);
   auth.user.id=actor;const result=await member.replayMemberCheckoutCreation({data:{order_id:id,checkout_request:body}});assert.equal(result.creation_created,false);assert.equal(payCalls.length,0);
   await member.startHitpayCheckout({data:{order_id:id,checkout_request:body}});assert.equal(payCalls.length,1);assert.equal(creates.length,0);
 });
 test("actual member UI: lost response, one-click exact replay survives purchased cart removal; payment stays explicit",async()=>{
   signedIn();const v=render(memberPage());await fill("checkout.fullName","Fixture Customer");await fill("checkout.phone","0123456789");
   await press("checkout.continue");await screen.findByRole("button",{name:"Check saved checkout"});assert.equal(creates.length,1);cartEmpty=true;
   await checkReady();await press("Verify saved original request");await screen.findByText("Verified existing order");
   assert.equal(payCalls.length,0);assert.equal(screen.queryByText("Continue on WhatsApp"),null);
   await press("checkout.paySecurely");await screen.findByTestId("fixture-embed");assert.equal(payCalls.length,1);assert.equal(creates.length,1);assert.equal(embed.mode,"sandbox");
 });
 test("actual member UI after reload: exact original inputs bypass empty cart, wrong details rejected",async()=>{
   signedIn();const v=render(memberPage());await fill("checkout.fullName","Fixture Customer");await fill("checkout.phone","0123456789");await press("checkout.continue");
   await screen.findByRole("button",{name:"Check saved checkout"});v.unmount();resetClient();cartEmpty=true;quote=makeQuote(q2);
   render(memberPage());await checkReady();assert.equal(screen.queryByRole("button",{name:"Verify saved original request"}),null);await press("Verify original request");
   const checkbox=await screen.findByLabelText("Original order contained digital items only");await act(async()=>fireEvent.click(checkbox));
   await fill("Original name","Fixture Customer");await fill("Original phone","9999999");await submitForm("Verify original request");await screen.findByText(/original request could not be verified/i);
   await fill("Original phone","0123456789");await submitForm("Verify original request");await screen.findByText("Verified existing order");assert.equal(creates.length,1);assert.equal(payCalls.length,0);
 });
 async function seedManual(paymentMode="sandbox",status="pending"){
   signedIn();const q=await realQuote();entry={order:{id,user_id:actor,guest_token:null,guest_expires_at:null,status,payment_mode:paymentMode,total_cents:q.grand_total_cents,currency:q.currency,commerce_quote:q,reservation_released:false,reservation_expires_at:"2099-01-01T00:00:00Z"}};
   return q;
 }
 test("manual Store absent free/unknown receipts cannot write, notify, upload or use old generic endpoint",async()=>{
   for(const m of ["free",null,"unknown"]){
     await seedManual(m);
     await assert.rejects(()=>member.submitStoreDuitNowProof({data:{order_id:id,receipt_path:manualPath}}),/MANUAL_STORE_PAYMENT_MODE_UNKNOWN/);
     await assert.rejects(()=>member.getReceiptUploadUrl({data:{order_id:id,ext:"png"}}),/MANUAL_STORE_PAYMENT_MODE_UNKNOWN/);
     await assert.rejects(()=>member.submitDuitNowProof({data:{order_id:id,receipt_path:manualPath}}),/CHECKOUT_CLIENT_UPDATE_REQUIRED/);
   }
   assert.deepEqual(manualReads,[false,false,false]);assert.equal(railCalls.length,0);assert.equal(uploadCalls.length,0);assert.equal(notifications.length,0);
 });
 test("Store receipt-only historical replay is allowed in sandbox without creation or side effects; absent stays read-only",async()=>{
   await seedManual("sandbox","pending_review");
   await assert.rejects(()=>member.submitStoreDuitNowProof({data:{order_id:id,receipt_path:manualPath,reconcile_only:true}}),/No new payment/);
   manualState={payment_id:variant2,order_id:id,actor_id:actor,receipt_path:manualPath,created:false,payment_status:"pending_review",order_status:"pending_review"};
   const receipt=await member.submitStoreDuitNowProof({data:{order_id:id,receipt_path:manualPath,reconcile_only:true}});
   assert.equal(receipt.created,false);assert.equal(receipt.whatsapp_number,null);assert.deepEqual(manualReads,[false,false]);assert.equal(notifications.length,0);assert.equal(railCalls.length,0);
 });
 test("malformed no-create receipt cannot authorize OCR, contact, notifications or second RPC",async()=>{
   await seedManual("sandbox");
   manualState={payment_id:variant2,order_id:id,actor_id:actor,receipt_path:manualPath,created:true,payment_status:"pending_review",order_status:"pending_review"};
   await assert.rejects(()=>member.submitStoreDuitNowProof({data:{order_id:id,receipt_path:manualPath,reconcile_only:true}}),/manual_proof_read_only_unverified/);
   assert.deepEqual(manualReads,[false]);assert.equal(notifications.length,0);
 });
 test("real Store creation requires live recorded mode, then same receipt read-only replay; no second effects",async()=>{
   await seedManual("live");
   const result=await member.submitStoreDuitNowProof({data:{order_id:id,receipt_path:manualPath}});
   assert.equal(result.created,true);assert.deepEqual(manualReads,[false,true]);assert.deepEqual(notifications,["ocr","admins","create_notification","contact"]);
   notifications.length=0;const later=await member.submitStoreDuitNowProof({data:{order_id:id,receipt_path:manualPath,reconcile_only:true}});
   assert.equal(later.created,false);assert.deepEqual(manualReads,[false,true,false]);assert.equal(notifications.length,0);
 });
 test("legacy generic endpoint denies quote-less Store; no alternate file-path writer",async()=>{
   await seedManual("sandbox");entry.order.commerce_quote=null;railDomain="store";
   await assert.rejects(()=>member.submitDuitNowProof({data:{order_id:id,receipt_path:manualPath}}),/Receipt confirmation unavailable/);
   assert.deepEqual(competitionReads,[false]);assert.equal(railCalls.length,0);assert.equal(manualReads.length,0);assert.equal(notifications.length,0);
   const obsolete=loadSrc("@/lib/duitnow-ocr.functions");
   await assert.rejects(()=>obsolete.submitDuitNowProof({data:{order_id:id,file_path:manualPath}}),/CHECKOUT_CLIENT_UPDATE_REQUIRED/);
   await assert.rejects(()=>obsolete.createDuitNowProofUploadUrl({data:{order_id:id,ext:"png"}}),/CHECKOUT_CLIENT_UPDATE_REQUIRED/);
   assert.equal(competitionWrites.length,0);assert.equal(uploadCalls.length,0);assert.deepEqual(competitionReads,[false]);
 });
 test("league caller exact retry and concurrent same-path claims return one synthetic payment; changed path denied",async()=>{
   await seedManual("live");entry.order.commerce_quote=null;
   for(const domain of ["flex_league","team_league"]){
     railDomain=domain;entry.order.status="pending";competitionState=null;competitionWrites=[];competitionReads=[];notifications=[];
     const request={data:{order_id:id,receipt_path:manualPath}};
     const receipts=await Promise.all([member.submitDuitNowProof(request),member.submitDuitNowProof(request)]);
     assert.deepEqual(receipts.map(x=>x.payment_id),[variant2,variant2]);assert.deepEqual(receipts.map(x=>x.created).sort(),[false,true]);
     assert.deepEqual(competitionWrites,["payment","order","audit"]);assert.deepEqual(notifications,["ocr","admins","create_notification","contact"]);
     notifications=[];const later=await member.submitDuitNowProof(request);assert.equal(later.created,false);assert.equal(later.payment_id,variant2);assert.equal(later.whatsapp_number,null);
     await assert.rejects(()=>member.submitDuitNowProof({data:{order_id:id,receipt_path:actor+"/"+id+"-1790000000001.png"}}),/Receipt confirmation unavailable/);
     await assert.rejects(()=>member.submitDuitNowProof({data:{order_id:id,receipt_path:manualPath,reconcile_only:true}}));
     assert.deepEqual(competitionWrites,["payment","order","audit"]);assert.equal(notifications.length,0);assert.equal(manualReads.length,0);
   }
 });
 test("competition lost committed response recovers the same synthetic receipt without repeating side effects",async()=>{
   await seedManual("live");entry.order.commerce_quote=null;railDomain="team_league";loseCompetition=true;
   const request={data:{order_id:id,receipt_path:manualPath}};
   await assert.rejects(()=>member.submitDuitNowProof(request),/Receipt confirmation unavailable/);
   const later=await member.submitDuitNowProof(request);assert.equal(later.payment_id,variant2);assert.equal(later.created,false);
   assert.deepEqual(competitionReads,[false,true,false]);assert.deepEqual(competitionWrites,["payment","order","audit"]);assert.equal(notifications.length,0);
 });
 test("actual member pending manual receipt reload presents only read-only reconciliation and clears marker after verified receipt",async()=>{
   const q=await seedManual("sandbox","pending_review");const body=parseMemberCheckoutCreation({creation_request_id:draft,expected_quote_hash:q.quote_hash,shipping_name:"Fixture Customer",shipping_phone:"0123456789",notes:"",reward_code:null,selected_gift_variant_id:null});
   entry.binding=bindCheckoutCreation(body,actor,body);quote=makeQuote(q2);cartEmpty=true;
   window.localStorage.setItem("ilwir:checkout-creation:v1:member:"+actor,JSON.stringify({creation_request_id:draft,quote_hash:q.quote_hash,order_id:id}));
   const manualKey="ilwir:manual-proof:v1:"+actor+":"+id;
   window.localStorage.setItem(manualKey,manualPath);
   manualState={payment_id:variant2,order_id:id,actor_id:actor,receipt_path:manualPath,created:false,payment_status:"pending_review",order_status:"pending_review"};
   render(memberPage());await checkReady();await press("Verify original request");
   const checkbox=await screen.findByLabelText("Original order contained digital items only");await act(async()=>fireEvent.click(checkbox));await fill("Original name","Fixture Customer");await fill("Original phone","0123456789");
   await submitForm("Verify original request");await screen.findByRole("button",{name:"Check submitted receipt"});
   assert.equal(screen.queryByRole("button",{name:"checkout.paySecurely"}),null);assert.equal(screen.queryByRole("button",{name:"Continue on WhatsApp"}),null);assert.equal(screen.queryByLabelText("checkout.uploadReceipt"),null);
   await press("Check submitted receipt");await waitFor(()=>assert.equal(nav.length,1));assert.deepEqual(manualReads,[false]);assert.equal(window.localStorage.getItem(manualKey),null);assert.equal(notifications.length,0);assert.equal(payCalls.length,0);
 });
 test("actual member recovered succeeded receipt routes Orders, does not use pending completion callback",async()=>{
   const q=await seedManual("sandbox","pending_review");const body=parseMemberCheckoutCreation({creation_request_id:draft,expected_quote_hash:q.quote_hash,shipping_name:"Fixture Customer",shipping_phone:"0123456789",notes:"",reward_code:null,selected_gift_variant_id:null});
   entry.binding=bindCheckoutCreation(body,actor,body);quote=makeQuote(q2);cartEmpty=true;
   window.localStorage.setItem("ilwir:checkout-creation:v1:member:"+actor,JSON.stringify({creation_request_id:draft,quote_hash:q.quote_hash,order_id:id}));
   const manualKey="ilwir:manual-proof:v1:"+actor+":"+id;
   window.localStorage.setItem(manualKey,manualPath);
   manualState={payment_id:variant2,order_id:id,actor_id:actor,receipt_path:manualPath,created:false,payment_status:"succeeded",order_status:"paid"};
   render(memberPage());await checkReady();await press("Verify original request");
   const checkbox=await screen.findByLabelText("Original order contained digital items only");await act(async()=>fireEvent.click(checkbox));await fill("Original name","Fixture Customer");await fill("Original phone","0123456789");
   await submitForm("Verify original request");await screen.findByRole("button",{name:"Check submitted receipt"});
   assert.equal(screen.queryByRole("button",{name:"checkout.paySecurely"}),null);assert.equal(screen.queryByRole("button",{name:"Continue on WhatsApp"}),null);assert.equal(screen.queryByLabelText("checkout.uploadReceipt"),null);
   await press("Check submitted receipt");await waitFor(()=>assert.equal(nav.length,1));assert.equal(nav[0].to,"/orders");assert.deepEqual(manualReads,[false]);assert.equal(window.localStorage.getItem(manualKey),null);assert.equal(notifications.length,0);assert.equal(payCalls.length,0);
 });
 test("R4 durable marker removal rejects a silent remove; exact marker retained",()=>{const h=loadSrc("@/lib/store/checkout-client-evidence"),map=new Map(),st={getItem:k=>map.get(k)??null,setItem:(k,v)=>map.set(k,v),removeItem:()=>{}};h.rememberPendingManualProof(st,actor,id,manualPath);assert.throws(()=>h.clearPendingManualProof(st,actor,id,manualPath),/manual_proof_unresolved/);assert.equal(h.readPendingManualProof(st,actor,id),manualPath);st.removeItem=k=>map.delete(k);h.clearPendingManualProof(st,actor,id,manualPath);assert.equal(h.readPendingManualProof(st,actor,id),null)});
 test("concurrent exact guest creation and replay keep one committed synthetic order, changed request refused",async()=>{
   const f={digital:true,email:"fixture@example.invalid",name:"Fixture Customer",phone:"0123456789",address:"",city:"",postcode:"",country:"Malaysia",notes:"",reward:"",gift:""};
   const body=parseGuestCheckoutCreation({...guestOriginalInput(q,f,basket),creation_request_id:draft,creation_secret:secret});loseCreate=false;
   const results=await Promise.all([guest.createGuestOrder({data:body}),guest.createGuestOrder({data:body})]);
   assert.deepEqual(results.map(r=>r.id),[id,id]);assert.equal(entry.order.id,id);
   const prior=creates.length;await assert.rejects(()=>guest.createGuestOrder({data:{...body,shipping_phone:"9999999"}}));assert.equal(creates.length,prior);assert.equal(payCalls.length,0);
 });
 test("real payment start source: concurrent same exact order claims one synthetic sandbox provider request; ready retry reuses it",async()=>{
   const q=await realQuote(),f={digital:true,email:"Fixture@example.invalid",name:"Fixture Customer",phone:"0123456789",address:"",city:"",postcode:"",country:"Malaysia",notes:"",reward:"",gift:""};
   const body=parseGuestCheckoutCreation({...guestOriginalInput(q.quote_hash,f,basket),creation_request_id:draft,creation_secret:secret});
   entry={binding:bindCheckoutCreation(body,null,body),order:{id,user_id:null,guest_token:token,guest_expires_at:"2099-01-01T00:00:00Z",status:"pending",total_cents:q.grand_total_cents,currency:q.currency,payment_mode:"sandbox",commerce_quote:q,guest_email:body.email,reservation_released:false,reservation_expires_at:"2099-01-01T00:00:00Z"}};
   allowFixtureProvider=true;
   const old=mocks["@/lib/commerce-payment.server"];mocks["@/lib/commerce-payment.server"]=actualPayment;
   try {
     const request={data:{order_id:id,guest_token:token,checkout_request:body}};
     await Promise.allSettled([guest.startHitpayGuestCheckout(request),guest.startHitpayGuestCheckout(request)]);
     assert.equal(providerCalls.length,1);assert.equal(attemptState,"ready");
     const ready=await guest.startHitpayGuestCheckout(request);assert.equal(ready.id,"fixture-request");assert.equal(ready.mode,"sandbox");assert.equal(providerCalls.length,1);
     assert.equal(creates.length,0);
     mode="live";await assert.rejects(()=>guest.startHitpayGuestCheckout(request),/PAYMENT_MODE_CHANGED/);assert.equal(providerCalls.length,1);
   }finally{mocks["@/lib/commerce-payment.server"]=old;}
 });
 test("real payment source: uncertain synthetic provider response holds attempt and prevents a second provider request",async()=>{
   await seedManual("sandbox");entry.order.shipping_name="Fixture Customer";allowFixtureProvider=true;providerLoss=true;
   await assert.rejects(()=>actualPayment.startQuotedStorePayment(entry.order,"fixture@example.invalid","https://fixture.invalid/receipt"),/uncertain/);
   await assert.rejects(()=>actualPayment.startQuotedStorePayment(entry.order,"fixture@example.invalid","https://fixture.invalid/receipt"),/already being prepared/);
   assert.equal(providerCalls.length,1);assert.equal(attemptState,"creating");
 });
 test("recorded mode helper retains all authorized rails in both environments; SQL guard follows no-create branch and precedes payment insert",()=>{
   const {railsForQuotedOrderMode,assertQuotedStoreManualPaymentMode}=loadSrc("@/lib/store/order-effect-mode"),rails=["hitpay","duitnow","whatsapp"];
   assert.deepEqual(railsForQuotedOrderMode("sandbox",rails),rails);assert.deepEqual(railsForQuotedOrderMode(null,rails),[]);assert.deepEqual(railsForQuotedOrderMode("live",rails),rails);
   for(const m of ["free",null,"unknown"])assert.throws(()=>assertQuotedStoreManualPaymentMode(m));
   const sql=fs.readFileSync(path.join(root,"docs/agentic/omnicommerce/r24-duitnow-proof-only-candidate.sql"),"utf8");
   assert.ok(sql.indexOf("IF NOT p_allow_create")<sql.indexOf("IF o.payment_mode IS DISTINCT FROM 'live'"));
   assert.ok(sql.indexOf("IF o.payment_mode IS DISTINCT FROM 'live'")<sql.indexOf("INSERT INTO public.payments"));
 });
 test("competition atomic SQL source only: entitlement lock, exact existing proof, no second direct writer",()=>{
   const sql=fs.readFileSync(path.join(root,"docs/agentic/omnicommerce/r24-duitnow-proof-only-candidate.sql"),"utf8");
   const comp=sql.slice(sql.indexOf("CREATE FUNCTION public.submit_competition_duitnow_proof_v1"));
   for(const x of ["FROM public.orders WHERE id=p_order_id FOR UPDATE","FROM public.order_entitlements WHERE order_id=o.id FOR UPDATE","o.commerce_quote IS NOT NULL","competition_duitnow_receipt_submitted","a.after->>'entitlement_id'=e.id::text","p.provider_ref IS DISTINCT FROM p_path","competition_duitnow_server_only_insert","FROM PUBLIC,anon,authenticated","TO service_role"])assert.ok(comp.includes(x),x);
   assert.ok(comp.indexOf("IF n=1")<comp.indexOf("IF NOT p_allow_create"));
   assert.ok(comp.indexOf("IF NOT p_allow_create")<comp.indexOf("INSERT INTO public.payments"));
   const legacy=fs.readFileSync(path.join(root,"src/lib/orders.functions.ts"),"utf8").split("export const submitDuitNowProof =")[1].split("export const submitStoreDuitNowProof")[0];
   assert.ok(legacy.includes("submit_competition_duitnow_proof_v1"));assert.ok(!legacy.includes('.from("payments")'));assert.ok(legacy.includes("if(verified.created)"));
 });
 test("historical manual/WhatsApp/failed ledger blocks actual payment-start service at fenced RPC; zero provider POST",async()=>{
   await seedManual("sandbox");allowFixtureProvider=true;
   for(const ledger of ["duitnow:pending_review","whatsapp:pending","manual:failed","hitpay:failed","hitpay:orphan"]){
     foreignLedger=ledger;attemptState=null;
     await assert.rejects(()=>actualPayment.startQuotedStorePayment(entry.order,"fixture@example.invalid","https://fixture.invalid/receipt"),/No new payment page/);
     assert.equal(attemptState,null);assert.equal(providerCalls.length,0);
   }
 });
 test("persisted attempt quote mismatch and malformed begin claim cannot expose ready URL or start provider",async()=>{
   const saved=await seedManual("sandbox");allowFixtureProvider=true;attemptState="ready";attemptQuote=q2;
   await assert.rejects(()=>actualPayment.startQuotedStorePayment(entry.order,"fixture@example.invalid","https://fixture.invalid/receipt"),/No new payment page/);
   assert.equal(providerCalls.length,0);
   attemptState=null;
   const valid={claimed:true,state:"creating",attempt_token:token,order_id:id,mode:"sandbox",quote_hash:saved.quote_hash,payment_id:null,provider_ref:null,url:null};
   for(const bad of [{...valid,claimed:"true"},{...valid,order_id:variant},{...valid,mode:"live"},{...valid,quote_hash:q2},{...valid,state:"ready"},{...valid,attempt_token:"bad"},{...valid,payment_id:id}]){
     attemptOverride=bad;
     await assert.rejects(()=>actualPayment.startQuotedStorePayment(entry.order,"fixture@example.invalid","https://fixture.invalid/receipt"),/No new payment page/);
   }
   assert.equal(providerCalls.length,0);
 });
 test("provider completion conflict keeps creating claim and no exposed URL; later retry does not POST",async()=>{
   await seedManual("sandbox");allowFixtureProvider=true;completionConflict=true;
   await assert.rejects(()=>actualPayment.startQuotedStorePayment(entry.order,"fixture@example.invalid","https://fixture.invalid/receipt"),/needs reconciliation/);
   assert.equal(providerCalls.length,1);assert.equal(attemptState,"creating");
   await assert.rejects(()=>actualPayment.startQuotedStorePayment(entry.order,"fixture@example.invalid","https://fixture.invalid/receipt"),/already being prepared/);
   assert.equal(providerCalls.length,1);
 });
 test("fresh ready retry rejects changed persisted quote, mode or actor during readback",async()=>{
   const quote=await seedManual("sandbox");allowFixtureProvider=true;attemptState="ready";attemptQuote=quote.quote_hash;
   const {quote_hash,...body}=quote;
   const revised=await actualQuote.hashCommerceQuote({...body,base_subtotal_cents:body.base_subtotal_cents+1});
   for(const changed of [{...entry.order,payment_mode:"live"},{...entry.order,user_id:variant},{...entry.order,commerce_quote:revised}]){
     recheckOrder=changed;
     await assert.rejects(()=>actualPayment.startQuotedStorePayment(entry.order,"fixture@example.invalid","https://fixture.invalid/receipt"),/saved payment identity changed/);
   }
   assert.equal(providerCalls.length,0);
 });
 test("IFR without an issued account grant is refused across member validation, direct reward and guest promo resolution",async()=>{
   signedIn();const code=" ifr-"+"a".repeat(32)+" ";
   const memberReply=await member.validateRewardCode({data:{code}});
   assert.equal(memberReply.valid,false);assert.equal(memberReply.reason,"locked");
   for(const result of [await member.resolveRewardCode(supabaseAdmin,actor,code,3000,"MYR"),await member.resolveDiscountCode(code,3000,"MYR")]){
     assert.equal(result.ok,false);assert.equal(result.reason,"locked");
   }
   assert.equal(rpcs.length,1);assert.equal(rpcs[0][0],"commerce_free_reward_quote_v1");assert.equal(orderReads,0);assert.equal(providerCalls.length,0);
 });
 test("actual quote fence source checks exact locked order, before new claim and completion write; no native execution",()=>{
   const f=fs.readFileSync(path.join(root,"docs/agentic/omnicommerce/r25-hitpay-existing-ledger-fence-candidate.sql"),"utf8");
   const begin=f.slice(f.indexOf("CREATE OR REPLACE FUNCTION public.begin_store_payment_attempt"),f.indexOf("CREATE OR REPLACE FUNCTION public.complete_store_payment_attempt"));
   const complete=f.slice(f.indexOf("CREATE OR REPLACE FUNCTION public.complete_store_payment_attempt"));
   for(const part of [begin,complete]){
     assert.ok(part.includes("FROM public.orders WHERE id = _order_id FOR UPDATE"));
     assert.ok(part.includes("_attempt.quote_hash IS DISTINCT FROM _order.commerce_quote->>'quote_hash'"));
     assert.ok(part.includes("PAYMENT_RECONCILIATION_REQUIRED"));
     assert.ok(part.includes("FROM PUBLIC, anon, authenticated"));
   }
   assert.ok(begin.indexOf("FROM public.payments p WHERE p.order_id = _order_id")<begin.indexOf("INSERT INTO public.store_payment_attempts"));
   assert.ok(complete.indexOf("EXISTS(SELECT 1 FROM public.payments p WHERE p.order_id=_order_id)")<complete.indexOf("INSERT INTO public.payments"));
   const proof=fs.readFileSync(path.join(root,"docs/agentic/omnicommerce/r24-duitnow-proof-only-candidate.sql"),"utf8").split("-- Competition receipt compatibility:")[0];
   assert.ok(proof.includes("OR EXISTS(SELECT 1 FROM public.payments WHERE order_id=o.id)"));
   const wa=fs.readFileSync(path.join(root,"docs/agentic/omnicommerce/r28-whatsapp-existing-ledger-fence-candidate.sql"),"utf8");
   assert.ok(wa.includes("v_order.payment_mode IS DISTINCT FROM 'live'"));
   assert.ok(wa.includes("p.provider::text IS DISTINCT FROM 'whatsapp'"));
   assert.ok(wa.indexOf("p.provider::text IS DISTINCT FROM 'whatsapp'")<wa.indexOf("INSERT INTO public.payments"));
 });
 test("all-row fence source: both exact manual RPCs reject every additional row; WhatsApp rejects any non-WhatsApp row independent of status",()=>{
   const sql=fs.readFileSync(path.join(root,"docs/agentic/omnicommerce/r24-duitnow-proof-only-candidate.sql"),"utf8");
   for(const section of sql.split("-- Competition receipt compatibility:")){
     assert.ok(section.includes("WHERE order_id=o.id AND id<>p.id)"));
     assert.ok(section.includes("OR EXISTS(SELECT 1 FROM public.payments WHERE order_id=o.id)"));
     assert.ok(!section.includes("AND id<>p.id AND status"));
   }
   const wa=fs.readFileSync(path.join(root,"docs/agentic/omnicommerce/r28-whatsapp-existing-ledger-fence-candidate.sql"),"utf8");
   assert.match(wa,/IF EXISTS \(SELECT 1 FROM public.payments p WHERE p.order_id=_order_id\s+AND p.provider::text IS DISTINCT FROM 'whatsapp'\) THEN/);
   assert.ok(wa.includes("v_payment.provider_ref IS DISTINCT FROM v_ref"));
   assert.ok(wa.includes("a.after->>'quote_hash'=_verified_quote_hash"));
   assert.ok(wa.includes("v_order.status::text IS DISTINCT FROM 'pending'"));
   assert.ok(!wa.includes("v_order.commerce_quote IS NOT NULL AND EXISTS (\n      SELECT 1 FROM public.payments"));
 });
 process.on("beforeExit",()=>{const out={scope:"Actual React DOM (happy-dom), current guest/member routes, recovery component, actual server handlers and real payment start code with synthetic RPC/claim ledger and intercepted sandbox provider response; no real network/native/Vitest/browser engine",source_pins:Object.fromEntries(pins),deps:Object.fromEntries(["react","react-dom","happy-dom","@testing-library/react","@tanstack/react-query","zod","typescript"].map(n=>[n,JSON.parse(fs.readFileSync(path.join(depRoot,"node_modules",n,"package.json"),"utf8")).version]))};const f=process.env.CHECKOUT_TEST_EVIDENCE;if(f&&!fs.existsSync(f))fs.writeFileSync(f,JSON.stringify(out,null,2)+"\n",{flag:"wx"});});
})().catch(e=>{console.error(e);process.exitCode=1});
