// @vitest-environment node
import {describe,it,expect} from "vitest";
import {verifyGif} from "@/lib/store/media-gif";
import {rasterSize} from "@/lib/store/media-raster";
import QRCode from "qrcode";
// Two genuine Pillow-generated 12x8 frames (red and blue).
const gif=()=>Uint8Array.from(Buffer.from("R0lGODlhDAAIAIEAAP8AAAAAAAAAAAAAACH/C05FVFNDQVBFMi4wAwEAAAAh+QQACgAAACwAAAAADAAIAAAIEgABCBxIsKDBgwgTKlzIsGHBgAAh+QQBCgABACwAAAAADAAIAIEAAP8AAAAAAAAAAAAIEgABCBxIsKDBgwgTKlzIsGHBgAA7","base64"));
describe("bounded animated artwork",()=>{
 it("accepts a real two-frame GIF",()=>expect(verifyGif(gif())).toEqual({width:12,height:8,frames:2,canvasPixels:192}));
 it("rejects oversized dimensions, missing terminator, bad frame dimensions and malformed LZW",()=>{
  const large=gif();large[7]=255;expect(()=>verifyGif(large)).toThrow();
  expect(()=>verifyGif(gif().slice(0,-1))).toThrow();
  const oversized=gif();const descriptor=oversized.indexOf(0x2c);oversized[descriptor+5]=13;expect(()=>verifyGif(oversized)).toThrow();
  const damaged=gif();damaged[descriptor+12]=255;expect(()=>verifyGif(damaged)).toThrow();
 });
 it("rejects excessive cumulative canvas work and frame count",()=>{
  const src=gif(),first=src.indexOf(0x2c),second=src.indexOf(0x21,first);
  const frame=src.slice(first,second);const many=Uint8Array.from([...src.slice(0,first),...Array.from({length:61},()=>Array.from(frame)).flat(),0x3b]);expect(()=>verifyGif(many)).toThrow();
 });
 it("rejects APNG before decoding and rejects incomplete PNG",async()=>{
  const png=new Uint8Array(await QRCode.toBuffer("ILWIR static",{width:128}));
  expect(rasterSize(png)).toEqual({width:128,height:128});
  const chunk=Uint8Array.from([0,0,0,8,97,99,84,76,0,0,0,2,0,0,0,0,0,0,0,0]);
  expect(()=>rasterSize(Uint8Array.from([...png.slice(0,33),...chunk,...png.slice(33)]))).toThrow("Animated PNG");
  expect(()=>rasterSize(png.slice(0,-12))).toThrow();
 });
});
