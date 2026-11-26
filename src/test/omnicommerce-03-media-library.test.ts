// @vitest-environment node
import {describe,it,expect,beforeAll,afterAll} from "vitest";
import {PGlite} from "@electric-sql/pglite";
import {readFileSync} from "node:fs";
import {detectMediaMime,mediaCreateSchema,mediaPath,MEDIA_MAX} from "@/lib/store/media-library";
const admin="03000000-0000-4000-8000-000000000001",other="03000000-0000-4000-8000-000000000002",job="03000000-0000-4000-8000-000000000003",lease="03000000-0000-4000-8000-000000000004",job2="03000000-0000-4000-8000-000000000005";
const sha="a".repeat(64),path=mediaPath(sha,"image/png");
describe("media format validation",()=>{
 const bytes=(s:string)=>new TextEncoder().encode(s);
 it("recognizes known media headers and rejects executable or unknown types",()=>{
  expect(detectMediaMime(bytes("GIF89a000000"))).toBe("image/gif");
  expect(detectMediaMime(bytes("%PDF-1.7 xxxxx"))).toBe("application/pdf");
  expect(detectMediaMime(bytes("0000ftypisom"))).toBe("video/mp4");
  expect(detectMediaMime(bytes("<svg onload=x>"))).toBeNull();
  expect(detectMediaMime(bytes("<html>test</html>"))).toBeNull();
 });
 it("requires public permission, bounded size, safe folders and checksums",()=>{
  const d={requestId:job,name:"asset",folder:"training/winter",mime:"image/png",bytes:12,publicLicensed:true};
  expect(mediaCreateSchema.safeParse(d).success).toBe(true);
  for(const bad of [{publicLicensed:false},{bytes:MEDIA_MAX+1},{folder:"../paid"},{mime:"image/svg+xml"}])expect(mediaCreateSchema.safeParse({...d,...bad}).success).toBe(false);
  expect(()=>mediaPath("../secret","image/png")).toThrow();
 });
});
describe("durable media jobs",()=>{
 const db=new PGlite();
 beforeAll(async()=>{
  await db.exec(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role; CREATE SCHEMA storage;
  CREATE TABLE storage.buckets(id text PRIMARY KEY,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
  CREATE TABLE storage.objects(bucket_id text); ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
  CREATE TYPE public.app_role AS ENUM('admin','super_admin','store_manager');
  CREATE FUNCTION public.has_role(uuid,public.app_role) RETURNS boolean LANGUAGE SQL AS 'SELECT $1 = ''${admin}''::uuid AND $2 = ''admin''::public.app_role';`);
  await db.exec(readFileSync("supabase/migrations/20261124223100_omnicommerce_media_library.sql","utf8"));
 },30000);
 afterAll(()=>db.close());
 async function processing(id:string){
  await db.query("INSERT INTO public.store_media_uploads(id,actor,name,folder,mime,bytes,state,attempts,lease,lease_until) VALUES($1,$2,'asset','winter','image/png',12,'processing',1,$3,now()+interval '5 minutes')",[id,admin,lease]);
 }
 const finish=(id:string,actor=admin,l=lease)=>db.query("SELECT (public.finish_store_media_upload($1,$2,$3,$4,$5)).id AS id",[actor,id,l,sha,path]);
 it("keeps staging private and denies direct customer access and outsider finalization",async()=>{
  const {rows}=await db.query<{public:boolean;read:boolean;rpc:boolean}>("SELECT public,has_table_privilege('authenticated','public.store_media_assets','SELECT') AS read,has_function_privilege('anon','public.finish_store_media_upload(uuid,uuid,uuid,text,text)','EXECUTE') AS rpc FROM storage.buckets WHERE id='store-media-staging'");
  expect(rows[0]).toEqual({public:false,read:false,rpc:false});
  await processing(job);await expect(finish(job,other)).rejects.toThrow("media_forbidden");
  await expect(finish(job,admin,other)).rejects.toThrow("media_lease_lost");
 });
 it("commits only a claimed job, deduplicates the exact immutable asset and rejects stale leases",async()=>{
  const first=await finish(job);
  await processing(job2);const second=await finish(job2);expect(first.rows).toEqual(second.rows);
  const {rows}=await db.query<{state:string;attempts:number}>("SELECT state,attempts FROM public.store_media_uploads ORDER BY id");
  expect(rows).toEqual([{state:"ready",attempts:1},{state:"ready",attempts:1}]);
  await expect(finish(job)).rejects.toThrow("media_lease_lost");
 });
});
