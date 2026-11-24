// @vitest-environment node
import {PGlite} from "@electric-sql/pglite";
import {readFileSync} from "node:fs";
import {beforeAll,afterAll,it,expect,describe} from "vitest";
const id=(n:number)=>"03000000-0000-4000-8000-"+String(n).padStart(12,"0");
const actor=id(1),outsider=id(2),source=id(3),lease=id(4);
const sourceSha="a".repeat(64),resultSha="b".repeat(64);
const db=new PGlite();
beforeAll(async()=>{
 await db.exec(`CREATE ROLE anon;CREATE ROLE authenticated;CREATE ROLE service_role BYPASSRLS;
 CREATE SCHEMA storage;CREATE TABLE storage.buckets(id text PRIMARY KEY,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
 CREATE TABLE storage.objects(bucket_id text);ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
 CREATE TYPE public.app_role AS ENUM('admin','super_admin','store_manager');
 CREATE FUNCTION public.has_role(uuid,public.app_role) RETURNS boolean LANGUAGE SQL AS 'SELECT $1 = ''${actor}''::uuid AND $2 = ''admin''::public.app_role';`);
 await db.exec(readFileSync("supabase/migrations/20261124223100_omnicommerce_media_library.sql","utf8"));
 await db.query("INSERT INTO public.store_media_assets(id,sha256,path,mime,bytes,name,folder,actor) VALUES($1,$2,$3,'image/png',12,'approved','', $4)",[source,sourceSha,"library/"+sourceSha+".png",actor]);
 await db.query("INSERT INTO public.store_media_uploads(id,actor,name,folder,mime,bytes) VALUES($1,$2,'old','', 'image/png',12)",[id(5),actor]);
 await db.exec(readFileSync("supabase/migrations/20261124223750_omnicommerce_media_lineage.sql","utf8"));
},30000);
afterAll(()=>db.close());
const finish=(job:string,sha=resultSha,path="library/"+sha+".webp",user=actor)=>db.query("SELECT (public.finish_store_media_upload($1,$2,$3,$4,$5)).id AS id",[user,job,lease,sha,path]);
async function derivative(job:string,sourceDigest=sourceSha,transform:unknown={mode:"crop",width:120,height:60,focalX:.5,focalY:.5}){
 return db.query(`INSERT INTO public.store_media_uploads(id,actor,name,folder,mime,bytes,state,attempts,lease,lease_until,origin_kind,origin_source_id,origin_source_sha,origin_transform,expected_sha256,output_width,output_height)
 VALUES($1,$2,'derived','derivatives','image/webp',12,'processing',1,$3,now()+interval '5 minutes','derivative',$4,$5,$6::jsonb,$7,120,60)`,[job,actor,lease,source,sourceDigest,JSON.stringify(transform),resultSha]);
}
describe("immutable media lineage candidate",()=>{
 it("retains old pending records without pretending provenance is known, denies anon RPC and data",async()=>{
  const old=await db.query<{origin_kind:string}>("SELECT origin_kind FROM public.store_media_uploads WHERE id=$1",[id(5)]);
  expect(old.rows[0].origin_kind).toBe("legacy");
  const acl=await db.query<{read:boolean;execute:boolean}>("SELECT has_table_privilege('anon','public.store_media_uploads','SELECT') AS read,has_function_privilege('authenticated','public.finish_store_media_upload(uuid,uuid,uuid,text,text)','EXECUTE') AS execute");
  expect(acl.rows[0]).toEqual({read:false,execute:false});
 });
 it("rejects forged shape, wrong digest, extension, source revision and unauthorized actor",async()=>{
  await expect(derivative(id(6),sourceSha,{mode:null,width:120,height:60,focalX:.5,focalY:.5})).rejects.toThrow();
  await expect(derivative(id(7),sourceSha,{mode:"crop",width:120,height:60,focalX:.5,focalY:.5,extra:"x"})).rejects.toThrow();
  await derivative(id(8),"c".repeat(64));await expect(finish(id(8))).rejects.toThrow("media_origin_source_changed");
  await derivative(id(9));await expect(finish(id(9),"d".repeat(64))).rejects.toThrow("media_origin_digest_mismatch");
  await expect(finish(id(9),resultSha,"library/"+resultSha+".png")).rejects.toThrow("media_invalid_digest");
  await expect(finish(id(9),resultSha,undefined,outsider)).rejects.toThrow("media_forbidden");
 });
 it("binds deduplicated output to immutable source and job receipt, preserves metadata edits",async()=>{
  const first=await finish(id(9));await derivative(id(10));const second=await finish(id(10));expect(first.rows).toEqual(second.rows);
  const ready=await db.query<{origin_kind:string;origin_source_sha:string;expected_sha256:string;state:string}>("SELECT origin_kind,origin_source_sha,expected_sha256,state FROM public.store_media_uploads WHERE id=$1",[id(10)]);
  expect(ready.rows[0]).toEqual({origin_kind:"derivative",origin_source_sha:sourceSha,expected_sha256:resultSha,state:"ready"});
  await expect(db.query("UPDATE public.store_media_uploads SET origin_source_sha=$1 WHERE id=$2",["e".repeat(64),id(10)])).rejects.toThrow("media_identity_immutable");
  await expect(db.query("UPDATE public.store_media_assets SET sha256=$1 WHERE id=$2",["e".repeat(64),source])).rejects.toThrow("media_asset_identity_immutable");
  await db.query("UPDATE public.store_media_assets SET alt='Corrected caption',version=2 WHERE id=$1",[source]);
  await expect(finish(id(10))).rejects.toThrow("media_lease_lost");
 });
 it("blocks a derivative when the source has since been archived and prevents direct forged ready receipts",async()=>{
  await derivative(id(11));await db.query("UPDATE public.store_media_assets SET archived=true WHERE id=$1",[source]);
  await expect(finish(id(11))).rejects.toThrow("media_origin_source_changed");
  await db.exec("SET ROLE service_role");
  try{
   await expect(db.query("UPDATE public.store_media_uploads SET state='ready',asset_id=$1,lease=NULL,lease_until=NULL WHERE id=$2",[source,id(11)])).rejects.toThrow("media_receipt_requires_authority");
  }finally{await db.exec("RESET ROLE")}
 });
 it("records an imported source only with the exact verified output SHA and valid URL shape",async()=>{
  const insert=(job:string,url:string)=>db.query(`INSERT INTO public.store_media_uploads(id,actor,name,folder,mime,bytes,state,attempts,lease,lease_until,origin_kind,origin_source_sha,origin_url,expected_sha256,output_width,output_height)
   VALUES($1,$2,'import','imports','image/png',12,'processing',1,$3,now()+interval '5 minutes','import',$4,$5,$4,128,128)`,[job,actor,lease,sourceSha,url]);
  await expect(insert(id(12),"https://ilwirsports.app/store/a.png?token=secret")).rejects.toThrow();
  await insert(id(13),"https://ilwirsports.app/store/a.png");
  const result=await finish(id(13),sourceSha,"library/"+sourceSha+".png");expect(result.rows).toEqual([{id:source}]);
 });
});
