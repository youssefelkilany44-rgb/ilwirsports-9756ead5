// QA admin-session diagnostic. Visiting admin login with a valid session may
// write a login-audit row. No credentials, token or message body are saved.
import { execFileSync } from "node:child_process";
import { chromium } from "@playwright/test";

const base = process.env.PR15_BROWSER_BASE_URL;
if (base !== "https://ilwirsports.app")
  throw new Error("This QA-token diagnostic is restricted to the published domain");
const orderId = "198b5947-2df1-4ccc-baab-cd6194e66bdc"; // Owned sandbox QA order.
const versionResponse = await fetch(`${base}/version.json`, { signal: AbortSignal.timeout(15000) });
if (!versionResponse.ok) throw new Error(`Version preflight HTTP ${versionResponse.status}`);
const { build } = await versionResponse.json();
if (process.env.PR15_EXPECTED_SHA && build !== process.env.PR15_EXPECTED_SHA)
  throw new Error("Deployed build does not match the expected source commit");
const browser = await chromium.launch({
  executablePath:
    process.env.PR15_CHROME_PATH || "C:/Program Files/Google/Chrome/Application/chrome.exe",
  headless: true,
});
async function detailState(page) {
  const state = page.locator('[data-testid^="admin-order-detail-"]').first();
  if (await state.count()) return state.getAttribute("data-testid");
  return page.evaluate(() => ({
    adminShell: !!document.querySelector('[data-protected-shell="admin"]'),
    bootLoading: !!document.querySelector('[data-testid="auth-boot-loading"]'),
    adminUnavailable: document.body.innerText.includes("Admin unavailable"),
  }));
}
try {
  let adminAuth;
  for (const role of ["admin", "member"]) {
    const args = [
      "scripts/qa-auth.mjs",
      "--json",
      ...(role === "member" ? ["--role", "member"] : []),
    ];
    const minted = JSON.parse(execFileSync(process.execPath, args, { encoding: "utf8" }));
    const jwt = JSON.parse(Buffer.from(minted.access_token.split(".")[1], "base64url").toString());
    const key = `sb-${new URL(jwt.iss).hostname.split(".")[0]}-auth-token`;
    const session = {
      access_token: minted.access_token,
      token_type: "bearer",
      expires_in: 3600,
      expires_at: jwt.exp,
      refresh_token: "",
      user: { id: minted.user_id },
    };
    if (role === "admin") adminAuth = { key, session };
    const context = await browser.newContext();
    try {
      const page = await context.newPage();
      await page.goto(`${base}/admin/login`, { waitUntil: "domcontentloaded", timeout: 45000 });
      await page.evaluate(
        ({ key, session, origin }) => {
          if (location.origin !== origin || window.top !== window)
            throw new Error("Unexpected QA origin");
          localStorage.setItem(key, JSON.stringify(session));
        },
        { key, session, origin: base },
      );
      for (const route of ["/admin/orders", "/admin/support"]) {
        const response = await page.goto(`${base}${route}`, {
          waitUntil: "domcontentloaded",
          timeout: 45000,
        });
        await page.waitForTimeout(3000);
        const state = await page.evaluate(() => ({
          adminShell: !!document.querySelector('[data-protected-shell="admin"]'),
          bootLoading: !!document.querySelector('[data-testid="auth-boot-loading"]'),
        }));
        console.log(
          JSON.stringify({
            build: build || "unknown",
            role,
            route,
            http: response?.status(),
            final: new URL(page.url()).pathname,
            ...state,
          }),
        );
      }
      if (role === "admin") {
        const detail = await page.goto(`${base}/admin/orders/${orderId}`, {
          waitUntil: "domcontentloaded",
          timeout: 45000,
        });
        await page.waitForTimeout(3000);
        console.log(
          JSON.stringify({
            build: build || "unknown",
            role,
            route: "/admin/orders/$id",
            navigation: "direct",
            http: detail?.status(),
            final: new URL(page.url()).pathname.replace(orderId, "$id"),
            loginForm: (await page.locator('input[type="password"]:visible').count()) > 0,
            detailHeading: (await page.getByRole("heading", { name: /Order #/i }).count()) > 0,
            detailState: await detailState(page),
          }),
        );
        await page.reload({ waitUntil: "domcontentloaded" });
        await page.waitForTimeout(3000);
        console.log(
          JSON.stringify({
            build: build || "unknown",
            role,
            route: "/admin/orders/$id",
            navigation: "refresh",
            final: new URL(page.url()).pathname.replace(orderId, "$id"),
            loginForm: (await page.locator('input[type="password"]:visible').count()) > 0,
            detailHeading: (await page.getByRole("heading", { name: /Order #/i }).count()) > 0,
            detailState: await detailState(page),
          }),
        );
        await page.goto(`${base}/admin/support`, { waitUntil: "domcontentloaded" });
        await page.waitForTimeout(3000);
      }
      if (role === "admin" && new URL(page.url()).pathname === "/admin/support") {
        const link = page.locator('a[href="/admin/orders"]').first();
        if (await link.count()) {
          await link.click();
          await page.waitForTimeout(3000);
          console.log(
            JSON.stringify({
              build: build || "unknown",
              role,
              route: "/admin/orders",
              navigation: "client-link-from-support",
              final: new URL(page.url()).pathname,
              adminShell: (await page.locator('[data-protected-shell="admin"]').count()) > 0,
              loginForm: (await page.locator('input[type="password"]:visible').count()) > 0,
              ordersHeading:
                (await page.getByRole("heading", { name: "Orders", exact: true }).count()) > 0,
              retryableError:
                (await page.getByText(/Could not load|Something went wrong/i).count()) > 0,
            }),
          );
          const search = page.getByRole("searchbox", { name: "Search orders" });
          if (await search.count()) {
            await search.fill("198b5947");
            await page.waitForTimeout(1000);
            console.log(
              JSON.stringify({
                build: build || "unknown",
                role,
                route: "/admin/orders",
                search: "sandbox-reference-prefix",
                matchVisible: (await page.getByText(/198b5947/i).count()) > 0,
                exactFixtureLink:
                  (await page.locator(`a[href="/admin/orders/${orderId}"]`).count()) > 0,
                noMatches: (await page.getByText(/No orders match/i).count()) > 0,
                retryableError:
                  (await page.getByText(/Could not load|Something went wrong/i).count()) > 0,
              }),
            );
          }
        }
      }
      if (role === "admin") {
        await page.goto(
          `${base}/admin/login?redirect=${encodeURIComponent(`/admin/orders/${orderId}`)}`,
          {
            waitUntil: "domcontentloaded",
            timeout: 45000,
          },
        );
        await page.waitForTimeout(3000);
        console.log(
          JSON.stringify({
            build: build || "unknown",
            role,
            route: "/admin/orders/$id",
            navigation: "auth-return",
            final: new URL(page.url()).pathname.replace(orderId, "$id"),
            loginForm: (await page.locator('input[type="password"]:visible').count()) > 0,
            detailHeading: (await page.getByRole("heading", { name: /Order #/i }).count()) > 0,
            detailState: await detailState(page),
          }),
        );
      }
    } finally {
      await context.close();
    }
  }
  const anonymous = await browser.newContext();
  try {
    const page = await anonymous.newPage();
    await page.goto(`${base}/admin/orders`, { waitUntil: "domcontentloaded" });
    await page.waitForTimeout(3000);
    console.log(
      JSON.stringify({
        build: build || "unknown",
        role: "signed-out",
        route: "/admin/orders",
        final: new URL(page.url()).pathname,
        loginForm: (await page.locator('input[type="password"]:visible').count()) > 0,
      }),
    );
  } finally {
    await anonymous.close();
  }
  const expired = await browser.newContext();
  try {
    const page = await expired.newPage();
    await page.goto(`${base}/admin/login`, { waitUntil: "domcontentloaded" });
    await page.evaluate(({ key, session }) => {
      localStorage.setItem(key, JSON.stringify({ ...session, expires_at: 1 }));
    }, adminAuth);
    await page.goto(`${base}/admin/orders`, { waitUntil: "domcontentloaded" });
    await page.waitForTimeout(3000);
    console.log(
      JSON.stringify({
        build: build || "unknown",
        role: "simulated-expired-without-refresh",
        route: "/admin/orders",
        final: new URL(page.url()).pathname,
        loginForm: (await page.locator('input[type="password"]:visible').count()) > 0,
        adminShell: (await page.locator('[data-protected-shell="admin"]').count()) > 0,
      }),
    );
  } finally {
    await expired.close();
  }
} finally {
  await browser.close();
}
