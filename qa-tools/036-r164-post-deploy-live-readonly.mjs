// Spec036 R164 live public article + recap visual QA: read-only, real scroll.
import {chromium} from "playwright";
const base="https://ilwirsports.app";
const urls={
 recap:base+"/sessions/sunday-fun-in-the-sun-15th-nov-11vs11-social-football-sabr-lions-shukr-warriors/recap",
 article:base+"/blog/sunday-fun-in-the-sun-15th-nov-11vs11-social-football-sabr-lions-shukr-warriors-football-11v11-at-the-campus-ampang",
 legacy:base+"/blog/sunday-fun-in-the-sun-15th-nov-11vs11-social-foo"
};
const browser=await chromium.launch({channel:"chrome",headless:true});let fail=0;
for(const actor of ["guest","admin"])for(const width of [375,536]) {
 const opt={viewport:{width,height:850},isMobile:width===375,hasTouch:width===375};
 if(actor!=="guest")opt.storageState="D:/qa-auth/admin.json";
 const ctx=await browser.newContext(opt);const page=await ctx.newPage();
 let js=0,signed=[],err5xx=0;
 page.on("pageerror",()=>js++);
 page.on("response",res=>{if(res.url().includes("/storage/v1/object/sign/gallery-media/"))signed.push(res.status());if(res.url().startsWith(base)&&res.status()>=500)err5xx++});
 for(const type of ["recap","article","legacy"]){
  try {
   const response=await page.goto(urls[type],{waitUntil:"domcontentloaded",timeout:30000});
   const gallery=page.getByTestId("recap-public-gallery");
   if(type!=="legacy") await gallery.waitFor({state:"visible",timeout:20000});
   const imgs=gallery.locator("img");
   if(type!=="legacy" && await imgs.count()){
     await imgs.first().scrollIntoViewIfNeeded();
     await page.waitForFunction(()=>{
       return Array.from(document.querySelectorAll('[data-testid="recap-public-gallery"] img')).some(x=>x.complete&&x.naturalWidth>0);
     },undefined,{timeout:14000}).catch(()=>{});
   }
   const images=await imgs.evaluateAll(nodes=>nodes.map(i=>({complete:i.complete,width:i.naturalWidth,lazy:i.loading})));
   const overflow=await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+4);
   const finalUrl=page.url();
   const title=await page.title();
   const emptyText=(await page.locator("body").innerText()).includes("No reviews yet");
   const ok=response?.status()===200 && !overflow && !js && !err5xx && (type==="legacy"?finalUrl===urls.article:images.some(i=>i.width>0));
   console.log("R164_POST_DEPLOY "+JSON.stringify({actor,width,type,status:response?.status(),finalUrl:finalUrl.replace(base,""),images,signed:signed.slice(-3),overflow,js,err5xx,emptyText,title:title.slice(0,75),ok}));
   if(!ok)fail++;
  } catch(e){fail++; console.log("R164_POST_ERROR "+JSON.stringify({actor,width,type,error:String(e).slice(0,280)}));}
 }
 await ctx.close();
}
await browser.close();console.log("R164_POST_SUMMARY "+JSON.stringify({fail,readOnly:true,writes:0}));process.exitCode=fail?1:0;
