import { test, type Locator, type Page } from "@playwright/test";

const BASE_URL = process.env.PLAYWRIGHT_BASE_URL ?? "https://ilwirsports.app";
const BASE = BASE_URL.endsWith("/") ? BASE_URL : `${BASE_URL}/`;

const VIEWPORTS = [
  { name: "320", width: 320, height: 800 },
  { name: "375", width: 375, height: 812 },
  { name: "430", width: 430, height: 900 },
  { name: "desktop", width: 1440, height: 1000 },
] as const;

const SURFACES = [
  { name: "store", path: "/store" },
  { name: "pdp", path: "/product/ilwir-obsidian-energy" },
  { name: "cart", path: "/cart" },
  { name: "checkout", path: "/checkout" },
  { name: "membership", path: "/membership" },
  { name: "compete", path: "/compete" },
  { name: "clubs", path: "/clubs" },
  { name: "sessions", path: "/sessions" },
  { name: "admin", path: "/admin" },
  { name: "login", path: "/login" },
] as const;

type Observation = {
  route: string;
  viewport: string;
  url?: string;
  status?: number;
  clientWidth?: number;
  scrollWidth?: number;
  mainCount?: number;
  visibleMainCount?: number;
  primaryNavCount?: number;
  h1Count?: number;
  priceText?: string[];
  backgroundFailures: string[];
  consoleErrors: string[];
  requestFailures: string[];
  failures: string[];
};

function absoluteUrl(path: string) {
  return new URL(path, BASE).toString();
}

function isNoise(url: string) {
  return /google-analytics|googletagmanager|\/collect|home-kit-film\.mp4|favicon/i.test(url);
}

async function visible(_page: Page, locator: Locator) {
  return (
    (await locator.count()) > 0 &&
    (await locator
      .first()
      .isVisible()
      .catch(() => false))
  );
}

async function hrefIs(locator: Locator, expected: string) {
  return (await locator.count()) > 0 && (await locator.first().getAttribute("href")) === expected;
}

async function checkSurface(page: Page, surface: (typeof SURFACES)[number]) {
  const failures: string[] = [];
  const mustBeVisible = async (locator: Locator, label: string) => {
    if (!(await visible(page, locator))) failures.push(`${surface.path}: missing ${label}`);
  };
  const mustHaveHref = async (locator: any, expected: string, label: string) => {
    if (!(await hrefIs(locator, expected)))
      failures.push(`${surface.path}: ${label} href is not ${expected}`);
  };

  switch (surface.name) {
    case "store":
      await mustBeVisible(page.getByRole("heading", { name: /The House Store/i }), "store heading");
      await mustBeVisible(page.getByRole("link", { name: /Shop the Drop/i }), "Shop the Drop CTA");
      await mustHaveHref(
        page.getByRole("link", { name: /Shop the Drop/i }),
        "/product/ilwir-obsidian-energy",
        "Shop the Drop CTA",
      );
      await mustBeVisible(page.getByText(/MYR\s*79(?:\.00)?/i), "store price");
      break;
    case "pdp":
      await mustBeVisible(
        page.getByRole("heading", { name: /ILWIR Obsidian Energy/i }),
        "PDP heading",
      );
      await mustBeVisible(page.getByText(/MYR\s*79\.00/i), "PDP price");
      await mustBeVisible(page.getByRole("button", { name: /^Buy now$/i }), "Buy now CTA");
      await mustBeVisible(page.getByRole("button", { name: /^View cart$/i }), "View cart CTA");
      break;
    case "cart":
      await mustBeVisible(page.getByRole("heading", { name: /Your bag/i }), "cart heading");
      await mustBeVisible(
        page.getByRole("link", { name: /Browse the store/i }),
        "Browse store CTA",
      );
      await mustBeVisible(page.getByRole("button", { name: "Back" }), "cart Back control");
      await mustHaveHref(
        page.getByRole("link", { name: /Browse the store/i }),
        "/store",
        "Browse store CTA",
      );
      break;
    case "checkout":
      await mustBeVisible(page.getByText(/Sign in to complete checkout/i), "checkout sign-in gate");
      await mustBeVisible(page.getByRole("link", { name: /^Sign in$/i }), "checkout Sign in CTA");
      await mustHaveHref(
        page.getByRole("link", { name: /^Sign in$/i }),
        "/login?redirect=%2Fcheckout",
        "checkout Sign in CTA",
      );
      break;
    case "membership":
      await mustBeVisible(
        page.getByRole("heading", { name: /CHOOSE YOUR LEVEL/i }),
        "membership heading",
      );
      await mustBeVisible(
        page.getByRole("button", { name: /Monthly/i }),
        "Monthly billing control",
      );
      await mustBeVisible(page.getByRole("button", { name: /Yearly/i }), "Yearly billing control");
      await mustBeVisible(page.getByRole("button", { name: /Become ILWIR\+/i }), "ILWIR+ CTA");
      await mustBeVisible(page.getByRole("button", { name: /^Go Pro$/i }), "Pro CTA");
      await mustBeVisible(page.getByRole("button", { name: /Step up to Elite/i }), "Elite CTA");
      break;
    case "compete":
      await mustBeVisible(
        page.getByRole("heading", { name: /Flex League · Team League · Tournaments/i }),
        "compete heading",
      );
      await mustBeVisible(
        page.getByRole("link", { name: /Play a rated session/i }),
        "rated session CTA",
      );
      await mustHaveHref(
        page.getByRole("link", { name: /Play a rated session/i }),
        "/sessions",
        "rated session CTA",
      );
      break;
    case "clubs":
      await mustBeVisible(page.getByRole("heading", { name: /The Clubs/i }), "clubs heading");
      await mustBeVisible(page.getByText(/No open chapters here yet/i), "clubs honest empty state");
      await mustBeVisible(page.getByRole("link", { name: /^Found$/i }).first(), "Found CTA");
      await mustHaveHref(
        page.getByRole("link", { name: /^Found$/i }).first(),
        "/clubs/new",
        "Found CTA",
      );
      break;
    case "sessions":
      await mustBeVisible(page.getByRole("heading", { name: /^Sessions$/i }), "sessions heading");
      await mustBeVisible(
        page.getByRole("link", { name: /Host a session/i }),
        "Host a session CTA",
      );
      await mustHaveHref(
        page.getByRole("link", { name: /Host a session/i }),
        "/sessions/new",
        "Host a session CTA",
      );
      await mustBeVisible(
        page.getByRole("button", { name: /Filters/i }),
        "session Filters control",
      );
      break;
    case "admin":
      await mustBeVisible(page.getByRole("heading", { name: /Admin console/i }), "admin heading");
      await mustBeVisible(page.getByPlaceholder("Email"), "admin email field");
      await mustBeVisible(page.getByPlaceholder("Password"), "admin password field");
      await mustBeVisible(page.getByRole("button", { name: /^Sign in$/i }), "admin Sign in CTA");
      break;
    case "login":
      await mustBeVisible(page.getByRole("heading", { name: /Welcome back/i }), "login heading");
      await mustBeVisible(page.getByPlaceholder("Email"), "login email field");
      await mustBeVisible(page.getByPlaceholder("Password"), "login password field");
      await mustBeVisible(
        page.getByRole("button", { name: /^Sign in$/i }).last(),
        "login Sign in CTA",
      );
      break;
  }

  return failures;
}

test("@wave1 read-only surfaces render real contracts at requested viewports", async ({
  page,
}, testInfo) => {
  test.setTimeout(300_000);
  const observations: Observation[] = [];
  const failures: string[] = [];
  let current: Observation | undefined;

  page.on("console", (message) => {
    if (message.type() !== "error" || !current || isNoise(message.text())) return;
    current.consoleErrors.push(message.text());
  });
  page.on("requestfailed", (request) => {
    if (!current || isNoise(request.url())) return;
    current.requestFailures.push(`${request.method()} ${request.url()}`);
  });
  page.on("response", (response) => {
    if (!current || isNoise(response.url()) || response.status() < 400) return;
    const type = response.request().resourceType();
    const entry = `${response.status()} ${type} ${response.url()}`;
    if (type === "document" || response.status() >= 500) current.failures.push(entry);
    else current.backgroundFailures.push(entry);
  });

  for (const viewport of VIEWPORTS) {
    await page.setViewportSize({ width: viewport.width, height: viewport.height });
    for (const surface of SURFACES) {
      current = {
        route: surface.path,
        viewport: viewport.name,
        backgroundFailures: [],
        consoleErrors: [],
        requestFailures: [],
        failures: [],
      };
      let responseStatus: number | undefined;
      try {
        const response = await page.goto(absoluteUrl(surface.path), {
          waitUntil: "domcontentloaded",
          timeout: 60_000,
        });
        responseStatus = response?.status();
        await page.waitForTimeout(3_500);
        current.status = responseStatus;
        current.url = page.url();

        const metrics = await page.evaluate(() => {
          const visibleMains = [...document.querySelectorAll("main")].filter((element) => {
            const style = getComputedStyle(element);
            const rect = element.getBoundingClientRect();
            return (
              style.display !== "none" &&
              style.visibility !== "hidden" &&
              rect.width > 0 &&
              rect.height > 0
            );
          });
          return {
            clientWidth: document.documentElement.clientWidth,
            scrollWidth: document.documentElement.scrollWidth,
            mainCount: document.querySelectorAll("main").length,
            visibleMainCount: visibleMains.length,
            primaryNavCount: document.querySelectorAll('nav[aria-label="Primary"]').length,
            h1Count: document.querySelectorAll("h1").length,
            priceText: [...document.body.innerText.matchAll(/MYR\s*[0-9]+(?:\.[0-9]{2})?/gi)].map(
              (match) => match[0],
            ),
          };
        });
        Object.assign(current, metrics);

        if (responseStatus === undefined || responseStatus >= 400) {
          current.failures.push(`document status ${responseStatus ?? "missing"}`);
        }
        if ((metrics.scrollWidth ?? 0) > (metrics.clientWidth ?? 0) + 1) {
          current.failures.push(
            `horizontal overflow ${metrics.scrollWidth} > ${metrics.clientWidth}`,
          );
        }
        if ((metrics.visibleMainCount ?? 0) > 1) {
          current.failures.push(`multiple visible main landmarks: ${metrics.visibleMainCount}`);
        }
        if ((metrics.primaryNavCount ?? 0) > 1) {
          current.failures.push(
            `duplicate Primary navigation landmarks: ${metrics.primaryNavCount}`,
          );
        }
        current.failures.push(...(await checkSurface(page, surface)));
      } catch (error) {
        current.status = responseStatus;
        current.url = page.url();
        current.failures.push(String(error));
      } finally {
        const screenshotPath = testInfo.outputPath(
          `screenshots/${surface.name}-${viewport.name}.png`,
        );
        await page.screenshot({ path: screenshotPath, fullPage: false }).catch((error) => {
          current?.failures.push(`screenshot: ${String(error)}`);
        });
        observations.push(current);
        failures.push(
          ...current.failures.map((failure) => `${surface.path} @ ${viewport.name}: ${failure}`),
        );
        current = undefined;
      }
    }
  }

  await testInfo.attach("wave1-ux-measurements", {
    body: Buffer.from(JSON.stringify({ baseUrl: BASE_URL, observations }, null, 2)),
    contentType: "application/json",
  });
  console.log(`WAVE1_UX_BASE=${BASE_URL}`);
  console.log(`WAVE1_UX_OBSERVATIONS=${JSON.stringify(observations)}`);
  console.log(`WAVE1_UX_FAILURES=${JSON.stringify(failures)}`);
  if (failures.length > 0) throw new Error(failures.join("\n"));
});

test("@wave1 read-only back and checkout login preserve returnTo", async ({ page }, testInfo) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 375, height: 812 });
  const failures: string[] = [];

  await page.goto(absoluteUrl("/store"), { waitUntil: "domcontentloaded", timeout: 60_000 });
  await page.waitForTimeout(2_500);
  await page.goto(absoluteUrl("/cart"), { waitUntil: "domcontentloaded", timeout: 60_000 });
  await page.waitForTimeout(2_500);
  const back = page.getByRole("button", { name: "Back" });
  if (!(await visible(page, back)) || !(await back.isEnabled().catch(() => false))) {
    failures.push("cart Back control is not visible and enabled");
  } else {
    await back.click();
    await page.waitForTimeout(1_000);
    if (!new URL(page.url()).pathname.endsWith("/store"))
      failures.push(`Back returned to ${page.url()}`);
  }

  await page.goto(absoluteUrl("/checkout"), { waitUntil: "domcontentloaded", timeout: 60_000 });
  await page.waitForTimeout(2_500);
  const login = page.getByRole("link", { name: /^Sign in$/i });
  const loginHref = await login
    .first()
    .getAttribute("href")
    .catch(() => null);
  if (loginHref !== "/login?redirect=%2Fcheckout") {
    failures.push(`checkout Sign in href was ${loginHref ?? "missing"}`);
  }
  if (loginHref) {
    await page.goto(absoluteUrl(loginHref), { waitUntil: "domcontentloaded", timeout: 60_000 });
    await page.waitForTimeout(2_500);
    if (!page.url().includes("/login?redirect=%2Fcheckout"))
      failures.push(`login URL lost returnTo: ${page.url()}`);
    if (!(await visible(page, page.getByPlaceholder("Email"))))
      failures.push("login email field is not usable");
    if (!(await visible(page, page.getByPlaceholder("Password"))))
      failures.push("login password field is not usable");
  }

  await page.screenshot({
    path: testInfo.outputPath("screenshots/checkout-login-returnTo.png"),
    fullPage: false,
  });
  await testInfo.attach("wave1-ux-navigation", {
    body: Buffer.from(
      JSON.stringify({ backUrl: page.url(), checkoutLoginHref: loginHref }, null, 2),
    ),
    contentType: "application/json",
  });
  console.log(`WAVE1_UX_NAV_FAILURES=${JSON.stringify(failures)}`);
  if (failures.length > 0) throw new Error(failures.join("\n"));
});
