import { describe, expect, it, vi } from "vitest";
import { canonicalFromShopifyAjax, shopifyAjaxEndpoint } from "@/lib/shopify-ajax-import";
import { adaptersForUrl } from "@/lib/product-source-adapters.server";
import { fetchBoundedImport } from "@/lib/import-fetch-safety";

const source = "https://fixture.myshopify.com/en-my/products/training-kit?variant=101";
const fixture = {
  id: 100, handle: "training-kit", title: "Training kit", description: "<p>Source product facts.</p><script>not product content</script>",
  vendor: "Fixture vendor", type: "Sportswear", available: true, price: 2999,
  options: [{name:"Size",position:1},{name:"Colour",position:2},{name:"Sleeve",position:3}],
  variants: [
    {id:101,option1:"M",option2:"Green",option3:"Long",sku:"M-G-L",price:2999,available:true,barcode:"1234567890123",featured_image:{src:"//cdn.shopify.com/kit.jpg"}},
    {id:102,option1:"L",option2:"Black",option3:"Short",sku:"L-B-S",price:3999,available:false},
  ],
  images: ["//cdn.shopify.com/kit.jpg","javascript:alert(1)","https://user:secret@example.test/photo.png"],
};
describe("Spec038 Shopify Ajax draft facts", () => {
  it("retains locale and handle without tracking or variant query", () => {
    expect(shopifyAjaxEndpoint(source)?.href).toBe("https://fixture.myshopify.com/en-my/products/training-kit.js");
    expect(shopifyAjaxEndpoint("https://store.example/en/products/kit.js")?.href).toBe("https://store.example/en/products/kit.js");
    expect(shopifyAjaxEndpoint("https://store.example/products/kit")).toBeNull();
    expect(shopifyAjaxEndpoint("https://store.myshopify.com.evil.test/products/kit")).toBeNull();
    expect(shopifyAjaxEndpoint("https://fixture.myshopify.com/products/kit?token=secret")).toBeNull();
  });
  it("maps source ids, variations, attributes, media and claims, not invented money or inventory", () => {
    const c=canonicalFromShopifyAjax(fixture,source);
    expect(c).toMatchObject({extractor:"shopify_ajax",source_product_id:"100",title:"Training kit",description:"Source product facts.",currency:null,supplier_price_cents:null,stock_signal:"in_stock",images:["https://cdn.shopify.com/kit.jpg"]});
    expect(c.variants).toEqual([
      {source_variant_id:"101",size:"M",color:"Green",sku:"M-G-L",price_cents:null,stock:null,gtin:"1234567890123",mpn:null,image_url:"https://cdn.shopify.com/kit.jpg",raw_options:{sleeve:"Long"}},
      {source_variant_id:"102",size:"L",color:"Black",sku:"L-B-S",price_cents:null,stock:null,gtin:null,mpn:null,image_url:null,raw_options:{sleeve:"Short"}},
    ]);
    expect(c.warnings.join(" ")).toMatch(/presentment currency/);
  });
  it.each([null,{title:"Fake"}, {...fixture,handle:"different-product"}, {...fixture,id:9007199254740992}])("refuses unattributable product responses", raw => {
    expect(()=>canonicalFromShopifyAjax(raw,source)).toThrow(/requested product/);
  });
  it("makes the 60 variant limit and duplicate ids explicit", () => {
    const c=canonicalFromShopifyAjax({...fixture,variants:Array.from({length:65},(_,i)=>({id:i===1?1:i+1,option1:"M"}))},source);
    expect(c.variants).toHaveLength(59);
    expect(c.warnings.join(" ")).toMatch(/first 60/);
    expect(c.warnings.join(" ")).toMatch(/repeated identifiers/);
  });
  it("runs the adapter through the supplied guarded fetch", async () => {
    const adapter=adaptersForUrl(source)[0];
    expect(adapter.extractor).toBe("shopify_ajax");
    const fetchSafe=vi.fn((url:string,init?:RequestInit,ms=1000,policy?:{sameOriginRedirects?:boolean})=>fetchBoundedImport(url,init,ms,async()=>{},async()=>new Response(JSON.stringify(fixture),{headers:{"content-type":"application/json"}}),policy));
    const c=await adapter.extract(source,{fetchSafe});
    expect(fetchSafe).toHaveBeenCalledWith("https://fixture.myshopify.com/en-my/products/training-kit.js",{headers:{Accept:"application/json"}},undefined,{sameOriginRedirects:true});
    expect(adaptersForUrl(source).map(a=>a.extractor)).toEqual(["shopify_ajax","direct_html","public_reader"]);
    expect(c.source_product_id).toBe("100");
    expect(adaptersForUrl("https://brand.example/products/boot")[0].extractor).toBe("direct_html");
  });
});
