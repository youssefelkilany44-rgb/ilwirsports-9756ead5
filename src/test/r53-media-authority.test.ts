// @vitest-environment node
import {beforeEach,afterEach,describe,it,expect,vi} from "vitest";
const H=vi.hoisted(()=>({from:vi.fn(),rpc:vi.fn(),bucket:vi.fn(),sign:vi.fn(),staff:vi.fn(),getPublicUrl:vi.fn(),info:vi.fn(),download:vi.fn(),upload:vi.fn(),remove:vi.fn()}));
vi.mock("@/integrations/supabase/client.server",()=>({supabaseAdmin:{from:H.from,rpc:H.rpc,storage:{getBucket:H.bucket,from:()=>({createSignedUploadUrl:H.sign,getPublicUrl:H.getPublicUrl,info:H.info,download:H.download,upload:H.upload,remove:H.remove})}}}));
vi.mock("@/lib/staff-guard.server",()=>({assertAdmin:H.staff}));
import {createMediaUpload,editMediaAsset,mediaUploadStatus,finalizeMediaUpload} from "@/lib/store/media-library.server";
const actor="03000000-0000-4000-8000-000000000001",id="03000000-0000-4000-8000-000000000002",other="03000000-0000-4000-8000-000000000003";
const base="https://fixture.invalid",path=actor+"/"+id;
const job={id,actor,name:"Artwork.png",folder:"",mime:"image/png",bytes:60,state:"pending",attempts:0,lease:null,lease_until:null,failure:null,asset_id:null,expires_at:"2099-01-01T00:00:00Z",origin_kind:"upload",origin_source_id:null,origin_source_sha:null,origin_url:null,origin_transform:null,expected_sha256:null,output_width:null,output_height:null};
const request={requestId:id,name:job.name,folder:"",mime:job.mime,bytes:job.bytes,publicLicensed:true};
const sha="a".repeat(64);
const asset={id,sha256:sha,path:"library/"+sha+".png",mime:"image/png",bytes:60,name:"Artwork.png",folder:"",alt:"",focal_x:0.5,focal_y:0.5,version:1,archived:false};
function chain(result:unknown){
 const q:any={then:(resolve:any)=>Promise.resolve(result).then(resolve)};
 for(const k of ["insert","select","eq","single","maybeSingle","update"])q[k]=vi.fn(()=>q);
 return q;
}
beforeEach(()=>{
 vi.stubEnv("SUPABASE_URL",base);
 for(const f of Object.values(H))f.mockReset();
 H.staff.mockResolvedValue(["admin"]);
 H.bucket.mockResolvedValue({data:{public:false},error:null});
 H.sign.mockResolvedValue({data:{path,token:"fixture-token",signedUrl:"https://untrusted.invalid"},error:null});
 H.getPublicUrl.mockImplementation((path:string)=>({data:{publicUrl:base+"/storage/v1/object/public/store-assets/"+path}}));
});
afterEach(()=>{vi.unstubAllEnvs();vi.unstubAllGlobals();});
describe("recovered media service authority",()=>{
 async function prepareRetry(mismatched=false){
  const raw=Uint8Array.from(Buffer.from("R0lGODlhDAAIAIEAAP8AAAAAAAAAAAAAACH/C05FVFNDQVBFMi4wAwEAAAAh+QQACgAAACwAAAAADAAIAAAIEgABCBxIsKDBgwgTKlzIsGHBgAAh+QQBCgABACwAAAAADAAIAIEAAP8AAAAAAAAAAAAIEgABCBxIsKDBgwgTKlzIsGHBgAA7","base64"));
  const digest=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",raw)),v=>v.toString(16).padStart(2,"0")).join("");
  const pending={...job,name:"Retry.gif",mime:"image/gif",bytes:raw.length,state:"failed",attempts:1};
  const expected={...asset,name:pending.name,mime:pending.mime,bytes:raw.length,sha256:digest,path:"library/"+digest+".gif"};
  let claimed:any;
  const claim=chain({data:{id},error:null});
  claim.update.mockImplementation((value:any)=>{claimed=value;return claim;});
  H.from.mockReturnValueOnce(chain({data:pending,error:null})).mockReturnValueOnce(claim)
   .mockImplementationOnce(()=>chain({data:{...pending,...claimed},error:null}))
   .mockReturnValueOnce(chain({data:{...pending,state:"ready",attempts:2,lease:null,lease_until:null,asset_id:id},error:null}));
  H.bucket.mockResolvedValueOnce({data:{public:false},error:null}).mockResolvedValueOnce({data:{public:true},error:null});
  H.info.mockResolvedValue({data:{size:raw.length},error:null});
  H.download.mockResolvedValue({data:new Blob([raw]),error:null});
  H.remove.mockResolvedValue({error:null});
  H.rpc.mockResolvedValue({data:expected,error:null});
  const publicBytes=raw.slice();if(mismatched)publicBytes[publicBytes.length-2]^=1;
  vi.stubGlobal("fetch",vi.fn(async()=>new Response(publicBytes,{headers:{"content-type":"image/gif"}})));
  return expected;
 }
 it.each(["duplicate","ambiguous throw"])("recovers a verified public object after %s without overwriting it",async(mode)=>{
  const expected=await prepareRetry();
  if(mode==="duplicate")H.upload.mockResolvedValue({error:{message:"Already exists"}});else H.upload.mockRejectedValue(Error("Response lost"));
  await expect(finalizeMediaUpload(actor,id)).resolves.toMatchObject({asset:{id,sha256:expected.sha256,path:expected.path}});
  expect(H.upload).toHaveBeenCalledWith(expected.path,expect.any(ArrayBuffer),expect.objectContaining({upsert:false}));
  expect(H.rpc).toHaveBeenCalledWith("finish_store_media_upload",expect.objectContaining({p_actor:actor,p_job:id,p_sha:expected.sha256,p_path:expected.path}));
 });
 it("refuses a duplicate public object with different bytes and never commits a receipt",async()=>{
  await prepareRetry(true);H.upload.mockRejectedValue(Error("Already exists"));
  await expect(finalizeMediaUpload(actor,id)).rejects.toThrow("Public asset byte verification failed");
  expect(H.rpc).not.toHaveBeenCalled();expect(H.remove).not.toHaveBeenCalled();
 });

 it("does not touch storage or the database after failed admin authorization",async()=>{
  H.staff.mockRejectedValueOnce(Error("Forbidden"));
  await expect(createMediaUpload(actor,request)).rejects.toThrow("Forbidden");
  expect(H.from).not.toHaveBeenCalled();expect(H.sign).not.toHaveBeenCalled();
 });
 it("uses the exact actor-owned request and constructs the scoped signed URL, not an arbitrary provider URL",async()=>{
  H.from.mockReturnValueOnce(chain({error:null})).mockReturnValueOnce(chain({data:job,error:null}));
  const result=await createMediaUpload(actor,request);
  expect(result).toMatchObject({id,path,token:"fixture-token",expiresInSeconds:7200});
  expect(result.signedUrl).toBe(base+"/storage/v1/object/upload/sign/store-media-staging/"+path+"?token=fixture-token");
  expect(H.sign).toHaveBeenCalledWith(path,{upsert:false});
 });
 it("rejects another actor's row or a mismatched signed path",async()=>{
  H.from.mockReturnValueOnce(chain({error:null})).mockReturnValueOnce(chain({data:{...job,actor:other},error:null}));
  await expect(createMediaUpload(actor,request)).rejects.toThrow("receipt mismatch");
  expect(H.sign).not.toHaveBeenCalled();
  H.from.mockReturnValueOnce(chain({error:null})).mockReturnValueOnce(chain({data:job,error:null}));
  H.sign.mockResolvedValueOnce({data:{path:other+"/"+id,token:"fixture-token"},error:null});
  await expect(createMediaUpload(actor,request)).rejects.toThrow("path mismatch");
 });
 it("redacts stored processing failure details",async()=>{
  H.from.mockReturnValueOnce(chain({data:{...job,state:"failed",failure:"PRIVATE_DETAIL"},error:null}));
  const result=await mediaUploadStatus(actor,id);
  expect(result.failure).toBe("Processing failed; inspect the authorized job status.");
  expect(JSON.stringify(result)).not.toContain("PRIVATE_DETAIL");
 });
 it("validates immutable asset identity and exact metadata receipt",async()=>{
  const input={id,expected:1,name:"Updated",folder:"",alt:"",focalX:0.5,focalY:0.5,archived:false};
  H.from.mockReturnValueOnce(chain({data:asset,error:null})).mockReturnValueOnce(chain({data:{...asset,name:input.name,version:2},error:null}));
  await expect(editMediaAsset(actor,input)).resolves.toMatchObject({id,name:input.name,version:2,sha256:sha});
  H.from.mockReturnValueOnce(chain({data:asset,error:null})).mockReturnValueOnce(chain({data:{...asset,id:other,name:input.name,version:2},error:null}));
  await expect(editMediaAsset(actor,input)).rejects.toThrow("receipt unavailable");
 });
});
