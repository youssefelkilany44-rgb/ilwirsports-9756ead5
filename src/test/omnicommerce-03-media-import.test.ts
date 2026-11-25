import {describe,expect,it,vi} from "vitest";
import {fetchTrustedArtwork,trustedArtworkUrl} from "@/lib/store/media-import.server";
import {mediaImportSchema,MEDIA_MAX} from "@/lib/store/media-library";
const origin="https://project.supabase.co";
const image="https://ilwirsports.app/store/example.png";
const bytes=Uint8Array.from([137,80,78,71,13,10,26,10,0,0,0,0]);
describe("first-party media import boundary",()=>{
 it("accepts direct first-party public artwork, not private storage",()=>{
  expect(trustedArtworkUrl(image,origin)).toBe(image);
  const storage=origin+"/storage/v1/object/public/store-assets/library/item.webp";
  expect(trustedArtworkUrl(storage,origin)).toBe(storage);
  for(const url of ["http://ilwirsports.app/store/a.png","https://evil.test/store/a.png","https://ilwirsports.app.evil.test/store/a.png","https://ilwirsports.app/store/../a.png","https://ilwirsports.app/store/%2e%2e/a.png","https://ilwirsports.app/store/a.png?token=secret","https://ilwirsports.app/store/a.png#fragment",origin+"/storage/v1/object/sign/store-assets/a.png",origin+"/storage/v1/object/public/paid-files/a.png","https://ilwirsports.app/store/a.svg","https://ilwirsports.app:443/store/a.png"])expect(()=>trustedArtworkUrl(url,origin)).toThrow();
  expect(mediaImportSchema.safeParse({url:image,publicLicensed:false}).success).toBe(false);
 });
 it("uses an unauthenticated direct request and refuses mismatched media",async()=>{
  const fetcher=vi.fn(async()=>new Response(bytes,{headers:{"content-type":"image/png"}}));
  const result=await fetchTrustedArtwork(image,origin,fetcher as typeof fetch);
  expect(result.mime).toBe("image/png");
  expect(fetcher).toHaveBeenCalledWith(image,expect.objectContaining({redirect:"manual",credentials:"omit",method:"GET"}));
  await expect(fetchTrustedArtwork(image,origin,(async()=>new Response(bytes,{headers:{"content-type":"image/jpeg"}})) as typeof fetch)).rejects.toThrow("mismatch");
  await expect(fetchTrustedArtwork(image,origin,(async()=>new Response(bytes,{headers:{"content-type":"image/png","content-length":String(MEDIA_MAX+1)}})) as typeof fetch)).rejects.toThrow("size limit");
  await expect(fetchTrustedArtwork(image,origin,(async()=>new Response(null,{status:302})) as typeof fetch)).rejects.toThrow();
 });
});
