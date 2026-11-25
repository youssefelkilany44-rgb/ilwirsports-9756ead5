import {chromium} from "playwright";
import {readFileSync,writeFileSync} from "node:fs";
const dir=".qa/omnicommerce-03/catalog-round4",file=dir+"/inventory.json",report=JSON.parse(readFileSync(file,"utf8"));
if(!report.completed)throw Error("Complete the catalogue audit first.");
const browser=await chromium.launch({channel:"chrome",headless:true});
try{
 const context=await browser.newContext({serviceWorkers:"block",reducedMotion:"reduce",viewport:{width:375,height:812}});
 const page=await context.newPage();
 await page.route("https://fixture.invalid/",route=>route.fulfill({contentType:"text/html",body:"<!doctype html><html><body></body></html>"}));
 await page.goto("https://fixture.invalid/");
 const all=Object.keys(report.assets);
 const decode=await page.evaluate(async urls=>{
  const results={};
  for(const url of urls){
   const isVideo=/\.mp4(?:\?|$)/i.test(url);
   const media=isVideo?document.createElement("video"):new Image();
   if(isVideo){media.muted=true;media.preload="metadata";}
   const done=new Promise(resolve=>{
    const timer=setTimeout(()=>finish("timeout"),12000);
    function finish(error){clearTimeout(timer);resolve({ok:!error,error:error||null,width:isVideo?media.videoWidth:media.naturalWidth,height:isVideo?media.videoHeight:media.naturalHeight,duration:isVideo&&Number.isFinite(media.duration)?media.duration:null});}
    media.addEventListener(isVideo?"loadedmetadata":"load",()=>finish(null),{once:true});
    media.addEventListener("error",()=>finish("decode error"),{once:true});
    media.src=url;
   });
   results[url]=await done;media.removeAttribute("src");if(isVideo)media.load();
  }
  return results;
 },all);
 for(const [url,details] of Object.entries(decode)){report.assets[url].decode=details;report.assets[url].aspect=details.height?details.width/details.height:null;}
 const flagship=report.products.find(p=>p.slug==="ilwir-obsidian-energy");
 report.flagshipInteractions=[];
 for(const width of [320,375,768,1280]){
  await page.setViewportSize({width,height:900});
  await page.goto(flagship.publicUrl,{waitUntil:"domcontentloaded",timeout:35000});
  await page.getByTestId("pdp-success").waitFor({timeout:15000});
  const videoButton=page.getByRole("button",{name:/play (product )?video/i}).first();
  const result={width};
  const thumbs=page.locator('button:has(img[src*="system-accessories"])');
  if(await thumbs.count()){
   const thumb=thumbs.last();await thumb.scrollIntoViewIfNeeded();await thumb.click();
   const img=page.locator('[data-testid="pdp-gallery-hero-stills"] img[src*="system-accessories"]').first();
   result.accessories=await img.evaluate(async i=>{try{await i.decode();return {loaded:true,width:i.naturalWidth,height:i.naturalHeight,src:i.currentSrc}}catch{return {loaded:false,src:i.currentSrc}}});
  }
  if(await videoButton.count()){
   await videoButton.scrollIntoViewIfNeeded();await videoButton.click();
   const video=page.locator('[data-testid="pdp-gallery-hero-video"] video').first();
   await video.waitFor({timeout:10000});
   result.video=await video.evaluate(async v=>{v.muted=true;try{await Promise.race([v.play(),new Promise((_,reject)=>setTimeout(()=>reject(Error("timeout")),8000))]);return {playing:!v.paused,width:v.videoWidth,height:v.videoHeight,poster:v.poster,ready:v.readyState};}catch{return {playing:false,error:v.error?.code??"play rejected",poster:v.poster}}});
  }
  report.flagshipInteractions.push(result);await page.screenshot({path:dir+"/flagship-interaction-"+width+".png",fullPage:true});
  writeFileSync(file,JSON.stringify(report,null,2));
 }
 console.log(JSON.stringify({assets:Object.entries(report.assets).map(([url,x])=>({url,status:x.status,decode:x.decode})),interactions:report.flagshipInteractions}));
}finally{await browser.close();}
