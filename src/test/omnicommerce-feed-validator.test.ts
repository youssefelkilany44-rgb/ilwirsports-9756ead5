import {describe,it,expect} from "vitest";
import {verifiedPreorderDate,preorderShippingDateLabel} from "@/lib/store-preorder-date";
import {feedMeta,notModifiedResponse,type FeedItem} from "@/lib/store-feed.server";
const now=Date.parse("2026-11-25T04:00:00Z");
describe("explicit merchant shipping date",()=>{
 it.each([undefined,null,"","tomorrow","2026-02-30","2026-11-24","2028-01-01","2026-12-01T12:00","2026-12-01T25:00:00Z"])("rejects %s",v=>expect(verifiedPreorderDate(v,now)).toBeNull());
 it.each(["2026-11-25","2026-12-01","2026-12-01T12:00:00+08:00","2026-12-01T04:00:00.123Z"])("preserves explicit %s",v=>expect(verifiedPreorderDate(v,now)).toBe(v));
});
describe("preorder day boundaries",()=>{
 it("accepts entire Malaysia date-only day and displays offset timestamps in Malaysia time",()=>{
  expect(verifiedPreorderDate("2026-11-25",Date.parse("2026-11-25T15:59:59.999Z"))).toBe("2026-11-25");
  expect(verifiedPreorderDate("2026-11-25",Date.parse("2026-11-25T16:00:00Z"))).toBeNull();
  expect(preorderShippingDateLabel("2026-11-25T23:00:00-08:00",now)).toMatch(/26 November 2026/);
  expect(verifiedPreorderDate("2026-12-01T00:00:00+14:59",now)).toBeNull();
 });
});
describe("representation-safe feed caching",()=>{
 const item:FeedItem={id:"p:v",itemGroupId:"p",title:"Kit",description:"Kit",link:"https://ilwirsports.app/product/kit",imageLink:"https://example.invalid/kit.jpg",additionalImages:[],availability:"in_stock",price:"79.00 MYR",condition:"new",brand:"ILWIR Sports",updatedAt:"2026-11-20T00:00:00Z"};
 const url="https://ilwirsports.app/api/public/store-feed/google.xml";
 it("stock/price/deletion with unchanged parent update cannot produce false 304",()=>{
  const old=feedMeta([item],"google-xml");
  for(const items of [[{...item,availability:"out_of_stock" as const}],[{...item,price:"99.00 MYR"}],[]]){
   const current=feedMeta(items,"google-xml");
   expect(current.etag).not.toBe(old.etag);
   expect(notModifiedResponse(new Request(url,{headers:{"If-None-Match":old.etag,"If-Modified-Since":old.lastModified}}),current.etag,current.lastModified)).toBeNull();
   expect(notModifiedResponse(new Request(url,{headers:{"If-Modified-Since":old.lastModified}}),current.etag,current.lastModified)).toBeNull();
  }
 });
 it("GET/HEAD weak matches and wildcard work; never emits unsafe date validator",()=>{
  const m=feedMeta([item],"google-xml");
  for(const method of ["GET","HEAD"]){
   for(const header of [m.etag,m.etag.replace(/^W\//,""),'"old,other", '+m.etag,"*"]){
    const r=notModifiedResponse(new Request(url,{method,headers:{"If-None-Match":header}}),m.etag,m.lastModified);
    expect(r?.status).toBe(304);expect(r?.headers.get("Last-Modified")).toBeNull();
   }
  }
  expect(notModifiedResponse(new Request(url,{method:"POST",headers:{"If-None-Match":"*"}}),m.etag,m.lastModified)).toBeNull();
  for(const bad of [m.etag+" invalid",m.etag+', malformed','"unterminated, '+m.etag,m.etag+"*"]){
   expect(notModifiedResponse(new Request(url,{headers:{"If-None-Match":bad}}),m.etag,m.lastModified)).toBeNull();
  }
 });
});
