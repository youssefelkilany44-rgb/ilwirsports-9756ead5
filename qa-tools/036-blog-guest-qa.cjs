const { chromium }=require('playwright');
const base='https://ilwirsports.app';
(async()=>{
const browser=await chromium.launch({headless:true,executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'});
try {
 for(const width of [320,375,768,1280]){
 const page=await browser.newPage({viewport:{width,height:850},timezoneId:'Asia/Kuala_Lumpur'});
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 const res=await page.goto(base+'/blog',{waitUntil:'domcontentloaded',timeout:55000});
 await page.waitForTimeout(900);
 const counts={};let visible={};let allPaths=[];
 for (const text of ['Latest & all','Session stories','Store & kits','Guides & tips']){
   const btn=page.getByRole('button',{name:new RegExp('^'+text.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'))}).first();
   await btn.click();
   await page.waitForTimeout(150);
   const n=await page.locator('main section[aria-label="Browse the ILWIR Journal"] p[role="status"]').innerText();
   const paths=await page.locator('main ul li a[href^="/blog/"]').evaluateAll(a=>a.map(x=>x.getAttribute('href')));
   counts[text]=n;
   visible[text]=paths.length;
   if(text==='Latest & all')allPaths=[...new Set(paths)];
 }
 const overflow=await page.evaluate(()=>({document:document.documentElement.scrollWidth,viewport:document.documentElement.clientWidth}));
 const info={width,http:res.status(),url:page.url(),counts,visible,uniqueLinks:allPaths.length,overflow,errors};
 console.log(JSON.stringify(info));
 if(res.status()!==200||errors.length||overflow.document>overflow.viewport+1||!counts['Guides & tips'])throw Error('BLOG_DIRECTORY_QA_FAIL');
 if(width===375){
 const failures=[];const urls=allPaths.slice(0,36);
 let next=0;
 const worker=async()=>{while(next<urls.length){const path=urls[next++];try{const response=await page.request.get(base+path,{timeout:16000});if(response.status()!==200)failures.push({path,http:response.status()});}catch(e){failures.push({path,error:String(e)})}}}
 await Promise.all([worker(),worker(),worker()]);
 console.log(JSON.stringify({test:'public_blog_links',tested:urls.length,failed:failures.length,failures:failures.slice(0,12)}));
 if(failures.length)throw Error('BLOG_LINKS_QA_FAIL');
 }
 await page.close();
 }
 const page=await browser.newPage({viewport:{width:375,height:820}});
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 const res=await page.goto(base+'/blog/ilwir-obsidian-energy-unyielding-performance-modesty',{waitUntil:'domcontentloaded',timeout:50000});
 await page.waitForTimeout(600);
 const links=await page.locator('article a[href^="/product/"]').evaluateAll(els=>els.map(e=>({href:e.getAttribute('href'),text:(e.textContent||'').trim().slice(0,85)})));
 const structure=await page.evaluate(()=>({h1:document.querySelectorAll('article h1').length,h2:document.querySelectorAll('article h2').length,paragraphs:document.querySelectorAll('article p').length,listItems:document.querySelectorAll('article li').length,scrollWidth:document.documentElement.scrollWidth,client:document.documentElement.clientWidth}));
 console.log(JSON.stringify({test:'Obsidian CTA/article structure',http:res.status(),links,structure,errors}));
 if(!links.length)throw Error('PRODUCT_BLOG_MISSING_CTA');
 await browser.close();
 console.log('R35_BLOG_GUEST_QA_PASS');
}catch(e){await browser.close();console.error(e);process.exit(1)}
})();
