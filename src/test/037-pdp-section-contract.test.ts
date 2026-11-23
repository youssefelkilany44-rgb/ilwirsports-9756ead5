import { describe, expect, it } from "vitest";
import { PdpSectionsSchema, mergePdpSectionsMetadata, readPdpSections, validatePdpSectionMedia } from "@/lib/store/pdp-sections";
const uuid = "55555555-5555-4555-8555-555555555555";
const picture = "66666666-6666-4666-8666-666666666666";
const text = { id:uuid, kind:"text", title:"Our fabric", body:"A grounded product detail" };
const image = { id:picture, kind:"image", title:"Size detail", image_id:picture };
describe("Spec037 A31 independent PDP section authority", () => {
  it("accepts ordered text/highlights/FAQ/managed media without moving the core buy controls",()=>{
    const result=PdpSectionsSchema.parse([text,{id:picture,kind:"highlights",title:"Features",items:["Soft and breathable"]}]);
    expect(result.map(x=>x.title)).toEqual(["Our fabric","Features"]);
  });
  it("preserves unrelated metadata including SEO without leaking an unvalidated section key",()=>{
    const layout=PdpSectionsSchema.parse([text]);
    const merged=mergePdpSectionsMetadata({seo_title:"Keep my title",other:3},layout);
    expect(merged).toMatchObject({seo_title:"Keep my title",other:3});
    expect(readPdpSections(merged)).toEqual(layout);
    expect(readPdpSections({pdp_sections_v1:"<script>alert(1)</script>"})).toEqual([]);
  });
  it("refuses caller injected HTML elements, source URLs and unsafe unmanaged rich embeds",()=>{
    expect(PdpSectionsSchema.safeParse([{...text,html:"<iframe/>"}]).success).toBe(false);
    expect(PdpSectionsSchema.safeParse([{id:uuid,kind:"video",title:"Demo",url:"https://example.com/stream.mp4"}]).success).toBe(false);
  });
  it("refuses cross-product image reference and a video not attached to the target product",()=>{
    const sections=PdpSectionsSchema.parse([image]);
    expect(validatePdpSectionMedia(sections,[],null)).toEqual({ok:false,reason:"image_not_attached_to_product"});
    expect(validatePdpSectionMedia(sections,[picture],null)).toEqual({ok:true});
    const video=PdpSectionsSchema.parse([{id:uuid,kind:"video",title:"Field demo"}]);
    expect(validatePdpSectionMedia(video,[],null)).toEqual({ok:false,reason:"product_video_unavailable"});
    expect(validatePdpSectionMedia(video,[],"https://ilwirsports.app/video.mp4")).toEqual({ok:true});
  });
  it("rejects duplicate IDs, oversized text and too many sections",()=>{
    expect(PdpSectionsSchema.safeParse([text,text]).success).toBe(false);
    expect(PdpSectionsSchema.safeParse([{...text,body:"x".repeat(3000)}]).success).toBe(false);
    expect(PdpSectionsSchema.safeParse(Array.from({length:13},(_,i)=>({...text,id:"00000000-0000-4000-8000-"+String(i).padStart(12,"0")}))).success).toBe(false);
  });
  it("rejects FAQ without answers, highlights without items and text without body",()=>{
    expect(PdpSectionsSchema.safeParse([{id:uuid,kind:"faq",title:"FAQ",faqs:[{question:"What size?",answer:""}]}]).success).toBe(false);
    expect(PdpSectionsSchema.safeParse([{id:uuid,kind:"highlights",title:"About"}]).success).toBe(false);
    expect(PdpSectionsSchema.safeParse([{id:uuid,kind:"text",title:"Story"}]).success).toBe(false);
  });
  it("permits empty layout as a deliberate removal of optional custom sections",()=>{
    expect(PdpSectionsSchema.parse([])).toEqual([]);
    expect((mergePdpSectionsMetadata({seo_title:"keep",pdp_sections_v1:[text]},[]) as Record<string,unknown>).seo_title).toBe("keep");
  });
});
