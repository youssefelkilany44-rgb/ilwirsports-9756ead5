import {describe,it,expect} from "vitest";
import {resolveProductMedia,orderedProductImages} from "@/lib/store/product-media-resolver";
import {normalizeProduct} from "@/components/store/useStorefrontData";
const gallery=[{id:"b",url:"/store/b.png",position:1,alt:"B"},{id:"a",url:"/store/a.png",position:0,alt:"A"}];
describe("one product media resolver",()=>{
 it("preserves independently authored grid artwork, still gallery and video poster",()=>{
 const p={product_images:gallery,thumb_url:"/store/grid.webp",video_url:"/store/movie.mp4",video_poster_url:"/store/poster.webp",primary_media:"video"};
 const media=resolveProductMedia(p);
 expect(media.grid).toBe("/store/grid.webp");expect(media.search).toBe(media.grid);expect(media.related).toBe(media.grid);
 expect(media.primary).toBe("/store/a.png");expect(media.cart).toBe(media.primary);expect(media.poster).toBe("/store/poster.webp");expect(media.social).toBe(media.poster);
 const changed=resolveProductMedia({...p,thumb_url:"/store/new-grid.webp"});
 expect(changed.gallery).toEqual(media.gallery);expect(changed.poster).toBe(media.poster);expect(changed.social).toBe(media.social);
 });
 it("does not borrow the card artwork as the gallery or poster when stills are missing",()=>{
 const m=resolveProductMedia({thumb_url:"/store/grid.webp",video_url:"/store/video.mp4"});
 expect(m.grid).toBe("/store/grid.webp");expect(m.primary).toBeNull();expect(m.gallery).toEqual([]);expect(m.poster).toBeNull();expect(m.cart).toBeNull();
 });
 it("falls back only to media on the same product",()=>{
 const m=resolveProductMedia({product_images:gallery,video_url:"/store/movie.mp4",thumb_url:null});
 expect(m.grid).toBe("/store/a.png");expect(m.poster).toBe("/store/a.png");
 expect(resolveProductMedia({product_images:gallery,video_poster_url:"/store/old.webp"}).poster).toBeNull();
 });
 it("orders ties deterministically, preserves alt and rejects private, signed or executable URLs",()=>{
 const images=orderedProductImages([{id:"b",position:0,url:"/store/b.png"},{id:"a",position:0,url:"/store/a.png",alt:"Real alt"},{id:"c",position:1,url:"/store/a.png"},{url:"javascript:alert(1)"},{url:"https://x.example/storage/v1/object/sign/paid/secret.pdf?token=x"}]);
 expect(images.map(i=>i.url)).toEqual(["/store/a.png","/store/b.png"]);expect(images[0].alt).toBe("Real alt");
 expect(resolveProductMedia({thumb_url:"/downloads/private.pdf"}).grid).toBeNull();
 });
 it("normalization retains the media revision and exact image metadata",()=>{
 const p=normalizeProduct({id:"p",title:"Product",slug:"product",updated_at:"2026-11-24T00:00:00Z",product_images:gallery});
 expect(p.updated_at).toBe("2026-11-24T00:00:00Z");expect(resolveProductMedia(p).gallery[0]).toMatchObject({id:"a",alt:"A"});
 });
});
