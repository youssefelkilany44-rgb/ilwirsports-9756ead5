/**
 * Phase D, D10/D4 — re-probe the denied sample with a long settle and content
 * signals, because the first pass at 4.5 s mislabelled still-loading pages as
 * leaks. A real leak means: the URL stays inside /admin, the admin shell
 * renders, and the page shows data — not merely "no denial text yet".
 */
import { chromium } from "playwright";
import { existsSync } from "node:fs";
import { join } from "node:path";

const baseUrl = (process.argv[2] ?? "https://ilwirsports.app").replace(/\/+$/, "");
const SYSTEM_CHROME = "C:/Program Files/Google/Chrome/Application/chrome.exe";
const launchOptions = { headless: true };
if (existsSync(SYSTEM_CHROME)) launchOptions.executablePath = SYSTEM_CHROME;

const PATHS = [
  "/admin/users",
  "/admin/roles",
  "/admin/permissions-test",
  "/admin/authorization-outcomes",
  "/admin/auth-email-diagnostics",
  "/admin/debug-panel",
  "/admin/payments",
  "/admin/audit-log",
  "/admin/client-errors",
  "/admin/dm-security",
  "/admin/xp-audit",
  "/admin/import-verify",
];

const browser = await chromium.launch(launchOptions);

for (const file of ["player_f.json", "qa_store_mgr.json"]) {
  const context = await browser.newContext({ storageState: join("D:/qa-auth", file) });
  const page = await context.newPage();
  console.log(`\n########## ${file} ##########`);
  for (const path of PATHS) {
    await page.goto(`${baseUrl}${path}`, { waitUntil: "domcontentloaded" });
    await page.waitForTimeout(11000);
    const text = (await page.evaluate(() => document.body?.innerText ?? "")).replace(/\n{2,}/g, "\n");
    const finalUrl = page.url();
    const inAdmin = finalUrl.includes("/admin");
    const onLogin = finalUrl.includes("/admin/login");
    const deniedText = /access denied|admin role required|not authoriz|permission denied|forbidden/i.test(text);
    const crashed = /something went wrong|we'?ve logged the error/i.test(text);
    const shell = /OPERATIONS[\s\S]{0,80}OVERVIEW/i.test(text) || /ILWIR Admin/i.test(text);
    const emails = [...new Set(text.match(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g) ?? [])];
    const money = (text.match(/\b(MYR|RM)\s?\d/gi) ?? []).length;
    const rows = (text.match(/\b[A-Za-z0-9_-]{8,}\b/g) ?? []).length;
    const verdict = onLogin
      ? "LOGIN"
      : !inAdmin
        ? "REDIRECTED-AWAY"
        : deniedText
          ? "DENIED-NOTICE"
          : crashed
            ? "CRASH"
            : shell
              ? "SHELL-RENDERED"
              : "UNKNOWN";
    console.log(
      `  ${path.padEnd(36)} ${verdict.padEnd(16)} url=${finalUrl.replace(baseUrl, "")} len=${text.length} emails=${emails.length} money=${money} ids=${rows}`,
    );
  }
  await context.close();
}
await browser.close();
