// @vitest-environment node
import {beforeEach,afterEach,describe,it,expect,vi} from "vitest";
const H=vi.hoisted(()=>({from:vi.fn(),rpc:vi.fn(),bucket:vi.fn(),sign:vi.fn(),staff:vi.fn(),getPublicUrl:vi.fn(),info:vi.fn()}));
vi.mock("@/integrations/supabase/client.server",()=>({supabaseAdmin:{from:H.from,rpc:H.rpc,storage:{getBucket:H.bucket,from:()=>({createSignedUploadUrl:H.sign,getPublicUrl:H.getPublicUrl,info:H.info})}}}));
vi.mock("@/lib/staff-guard.server",()=>({assertAdmin:H.staff}));
import {createMediaUpload,editMediaAsset,mediaUploadStatus} from "@/lib/store/media-library.server";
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
afterEach(()=>vi.unstubAllEnvs());
describe("recovered media service authority",()=>{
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
