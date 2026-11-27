// @vitest-environment node
import {describe,it,expect,beforeAll,afterAll} from "vitest";
import {PGlite} from "@electric-sql/pglite";
import {readFileSync} from "node:fs";
import {defaultDocument,newNode,visualDocumentSchema} from "@/lib/store/visual-page";
const db=new PGlite();
const admin="03000000-0000-4000-8000-000000000001",manager="03000000-0000-4000-8000-000000000002",outsider="03000000-0000-4000-8000-000000000003",page="03000000-0000-4000-8000-000000000004";
const node="03000000-0000-4000-8000-000000000005";
let seq=10;
const key=()=>`03000000-0000-4000-8000-${String(seq++).padStart(12,"0")}`;
const doc=(title:string)=>visualDocumentSchema.parse({...defaultDocument(title),nodes:[newNode("rich_text",null,node)]});
beforeAll(async()=>{
 await db.exec(`
 CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
 CREATE TYPE public.app_role AS ENUM('admin','super_admin','store_manager');
 CREATE FUNCTION public.has_role(uuid,public.app_role) RETURNS boolean LANGUAGE SQL AS 'SELECT ($1 = ''${admin}''::uuid AND $2 = ''admin''::public.app_role) OR ($1 = ''${manager}''::uuid AND $2 = ''store_manager''::public.app_role)';
 `);
 await db.exec(readFileSync("supabase/migrations/20261124223000_omnicommerce_visual_pages.sql","utf8"));
},30000);
afterAll(()=>db.close());
async function mutate(action:string,expected:number,options:{actor?:string;id?:string;request?:string;slug?:string;kind?:string;document?:unknown;revision?:number;at?:string}={}){
 const {rows}=await db.query<{result:any}>("SELECT public.mutate_store_visual_page($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) AS result",[options.actor??admin,options.id??page,expected,options.request??key(),action,options.slug??null,options.kind??null,options.document?JSON.stringify(options.document):null,options.revision??null,options.at??null]);
 return rows[0].result;
}
async function live(slug="winter-training"){
 const {rows}=await db.query<{result:any}>("SELECT public.read_store_visual_page($1) AS result",[slug]);return rows[0].result;
}
describe("real visual page DB transaction",()=>{
 it("enforces private tables and service-only RPC grants",async()=>{
  const {rows}=await db.query<{read:boolean;write:boolean;rpc:boolean}>("SELECT has_table_privilege('anon','public.store_visual_page_revisions','SELECT') AS read, has_table_privilege('authenticated','public.store_visual_pages','UPDATE') AS write,has_function_privilege('authenticated','public.read_store_visual_page(text)','EXECUTE') AS rpc");
  expect(rows[0]).toEqual({read:false,write:false,rpc:false});
  await expect(mutate("create",0,{actor:outsider,slug:"outside",kind:"landing",document:doc("outside")})).rejects.toThrow("visual_forbidden");
 });
 it("creates, publishes, isolates unsaved revisions, rolls back and restores",async()=>{
  const request=key();
  const first=await mutate("create",0,{request,slug:"winter-training",kind:"landing",document:doc("First")});
  expect(first.page.version).toBe(1);expect(await live()).toBeNull();
  expect(await mutate("create",0,{request,slug:"winter-training",kind:"landing",document:doc("First")})).toEqual(first);
  await expect(mutate("create",0,{request,slug:"winter-training",kind:"landing",document:doc("Changed")})).rejects.toThrow("visual_idempotency_conflict");
  await expect(mutate("publish",1,{actor:manager})).rejects.toThrow("visual_forbidden");
  const published=await mutate("publish",1);expect(published.page.published_revision).toBe(1);
  expect((await live()).document.title).toBe("First");
  const saved=await mutate("save",2,{actor:manager,document:doc("Second")});expect(saved.page.draft_revision).toBe(2);
  expect((await live()).document.title).toBe("First");
  await expect(mutate("save",2,{document:doc("Stale")})).rejects.toThrow("visual_stale_version");
  await mutate("publish",3);expect((await live()).document.title).toBe("Second");
  await mutate("rollback",4,{revision:1});expect((await live()).document.title).toBe("First");
  const restored=await mutate("restore",5,{revision:1});expect(restored.page.draft_revision).toBe(3);
  const archived=await mutate("archive",6);expect(archived.page.archived).toBe(true);expect(await live()).toBeNull();
  await mutate("unarchive",7);expect(await live()).toBeNull();
 });
 it("pins scheduled revision, later draft edits do not change scheduled content",async()=>{
  await mutate("save",8,{document:doc("Scheduled")});
  await mutate("schedule",9,{at:new Date(Date.now()+500).toISOString()});
  expect(await live()).toBeNull();
  await mutate("save",10,{document:doc("Later draft")});
  await new Promise(resolve=>setTimeout(resolve,650));
  expect((await live()).document.title).toBe("Scheduled");
  await mutate("unpublish",11);expect(await live()).toBeNull();
 });
 it("never publishes templates or QA pages",async()=>{
  const id=key();
  await mutate("create",0,{id,slug:"template-qa",kind:"template",document:doc("Template")});
  await expect(mutate("publish",1,{id})).rejects.toThrow("visual_private_page");
  const qa=key();
  await mutate("create",0,{id:qa,slug:"qa-test",kind:"landing",document:doc("QA fixture")});
  await expect(mutate("publish",1,{id:qa})).rejects.toThrow("visual_private_page");
  expect(await live("qa-test")).toBeNull();
 });
});
