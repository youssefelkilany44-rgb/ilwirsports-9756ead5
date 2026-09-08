import { chromium } from 'playwright';
const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 320, height: 812 } });
await page.goto('https://ilwirsports.app/compete', { waitUntil: 'domcontentloaded', timeout: 45000 });
await page.waitForTimeout(2500);
const detail = await page.evaluate(() => {
  const docW = document.documentElement.clientWidth;
  const all = Array.from(document.querySelectorAll('body *'));
  let worst = null;
  for (const el of all) {
    const r = el.getBoundingClientRect();
    if (r.width < 2) continue;
    const overflow = r.right - docW;
    if (overflow > 50) {
      const path = [];
      let n = el;
      for (let i = 0; i < 8 && n; i++) {
        path.push(`${n.tagName.toLowerCase()}${n.id?('#'+n.id):''}.${(n.className||'').toString().split(' ').slice(0,3).join('.')}`);
        n = n.parentElement;
      }
      if (!worst || overflow > worst.overflow) worst = { overflow: Math.round(overflow), path, cls: (el.className||'').toString().slice(0,200), html: el.outerHTML.slice(0,300) };
    }
  }
  return worst;
});
console.log(JSON.stringify(detail, null, 2));
await browser.close();
