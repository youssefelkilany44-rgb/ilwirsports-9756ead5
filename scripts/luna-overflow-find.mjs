import { chromium } from 'playwright';
const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 320, height: 812 } });
await page.goto('https://ilwirsports.app/compete', { waitUntil: 'domcontentloaded', timeout: 45000 });
await page.waitForTimeout(2500);
const offenders = await page.evaluate(() => {
  const docW = document.documentElement.clientWidth;
  const all = Array.from(document.querySelectorAll('body *'));
  const out = [];
  for (const el of all) {
    const r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) continue;
    if (r.right > docW + 1 || r.left < -1) {
      const cs = getComputedStyle(el);
      out.push({
        tag: el.tagName.toLowerCase(),
        cls: (el.className || '').toString().slice(0, 120),
        text: (el.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 80),
        left: Math.round(r.left),
        right: Math.round(r.right),
        width: Math.round(r.width),
        overflow: Math.round(r.right - docW),
      });
    }
  }
  out.sort((a, b) => b.overflow - a.overflow);
  return { docScroll: document.documentElement.scrollWidth, docClient: docW, top: out.slice(0, 15) };
});
console.log(JSON.stringify(offenders, null, 2));
await browser.close();
