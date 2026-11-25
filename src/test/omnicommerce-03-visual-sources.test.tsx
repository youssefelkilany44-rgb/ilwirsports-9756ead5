import {describe,it,expect} from "vitest";
import React from "react";
import {renderToStaticMarkup} from "react-dom/server";
import {visualDocumentSchema,defaultDocument,newNode} from "@/lib/store/visual-page";
import {publicVisualDocument,visualSourceRequest,pickVisualItems,visualArticleSummary} from "@/lib/store/visual-sources";
import {VisualPageRenderer} from "@/components/store/VisualPageRenderer";
const id=(n:number)=>"03000000-0000-4000-8000-"+String(n).padStart(12,"0");
const make=(kind:Parameters<typeof newNode>[0],n:number,parent:number|null=null)=>newNode(kind,parent===null?null:id(parent),id(n));
const hidden={...make("product_grid",1),visible:"hidden",settings:{...make("product_grid",1).settings,productSlugs:["private-draft"],heading:"PRIVATE_DRAFT_MARKER"}};
const nested={...make("text",2,1),settings:{...make("text",2,1).settings,text:"PRIVATE_CHILD_MARKER"}};
const mobile={...make("articles",3),visible:"mobile"};
const incompatible={...make("text",4,3),visible:"desktop",settings:{...make("text",4,3).settings,text:"UNREACHABLE_MARKER"}};
const product=make("product_grid",5);
const doc=visualDocumentSchema.parse({...defaultDocument("Published page"),nodes:[hidden,nested,mobile,incompatible,product]});
describe("visual public projection and dynamic sources",()=>{
 it("omits hidden subtree and contradictory viewport content before serialization",()=>{
 const result=publicVisualDocument(doc);expect(result.nodes.map(n=>n.id)).toEqual([id(3),id(5)]);
 expect(JSON.stringify(result)).not.toContain("PRIVATE");expect(JSON.stringify(result)).not.toContain("UNREACHABLE");
 expect(doc.nodes).toHaveLength(5);
 expect(visualSourceRequest(doc,"product")).toEqual({enabled:true,slugs:[],latest:true});
 });
 it("does not leak explicit product selection into an independent latest grid",()=>{
 const rows=[{slug:"recent",latest:true},{slug:"explicit",latest:false}];
 expect(pickVisualItems(rows,[],12).map(r=>r.slug)).toEqual(["recent"]);
 expect(pickVisualItems(rows,["explicit"],12).map(r=>r.slug)).toEqual(["explicit"]);
 });
 it("permits only published due articles and safe public artwork",()=>{
 const r={slug:"real-guide",title:"Real guide",hero_url:"/store/cover.jpg",excerpt:"Useful summary",status:"published",published_at:"2026-11-01T00:00:00Z",metadata:{}};
 const now=Date.parse("2026-11-25T00:00:00Z");
 expect(visualArticleSummary(r,true,now)).toMatchObject({slug:"real-guide",image:"/store/cover.jpg"});
 for(const p of [{status:"draft"},{published_at:"2027-01-01"},{metadata:{qa:true}},{metadata:{session_article:true,indexable:false}},{slug:"qa-sample"}])expect(visualArticleSummary({...r,...p},true,now)).toBeNull();
 expect(visualArticleSummary({...r,hero_url:"/downloads/private.jpg"},true,now)?.image).toBeNull();
 });
 it("renders actual article link only on public page and omits hidden content",()=>{
 const articles=[{slug:"real-guide",title:"Real guide",image:"/store/cover.jpg",excerpt:"Useful summary",latest:true}];
 const html=renderToStaticMarkup(<VisualPageRenderer document={doc} articles={articles}/>);
 expect(html).toContain('href="/blog/real-guide"');expect(html).not.toContain("PRIVATE_DRAFT_MARKER");expect(html).not.toContain("UNREACHABLE");
 const preview=renderToStaticMarkup(<VisualPageRenderer document={doc} articles={articles} preview viewport="mobile"/>);
 expect(preview).not.toContain('href="/blog/real-guide"');expect(preview).toContain("Real guide");
 });
});
