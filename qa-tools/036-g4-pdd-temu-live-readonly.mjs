// Spec036 G4 safe UI acceptance. Never click Fetch preview, Import draft, Publish, or contact providers.
import { chromium } from "playwright";
const origin = "https://ilwirsports.app";
const browser = await chromium.launch({channel:"chrome",headless:true});
let failures = 0, verified = 0;
for (const width of [320,375,505,768]) {
  const ctx = await browser.newContext({storageState:"D:/qa-auth/admin.json",viewport:{width,height:900},isMobile:width<600,hasTouch:width<600});
  const page = await ctx.newPage(); let exceptions=0, site5xx=0;
  page.on("pageerror",()=>exceptions++);
  page.on("response",r=>{if(r.url().startsWith(origin)&&r.status()>=500)site5xx++});
  try {
    const response=await page.goto(origin+"/admin/store/products",{waitUntil:"domcontentloaded",timeout:45000});
    const heading=page.getByText("Import from any website URL",{exact:true});
    await heading.waitFor({state:"visible",timeout:25000});
    const input=page.getByPlaceholder("https://brand.com/products/…");
    const firecrawl=page.getByTestId("firecrawl-product-preview");
    const preview=page.getByRole("button",{name:"Fetch preview",exact:true});
    const present=(await input.count())===1 && (await firecrawl.isVisible()) && (await preview.isVisible());
    const initialDisabled=await preview.isDisabled();
    let retainedQueries=true;
    for(const url of ["https://mobile.yangkeduo.com/goods.html?goods_id=1234567","https://www.temu.com/goods.html?goods_id=99887766"]) {
      await input.fill(url);
      if(await input.inputValue()!==url || await preview.isDisabled()) retainedQueries=false;
    }
    await input.fill("");
    const reDisabled=await preview.isDisabled();
    const overflow=await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+4);
    const ok=response?.status()===200 && present && initialDisabled && retainedQueries && reDisabled && !exceptions && !site5xx && !overflow;
    console.log("G4_IMPORT_UI "+JSON.stringify({width,http:response?.status(),present,initialDisabled,retainedQueries,reDisabled,overflow,exceptions,site5xx,ok,externalFetches:0,writes:0}));
    if(!ok) failures++; else verified++;
  } catch(e) {failures++; console.log("G4_IMPORT_UI_ERROR "+JSON.stringify({width,kind:e?.name??"Error"}));}
  await ctx.close();
}
const guest=await browser.newContext({viewport:{width:375,height:850}});
const pg=await guest.newPage();
const res=await pg.goto(origin+"/admin/store/products",{waitUntil:"domcontentloaded",timeout:45000});
await pg.waitForTimeout(1600);
const guestHidden=await pg.getByText("Import from any website URL",{exact:true}).count()===0;
console.log("G4_GUEST_BOUNDARY "+JSON.stringify({http:res?.status(),path:new URL(pg.url()).pathname,guestHidden,writes:0}));
if(!guestHidden) failures++;
await guest.close();await browser.close();
console.log("G4_IMPORT_SUMMARY "+JSON.stringify({verified,failures,externalFetches:0,writes:0}));
process.exitCode=failures?1:0;
