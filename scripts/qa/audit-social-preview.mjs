// Anonymous raw HTML probes; no JS required, no private paths.
import {readFileSync,writeFileSync,mkdirSync} from "node:fs";
import {chromium} from "playwright";
const origin="https://ilwirsports.app",dir=".qa/omnicommerce-03/round5-social";
mkdirSync(dir,{recursive:true});
const inventory=JSON.parse(readFileSync(".qa/omnicommerce-03/catalog-round4/inventory.json","utf8"));
const paths=["/blog/25-quranic-duas-kids-free-pdf-guide",...inventory.products.map(p=>"/product/"+p.slug)];
const browser=await chromium.launch({channel:"chrome",headless:true});
const ctx=await browser.newContext({serviceWorkers:"block"});
const page=await ctx.newPage();
const report={at:new Date().toISOString(),rows:[]};
const agents={browser:"Mozilla/5.0",whatsapp:"WhatsApp/2.24.24.78",facebook:"facebookexternalhit/1.1",x:"Twitterbot/1.0"};
try{
 const sessions=await ctx.request.get(origin+"/sitemap-sessions.xml",{timeout:20000});
 const match=(await sessions.text()).match(/<loc>https:\/\/ilwirsports\.app(\/session\/[a-z0-9-]+)<\/loc>/);
 if(match)paths.push(match[1]);
 for(const path of paths)for(const [agent,ua] of Object.entries(agents)){
  try{
   const res=await ctx.request.get(origin+path,{headers:{"User-Agent":ua},maxRedirects:0,timeout:20000});
   const html=await res.text(),head=html.split(/<\/head>/i)[0];
   const meta=await page.evaluate(h=>{const d=new DOMParser().parseFromString(h,"text/html");return {title:d.title,canonical:d.querySelector('link[rel="canonical"]')?.getAttribute("href"),tags:[...d.querySelectorAll("head meta[property],head meta[name]")].filter(m=>/^(og:|twitter:|robots$)/.test(m.getAttribute("property")||m.getAttribute("name")||"")).map(m=>[m.getAttribute("property")||m.getAttribute("name"),m.content])};},head);
   const img=meta.tags.find(t=>t[0]==="og:image")?.[1];let image=null;
   if(img&&/^https:\/\//.test(img)&&!/[?&](token|signature|key)=/i.test(img)){
    const ir=await ctx.request.get(img,{headers:{"User-Agent":ua},maxRedirects:0,timeout:15000});
    image={status:ir.status(),type:ir.headers()["content-type"],bytes:(await ir.body()).length};
    image.decode=await page.evaluate(url=>new Promise(resolve=>{const i=new Image();const t=setTimeout(()=>resolve({ok:false,timeout:true}),10000);i.onload=()=>{clearTimeout(t);resolve({ok:true,width:i.naturalWidth,height:i.naturalHeight})};i.onerror=()=>{clearTimeout(t);resolve({ok:false})};i.src=url;}),img);
   }
   const row={path,agent,status:res.status(),location:res.headers().location??null,cache:res.headers()["cf-cache-status"]??null,headBytes:Buffer.byteLength(head),...meta,image};
   report.rows.push(row);console.log(JSON.stringify({path,agent,status:row.status,title:row.title,canonical:row.canonical,og:img,image}));
  }catch(e){report.rows.push({path,agent,error:String(e.message).slice(0,150)});}
  writeFileSync(dir+"/probe.json",JSON.stringify(report,null,2));
 }
}finally{await browser.close();}
