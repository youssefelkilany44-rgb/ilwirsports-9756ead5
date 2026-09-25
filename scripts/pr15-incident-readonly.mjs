// Bounded live diagnostic. Normal QA login only; no customer data/body capture,
// HAR, screenshots, service key, production writes or acceptance claims.
import { chromium } from "@playwright/test";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
const base = "https://ilwirsports.app";
if (process.argv.includes("--auth-health")) {
  const env = readFileSync(".env", "utf8");
  const value = (key) => env.match(new RegExp(`^${key}\\s*=\\s*["']?([^"'\\r\\n]+)`, "m"))?.[1];
  const endpoint = `${value("VITE_SUPABASE_URL")}/auth/v1/health`;
  const start = Date.now();
  try {
    const r = await fetch(endpoint, {
      headers: { apikey: value("VITE_SUPABASE_PUBLISHABLE_KEY") },
      signal: AbortSignal.timeout(15000),
    });
    console.log(
      JSON.stringify({
        at: new Date().toISOString(),
        endpoint,
        status: r.status,
        duration_ms: Date.now() - start,
        request_id:
          r.headers.get("sb-request-id") ??
          r.headers.get("x-request-id") ??
          r.headers.get("cf-ray"),
      }),
    );
  } catch {
    console.log(
      JSON.stringify({
        endpoint,
        duration_ms: Date.now() - start,
        failure: "bounded_timeout_or_network_failure",
      }),
    );
  }
  process.exit(0);
}
const browser = await chromium.launch({
  executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe",
  headless: true,
});
const context = await browser.newContext();
const page = await context.newPage();
const started = new Map();
const cleanPath = (value) => {
  const url = new URL(value);
  return url.origin + url.pathname.replace(/[0-9a-f]{8}-[0-9a-f-]{27}/gi, "[id]");
};
page.on("request", (request) => started.set(request, Date.now()));
page.on("response", async (response) => {
  const request = response.request();
  if (!["fetch", "xhr"].includes(request.resourceType()) && response.status() < 400) return;
  const headers = response.headers();
  console.log(
    JSON.stringify({
      at: new Date().toISOString(),
      method: request.method(),
      endpoint: cleanPath(response.url()),
      status: response.status(),
      duration_ms: Date.now() - started.get(request),
      request_id: headers["x-request-id"] ?? headers["sb-request-id"] ?? headers["cf-ray"] ?? null,
    }),
  );
});
page.on("requestfailed", (request) =>
  console.log(
    JSON.stringify({
      endpoint: cleanPath(request.url()),
      duration_ms: Date.now() - started.get(request),
      failure: request.failure()?.errorText,
    }),
  ),
);
page.on("pageerror", (error) =>
  console.log(
    JSON.stringify({
      exception: error.name,
      signature:
        /Cannot read.*?(?:undefined|null)/.exec(error.message)?.[0] ??
        (/upstream request timeout/i.test(error.message)
          ? "upstream request timeout"
          : "unclassified_exception"),
      frame: error.stack
        ?.split("\n")
        .find((line) => line.includes("/assets/"))
        ?.replace(/\?.*?(?=:\d|\))/g, ""),
    }),
  ),
);
try {
  const response = await fetch(`${base}/version.json`, { signal: AbortSignal.timeout(15000) });
  const version = await response.json();
  console.log(JSON.stringify({ deployed_build: version.build ?? "unknown" }));
  await page.goto(`${base}/login`, { waitUntil: "domcontentloaded", timeout: 20000 });
  await page.locator('input[type="email"]:visible').first().waitFor({ timeout: 15000 });
  const vault = readFileSync(
    resolve(process.env.USERPROFILE, ".secrets_vault/testsprite-accounts.md"),
    "utf8",
  );
  const emails = [...vault.matchAll(/email\s*:\s*(\S+@\S+)/gi)].map((m) => m[1]);
  const passwords = [...vault.matchAll(/password\s*:\s*(\S+)/gi)].map((m) => m[1]);
  const index = emails.findIndex((email) => email.includes("qa-member"));
  if (index < 0 || !passwords[index]) throw new Error("qa_credentials_unavailable");
  await page.locator('input[type="email"]:visible').first().fill(emails[index]);
  await page.locator('input[type="password"]:visible').first().fill(passwords[index]);
  const auth = page.waitForResponse((r) => r.url().includes("/auth/v1/token"), { timeout: 20000 });
  await page
    .locator("form")
    .filter({ has: page.locator('input[type="password"]:visible') })
    .getByRole("button", { name: "Sign in", exact: true })
    .click();
  const authResponse = await auth;
  console.log(JSON.stringify({ normal_login_http: authResponse.status() }));
  if (authResponse.ok()) {
    await page.waitForURL((url) => url.pathname !== "/login", { timeout: 15000 });
    await page.goto(`${base}/deen`, { waitUntil: "domcontentloaded", timeout: 20000 });
    await page.waitForTimeout(12000);
    console.log(
      JSON.stringify({
        deen_path: new URL(page.url()).pathname,
        error_boundary: (await page.getByText(/something went wrong/i).count()) > 0,
      }),
    );
  }
} catch (error) {
  console.log(
    JSON.stringify({
      diagnostic_stopped: error.name,
      reason: /timeout/i.test(error.message) ? "bounded_timeout" : "precondition_failed",
    }),
  );
} finally {
  await context.close();
  await browser.close();
}
