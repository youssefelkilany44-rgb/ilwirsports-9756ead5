// Read-only admin-session diagnostic. No credentials, token, customer data or
// support message content are printed or saved. Explicit target required.
import { execFileSync } from "node:child_process";
import { chromium } from "@playwright/test";

const base = process.env.PR15_BROWSER_BASE_URL;
if (base !== "https://ilwirsports.app")
  throw new Error("This QA-token diagnostic is restricted to https://ilwirsports.app");
const versionResponse = await fetch(`${base}/version.json`, { signal: AbortSignal.timeout(15000) });
if (!versionResponse.ok) throw new Error(`Version preflight HTTP ${versionResponse.status}`);
const { build } = await versionResponse.json();
const browser = await chromium.launch({
  executablePath:
    process.env.PR15_CHROME_PATH || "C:/Program Files/Google/Chrome/Application/chrome.exe",
  headless: true,
});
try {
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
          restricted: document.body.innerText.includes("Restricted area"),
          staffChip: document.body.innerText.includes("Staff"),
          loginForm: !!document.querySelector('input[type="password"]'),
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
              restricted: (await page.getByText("Restricted area", { exact: true }).count()) > 0,
              loginForm: (await page.locator('input[type="password"]').count()) > 0,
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
                noMatches: (await page.getByText(/No orders match/i).count()) > 0,
                retryableError:
                  (await page.getByText(/Could not load|Something went wrong/i).count()) > 0,
              }),
            );
          }
        }
      }
    } finally {
      await context.close();
    }
  }
} finally {
  await browser.close();
}
