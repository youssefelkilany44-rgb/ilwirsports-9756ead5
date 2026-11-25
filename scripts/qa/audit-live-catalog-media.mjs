// Read-only, public Supabase view + unauthenticated Chrome. No private buckets or writes.
import {readFileSync,mkdirSync,writeFileSync} from "node:fs";
import {createClient} from "@supabase/supabase-js";
import {chromium} from "playwright";
const base="https://ilwirsports.app", out=".qa/omnicommerce-03/catalog-round4";
mkdirSync(out,{recursive:true});
const env=Object.fromEntries(readFileSync(".env","utf8").split(/\r?\n/).flatMap(line=>{const m=line.match(/^([A-Z_0-9]+)\s*=\s*(.*)$/);return m?[[m[1],m[2].replace(/^["']|["']$/g,"")]]:[]}));
const url=process.env.SUPABASE_URL||env.VITE_SUPABASE_URL||env.SUPABASE_URL;
const key=process.env.SUPABASE_PUBLISHABLE_KEY||env.VITE_SUPABASE_PUBLISHABLE_KEY||env.SUPABASE_PUBLISHABLE_KEY;
if(!url||!key)throw Error("Public client configuration unavailable");
const db=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}});
const blocked=new Set(["qa-free-dua-card","qa-ramadan-training-plan"]);
const report={at:new Date().toISOString(),origin:base,source:"public catalogue views (anonymous)",pages:[],products:[],store:[],assets:{},errors:[]};
async function paged(table,columns,filter=x=>x){
 const all=[];const size=25;
 for(let offset=0;;offset+=size){
  const {data,error}=await filter(db.from(table).select(columns).order("id").range(offset,offset+size-1));
  if(error)throw Error(table+": "+error.code+" "+error.message);
  report.pages.push({table,offset,count:data.length});
  all.push(...data);if(data.length<size)break;
  if(offset>100000)throw Error("Pagination limit exceeded");
 }
 if(new Set(all.map(x=>x.id)).size!==all.length)throw Error("Duplicate ID during pagination");
 return all;
}
function publicAsset(v){
 if(typeof v!=="string"||!v.trim())return null;
 try{const u=new URL(v,base);if(u.protocol!=="https:"||u.username||u.password||u.hash||[...u.searchParams.keys()].some(k=>/token|signature|credential|authorization|key|x-amz|x-goog/i.test(k)))return null;
 const p=decodeURIComponent(u.pathname);
 if(/\/(?:admin|account|checkout|api|gallery|downloads?|digital-downloads?)(?:\/|$)/i.test(p))return null;
 if(/\/storage\/v1\//i.test(p)&&! /\/(?:object|render\/image)\/public\/(?:store-assets|branding|article-images)\//i.test(p))return null;
 return u.href;}catch{return null}
}
function assetRef(raw){const v=publicAsset(raw);if(!v)return raw?{blocked:true}:null;const u=new URL(v);return {url:v,ownership:u.origin===base?"ILWIR origin":u.origin===new URL(url).origin?"ILWIR public storage":"external public origin",storagePath:u.pathname.includes("/storage/v1/")?u.pathname.split("/public/")[1]??null:null};}
function write(){writeFileSync(out+"/inventory.json",JSON.stringify(report,null,2));}
const browser=await chromium.launch({channel:"chrome",headless:true});
try{
 const ctx=await browser.newContext({serviceWorkers:"block",reducedMotion:"reduce",viewport:{width:375,height:812}});
 const ver=await ctx.request.get(base+"/version.json",{timeout:15000});report.build=ver.ok()?await ver.json():{status:ver.status()};
 const rows=await paged("store_public_products","id,slug,title,product_kind,thumb_url,video_url,video_poster_url,primary_media,metadata,updated_at");
 const visible=rows.filter(r=>!blocked.has(r.slug));
 report.excludedQaCount=rows.length-visible.length;report.catalogueCount=visible.length;
 for(const p of visible){
  const images=await paged("store_public_product_images","id,product_id,url,alt,position",q=>q.eq("product_id",p.id));
  const variants=await paged("store_public_product_variants","id,product_id,size,color,package_id,sort",q=>q.eq("product_id",p.id));
  images.sort((a,b)=>(a.position??0)-(b.position??0)||a.id.localeCompare(b.id));
  report.products.push({id:p.id,slug:p.slug,title:p.title,type:p.product_kind,publicUrl:base+"/product/"+encodeURIComponent(p.slug),updatedAt:p.updated_at,grid:assetRef(p.thumb_url),primary:assetRef(images[0]?.url),gallery:images.map(i=>({id:i.id,position:i.position,alt:i.alt,asset:assetRef(i.url)})),variants:variants.map(v=>({id:v.id,size:v.size,color:v.color,packageId:v.package_id,sort:v.sort})),primaryMedia:p.primary_media,video:assetRef(p.video_url),poster:assetRef(p.video_poster_url),publicMetadataKeys:Object.keys(p.metadata??{}),views:[]});
 }
 write();
 const page=await ctx.newPage();
 for(const width of [320,375,768,1280]){
  await page.setViewportSize({width,height:900});
  const res=await page.goto(base+"/store",{waitUntil:"domcontentloaded",timeout:35000});
  await page.locator('a[href*="/product/"]').first().waitFor({state:"visible",timeout:12000}).catch(()=>{});
  const observed=await page.evaluate(()=>({links:[...new Set([...document.querySelectorAll('a[href*="/product/"]')].map(a=>new URL(a.href).pathname))],width:document.documentElement.clientWidth,scroll:document.documentElement.scrollWidth,images:[...document.querySelectorAll('a[href*="/product/"] img')].map(i=>({src:i.currentSrc||i.src,alt:i.alt,loaded:i.complete&&i.naturalWidth>0,width:i.naturalWidth,height:i.naturalHeight}))}));
  report.store.push({width,status:res?.status(),...observed,images:observed.images.map(i=>({...i,src:publicAsset(i.src)}))});await page.screenshot({path:out+"/store-"+width+".png",fullPage:true});write();
 }
 for(const p of report.products){
  for(const width of [320,375,768,1280]){
   const errors=[];const listener=()=>errors.push("page-runtime-error");page.on("pageerror",listener);
   try{
    await page.setViewportSize({width,height:900});const res=await page.goto(p.publicUrl,{waitUntil:"domcontentloaded",timeout:30000});
    await page.getByTestId("pdp-success").waitFor({state:"visible",timeout:12000}).catch(()=>{});
    const obs=await page.evaluate(async()=>{const root=document.querySelector('[data-testid="pdp-success"]');const imgs=[...(root??document).querySelectorAll("img")].slice(0,100);await Promise.all(imgs.map(i=>Promise.race([i.decode().catch(()=>{}),new Promise(r=>setTimeout(r,2500))])));
     return {pdp:!!root,title:document.title,og:document.querySelector('meta[property="og:image"]')?.content??null,canonical:document.querySelector('link[rel="canonical"]')?.href??null,client:document.documentElement.clientWidth,scroll:document.documentElement.scrollWidth,images:imgs.map(i=>({src:i.currentSrc||i.src,alt:i.alt,loaded:i.complete&&i.naturalWidth>0,width:i.naturalWidth,height:i.naturalHeight,visible:!!i.getClientRects().length})),videos:[...(root??document).querySelectorAll("video")].map(v=>({src:v.currentSrc||v.src,poster:v.poster,width:v.videoWidth,height:v.videoHeight,ready:v.readyState,error:v.error?.code??null}))};});
    p.views.push({width,status:res?.status(),...obs,og:assetRef(obs.og),canonical:obs.canonical?.startsWith(base+"/product/")?obs.canonical:null,images:obs.images.map(i=>({...i,src:publicAsset(i.src)})),videos:obs.videos.map(v=>({...v,src:publicAsset(v.src),poster:publicAsset(v.poster)})),errors});
    await page.screenshot({path:out+"/"+p.slug+"-"+width+".png",fullPage:true,timeout:12000}).catch(()=>{});
   }catch{p.views.push({width,error:"navigation or browser timeout",errors});}
   finally{page.off("pageerror",listener);write();}
  }
  console.log(JSON.stringify({slug:p.slug,views:p.views.map(v=>({width:v.width,status:v.status,pdp:v.pdp,overflow:v.scroll>v.client,broken:v.images?.filter(i=>i.visible&&!i.loaded).length,og:v.og?.url}))}));
 }
 const media=[...new Set(report.products.flatMap(p=>[p.grid,p.primary,p.video,p.poster,...p.gallery.map(g=>g.asset),...p.views.map(v=>v.og)].flatMap(a=>a?.url?[a.url]:[])))];
 for(const asset of media){
  try{const res=await ctx.request.head(asset,{timeout:12000,maxRedirects:0});report.assets[asset]={status:res.status(),mime:res.headers()["content-type"]??null,length:res.headers()["content-length"]??null};}
  catch{report.assets[asset]={error:"HEAD failed"};}
 }
 report.completed=true;write();console.log(JSON.stringify({catalogueCount:report.catalogueCount,build:report.build,pages:report.pages,assetCount:media.length,output:out}));
}catch(e){report.errors.push(String(e.message).replace(/https?:\/\/[^\s]+/g,"[url]"));write();throw e;}finally{await browser.close();}
