import {describe,it,expect} from "vitest";
import {defaultDocument,newNode,visualDocumentSchema,reorderNodes,duplicateNode,removeNode,moveNode,validatePublishablePage} from "@/lib/store/visual-page";
const a="03000000-0000-4000-8000-000000000001",b="03000000-0000-4000-8000-000000000002",c="03000000-0000-4000-8000-000000000003",d="03000000-0000-4000-8000-000000000004";
const fixture=()=>visualDocumentSchema.parse({...defaultDocument("Landing"),nodes:[newNode("hero_image",null,a),newNode("group",a,b),newNode("text",b,c),newNode("rich_text",null,d)]});
describe("visual page typed tree",()=>{
 it("creates bounded, stable nested nodes and atomically reorders siblings",()=>{
  const doc=fixture();
  const reordered=reorderNodes(doc,null,[d,a]);
  expect(reordered.nodes.filter(n=>!n.parentId).map(n=>n.id)).toEqual([d,a]);
  expect(reordered.nodes.find(n=>n.id===c)?.parentId).toBe(b);
  expect(()=>reorderNodes(doc,null,[a,a])).toThrow();
 });
 it("moves a block, duplicates a complete subtree and removes only its descendants",()=>{
  const doc=fixture();
  expect(moveNode(doc,c,d).nodes.find(n=>n.id===c)?.parentId).toBe(d);
  let i=10;const copy=duplicateNode(doc,a,()=>`03000000-0000-4000-8000-${String(i++).padStart(12,"0")}`);
  expect(copy.nodes).toHaveLength(7);
  expect(copy.nodes[6].parentId).toBe(copy.nodes[5].id);
  expect(removeNode(doc,a).nodes.map(n=>n.id)).toEqual([d]);
 });
 it("rejects cycles, missing parents, arbitrary settings, private media and invalid links",()=>{
  const doc=fixture();
  expect(()=>moveNode(doc,b,c)).toThrow();
  expect(()=>moveNode(doc,c,"03000000-0000-4000-8000-000000000099")).toThrow();
  expect(visualDocumentSchema.safeParse({...doc,nodes:[{...doc.nodes[0],settings:{...doc.nodes[0].settings,script:"alert(1)"}}]}).success).toBe(false);
  for(const value of ["javascript:alert(1)","https://x.example/storage/v1/object/sign/paid/a.pdf?token=x"])
   expect(visualDocumentSchema.safeParse({...doc,ogImage:value}).success).toBe(false);
  expect(visualDocumentSchema.safeParse({...doc,nodes:[{...doc.nodes[0],settings:{...doc.nodes[0].settings,href:"/checkout?token=secret",label:"Go"}}]}).success).toBe(false);
 });
 it("refuses empty or QA publication",()=>{
  expect(()=>validatePublishablePage(defaultDocument("Empty"))).toThrow();
  expect(()=>validatePublishablePage({...fixture(),title:"[QA] Hidden"})).toThrow();
  expect(validatePublishablePage(fixture()).title).toBe("Landing");
 });
});
