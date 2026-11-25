import {execFileSync} from "node:child_process";
import {mkdir,writeFile,readFile} from "node:fs/promises";
import {createRequire} from "node:module";
import path from "node:path";
import assert from "node:assert/strict";
import {chromium} from "playwright";
import {compile} from "tailwindcss";
const require=createRequire(import.meta.url);
const qa=".qa/omnicommerce-03";
await mkdir(qa,{recursive:true});
const entry=qa+"/visual-page-entry.tsx",output=qa+"/visual-page-bundle.js";
await writeFile(entry,`
import React from "react";import {createRoot} from "react-dom/client";
import {defaultDocument,newNode,visualDocumentSchema} from "../../src/lib/store/visual-page";
import {VisualPageRenderer} from "../../src/components/store/VisualPageRenderer";
const ids=Array.from({length:8},(_,i)=>"03000000-0000-4000-8000-"+String(i+1).padStart(12,"0"));
function node(kind,parent,id,settings,visible="all"){return {...newNode(kind,parent,id),visible,settings:{...newNode(kind,parent,id).settings,...settings}}}
const doc=visualDocumentSchema.parse({...defaultDocument("Winter training"),description:"Isolated visual page fixture",nodes:[
 node("hero_image",null,ids[0],{heading:"Train with purpose",text:"Preview of an approved design",label:"See the store",href:"/store",image:"/desktop.svg",mobileImage:"/mobile.svg",alt:"Fixture artwork"}),
 node("group",ids[0],ids[1],{heading:"Nested group"}),
 node("text",ids[1],ids[2],{text:"Nested block retained"}),
 node("rich_text",null,ids[3],{heading:"Mobile message"},"mobile"),
 node("rich_text",null,ids[4],{heading:"Desktop message"},"desktop"),
 node("product_grid",null,ids[5],{heading:"Public product tiles",productSlugs:["fixture-product"]}),
 node("countdown",null,ids[6],{heading:"Scheduled countdown",endsAt:"2099-12-01T00:00:00Z"}),
 node("rich_text",null,ids[7],{heading:"Hidden item"},"hidden")
]});
createRoot(document.getElementById("root")).render(<VisualPageRenderer document={doc} products={[{slug:"fixture-product",title:"Fixture public product",image:null}]}/>);
`);
execFileSync(process.platform==="win32"?"bun.exe":"bun",["build",entry,"--target","browser","--format","iife","--outfile",output],{stdio:"inherit"});
const js=await readFile(output,"utf8");
const source=await readFile("src/components/store/VisualPageRenderer.tsx","utf8");
const cssInput=await readFile("src/styles.css","utf8");
const styles=await compile(cssInput,{base:path.resolve("src"),loadStylesheet:async(id,base)=>{
 const file=id==="tailwindcss"?require.resolve("tailwindcss/index.css"):id==="tw-animate-css"?path.resolve("node_modules/tw-animate-css/dist/tw-animate.css"):id.startsWith(".")?path.resolve(base,id):require.resolve(id);
 return {path:file,base:path.dirname(file),content:await readFile(file,"utf8")};
}});
const candidates=source.split(/[\s"'<>]+/).filter(x=>x.length>1&&x.length<150);
const css=styles.build(candidates);
const browser=await chromium.launch({channel:"chrome",headless:true});
try{
 const page=await browser.newPage();
 const errors=[];page.on("pageerror",err=>errors.push(err.message));
 await page.route("https://fixture.invalid/**",async route=>{
 const url=new URL(route.request().url());
 if(url.pathname.endsWith(".svg"))return route.fulfill({contentType:"image/svg+xml",body:'<svg xmlns="http://www.w3.org/2000/svg" width="800" height="400"><rect width="800" height="400" fill="'+(url.pathname==="/mobile.svg"?"#17684c":"#233c65")+'"/></svg>'});
 return route.fulfill({contentType:"text/html",body:'<!doctype html><html><head><meta name="viewport" content="width=device-width, initial-scale=1"></head><body><div id="root"></div></body></html>'});
 });
 for(const width of [320,375,768,1280]){
  await page.setViewportSize({width,height:900});
  await page.goto("https://fixture.invalid/");
  await page.addStyleTag({content:css});
  await page.addScriptTag({content:js});
  await page.getByRole("heading",{name:"Winter training"}).waitFor();
  await page.getByRole("img",{name:"Fixture artwork"}).evaluate(img=>img.decode());
  assert.equal(await page.getByText("Nested block retained").count(),1);
  assert.equal(await page.getByText("Mobile message").isVisible(),width<768);
  assert.equal(await page.getByText("Desktop message").isVisible(),width>=768);
  assert.equal(await page.getByText("Hidden item").isVisible(),false);
  assert.equal(await page.getByRole("link",{name:"See the store"}).getAttribute("href"),"/store");
  assert.equal(await page.getByRole("link",{name:"Fixture public product"}).getAttribute("href"),"/product/fixture-product");
  const currentSrc=await page.getByRole("img",{name:"Fixture artwork"}).evaluate(img=>img.currentSrc);
  assert.ok(currentSrc.endsWith(width<768?"/mobile.svg":"/desktop.svg"),currentSrc);
  const layout=await page.evaluate(()=>({client:document.documentElement.clientWidth,scroll:document.documentElement.scrollWidth}));
  assert.ok(layout.scroll<=layout.client+1,JSON.stringify(layout));
  await page.screenshot({path:qa+"/visual-page-"+width+".png",fullPage:true});
  console.log(JSON.stringify({width,...layout,currentSrc,visibleMobile:width<768}));
 }
 assert.deepEqual(errors,[]);
} finally{await browser.close();}
