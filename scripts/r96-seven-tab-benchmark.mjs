#!/usr/bin/env node
/**
 * R96 production guest navigation profile. No credentials, mutations, or checkout.
 * Repeat tab navigations within one browser to reveal regressions in perceived
 * navigation latency, hydration, unhandled errors and retained JS heap.
 */
import { chromium } from "playwright";

const origin = process.env.ILWIR_BASE_URL || "https://ilwirsports.app";
const browser = await chromium.launch({ headless: true, channel: "chrome", args: ["--enable-precise-memory-info"] })
  .catch(() => chromium.launch({ headless: true }));
const rows = [];
const bad = [];
try {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true });
  const page = await context.newPage();
  page.on("pageerror", error => bad.push(error.message.slice(0, 200)));
  await page.goto(origin + "/", { waitUntil: "domcontentloaded", timeout: 30000 });
  await page.waitForTimeout(1200);
  const links = await page.locator('[data-testid="bottom-nav-list"] a[href]').evaluateAll(nodes =>
    nodes.map(node => ({label: node.textContent?.trim().replace(/\\s+/g, " ").slice(0, 55) || "",href: node.getAttribute("href") || ""})));
  console.log("NAV_LINKS " + JSON.stringify(links));
  const seven = [...new Set(links.map(link => link.href).filter(href => href.startsWith("/")))];
  for(let pass=0;pass<3;pass++){
    for(const target of seven){
      const start = Date.now();
      let via="in-app";
      try {
        const direct=page.locator('[data-testid="bottom-nav-list"] a[href="'+target+'"]');
        if(await direct.count())await direct.first().click({timeout:8000});
        else {via="direct";await page.goto(origin+target,{waitUntil:"domcontentloaded",timeout:25000});}
        await page.waitForTimeout(850);
        await page.locator("main, body").first().waitFor({state:"visible",timeout:18000});
        const snapshot=await page.evaluate(()=>{
          const entries=performance.getEntriesByType("resource");
          const heap=performance.memory?.usedJSHeapSize ?? null;
          const main=document.querySelector("main")||document.body;
          return {title:document.title,text:main?.textContent?.slice(0,90).replace(/\\s+/g," "),heap_mb:heap===null?null:Math.round(heap/1048576*10)/10,resources:entries.length,overflow:document.documentElement.scrollWidth>window.innerWidth};
        });
        rows.push({pass:pass+1,target,actual:new URL(page.url()).pathname,via,ms:Date.now()-start,...snapshot});
        console.log("NAV "+JSON.stringify(rows.at(-1)));
      }catch(error){bad.push(target+": "+String(error).slice(0,220)); console.log("NAV_FAIL "+target+" "+String(error).slice(0,220));}
    }
  }
  console.log("AUTH_BUTTONS "+JSON.stringify(await page.goto(origin+"/login",{waitUntil:"domcontentloaded"}).then(()=>page.getByRole("button").allTextContents()).catch(e=>String(e))));
  const groups=seven.map(target=>{const hits=rows.filter(r=>r.target===target).map(r=>r.ms).sort((a,b)=>a-b);return {target,n:hits.length,median_ms:hits.length?hits[Math.floor(hits.length/2)]:null,slowest_ms:hits.at(-1)||null};});
  const mem=rows.filter(r=>r.heap_mb!==null).map(r=>r.heap_mb);
  console.log("SUMMARY "+JSON.stringify({routes:groups,js_errors:bad,heap_first_mb:mem.at(0)||null,heap_last_mb:mem.at(-1)||null,nav_links:links}));
  process.exitCode=bad.length?1:0;
} finally {await browser.close();}
