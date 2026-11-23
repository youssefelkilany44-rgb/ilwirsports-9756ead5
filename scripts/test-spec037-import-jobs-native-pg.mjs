#!/usr/bin/env node
/**
 * Test actual Spec037 A10 SQL against disposable LOCAL WSL PostgreSQL 18 only.
 * Never pass a live DB URL. This script creates/drops a fixed QA database,
 * exercises concurrent row locks, SQL permissions, cooldown and terminal state.
 */
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(fileURLToPath(new URL("..", import.meta.url)));
const database = "spec037import_agent3_local_qa";
const id = "c0100000-1000-4000-8000-000000000001";
const id2 = "c0100000-1000-4000-8000-000000000002";
const id3 = "c0100000-1000-4000-8000-000000000003";
const actor = "d0100000-1000-4000-8000-000000000001";
const otherActor = "d0100000-1000-4000-8000-000000000002";
const fp = "a".repeat(64);
const source = "https://example.com/genuine-public-product";
const cmd = (program, args = [], options = {}) => spawnSync(
  "wsl.exe", ["-d","Ubuntu","-u","postgres","--",program,...args],
  {encoding:"utf8",timeout:90000,maxBuffer:2_000_000,...options},
);
const requireOk = (run, label) => {
  if (run.status !== 0) throw new Error(`${label}: ${run.stderr||run.stdout||run.error}`);
  return String(run.stdout ?? "").trim();
};
const runSql = (sql) => cmd("psql",["-X","-At","-v","ON_ERROR_STOP=1","-d",database,"-f","-"],{input:sql});
const sql = (statement,label="psql") => requireOk(runSql(statement),label);
const one = (statement) => sql(statement).split(/\r?\n/).filter(Boolean).at(-1);
const pathInWsl = (file) => {
  const source = resolve(root,file).replaceAll("\\","/");
  const m = source.match(/^([A-Za-z]):(\/.*)$/);
  if (!m) throw new Error("Requires Windows WSL mount");
  return `/mnt/${m[1].toLowerCase()}${m[2]}`;
};
const claim = (requestId=id, userId=actor, fingerprint=fp, authorizeDraft=false) => `
SELECT claimed::text||'|'||attempt_number||'|'||job_state
FROM public.spec037_claim_import_job(
  '${requestId}', '${userId}', 'url',
  '${source}', 'example.com', 'generic','direct_html','${fingerprint}',${authorizeDraft});
`;
const finish = (requestId=id, attempt=1, outcome="failed", draftId="NULL") => `
SELECT public.spec037_finish_import_job(
  '${requestId}','${actor}',${attempt},'${outcome}',${draftId},
  '[{"stage":"direct","status":"failed","detail":"No product found"}]'::jsonb,
  'NO_PRODUCT_FACTS','extract','No reliable facts were recovered');
`;
let passes = 0;
const pass = message => {passes++;process.stdout.write(`PASS ${passes}: ${message}\n`);};
async function twoSessions(first,second,delay=650) {
  const launch=script=>new Promise((resolveResult,reject)=>{
    const child=spawn("wsl.exe",["-d","Ubuntu","-u","postgres","--","psql",
      "-X","-At","-v","ON_ERROR_STOP=1","-d",database,"-f","-"],{windowsHide:true});
    let output="";let error="";
    child.stdout.on("data",chunk=>output+=String(chunk));
    child.stderr.on("data",chunk=>error+=String(chunk));
    child.once("error",reject);
    child.once("close",code=>resolveResult({code,output,error}));
    child.stdin.end(script);
  });
  const a=launch(first);
  await new Promise(res=>setTimeout(res,delay));
  const b=launch(second);
  return Promise.all([a,b]);
}
(async()=>{
try {
  requireOk(cmd("dropdb",["--if-exists",database]),"drop local QA DB");
  requireOk(cmd("createdb",[database]),"create local QA DB");
  requireOk(cmd("psql",["-X","-v","ON_ERROR_STOP=1","-d",database,
    "-f",pathInWsl("src/test/fixtures/spec037-import-job-native-bootstrap.sql")]),"fixture");
  requireOk(cmd("psql",["-X","-v","ON_ERROR_STOP=1","-d",database,
    "-f",pathInWsl("supabase/migrations/20261124054500_spec037_import_job_attempts.sql")]),"real migration");
  pass("real forward-only migration applied to isolated PostgreSQL");

  assert.equal(one(claim()),"true|1|running");
  assert.equal(one(claim()),"false|1|running");
  pass("replay while running cannot create a second provider attempt");

  const conflict=runSql(claim(id,otherActor));
  assert.notEqual(conflict.status,0);assert.match(conflict.stderr,/IMPORT_JOB_REQUEST_CONFLICT/);
  const fingerprintConflict=runSql(claim(id,actor,"b".repeat(64)));
  assert.notEqual(fingerprintConflict.status,0);
  assert.match(fingerprintConflict.stderr,/IMPORT_JOB_REQUEST_CONFLICT/);
  pass("actor and source fingerprint collisions refuse untrusted replays");

  assert.equal(one(finish()),"retry_wait");
  assert.equal(one(claim()),"false|1|retry_wait");
  assert.equal(one("SELECT (next_retry_at>now())::text FROM public.store_import_jobs WHERE request_id='"+id+"';"),"true");
  pass("failure receipt is durable with 30-second backoff and no immediate retry");

  sql(`UPDATE public.store_import_jobs SET next_retry_at=now()-interval '1 second' WHERE request_id='${id}';`);
  assert.equal(one(claim()),"true|2|running");
  assert.equal(one(finish(id,2)),"retry_wait");
  sql(`UPDATE public.store_import_jobs SET next_retry_at=now()-interval '1 second' WHERE request_id='${id}';`);
  assert.equal(one(claim()),"true|3|running");
  assert.equal(one(finish(id,3)),"retry_wait");
  sql(`UPDATE public.store_import_jobs SET next_retry_at=now()-interval '1 second' WHERE request_id='${id}';`);
  assert.equal(one(claim()),"true|4|running");
  assert.equal(one(finish(id,4)),"failed");
  assert.equal(one(claim()),"false|4|failed");
  assert.equal(one(`SELECT jsonb_array_length(attempts) FROM public.store_import_jobs WHERE request_id='${id}';`),"4");
  pass("bounded four-attempt retry progression terminates; complete failure history persisted");

  const expired=runSql(finish(id,3));
  assert.notEqual(expired.status,0);assert.match(expired.stderr,/IMPORT_JOB_STALE_ATTEMPT/);
  pass("stale worker completion is rejected atomically");

  const deniedDraft=runSql(finish(id,4,"completed",`'${id}'`));
  assert.notEqual(deniedDraft.status,0);
  pass("import completion cannot be forged without a private draft");

  assert.equal(one(claim(id2, actor, fp, true)),"true|1|running");
  const sessions=await twoSessions(
    `BEGIN;${claim(id3)} SELECT pg_sleep(2);COMMIT;`,
    claim(id3),
  );
  // The first request already ran; second connection must see running state
  // after serialization, never claim a new attempt.
  assert.equal(sessions[0].code,0,sessions[0].error);
  assert.equal(sessions[1].code,0,sessions[1].error);
  assert.match(sessions[0].output,/true\|1\|running/);
  assert.match(sessions[1].output,/false\|1\|running/);
  pass("two native sessions cannot claim one import ID twice");

  sql(`INSERT INTO public.products(id,is_active,status,metadata) VALUES
    ('${id3}',false,'draft',
      '{"import_request":{"version":1,"actor_id":"${actor}"}}'::jsonb);`);
  let unauthorizedComplete = runSql(finish(id3,1,"completed",`'${id3}'`));
  assert.notEqual(unauthorizedComplete.status,0);
  assert.match(unauthorizedComplete.stderr,/IMPORT_JOB_DRAFT_NOT_AUTHORIZED/);
  assert.equal(one(finish(id3,1,"preview_ready")),"preview_ready");
  const unauthorizedActor = runSql(`SELECT public.spec037_authorize_import_job_draft(
    '${id3}','${otherActor}','${fp}');`);
  assert.notEqual(unauthorizedActor.status,0);
  assert.match(unauthorizedActor.stderr,/IMPORT_JOB_REQUEST_CONFLICT/);
  assert.equal(one(`SELECT public.spec037_authorize_import_job_draft('${id3}','${actor}','${fp}');`),"t");
  assert.equal(one(finish(id3,1,"completed",`'${id3}'`)),"completed");
  pass("preview-only attempts cannot save drafts; explicit actor-bound confirmation is required");

  sql(`UPDATE public.store_import_jobs SET updated_at=now()-interval '4 minutes'
    WHERE request_id='${id2}';`);
  assert.equal(one(claim(id2)),"true|2|running");
  pass("stale running worker recovers with incremented attempt number");

  const state=one(`SELECT (SELECT has_table_privilege('authenticated','public.store_import_jobs','SELECT'))::text||'|'||
     (SELECT has_function_privilege('authenticated',
       'public.spec037_claim_import_job(uuid,uuid,text,text,text,text,text,text,boolean)','EXECUTE'))::text;`);
  assert.equal(state,"false|false");
  pass("authenticated callers have no direct job-table read or claim RPC grant");

  sql(`INSERT INTO public.products(id,is_active,status,metadata) VALUES
     ('${id2}',false,'draft',
       '{"import_request":{"version":1,"actor_id":"${actor}"}}'::jsonb);`);
  assert.equal(one(finish(id2,2,"completed",`'${id2}'`)),"completed");
  assert.equal(one(claim(id2)),"false|2|completed");
  pass("receipt commits only to actor-bound private product and replay is idempotent");

  process.stdout.write(`PASS native PostgreSQL 18: ${passes}/${passes}; no production DB touched\n`);
}catch(e){process.stderr.write(`FAIL native PostgreSQL import jobs: ${String(e?.stack??e)}\n`);process.exitCode=1;}
})();
