import {describe,it,expect} from "vitest";
import React from "react";
import {renderToStaticMarkup} from "react-dom/server";
import {projectReleasedCollections,selectReleasedCollections} from "@/lib/store/collection-release";
import {visualDocumentSchema,defaultDocument,newNode} from "@/lib/store/visual-page";
import {visualSourceRequest} from "@/lib/store/visual-sources";
import {VisualPageRenderer} from "@/components/store/VisualPageRenderer";
import {entityOwnsSocialImage} from "@/lib/store/entity-social-meta";
import {shareCanonical} from "@/lib/store/share-contract";
const id=(n:number)=>"03000000-0000-4000-8000-"+String(n).padStart(12,"0");
const row=(n:number,slug:string)=>({id:id(n),slug,title:"Approved "+slug,subtitle:"Public collection",hero_url:"/store/collection.png",sort:n,status:"published",draft_of:null,publish_at:null});
describe("released collection authority",()=>{
 it("intersects exact published live identity with approved snapshot and never revives current draft edits or old products",()=>{
  const a=row(1,"training"),b=row(2,"old"),c=row(3,"private"),d=row(4,"qa-fixture");
  const current=[{...a,title:"Unsaved new title"},{...b,status:"archived"},c,d];
  const result=projectReleasedCollections({collections:[a,b,d],products:[{private:"never expose"}]},current);
  expect(result).toEqual([{id:a.id,slug:a.slug,title:a.title,subtitle:a.subtitle,image:a.hero_url,sort:a.sort}]);
  expect(JSON.stringify(result)).not.toContain("private");
 });
 it("fails closed on missing, future, renamed, draft, QA or unsafe collection content",()=>{
  const a=row(1,"training"),b={...row(2,"future"),publish_at:"2099-01-01T00:00:00Z"},c={...row(3,"bad"),hero_url:"https://ilwirsports.app/downloads/paid.png"};
  expect(projectReleasedCollections(null,[a])).toEqual([]);
  const got=projectReleasedCollections({collections:[a,b,c]},[{...a,slug:"changed"},b,c]);
  expect(got.map(x=>[x.slug,x.image])).toEqual([["bad",null]]);
 });
 it("renders real canonical collection links only for released source tiles, disables preview links",()=>{
  const a=row(1,"training"),collections=projectReleasedCollections({collections:[a]},[a]);
  const node=newNode("collection_grid",null,id(8));
  const doc=visualDocumentSchema.parse({...defaultDocument("Shop by collection"),nodes:[{...node,settings:{...node.settings,collectionSlugs:["training"]}}]});
  expect(visualSourceRequest(doc,"collection")).toEqual({enabled:true,slugs:["training"],latest:false});
  expect(renderToStaticMarkup(<VisualPageRenderer document={doc} collections={collections}/>)).toContain('href="/collections/training"');
  expect(renderToStaticMarkup(<VisualPageRenderer document={doc} collections={collections} preview/>)).not.toContain('href="/collections/training"');
  expect(entityOwnsSocialImage("/collections/training")).toBe(true);
  expect(shareCanonical({kind:"collection",slug:"training"})).toBe("https://ilwirsports.app/collections/training");
  expect(selectReleasedCollections(collections,["training"],false)[0].latest).toBe(false);
 });
});
