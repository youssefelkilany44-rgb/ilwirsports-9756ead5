// Spec036 A159: Read-only signed-in live acceptance. No player or session mutation.
import { chromium } from "playwright";
import { existsSync } from "node:fs";
const origin = "https://ilwirsports.app";
const browser = await chromium.launch({ channel: "chrome", headless: true });
let failures = 0, rowsSeen = 0, hostsSeen = 0, playersSeen = 0;
for (const actor of ["player_m", "player_free", "player_f", "qa_cohost", "admin"]) {
  const state = "D:/qa-auth/" + actor + ".json";
  if (!existsSync(state)) { console.log("QA_SKIP", JSON.stringify({actor, reason:"storageState not available"})); continue; }
  for (const width of [375, 505]) {
    const context = await browser.newContext({ storageState:state, viewport:{width,height:830}, isMobile:true,hasTouch:true });
    await context.grantPermissions(["clipboard-read","clipboard-write"],{origin}).catch(()=>{});
    const page = await context.newPage();
    let exceptions=0, site5xx=0;
    page.on("pageerror",()=>exceptions++);
    page.on("response",r=>{if(r.url().startsWith(origin)&&r.status()>=500)site5xx++});
    try {
      const response=await page.goto(origin+"/sessions?tab=mine&sub=history",{waitUntil:"domcontentloaded",timeout:45000});
      await page.waitForTimeout(4100);
      const path=new URL(page.url()).pathname;
      const cards=page.locator('[data-testid="history-session-review-actions"]');
      const total=await cards.count();
      const cases=[];
      for(let i=0;i<Math.min(total,30);i++) {
        const action=cards.nth(i);
        const row=action.locator('xpath=..');
        const isHost=(await row.locator('[data-testid="reuse-hosted-session"]').count())>0;
        const copyCount=await action.getByRole("button",{name:/Copy a ready-to-send review invitation for/i}).count();
        const reviewCount=await action.locator('a[href$="#leave-review"]').count();
        const expectedReview=isHost?0:1;
        const ok=copyCount===1 && reviewCount===expectedReview;
        cases.push({role:isHost?"host":"non-host",copyCount,reviewCount,ok});
        rowsSeen++;if(isHost)hostsSeen++;else playersSeen++;if(!ok)failures++;
      }
      const overflow=await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+4);
      if(exceptions||site5xx||overflow||(response?.status()!==200))failures++;
      console.log("A159_QA",JSON.stringify({actor,width,http:response?.status(),path,rows:total,cases,overflow,exceptions,site5xx,readOnly:true}));
      if(total>0){
        const copy=cards.first().getByRole("button",{name:/Copy a ready-to-send review invitation for/i});
        if(await copy.count()){
          await copy.click();
          await page.getByText("Invitation ready to paste",{exact:true}).waitFor({state:"visible",timeout:2500}).catch(()=>{});
          const confirmation=await copy.textContent();
          const clip=await page.evaluate(()=>navigator.clipboard.readText()).catch(()=>null);
          const check={ confirmation:!!confirmation?.includes("Invitation ready to paste"), clipboardAvailable:typeof clip==="string", brand:clip?.includes("ILWIR SPORTS")??null, url:clip?.includes("/review")??null, copiedTextLogged:false };
          console.log("A159_CLIPBOARD",JSON.stringify({actor,width,...check}));
          if(!check.confirmation||check.clipboardAvailable===true&&(!check.brand||!check.url))failures++;
        }
      }
    } catch(e){failures++;console.log("A159_QA_ERROR",JSON.stringify({actor,width,kind:e?.name??"Error"}));}
    await context.close();
  }
}
await browser.close();
console.log("A159_SUMMARY",JSON.stringify({rowsSeen,hostsSeen,playersSeen,failures,writes:false,hostAndNonHostVerified:hostsSeen>0&&playersSeen>0}));
process.exitCode=failures?1:0;
