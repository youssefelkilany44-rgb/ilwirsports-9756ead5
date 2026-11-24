import {describe,it,expect} from "vitest";
import {canonicalMediaReference,locateMediaReferences} from "@/lib/store/media-usage";
const url="https://example.supabase.co/storage/v1/object/public/store-assets/library/abc.webp";
describe("media usage inspection",()=>{
 it("matches an exact public asset and its approved derivative",()=>{
 const target=canonicalMediaReference(url)!;
 expect(canonicalMediaReference(url.replace("/object/","/render/image/")+"?width=320")).toBe(target);
 expect(locateMediaReferences({hero:url,blocks:[{image:url+"?v=2"}]},target,"document")).toEqual(["document.hero","document.blocks[0].image"]);
 expect(locateMediaReferences("![photo]("+url+")",target,"body")).toEqual(["body"]);
 });
 it("does not match another origin, private signed URL, or a similar path",()=>{
 const target=canonicalMediaReference(url)!;
 expect(canonicalMediaReference(url+"?token=secret")).toBeNull();
 expect(canonicalMediaReference(url.replace("/public/","/sign/"))).toBeNull();
 expect(locateMediaReferences([url+"x",url.replace("example.","other.")],target,"row")).toEqual([]);
 });
});
