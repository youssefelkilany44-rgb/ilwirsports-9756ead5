import {describe,it,expect} from "vitest";
import {entitySocialMeta,entitySocialImage,entityOwnsSocialImage} from "@/lib/store/entity-social-meta";
import {articleArtwork} from "@/lib/store/article-artwork";
import {getPublicArticleProductLink} from "@/lib/article-product-cta";
import {buildArticleGraph} from "@/lib/seo-jsonld";
describe("Round5 entity social head and source artwork",()=>{
 it("uses the same absolute image for OG and X, with no invented dimensions",()=>{
 const m=entitySocialMeta({title:"Product guide",description:"Actual guide",image:"/store/cover.jpg"});
 const fields=Object.fromEntries(m.map(x=>[x.property??x.name,x.content]));
 expect(fields).toMatchObject({"og:image":"https://ilwirsports.app/store/cover.jpg","og:image:secure_url":"https://ilwirsports.app/store/cover.jpg","og:image:type":"image/jpeg","twitter:title":"Product guide","twitter:description":"Actual guide","twitter:image":"https://ilwirsports.app/store/cover.jpg","twitter:card":"summary_large_image"});
 expect(fields).not.toHaveProperty("og:image:width");expect(fields).not.toHaveProperty("og:image:height");
 });
 it("scopes root suppression to entity routes",()=>{
 for(const p of ["/blog/a","/product/a","/pages/a"])expect(entityOwnsSocialImage(p)).toBe(true);
 for(const p of ["/","/play","/store","/blog","/session/a","/product/a/reviews"])expect(entityOwnsSocialImage(p)).toBe(false);
 });
 it("refuses private, executable, non-raster or signed artwork",()=>{
 for(const p of ["https://host/storage/v1/object/sign/digital-files/a.jpg?token=secret","/downloads/book.jpg","/store/a.pdf","/store/a.svg","javascript:alert(1)","//host/a.jpg"])expect(entitySocialImage(p)).toBe("https://ilwirsports.app/og-default.jpg");
 });
 it("inherits only explicit or missing artwork, never manual or unknown stored artwork",()=>{
 const p={hero:"/store/old.jpg",productImage:"/store/new.jpg",productRevision:"r5"};
 expect(articleArtwork({...p,metadata:{}})).toMatchObject({url:"https://ilwirsports.app/store/old.jpg",mode:"stored"});
 expect(articleArtwork({...p,metadata:{hero_mode:"inherit_product_thumbnail"}})).toMatchObject({url:"https://ilwirsports.app/store/new.jpg",mode:"inherited",sourceRevision:"r5"});
 expect(articleArtwork({...p,metadata:{hero_mode:"inherit_product_thumbnail",manual_hero_lock:true}})).toMatchObject({url:"https://ilwirsports.app/store/old.jpg",mode:"override"});
 expect(articleArtwork({...p,hero:null,metadata:{}}).mode).toBe("inherited");
 expect(articleArtwork({...p,hero:null,metadata:{manual_lock:true}}).url).toBeNull();
 });
 it("only resolves public eligible linked product and does not leak signed images",()=>{
 const p={slug:"real",title:"Real",status:"published",is_active:true,catalog_visible:true,thumb_url:"https://host/storage/v1/object/sign/digital-files/a.jpg?token=secret",product_images:[{url:"/store/real.jpg",position:0}]};
 expect(getPublicArticleProductLink(p)?.image_url).toBe("https://ilwirsports.app/store/real.jpg");
 expect(getPublicArticleProductLink({...p,slug:"qa-free-dua-card"})).toBeNull();
 expect(getPublicArticleProductLink({...p,status:"draft"})).toBeNull();
 });
});
