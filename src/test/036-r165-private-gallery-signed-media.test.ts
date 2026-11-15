import { describe,it,expect,vi } from "vitest";
import {
  safeGalleryStoragePath, galleryPathFromUrl, gallerySignedUrls, GALLERY_SIGNED_URL_TTL,
} from "@/lib/gallery-signed-media";
import {readFileSync} from "node:fs";
import {resolve} from "node:path";

const owner="c4e67932-ac7a-4510-a21e-050992e5aaa7";
const album="f2878240-9d41-47da-a202-5e9384ace201";
const path=owner+"/"+album+"/1794756298333-sszyxy.jpeg";
const url="https://example.supabase.co/storage/v1/object/public/gallery-media/"+path;

describe("Spec036 R165 signed gallery media behind private bucket",()=>{
 it("accepts legitimate album media and covers, rejects traversal or forged album",()=>{
   expect(safeGalleryStoragePath(path,album)).toBe(path);
   expect(safeGalleryStoragePath(path,"b0000000-0000-4000-8000-000000000001")).toBeNull();
   expect(safeGalleryStoragePath(owner+"/covers/cover.webp")).toBe(owner+"/covers/cover.webp");
   expect(safeGalleryStoragePath(owner+"/covers/cover.webp",album)).toBeNull();
   expect(safeGalleryStoragePath(owner+"/../secret.jpg")).toBeNull();
   expect(safeGalleryStoragePath(owner+"/"+album+"/has?query.jpg")).toBeNull();
   expect(safeGalleryStoragePath("not-a-user/"+album+"/test.jpg")).toBeNull();
 });
 it("extracts existing legacy references without treating them as public credentials",()=>{
   expect(galleryPathFromUrl(url)).toBe(path);
   expect(galleryPathFromUrl("https://example.supabase.co/storage/v1/object/sign/gallery-media/"+path+"?token=redacted")).toBe(path);
   expect(galleryPathFromUrl("https://example.com/other/foo.jpg")).toBeNull();
   expect(galleryPathFromUrl("javascript:alert(1)")).toBeNull();
   expect(galleryPathFromUrl("https://example.supabase.co/storage/v1/object/public/avatars/"+path)).toBeNull();
 });
 it("deduplicates signer requests, uses bounded expiry and only trusts returned HTTPS URLs",async()=>{
   const signer=vi.fn().mockResolvedValue({data:[{signedUrl:"https://example.supabase.co/storage/v1/object/sign/gallery-media/"+path+"?token=short"}],error:null});
   const urls=await gallerySignedUrls([path,path],signer);
   expect(signer).toHaveBeenCalledOnce();
   expect(signer).toHaveBeenCalledWith([path],GALLERY_SIGNED_URL_TTL);
   expect(urls.get(path)).toContain("/sign/gallery-media/");
 });
 it("fails closed on missing RLS authorization, provider errors, and malicious redirects",async()=>{
   const deny=await gallerySignedUrls([path],async()=>({data:null,error:new Error("RLS")}));
   expect(deny.has(path)).toBe(false);
   const bad=await gallerySignedUrls([path],async()=>({data:[{signedUrl:"javascript:alert(1)"}],error:null}));
   expect(bad.has(path)).toBe(false);
   const fail=await gallerySignedUrls([path],async()=>{throw new Error("network")});
   expect(fail.has(path)).toBe(false);
 });
 it("batches large albums and maps each authorized URL by path",async()=>{
   const paths=Array.from({length:63},(_,i)=>owner+"/"+album+"/media-"+String(i)+".jpg");
   const signer=vi.fn(async (batch:string[])=>({data:batch.map(p=>({signedUrl:"https://example.supabase.co/signed/"+encodeURIComponent(p)})),error:null}));
   const urls=await gallerySignedUrls(paths,signer);
   expect(signer).toHaveBeenCalledTimes(2);
   expect(urls.size).toBe(63);
 });
 it("browser gallery list/upload and cover reads sign instead of using public URLs directly",()=>{
   const src=readFileSync(resolve(process.cwd(),"src/lib/gallery.ts"),"utf8");
   expect(src).toContain("return withSignedItems((data ?? []) as GalleryItem[])");
   expect(src).toContain("return withSignedItems(out)");
   expect(src).toContain("return withSignedAlbumCovers((data ?? []) as Album[])");
   expect(src).toContain("return { items: await withSignedAlbumCovers(items), nextCursor }");
   expect(src).toContain("const storedUrl = path ? supabase.storage.from(BUCKET).getPublicUrl(path).data.publicUrl : url;");
 });
});
