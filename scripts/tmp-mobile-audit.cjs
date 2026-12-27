const { chromium } = require("playwright-core");

(async () => {
  let browser;
  try {
    browser = await chromium.connectOverCDP("http://127.0.0.1:9222");
  } catch (e) {
    console.log(JSON.stringify({ fatal: "connect", error: String(e) }));
    process.exit(0);
  }
  let ctx;
  try {
    ctx = await browser.newContext({
      viewport: { width: 412, height: 839 },
      isMobile: true,
      hasTouch: true,
      deviceScaleFactor: 2,
    });
    console.log("created new 412x839 context");
  } catch (e) {
    console.log("newContext failed: " + String(e));
    ctx = browser.contexts()[0];
  }
  const results = {};
  async function visit(name, url, shot) {
    const page = await ctx.newPage();
    try {
      try {
        await page.setViewportSize({ width: 412, height: 839 });
      } catch (e) {
        console.log("setViewportSize failed: " + String(e));
      }
      await page.goto(url, { waitUntil: "load", timeout: 45000 });
      await page.waitForTimeout(4500);
      results[name] = {
        url: page.url(),
        title: await page.title(),
        width: await page.evaluate(() => window.innerWidth),
        height: await page.evaluate(() => window.innerHeight),
        profileLinks: await page.evaluate(() =>
          Array.from(document.querySelectorAll("a"))
            .filter((a) => (a.getAttribute("href") || "").indexOf("profile") >= 0)
            .map((a) => ({ text: (a.innerText || "").trim(), href: a.getAttribute("href") }))
        ),
        nav: await page.evaluate(
          () => ((document.querySelector("[data-bottom-nav]") || {}).innerText || "").replace(/\s+/g, " ")
        ),
        topbarText: await page.evaluate(
          () => ((document.querySelector("header") || {}).innerText || "").replace(/\s+/g, " ").slice(0, 260)
        ),
        text: (await page.evaluate(() => document.body.innerText)).replace(/\s+/g, " ").slice(0, 1400),
      };
      if (shot) await page.screenshot({ path: shot });
    } catch (e) {
      results[name] = { error: String(e) };
    } finally {
      await page.close().catch(() => {});
    }
  }
  await visit("profile-mobile", "https://ilwirsports.app/profile", "results/obscura/profile-mobile.png");
  await visit("login-mobile", "https://ilwirsports.app/login", "results/obscura/login-mobile.png");
  await visit("home-mobile", "https://ilwirsports.app/", "results/obscura/home-mobile.png");
  console.log(JSON.stringify(results, null, 2));
  await browser.close();
})();
