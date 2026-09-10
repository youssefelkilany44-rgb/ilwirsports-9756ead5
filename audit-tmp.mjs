import { chromium } from 'playwright';

const routes = ['/', '/sessions', '/store', '/clubs', '/membership', '/compete', '/auth'];
const viewports = [{w:320,h:800},{w:390,h:844}];
const base = 'http://localhost:8080';

const browser = await chromium.launch({ executablePath: '/bin/chromium', args: ['--no-sandbox'] });
for (const vp of viewports) {
  const page = await browser.newPage({ viewport: { width: vp.w, height: vp.h } });
  for (const r of routes) {
    try {
      await page.goto(base + r, { waitUntil: 'networkidle', timeout: 15000 });
      await page.waitForTimeout(500);
      const result = await page.evaluate(() => {
        const overflow = document.documentElement.scrollWidth > window.innerWidth;
        let overflowEls = [];
        if (overflow) {
          const all = document.querySelectorAll('body *');
          for (const el of all) {
            const rect = el.getBoundingClientRect();
            if (rect.right > window.innerWidth + 2 || rect.left < -2) {
              overflowEls.push({sel: el.tagName + (el.className? '.'+String(el.className).split(' ').slice(0,2).join('.'):''), right: Math.round(rect.right), left: Math.round(rect.left)});
              if (overflowEls.length > 5) break;
            }
          }
        }
        // bottom nav / fab
        const nav = document.querySelector('[data-testid="bottom-nav"], nav[class*="fixed bottom"], nav');
        const fab = document.querySelector('[class*="FloatingAskPill"], button[aria-label*="Ask"], [data-testid="ask-ilwir-fab"]');
        let navRect = null, fabRect = null, collisions = [];
        const navEl = Array.from(document.querySelectorAll('*')).find(e => e.getBoundingClientRect().bottom >= window.innerHeight - 5 && e.getBoundingClientRect().height > 40 && e.getBoundingClientRect().height < 120 && getComputedStyle(e).position === 'fixed');
        if (navEl) navRect = navEl.getBoundingClientRect();
        // small tap targets on buttons/links visible
        let small = [];
        document.querySelectorAll('button, a').forEach(el => {
          const r = el.getBoundingClientRect();
          if (r.width > 0 && r.height > 0 && (r.width < 44 || r.height < 44) && getComputedStyle(el).display !== 'none') {
            const style = getComputedStyle(el);
            if (style.visibility !== 'hidden') {
              small.push({sel: el.tagName + (el.className? '.'+String(el.className).split(' ')[0]:''), w: Math.round(r.width), h: Math.round(r.height), text: (el.textContent||'').trim().slice(0,20)});
            }
          }
        });
        // small text
        let smallText = [];
        document.querySelectorAll('*').forEach(el => {
          if (el.children.length === 0 && el.textContent && el.textContent.trim().length > 0) {
            const fs = parseFloat(getComputedStyle(el).fontSize);
            if (fs > 0 && fs < 12) smallText.push({fs, text: el.textContent.trim().slice(0,20)});
          }
        });
        return { overflow, scrollWidth: document.documentElement.scrollWidth, innerWidth: window.innerWidth, overflowEls, navRect: navRect ? {top: navRect.top, bottom: navRect.bottom, height: navRect.height} : null, smallCount: small.length, small: small.slice(0,8), smallTextCount: smallText.length, smallText: smallText.slice(0,5) };
      });
      console.log(JSON.stringify({vp, route: r, result}));
    } catch (e) {
      console.log(JSON.stringify({vp, route: r, error: String(e).slice(0,200)}));
    }
  }
  await page.close();
}
await browser.close();
