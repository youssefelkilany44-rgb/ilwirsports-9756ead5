import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { verify } from "./verify-omni-completion-ledger.mjs";
const fresh=()=>JSON.parse(readFileSync(new URL("../specs/038-omnicommerce/requirements.json",import.meta.url),"utf8"));
test("current ledger passes",()=>assert.equal(verify(fresh()).rows,778));
test("missing row fails",()=>assert.throws(()=>verify(fresh().slice(1))));
test("duplicate row fails",()=>{const r=fresh();r[1]=r[0];assert.throws(()=>verify(r));});
test("unassigned requirement fails",()=>{const r=fresh();r[0].assigned_agent=null;assert.throws(()=>verify(r));});
test("false live acceptance fails",()=>{const r=fresh();r[0].status="LIVE_VERIFIED";assert.throws(()=>verify(r));});
test("false deployment fails",()=>{const r=fresh();r[0].stages.deployment="DEPLOYED";assert.throws(()=>verify(r));});
test("false review fails",()=>{const r=fresh();r[0].stages.independent_review="REVIEWED";assert.throws(()=>verify(r));});

test("round 5 ID replacement fails",()=>{const r=fresh();r.at(-1).requirement_id="R5-X99";assert.throws(()=>verify(r));});

test("master ID substitution with unchanged total fails",()=>{const r=fresh();r[0].requirement_id="L999";assert.throws(()=>verify(r),/missing master obligation/);});
test("master wording or owner alteration fails",()=>{const r=fresh();r[0].requirement_text="weakened";assert.throws(()=>verify(r),/changed requirement_text/);const q=fresh();q[0].assigned_agent=1;assert.throws(()=>verify(q),/changed assigned_agent/);});
test("master capability renamed without count change fails",()=>{const r=fresh();r.find(x=>x.tool_name).tool_name="other_tool";assert.throws(()=>verify(r),/changed tool_name/);});
