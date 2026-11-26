import {mediaSignedPutUrl} from "@/lib/store/media-upload-client";
// @vitest-environment node
import {describe,it,expect,beforeAll} from "vitest";
import {readFileSync} from "node:fs";
import {initPhoton,PhotonImage} from "@cf-wasm/photon/others";
import {rasterSize,rasterGeometry,mediaTransformSchema} from "@/lib/store/media-raster";
import {verifyRaster,transformRaster} from "@/lib/store/media-raster.server";
import {publicUploadMimes,mediaListSchema} from "@/lib/store/media-library";
const id="03000000-0000-4000-8000-000000000001";
const input=(mode:"contain"|"crop",width=120,height=60)=>mediaTransformSchema.parse({id,mode,width,height,focalX:1,focalY:.5});
function fixture(){
 const pixels=new Uint8Array(240*240*4);
 for(let y=0;y<240;y++)for(let x=0;x<240;x++){const i=(y*240+x)*4;pixels[i]=x<120?255:0;pixels[i+2]=x<120?0:255;pixels[i+3]=255;}
 const img=new PhotonImage(pixels,240,240);
 try{return img.get_bytes()}finally{img.free()}
}
beforeAll(async()=>{if(!initPhoton.initialized)await initPhoton({module_or_path:new Uint8Array(readFileSync("node_modules/@cf-wasm/photon/dist/lib/photon_rs_bg.wasm"))});else await initPhoton.ensure();});
describe("bounded real raster transformations",()=>{
 it("checks header before decoding and rejects oversized or truncated header",()=>{
 const png=fixture();expect(rasterSize(png)).toEqual({width:240,height:240});
 const malicious=png.slice();new DataView(malicious.buffer).setUint32(16,100000);
 expect(()=>rasterSize(malicious)).toThrow(/oversized/);
 expect(()=>rasterSize(png.slice(0,20))).toThrow();
 });
 it("keeps original full aspect ratio for contain, no upscale",async()=>{
 const png=fixture();const result=await transformRaster(png,input("contain"));
 expect([result.width,result.height]).toEqual([60,60]);
 expect(await verifyRaster(result.bytes)).toEqual({width:60,height:60});
 expect(rasterGeometry({width:40,height:20},input("contain",500,500))).toMatchObject({width:40,height:20});
 });
 it("crops using actual focal point, then validates actual WebP bytes",async()=>{
 const png=fixture();const d=mediaTransformSchema.parse({id,mode:"crop",width:60,height:120,focalX:1,focalY:.5});
 const result=await transformRaster(png,d);expect([result.width,result.height]).toEqual([60,120]);
 const img=PhotonImage.new_from_byteslice(result.bytes);
 try{const px=img.get_raw_pixels();expect(px[2]).toBeGreaterThan(200);expect(px[0]).toBeLessThan(50)}finally{img.free()}
 expect(await verifyRaster(png)).toEqual({width:240,height:240});
 });
 it("rejects unreasonable request geometry and holds public PDFs",()=>{
 expect(mediaTransformSchema.safeParse({...input("crop"),width:10000}).success).toBe(false);
 expect(publicUploadMimes).not.toContain("application/pdf");
 expect(mediaListSchema.parse({}).archived).toBe(false);
 });
});

it("constructs signed upload only on configured provider and current actor",()=>{
 const base="https://project.supabase.co",path=id+"/"+id,token="signed-capability";
 const url=new URL(mediaSignedPutUrl(base,path,token,id));
 expect(url.origin).toBe(base);expect(url.pathname).toBe("/storage/v1/object/upload/sign/store-media-staging/"+path);expect(url.searchParams.get("token")).toBe(token);
 for(const p of ["../"+path,"//evil.example/"+path,id+"/../"+id])expect(()=>mediaSignedPutUrl(base,p,token,id)).toThrow();
 expect(()=>mediaSignedPutUrl(base,path,token,"other")).toThrow();
 expect(()=>mediaSignedPutUrl("https://evil.example/path",path,token,id)).toThrow();
});
