"use strict";
// Disposable embedded PostgreSQL only. No production credentials, provider calls or DB connection.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const {createRequire} = require("node:module");
const dep = createRequire(path.join(process.env.RELEASE_TEST_DEPS || path.resolve(__dirname,".."),"package.json"));
const {PGlite} = dep("@electric-sql/pglite");
const sql = fs.readFileSync(path.join(__dirname,"../docs/agentic/omnicommerce/r136-membership-environment-fence.sql"),"utf8");
const r34 = fs.readFileSync(path.join(__dirname,"../docs/agentic/omnicommerce/r34-membership-authority-v2-candidate.sql"),"utf8");
const user = n => "00000000-0000-4000-8000-"+String(n).padStart(12,"0");
const db = new PGlite();
let cases=0;
const check = async (name,query,expected) => {
 const result=await db.query(query);
 assert.deepEqual(result.rows[0].value,expected,name);
 cases++; console.log("PASS",name);
};
(async()=>{
 await db.exec(`
 CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role; CREATE ROLE sandbox_exec;
 CREATE SCHEMA auth;
 CREATE FUNCTION auth.role() RETURNS text LANGUAGE sql STABLE AS $$ SELECT current_setting('request.jwt.claim.role',true) $$;
 SELECT set_config('request.jwt.claim.role','service_role',false);
 CREATE TYPE public.membership_tier AS ENUM ('free','plus','pro','elite');
 CREATE TYPE public.membership_provider AS ENUM ('hitpay','manual');
 CREATE TABLE public.memberships(user_id uuid NOT NULL,tier public.membership_tier NOT NULL,
  provider public.membership_provider NOT NULL,payment_mode text,recurring_billing_id text,
  status text,period_end timestamptz, UNIQUE(user_id,tier));
 CREATE TABLE public.membership_billing_intents(id uuid PRIMARY KEY,user_id uuid,tier public.membership_tier,
  provider public.membership_provider,status text,payment_mode text,recurring_billing_id text,provider_ref text,
  amount_cents integer,currency text);
 CREATE TABLE public.membership_billing_events(provider public.membership_provider,event_id text,
  user_id uuid,tier public.membership_tier,provider_ref text,payload jsonb,event_type text);
 CREATE TABLE public.xp_boosts(user_id uuid,multiplier numeric,expires_at timestamptz,source text,created_at timestamptz DEFAULT now());
 `);
 // Exact R34 table and selectors rather than a JavaScript policy replica.
 const receipts=r34.match(/CREATE TABLE public\.membership_charge_receipts_v2 \([\s\S]*?\n\);/);
 const tier=r34.match(/CREATE OR REPLACE FUNCTION public\._internal_membership_tier\([\s\S]*?\n\$\$;/);
 const boost=r34.match(/CREATE OR REPLACE FUNCTION public\.grant_monthly_membership_boosts\([\s\S]*?END \$\$;/);
 const paidReturn=r34.match(/CREATE FUNCTION public\.membership_paid_return_v2\([\s\S]*?\$fn\$;/);
 assert.ok(receipts&&tier&&boost&&paidReturn,"R34 preimages not found");
 await db.exec(receipts[0]); await db.exec(tier[0]); await db.exec(boost[0]); await db.exec(paidReturn[0]);
 await db.exec("REVOKE ALL ON FUNCTION public._internal_membership_tier(uuid) FROM PUBLIC,anon,authenticated,service_role; REVOKE ALL ON FUNCTION public.grant_monthly_membership_boosts() FROM PUBLIC,anon,authenticated; GRANT EXECUTE ON FUNCTION public.grant_monthly_membership_boosts() TO service_role; REVOKE ALL ON FUNCTION public.membership_paid_return_v2(uuid,uuid) FROM PUBLIC,anon,authenticated,sandbox_exec; GRANT EXECUTE ON FUNCTION public.membership_paid_return_v2(uuid,uuid) TO service_role;");
 const insert=async(n,tier,provider,mode,status="active",end="now()+interval '2 days'",sub=null)=>{
  await db.query("INSERT INTO public.memberships VALUES($1,$2,$3,$4,$5,$6,"+end+")",[user(n),tier,provider,mode,sub,status]);
 };
 const proof=async(n,tier,mode,sub,{wrongActor=false,wrongCharge=false,wrongAmount=false}={})=>{
  const intent=user(n+100),charge=user(n+200),event="charge-"+n;
  await db.query("INSERT INTO public.membership_billing_intents VALUES($1,$2,$3,'hitpay','completed',$4,$5,$5,2900,'MYR')",[intent,user(n),tier,mode,sub]);
  await db.query("INSERT INTO public.membership_charge_receipts_v2(payment_mode,charge_id,intent_id,user_id,tier,subscription_id,amount_cents,currency,paid_at,phase,event_id) VALUES($1,$2,$3,$4,$5,$6,$7,'MYR',now(),'initial',$8)",[mode,charge,intent,wrongActor?user(99):user(n),tier,sub,wrongAmount?100:2900,event]);
  await db.query("INSERT INTO public.membership_billing_events VALUES('hitpay',$1,$2,$3,$4,$5,'succeeded')",[event,user(n),tier,sub,JSON.stringify({authority:"membership_charge_v2",charge_id:wrongCharge?user(98):charge,intent_id:intent,payment_mode:mode,subscription_id:sub,phase:"initial",amount_cents:wrongAmount?100:2900,currency:"MYR"})]);
 };
 const tierOf=n=>"SELECT public._internal_membership_tier('"+user(n)+"')::text AS value";
 await insert(1,"elite","hitpay","sandbox","active",undefined,"sandbox-1"); await proof(1,"elite","sandbox","sandbox-1");
 await insert(2,"plus","manual",null); await insert(2,"elite","hitpay","sandbox","active",undefined,"sandbox-2");
 await insert(3,"pro","hitpay","live","active",undefined,"live-3"); await proof(3,"pro","live","live-3");
 await insert(4,"elite","hitpay","live","active",undefined,"live-4");
 await insert(5,"pro","hitpay",null,"active",undefined,"unknown");
 await insert(6,"pro","manual",null);
 await insert(7,"elite","manual",null,"cancelled","NULL");
 await insert(8,"pro","manual",null,"cancelled");
 await insert(9,"elite","hitpay","live","active","NULL","live-9"); await proof(9,"elite","live","live-9");
 await insert(10,"elite","hitpay","live","active",undefined,"live-10"); await proof(10,"elite","live","live-10",{wrongActor:true});
 await insert(11,"elite","hitpay","live","active",undefined,"live-11"); await proof(11,"elite","live","live-11",{wrongCharge:true});
 await insert(12,"elite","hitpay","live","active",undefined,"live-12"); await proof(12,"elite","live","live-12",{wrongAmount:true});
 await insert(13,"pro","hitpay","live","cancelled","now()-interval '1 day'","live-13"); await proof(13,"pro","live","live-13");
 await insert(14,"elite","hitpay","live","cancelled",undefined,"live-14"); await proof(14,"elite","live","live-14");
 await insert(15,"elite","manual","sandbox");
 await insert(16,"elite","manual","sandbox","cancelled");
 await insert(17,"plus","manual","live");
 await insert(18,"pro","manual","unexpected");
 await check("R34 reproduces sandbox entitlement leak",tierOf(1),"elite");
 await db.exec("BEGIN");
 try {
  await db.exec("CREATE OR REPLACE FUNCTION public._internal_membership_tier(_user_id uuid) RETURNS public.membership_tier LANGUAGE sql STABLE SET search_path=pg_catalog AS $$ SELECT 'elite'::public.membership_tier $$");
  await assert.rejects(()=>db.exec(sql),/R136_PREIMAGE_DRIFT/);
  cases++; console.log("PASS Modified R34 preimage rejects candidate");
 } finally {
  await db.exec("ROLLBACK");
 }
 await db.exec(sql);
 const paid=(n,actor=n)=>"SELECT public.membership_paid_return_v2('"+user(actor)+"','"+user(n+100)+"') AS value";
 const pending={ok:false,tier:null,reason:"payment_confirmation_pending"};
 await check("Verified Sandbox return preserves test mode",paid(1),{ok:true,tier:"elite",payment_mode:"sandbox"});
 await check("Verified Live return preserves live mode",paid(3),{ok:true,tier:"pro",payment_mode:"live"});
 await check("Other actor cannot read paid return",paid(3,1),pending);
 await check("Wrong charge return denied",paid(11),pending);
 await check("Wrong amount return denied",paid(12),pending);
 await check("Expired return denied",paid(13),pending);
 await db.exec("SELECT set_config('request.jwt.claim.role','authenticated',false)");
 await check("Non-service JWT cannot receive paid return",paid(3),pending);
 await db.exec("SELECT set_config('request.jwt.claim.role','service_role',false)");
 await db.exec("UPDATE public.membership_billing_events SET payload=jsonb_set(payload,'{payment_mode}','\"sandbox\"') WHERE event_id='charge-3'");
 await check("Wrong event mode cannot grant Live tier",tierOf(3),null);
 await check("Wrong event mode cannot confirm Live payment",paid(3),pending);
 await db.exec("UPDATE public.membership_billing_events SET payload=jsonb_set(payload,'{payment_mode}','\"live\"') WHERE event_id='charge-3'");
 for(const [n,expected,label] of [
  [1,null,"Sandbox charge cannot grant real tier"],[2,"plus","Real manual lower tier wins over Sandbox Elite"],
  [3,"pro","Exact live charge preserved"],[4,null,"Live label without receipt denied"],
  [5,null,"Unknown mode denied"],[6,"pro","Existing manual grant preserved"],
  [7,null,"Null-ended cancelled denied"],[8,"pro","Cancelled paid period retained"],
  [9,null,"Live null-ended denied"],[10,null,"Cross-actor receipt denied"],
  [11,null,"Wrong charge evidence denied"],[12,null,"Wrong amount denied"],
  [13,null,"Expired live period denied"],[14,"elite","Cancelled live paid period retained"],[15,null,"Sandbox manual cannot grant real tier"],[16,null,"Cancelled Sandbox manual cannot grant real tier"],[17,"plus","Explicit Live manual policy retained"],[18,null,"Malformed manual mode denied"]
 ]) await check(label,tierOf(n),expected);
 await check("Monthly grants limited to real eligible tiers","SELECT public.grant_monthly_membership_boosts() AS value",4);
 await check("Sandbox actor receives no monthly boost","SELECT count(*)::int AS value FROM public.xp_boosts WHERE user_id='"+user(1)+"'",0);
 await check("Duplicate month is idempotent","SELECT public.grant_monthly_membership_boosts() AS value",0);
 for(const role of ["anon","authenticated","service_role","sandbox_exec"])
  await check(role+" cannot call private helper","SELECT has_function_privilege('"+role+"','public._membership_real_payment_v1(public.memberships)','EXECUTE') AS value",false);
 console.log(cases+"/"+cases+" actual embedded PostgreSQL assertions passed");
})().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>db.close());
