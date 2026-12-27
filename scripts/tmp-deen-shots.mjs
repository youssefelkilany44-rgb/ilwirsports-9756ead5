import { chromium } from "playwright";
import { mkdirSync, writeFileSync } from "node:fs";

const BASE = "https://ilwirsports.app";
const OUT = "results/deen-hub";
mkdirSync(OUT, { recursive: true });
const checks = [];
const log = (name, ok, detail = "") => {
  checks.push({ name, ok: !!ok, detail });
  console.log(`${ok ? "PASS" : "FAIL"} | ${name} | ${detail}`);
};
const clean = (s) => (s || "").replace(/\s+/g, " ").trim();

const browser = await chromium.launch({ args: ["--no-sandbox"] });

async function makePage({ width, height, mobile = false, locale = "en" }) {
  const context = await browser.newContext({
    viewport: { width, height },
    isMobile: mobile,
    hasTouch: mobile,
    deviceScaleFactor: 1,
    locale: locale === "ar" ? "ar-EG" : "en-GB",
  });
  await context.addCookies([{ name: "ilwir_locale", value: locale, domain: "ilwirsports.app", path: "/" }]);
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  return { context, page, errors };
}

async function openDeen(page) {
  await page.goto(`${BASE}/deen`, { waitUntil: "domcontentloaded", timeout: 90000 });
  await page.waitForSelector('[data-testid="deen-hub-nav"]', { timeout: 60000 });
  await page.waitForSelector('[data-testid="deen-prayer-times"]', { timeout: 60000 });
  await page.waitForSelector('[data-testid="deen-next-prayer"]', { timeout: 60000 });
  await page.waitForTimeout(1200);
}

async function readState(page) {
  const summary = clean(await page.locator('[data-testid="deen-place-summary"]').innerText().catch(() => ""));
  const source = clean(await page.locator('[data-testid="deen-prayer-source"]').innerText().catch(() => ""));
  const next = clean(await page.locator('[data-testid="deen-next-prayer"]').innerText().catch(() => ""));
  const prayers = {};
  for (const key of ["fajr", "dhuhr", "asr", "maghrib", "isha"]) {
    prayers[key] = clean(await page.locator(`[data-testid="deen-prayer-${key}"]`).innerText().catch(() => ""));
  }
  const sunrise = clean(await page.locator('[data-testid="deen-sunrise"]').innerText().catch(() => ""));
  return { summary, source, next, prayers, sunrise };
}

// ---------- Mobile EN ----------
{
  const { context, page, errors } = await makePage({ width: 390, height: 844, mobile: true, locale: "en" });
  await openDeen(page);
  const navCount = await page.locator('[data-testid="deen-hub-nav"] a').count();
  log("3 prominent buttons at top (mobile EN)", navCount === 3, `count=${navCount}`);
  const googleHref = await page.locator('[data-testid="deen-google-qibla"]').getAttribute("href").catch(() => "");
  log("Google Qibla Finder link", googleHref === "https://qiblafinder.withgoogle.com/", googleHref || "missing");
  const quranHref = await page.locator('[data-testid="deen-quran-card"]').getAttribute("href").catch(() => "");
  log("Quran link", quranHref === "https://quran.com/", quranHref || "missing");
  const quranCardText = clean(await page.locator('[data-testid="deen-quran-card"]').innerText().catch(() => ""));
  log("Quran card label EN + AR", quranCardText.includes("Read the Quran") && quranCardText.includes("قراءة المصحف"), quranCardText.slice(0, 140));
  const audioCount = await page.locator("audio").count();
  log("no autoplay audio element", audioCount === 0, `audio=${audioCount}`);

  const kl = await readState(page);
  log("KL default shows official JAKIM source", /JAKIM/i.test(kl.source) && /Official/i.test(kl.source), kl.source);
  log("KL Fajr matches JAKIM WLY01 06:04", kl.prayers.fajr.includes("6:04"), kl.prayers.fajr);
  log("KL five prayers filled", Object.values(kl.prayers).every((v) => /\d{2}:\d{2}/.test(v)), JSON.stringify(kl.prayers));
  log("Sunrise separate (not a prayer)", /Sunrise/i.test(kl.sunrise) && /not one of the five/i.test(kl.sunrise), kl.sunrise);
  log("next prayer + countdown", /Next prayer/i.test(kl.next) && /\bin\b/i.test(kl.next), kl.next);
  log("selected city/date/timezone shown", kl.summary.includes("Kuala Lumpur") && kl.summary.includes("Asia/Kuala_Lumpur"), kl.summary);
  await page.screenshot({ path: `${OUT}/mobile-en.png`, fullPage: true });

  await page.getByRole("button", { name: "Cairo", exact: true }).click();
  await page.waitForFunction(() => document.querySelector('[data-testid="deen-place-summary"]')?.textContent?.includes("Cairo, Egypt"), null, { timeout: 45000 });
  await page.waitForTimeout(900);
  const cairo = await readState(page);
  log("city change → Cairo", cairo.summary.includes("Cairo, Egypt") && cairo.summary.includes("Africa/Cairo"), cairo.summary);
  log("Cairo Fajr from AlAdhan (05:17)", cairo.prayers.fajr.includes("5:17"), cairo.prayers.fajr);
  log("Cairo labelled calculated, not official", /Calculated/i.test(cairo.source) && /Egyptian/i.test(cairo.source) && !/Official/i.test(cairo.source), cairo.source);
  await page.screenshot({ path: `${OUT}/mobile-cairo.png`, fullPage: true });

  await page.locator('[data-testid="deen-prayer-settings"] summary').click();
  await page.getByRole("button", { name: "Hanafi", exact: true }).click();
  await page.waitForFunction(() => {
    const t = document.querySelector('[data-testid="deen-prayer-asr"]')?.textContent || "";
    return t.includes("15:26") || t.includes("3:26");
  }, null, { timeout: 45000 });
  const hanafi = await readState(page);
  log("Asr Hanafi changes Asr (14:44 → 15:26)", /15:26|3:26/.test(hanafi.prayers.asr), hanafi.prayers.asr);
  await page.getByRole("button", { name: /Standard/i }).click();
  await page.waitForTimeout(1200);

  await page.locator("#deen-city-search").fill("Tokyo");
  await page.waitForSelector('[data-testid="deen-city-results"] button', { timeout: 20000 });
  await page.locator('[data-testid="deen-city-results"] button').first().click();
  await page.waitForFunction(() => document.querySelector('[data-testid="deen-place-summary"]')?.textContent?.includes("Tokyo, Japan"), null, { timeout: 45000 });
  await page.waitForTimeout(900);
  const tokyo = await readState(page);
  log("search → Tokyo (Asia/Tokyo, Fajr 05:18)", tokyo.summary.includes("Asia/Tokyo") && tokyo.prayers.fajr.includes("5:18"), `${tokyo.summary} | ${tokyo.prayers.fajr}`);
  await page.screenshot({ path: `${OUT}/mobile-tokyo.png`, fullPage: true });

  await page.getByRole("button", { name: "London", exact: true }).click();
  await page.waitForFunction(() => document.querySelector('[data-testid="deen-place-summary"]')?.textContent?.includes("London, United Kingdom"), null, { timeout: 45000 });
  await page.waitForTimeout(900);
  const london = await readState(page);
  log("city change → London (Europe/London)", london.summary.includes("Europe/London") && /\d{2}:\d{2}/.test(london.prayers.maghrib), `${london.summary} | ${london.prayers.maghrib}`);

  await page.getByRole("button", { name: "New York", exact: true }).click();
  await page.waitForFunction(() => document.querySelector('[data-testid="deen-place-summary"]')?.textContent?.includes("New York, United States"), null, { timeout: 45000 });
  await page.waitForTimeout(900);
  const ny = await readState(page);
  log("city change → New York (America/New_York)", ny.summary.includes("America/New_York") && /\d{2}:\d{2}/.test(ny.prayers.fajr), `${ny.summary} | ${ny.prayers.fajr}`);

  await page.locator('[data-testid="deen-use-location"]').click();
  const alert = page.locator('[role="alert"]').first();
  await alert.waitFor({ timeout: 15000 }).catch(() => {});
  const alertText = clean(await alert.innerText().catch(() => ""));
  log("location denied → clear message, city still works", /denied|unavailable/i.test(alertText), alertText.slice(0, 140));
  const afterDeny = await readState(page);
  log("times still shown after denial", /\d{2}:\d{2}/.test(afterDeny.prayers.fajr), afterDeny.prayers.fajr);

  const enableBtn = page.getByRole("button", { name: /Enable live compass/i });
  if (await enableBtn.count()) {
    await enableBtn.first().click();
    await page.waitForTimeout(3200);
  }
  const qiblaStatus = clean(await page.locator('[data-testid="qibla-status"]').innerText().catch(() => ""));
  log("compass unavailable → honest fixed bearing", /not available|fixed bearing|isn't available/i.test(qiblaStatus), qiblaStatus.slice(0, 140));
  log("no page errors in core flow", errors.length === 0, errors.slice(0, 3).join(" ; "));
  await context.close();
}

// ---------- Desktop EN ----------
{
  const { context, page } = await makePage({ width: 1280, height: 900, locale: "en" });
  await openDeen(page);
  await page.screenshot({ path: `${OUT}/desktop-en.png`, fullPage: true });
  await context.close();
}

// ---------- Arabic mobile + desktop ----------
for (const conf of [
  { width: 390, height: 844, mobile: true, file: "mobile-ar.png" },
  { width: 1280, height: 900, mobile: false, file: "desktop-ar.png" },
]) {
  const { context, page } = await makePage({ width: conf.width, height: conf.height, mobile: conf.mobile, locale: "ar" });
  await openDeen(page);
  const navText = clean(await page.locator('[data-testid="deen-hub-nav"]').innerText().catch(() => ""));
  const body = clean(await page.locator("body").innerText());
  log(`Arabic UI ${conf.file}`, /مواقيت الصلاة/.test(navText) && /القاهرة|كوالالمبور/.test(body), navText.slice(0, 80));
  await page.screenshot({ path: `${OUT}/${conf.file}`, fullPage: true });
  await context.close();
}

// ---------- PWA manifest (Android install precondition) ----------
{
  const { context, page } = await makePage({ width: 390, height: 844, mobile: true, locale: "en" });
  const resp = await page.request.get(`${BASE}/manifest.webmanifest`);
  log("manifest.webmanifest 200 (Android install precondition)", resp.status() === 200, `status=${resp.status()}`);
  await context.close();
}

writeFileSync(`${OUT}/checks.json`, JSON.stringify(checks, null, 2));
await browser.close();
const failed = checks.filter((c) => !c.ok);
console.log(`TOTAL ${checks.length} PASS ${checks.length - failed.length} FAIL ${failed.length}`);
process.exit(failed.length ? 1 : 0);
