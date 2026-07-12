/**
 * E2E for the /admin/seo-dispatch "TEST SEO DISPATCH" button.
 *
 * Two modes:
 *  - When the admin gate redirects (no auth session), the spec is skipped
 *    rather than failing — keeping the harness green in environments
 *    without seeded staff credentials.
 *  - Otherwise we intercept POST /api/public/seo-dispatch and assert both
 *    the success UI (run URL + run id link visible) and the failure UI
 *    (red error + debug JSON expandable) render correctly.
 */
import { test, expect } from "@playwright/test";

const DISPATCH_URL = "**/api/public/seo-dispatch";

async function gotoOrSkip(page: import("@playwright/test").Page) {
  await page.goto("/admin/seo-dispatch");
  await page.waitForLoadState("networkidle");
  if (!page.url().includes("/admin/seo-dispatch")) {
    test.skip(true, "admin gate redirected — no staff session in this environment");
  }
}

test.describe("/admin/seo-dispatch — TEST SEO DISPATCH button", () => {
  test("renders run URL + id on success", async ({ page }) => {
    // Stub GET so the input editor + CSRF token are deterministic.
    await page.route(DISPATCH_URL, async (route) => {
      if (route.request().method() === "GET") {
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          headers: { "set-cookie": "seo_csrf=test-token; Path=/; SameSite=Strict" },
          body: JSON.stringify({
            ok: true,
            env: {
              githubToken: true,
              githubRepository: true,
              repoSource: "GITHUB_REPOSITORY",
              seoDispatchKey: true,
              seoDispatchKeyReason: null,
            },
            repo: "ilwir/test",
            ref: "main",
            workflow: "seo.yml",
            workflowOk: true,
            dispatchOk: true,
            allowedInputs: ["only"],
            inputSchema: [
              {
                name: "only",
                type: "string",
                required: false,
                description: "comma allowlist",
                default: "",
                options: null,
              },
            ],
            csrfToken: "test-token",
            throttle: { limit: 5, windowMs: 60000 },
          }),
        });
      }
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          ok: true,
          attempts: 1,
          repo: "ilwir/test",
          workflow: "seo.yml",
          ref: "main",
          runUrl: "https://github.com/ilwir/test/actions/runs/12345",
          runId: 12345,
          runName: "seo.yml",
          status: "queued",
        }),
      });
    });

    await gotoOrSkip(page);
    await page.getByTestId("dispatch-key").fill("ilwir-seo-dispatch-test-key-1234");
    await page.getByTestId("run-dispatch").click();

    await expect(page.getByTestId("dispatch-success")).toBeVisible();
    const runUrl = page.getByTestId("run-url");
    await expect(runUrl).toHaveAttribute("href", /github\.com\/.+\/actions\/runs\/12345/);
    await expect(page.getByTestId("run-id")).toHaveText("12345");
  });

  test("renders failure UI with expandable debug JSON", async ({ page }) => {
    await page.route(DISPATCH_URL, async (route) => {
      if (route.request().method() === "GET") {
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            ok: false,
            env: {
              githubToken: true,
              githubRepository: true,
              repoSource: "GITHUB_REPOSITORY",
              seoDispatchKey: true,
              seoDispatchKeyReason: null,
            },
            repo: "ilwir/test",
            ref: "main",
            workflow: "seo.yml",
            workflowOk: true,
            dispatchOk: true,
            allowedInputs: ["only"],
            inputSchema: [
              {
                name: "only",
                type: "string",
                required: false,
                description: null,
                default: "",
                options: null,
              },
            ],
            csrfToken: "test-token",
            throttle: { limit: 5, windowMs: 60000 },
          }),
        });
      }
      return route.fulfill({
        status: 502,
        contentType: "application/json",
        body: JSON.stringify({
          ok: false,
          stage: "dispatch",
          error: "GitHub dispatch failed (404)",
          attempts: 1,
          diagnostic: {
            repo: "ilwir/test",
            workflow: "seo.yml",
            ref: "main",
            request: { method: "POST", url: "https://api.github.com/.../dispatches" },
            response: {
              status: 404,
              tokenScopes: "(none / fine-grained PAT)",
              rateRemaining: "4999",
              githubRequestId: "ABCD:1234",
            },
          },
        }),
      });
    });

    await gotoOrSkip(page);
    await page.getByTestId("dispatch-key").fill("ilwir-seo-dispatch-test-key-1234");
    await page.getByTestId("run-dispatch").click();

    const err = page.getByTestId("dispatch-error");
    await expect(err).toBeVisible();
    await expect(err).toContainText("GitHub dispatch failed (404)");
    await expect(err).toContainText("stage: dispatch");

    await page.getByTestId("toggle-debug").click();
    const debug = page.getByTestId("debug-json");
    await expect(debug).toBeVisible();
    await expect(debug).toContainText("githubRequestId");
    await expect(debug).toContainText("rateRemaining");
  });
});
