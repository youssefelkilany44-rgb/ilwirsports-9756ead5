import {describe,it,expect} from "vitest";
import { artworkMime, artworkPath, frameDimensions, frameTimestamp } from "@/lib/store/merchant-artwork";
import {mediaPatchFor, mediaArtworkInputSchema} from "@/lib/store-media-input";
describe("merchant artwork safety",()=>{
 it("allows only owned store media paths, not paid files or arbitrary urls",()=>{
  expect(artworkPath("merchant-artwork/abc.jpg")).toBe("merchant-artwork/abc.jpg");
  for(const p of ["../x.jpg","merchant-artwork/../a.jpg","digital-assets/a.jpg","merchant-artwork/a.svg","merchant-artwork/a.jpg?token=x","https://example.org/a.jpg"])expect(artworkPath(p)).toBeNull();
 });
 it("recognizes raster signatures without trusting filename or declared type",()=>{
  expect(artworkMime(new Uint8Array([255,216,255,224]))).toBe("image/jpeg");
  expect(artworkMime(new Uint8Array([137,80,78,71,13,10,26,10]))).toBe("image/png");
  expect(artworkMime(new TextEncoder().encode("RIFFabcdWEBP"))).toBe("image/webp");
  expect(artworkMime(new TextEncoder().encode("<svg>"))).toBeNull();
 });
 it("refuses invalid frame times and never upscales",()=>{
  expect(frameTimestamp(5,10)).toBe(5);
  for(const t of [-1,10,NaN,Infinity])expect(()=>frameTimestamp(t,10)).toThrow();
  expect(frameDimensions(3840,2160)).toEqual({width:1600,height:900});
  expect(frameDimensions(640,480)).toEqual({width:640,height:480});
  expect(()=>frameDimensions(0,480)).toThrow();
 });
 it("changes grid thumbnail and video poster independently",()=>{
  const url="https://cdn.example.com/poster.jpg";
  expect(mediaPatchFor("set_grid_thumbnail",{artwork_url:url})).toEqual({thumb_url:url});
  expect(mediaPatchFor("set_video_poster",{artwork_url:url})).toEqual({video_poster_url:url});
  expect(mediaPatchFor("set_video_poster",{})).toBeNull();
  expect(mediaPatchFor("set_video",{video:{url:"https://cdn.example.com/movie.mp4",aspect:1}})).not.toHaveProperty("video_poster_url");
  expect(mediaPatchFor("set_grid_thumbnail",{artwork_url:null})).toEqual({thumb_url:null});
  expect(mediaArtworkInputSchema.safeParse("https://example.org/storage/v1/object/sign/digital-files/a.jpg?token=secret").success).toBe(false);
  expect(mediaArtworkInputSchema.safeParse("javascript:alert(1)").success).toBe(false);
 });
});