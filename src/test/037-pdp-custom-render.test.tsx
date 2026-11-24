import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { PdpCustomSections } from "@/components/store/PdpCustomSections";
import { PdpSectionsSchema } from "@/lib/store/pdp-sections";

const A="11111111-1111-4111-8111-111111111111";
const B="22222222-2222-4222-8222-222222222222";
const C="33333333-3333-4333-8333-333333333333";
describe("Spec 037 public PDP layout guard",()=>{
  it("follows saved array order and hides owner-disabled sections",()=>{
    const sections=PdpSectionsSchema.parse([
      {id:A,kind:"text",title:"Third",body:"Lower"},
      {id:B,kind:"text",title:"First",body:"Upper"},
      {id:C,kind:"text",title:"Hidden",body:"Invisible",hidden:true},
    ]);
    const html=renderToStaticMarkup(<PdpCustomSections sections={sections} images={[]} videoUrl={null}/>);
    expect(html.indexOf("Third")).toBeLessThan(html.indexOf("First"));
    expect(html).not.toContain("Invisible");
    expect(html).toContain('data-pdp-section-kind="text"');
  });
  it("React-escapes unsafe copy rather than executing HTML",()=>{
    const html=renderToStaticMarkup(<PdpCustomSections
      sections={PdpSectionsSchema.parse([{id:A,kind:"text",title:"Fabric",body:"<script>alert(1)</script>"}])}
      images={[]} videoUrl={null}/>);
    expect(html).toContain("&lt;script&gt;");
    expect(html).not.toContain("<script>");
  });
  it("never renders media not present in the exact product images array",()=>{
    const sections=PdpSectionsSchema.parse([{id:A,kind:"image",title:"Detail",image_id:B}]);
    const html=renderToStaticMarkup(<PdpCustomSections sections={sections}
      images={[{id:C,url:"https://ilwirsports.app/other.jpg"}]} videoUrl={null}/>);
    expect(html).not.toContain("<img");
  });
  it("a product with no editor layout renders no extra section or purchase-impacting UI",()=>{
    const html=renderToStaticMarkup(<PdpCustomSections sections={[]} images={[]} videoUrl={null}/>);
    expect(html).not.toContain("<section");
    expect(html).not.toContain("Buy");
  });
});
