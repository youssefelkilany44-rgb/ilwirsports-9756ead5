/**
 * Playwright helper: auto-export the in-browser redirect audit ring
 * buffer (`window.__authRedirectLog__`) as a test attachment whenever an
 * admin redirect test fails.
 *
 * Usage in a spec:
 *
 *   import { attachRedirectLogOnFailure } from "./_helpers/auth-redirect-log";
 *   test.afterEach(attachRedirectLogOnFailure);
 *
 * The helper is a no-op on passing tests and never throws if the page
 * is already closed or the log is not present.
 */
import type { Page, TestInfo } from "@playwright/test";

export async function exportRedirectLog(page: Page): Promise<unknown[]> {
  try {
    if (page.isClosed()) return [];
    const log = await page.evaluate(() => {
      try {
        return (window as any).__authRedirectLog__ ?? [];
      } catch {
        return [];
      }
    });
    return Array.isArray(log) ? log : [];
  } catch {
    return [];
  }
}

/**
 * `test.afterEach`-compatible hook. Attaches the redirect ring buffer
 * to the failing test as `auth-redirect-log.json`.
 */
export async function attachRedirectLogOnFailure(
  { page }: { page: Page },
  testInfo: TestInfo,
): Promise<void> {
  if (testInfo.status === testInfo.expectedStatus) return;
  const log = await exportRedirectLog(page);
  await testInfo.attach("auth-redirect-log.json", {
    body: JSON.stringify(
      {
        test: testInfo.title,
        file: testInfo.file,
        status: testInfo.status,
        url: page.isClosed() ? null : page.url(),
        entries: log,
      },
      null,
      2,
    ),
    contentType: "application/json",
  });
  // Also dump to stdout so the chain is visible inline in CI logs.
  // eslint-disable-next-line no-console
  console.log(
    `[auth-redirect-log] ${testInfo.title} (${log.length} entries):\n` +
      JSON.stringify(log, null, 2),
  );
}
