const puppeteer = require('puppeteer-core');
const fs = require('fs');
const out = {};
(async () => {
  fs.mkdirSync('results/e2e-proof', { recursive: true });
  const browser = await puppeteer.launch({
    executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome',
    headless: 'new',
    args: ['--no-sandbox', '--disable-dev-shm-usage'],
  });
  const page = await browser.newPage();
  await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
  const consoleErrors = [];
  page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text()); });
  await page.goto('https://ilwirsports.app/suppliers', { waitUntil: 'networkidle2', timeout: 60000 });
  const fill = async (sel, val) => {
    await page.waitForSelector(sel, { timeout: 15000 });
    await page.type(sel, val);
  };
  await fill('#sp-company_name', 'PALLY E2E TEST - ignore');
  await fill('#sp-contact_person', 'Pally Test');
  await fill('#sp-email', 'pally-test@example.com');
  await fill('#sp-phone', '+60123456789');
  await fill('#sp-country_city', 'Kuala Lumpur, Malaysia');
  await fill('#sp-authorised_brands', 'own brand');
  await fill('#sp-product_catalogue', 'Futsal balls and training gear, 10 SKUs');
  await fill('#sp-stock_location', 'Shah Alam, Malaysia');
  await fill('#sp-shipping_destinations', 'Malaysia, Singapore');
  await fill('#sp-dispatch_time', '2');
  await fill('#sp-returns_address', '1 Test Road, Shah Alam, Malaysia');
  await fill('#sp-proposed_prices', 'Ball - 89 MYR');
  await fill('#sp-minimum_order', '10 pcs');
  await fill('#sp-shipping_cost', 'Buyer pays MYR 10');
  await fill('#sp-returns_damaged_goods_policy', 'Return within 14 days');
  await fill('#sp-stock_update_method', 'Daily CSV update');
  await fill('#sp-notes', 'Automated E2E test submission - ignore');
  await page.click('#sp-image_use_consent');
  await page.click('button.sp-submit');
  await page.waitForSelector('#receipt', { timeout: 30000 });
  out.supplier = { success: true, receipt: await page.$eval('#receipt', (el) => el.innerText), consoleErrors };
  await page.screenshot({ path: 'results/e2e-proof/supplier-form-success.png', fullPage: true });

  const p2 = await browser.newPage();
  await p2.setUserAgent('Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36');
  await p2.setViewport({ width: 412, height: 839, isMobile: true, hasTouch: true });
  await p2.evaluateOnNewDocument(() => {
    window.__bip = null;
    try {
      localStorage.setItem('ilwir.pwa.session.count', '5');
      localStorage.setItem('ilwir.pwa.pageview.count', '5');
      localStorage.setItem('ilwir.pwa.engaged', '1');
    } catch (e) {}
    window.addEventListener('beforeinstallprompt', () => { window.__bip = { fired: true }; });
  });
  await p2.goto('https://ilwirsports.app/', { waitUntil: 'domcontentloaded', timeout: 60000 });
  await new Promise((r) => setTimeout(r, 12000));
  out.pwa = await p2.evaluate(async () => {
    const manifestHref = document.querySelector('link[rel="manifest"]')?.href || null;
    let manifest = null;
    try { manifest = manifestHref ? await (await fetch(manifestHref)).json() : null; } catch (e) { manifest = { error: String(e) }; }
    const regs = navigator.serviceWorker ? await navigator.serviceWorker.getRegistrations() : [];
    const dialog = document.querySelector('[role="dialog"][aria-label="Install ILWIR SPORTS"]');
    return {
      standalone: matchMedia('(display-mode: standalone)').matches,
      manifestHref,
      manifestName: manifest && manifest.name,
      manifestShort: manifest && manifest.short_name,
      manifestDisplay: manifest && manifest.display,
      manifestStart: manifest && manifest.start_url,
      manifestIcons: manifest && manifest.icons ? manifest.icons.map((i) => i.sizes) : null,
      swCount: regs.length,
      swScopes: regs.map((r) => r.scope),
      controller: !!(navigator.serviceWorker && navigator.serviceWorker.controller),
      bipFired: !!window.__bip,
      installSheetOpen: !!dialog,
      buttons: Array.from(document.querySelectorAll('button')).map((b) => ({ t: b.innerText.trim(), d: b.disabled })).filter((x) => x.t).slice(0, 30),
      stored: localStorage.getItem('ilwir.pwa.install.v1'),
    };
  });
  await p2.screenshot({ path: 'results/e2e-proof/pwa-android-home.png', fullPage: false });
  fs.writeFileSync('results/e2e-proof/report.json', JSON.stringify(out, null, 2));
  console.log(JSON.stringify(out, null, 2));
  await browser.close();
})().catch((e) => {
  fs.mkdirSync('results/e2e-proof', { recursive: true });
  fs.writeFileSync('results/e2e-proof/report.json', JSON.stringify({ error: String(e), stack: e.stack }, null, 2));
  console.error(e);
  process.exit(1);
});
