import { chromium, devices } from 'playwright';
import { writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

const BASE = process.env.PLAYWRIGHT_BASE_URL || 'https://ilwirsports.app';
const OUT = process.env.QA_OUT || 'test-results/luna-release-qa';
mkdirSync(OUT, { recursive: true });

const widths = [320, 360, 375, 390, 430, 768, 1280];
const routes = [
  { name: 'home', path: '/' },
  { name: 'store', path: '/store' },
  { name: 'cart', path: '/cart' },
  { name: 'checkout_guest', path: '/checkout/guest' },
  { name: 'membership', path: '/membership' },
  { name: 'compete', path: '/compete' },
  { name: 'clubs', path: '/clubs' },
  { name: 'sessions', path: '/sessions' },
  { name: 'about', path: '/about' },
  { name: 'privacy', path: '/privacy' },
  { name: 'terms', path: '/terms' },
  { name: 'contact', path: '/contact' },
];

const FATAL = [
  /failed to fetch dynamically imported module/i,
  /row-level security/i,
  /permission denied/i,
  /\[object response\]/i,
  /hydration failed/i,
  /minified react error/i,
  /SUPABASE_SERVICE_ROLE_KEY/i,
  /CHANNEL_ERROR/i,
];

function slug(s) { return s.replace(/[^a-z0-9]+/gi, '-').toLowerCase(); }

const rows = [];
const browser = await chromium.launch({ headless: true });
try {
  for (const w of widths) {
    const context = await browser.newContext({
      viewport: { width: w, height: w >= 768 ? 1024 : 812 },
      deviceScaleFactor: 1,
    });
    const page = await context.newPage();
    const consoleErrors = [];
    const pageErrors = [];
    const failedReqs = [];
    page.on('console', (m) => {
      if (m.type() === 'error') consoleErrors.push(m.text().slice(0, 300));
    });
    page.on('pageerror', (e) => pageErrors.push(String(e).slice(0, 300)));
    page.on('response', (r) => {
      const u = r.url();
      if (r.status() >= 400 && (/_serverFn|\/rest\/v1\/|\/rpc\/|\/auth\/v1\//.test(u) || u.includes(BASE))) {
        if (!/\.(png|jpg|jpeg|webp|svg|css|js|woff2?)(\?|$)/i.test(u)) {
          failedReqs.push({ status: r.status(), url: u.slice(0, 220) });
        }
      }
    });

    for (const route of routes) {
      consoleErrors.length = 0;
      pageErrors.length = 0;
      failedReqs.length = 0;
      const url = BASE.replace(/\/$/, '') + route.path;
      let navError = null;
      try {
        await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 45000 });
        await page.waitForTimeout(1800);
      } catch (e) {
        navError = String(e).slice(0, 240);
      }
      const bodyText = ((await page.locator('body').innerText().catch(() => '')) || '').replace(/\s+/g, ' ').trim();
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth).catch(() => -1);
      const h1Count = await page.locator('h1').count().catch(() => -1);
      const mainCount = await page.locator('#main-content, main, [role="main"]').count().catch(() => -1);
      const productLinks = await page.locator('a[href^="/product/"]').count().catch(() => 0);
      const hasRM = /RM\s?\d/i.test(bodyText);
      const fatal = [...consoleErrors, ...pageErrors].filter((t) => FATAL.some((re) => re.test(t)));
      const shot = join(OUT, `${slug(route.name)}-w${w}.png`);
      await page.screenshot({ path: shot, fullPage: false }).catch(() => {});
      const row = {
        width: w,
        route: route.path,
        name: route.name,
        finalUrl: page.url(),
        navError,
        bodyChars: bodyText.length,
        bodyHead: bodyText.slice(0, 180),
        overflowPx: overflow,
        h1Count,
        mainCount,
        productLinks,
        hasRM,
        consoleErrors: consoleErrors.slice(0, 8),
        pageErrors: pageErrors.slice(0, 8),
        failedReqs: failedReqs.slice(0, 12),
        fatal,
        shot,
      };
      rows.push(row);
      const mark = fatal.length || navError || overflow > 0 ? 'FAIL' : 'OK';
      console.log(`${mark} w=${w} ${route.path} overflow=${overflow} body=${bodyText.length} products=${productLinks} fatal=${fatal.length}`);
    }
    await context.close();
  }
} finally {
  await browser.close();
}

const summary = {
  base: BASE,
  measuredAt: new Date().toISOString(),
  widths,
  routeCount: routes.length,
  rows,
  defects: rows.filter((r) => r.navError || r.overflowPx > 0 || r.fatal.length || r.bodyChars < 40),
};
writeFileSync(join(OUT, 'browser-qa.json'), JSON.stringify(summary, null, 2));
console.log('DEFECTS', summary.defects.length);
console.log('WROTE', join(OUT, 'browser-qa.json'));
