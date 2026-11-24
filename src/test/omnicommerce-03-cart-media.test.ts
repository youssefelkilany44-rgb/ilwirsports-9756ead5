import {describe,it,expect} from "vitest";
import {attachCartMedia,cartArtwork,cartMediaProductIds} from "@/lib/store/cart-media-projection";
const uuid=(n:number)=>"03000000-0000-4000-8000-"+String(n).padStart(12,"0");
const product=uuid(1),variant=uuid(2),other=uuid(3),asset=uuid(4);
const slot=(slot:string,url:string)=>({slot,url,alt:null,version:1,assetId:asset,galleryImageId:null});
const row={id:"cart-line",variant_id:variant,quantity:3,product_variants:{id:variant,price_cents:1800,products:{id:product,title:"Real product",product_images:[{url:"/store/legacy.jpg",position:0}],price_cents:1900}}};
describe("owned cart media projection",()=>{
 it("reads only owned valid product IDs and decorates without changing quote inputs",()=>{
  expect(cartMediaProductIds([row,row,{product_variants:{products:{id:"bad"}}}])).toEqual([product]);
  const slots=new Map([[product,[slot("cart","/store/cart.jpg"),slot("variant:"+other,"/store/other.jpg"),slot("variant:"+variant,"/store/variant.jpg"),slot("social","/store/og.jpg")]]]);
  const [next]=attachCartMedia([row],slots);
  expect(next).toMatchObject(row);expect(row.product_variants.products).not.toHaveProperty("media_slots");
  expect((next.product_variants.products as any).media_slots).toHaveLength(2);
  expect(cartArtwork(next.product_variants.products,variant)).toBe("/store/cart.jpg");
 });
 it("uses selected variant then legacy fallback and ignores other product slots",()=>{
  const [next]=attachCartMedia([row],new Map([[product,[slot("variant:"+variant,"/store/variant.jpg")]]]));
  expect(cartArtwork(next.product_variants.products,variant)).toBe("/store/variant.jpg");
  expect(cartArtwork(next.product_variants.products,other)).toBe("/store/legacy.jpg");
  expect(cartArtwork(attachCartMedia([row],new Map([[other,[slot("cart","/store/other.jpg")]]]))[0].product_variants.products,variant)).toBe("/store/legacy.jpg");
  expect(cartArtwork({},variant,"/downloads/paid.pdf")).toBeNull();
 });
});
