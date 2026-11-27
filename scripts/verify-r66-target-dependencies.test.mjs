import test from "node:test";
import assert from "node:assert/strict";
import { PROJECT_ID, expectedIds, queryHash, evaluate, sql } from "./verify-r66-target-dependencies.mjs";
const sha = "a".repeat(40), now=Date.now();
const all = () => ({project_id:PROJECT_ID,release_sha:sha,query_sha256:queryHash,checked_at:new Date(now).toISOString(),rows:expectedIds.map(id=>({id,ok:true}))});
test("review-only lanes block even all-positive rows",()=>assert.equal(evaluate(all(),sha,now).ok,false));
test("missing exact signature or migration blocks",()=>{
 const r=all(); r.rows.find(x=>x.id==="rpc:public.hitpay_config_revision_v1()").ok=false;
 r.rows=r.rows.filter(x=>x.id!=="migration:20261124223500");
 const e=evaluate(r,sha,now); assert.ok(e.errors.includes("blocked: rpc:public.hitpay_config_revision_v1()")); assert.ok(e.errors.includes("missing check: migration:20261124223500"));
});
test("false, null and string true cannot pass",()=>{
 for(const val of [false,null,"true",undefined]) { const r=all(); r.rows[0].ok=val; assert.ok(evaluate(r,sha,now).errors.includes("blocked: "+r.rows[0].id)); }
});
test("target, SHA, query and freshness must match",()=>{
 const r=all(); r.project_id="other"; r.release_sha="b".repeat(40); r.query_sha256="old"; r.checked_at=new Date(now-600000).toISOString();
 assert.ok(evaluate(r,sha,now).errors.length>=7);
});
test("duplicates and unknown checks are refused",()=>{
 const r=all(); r.rows.push(r.rows[0],{id:"unexpected",ok:true});
 assert.ok(evaluate(r,sha,now).errors.filter(x=>x.includes("unexpected/duplicate")).length===2);
});
test("read-only catalog query contains effective ACL checks, not calls to business RPCs",()=>{
 assert.match(sql,/has_function_privilege/); assert.match(sql,/to_regprocedure/); assert.match(sql,/schema_migrations/);
 assert.doesNotMatch(sql,/\b(?:INSERT|UPDATE|DELETE|ALTER|DROP|CREATE|TRUNCATE|GRANT|REVOKE)\b/i);
});
