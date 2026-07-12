import { expect, test } from "@playwright/test";
import { collectHydrationConsoleErrors } from "./_helpers/console-hydration";

/**
 * Lightweight accessibility audit for /gallery — runs in-page checks that
 * don't require axe-core:
 *  - no nested interactive elements (button/a/select inside button/a)
 *  - every icon-only button has an accessible name (aria-label / title /
 *    visible text)
 *  - every <img> has an alt attribute (empty string is OK = decorative)
 *  - exactly one <main> landmark
 *  - no console hydration warnings
 *
 * Skipped without auth creds because /gallery is in _authenticated/.
 */

const GALLERY_E2E = {
  email: process.env.GALLERY_E2E_EMAIL ?? process.env.E2E_EMAIL,
  password: process.env.GALLERY_E2E_PASSWORD ?? process.env.E2E_PASSWORD,
};

test.describe("gallery accessibility audit", () => {
  test.skip(!GALLERY_E2E.email || !GALLERY_E2E.password, "GALLERY_E2E creds not set");

  test("/gallery passes baseline a11y checks", async ({ page }) => {
    const probe = collectHydrationConsoleErrors(page);

    await page.goto("/auth");
    await page.getByLabel(/email/i).first().fill(GALLERY_E2E.email!);
    await page
      .getByLabel(/password/i)
      .first()
      .fill(GALLERY_E2E.password!);
    await page
      .getByRole("button", { name: /sign in|log in|continue/i })
      .first()
      .click();
    await page.waitForURL((u) => !u.pathname.startsWith("/auth"), { timeout: 15_000 });

    await page.goto("/gallery");
    await page.waitForLoadState("networkidle");

    const report = await page.evaluate(() => {
      const INTERACTIVE = ["button", "a", "select", "textarea", "input"];
      const nested: string[] = [];
      document.querySelectorAll(INTERACTIVE.join(",")).forEach((el) => {
        const ancestor = el.parentElement?.closest(INTERACTIVE.join(","));
        if (ancestor && ancestor !== el) {
          nested.push(`${ancestor.tagName.toLowerCase()} > ${el.tagName.toLowerCase()}`);
        }
      });

      const unnamedButtons: string[] = [];
      document.querySelectorAll("button").forEach((b) => {
        const text = (b.textContent ?? "").trim();
        const label =
          b.getAttribute("aria-label") ??
          b.getAttribute("aria-labelledby") ??
          b.getAttribute("title");
        if (!text && !label) {
          unnamedButtons.push(b.outerHTML.slice(0, 120));
        }
      });

      const imgsMissingAlt: string[] = [];
      document.querySelectorAll("img").forEach((img) => {
        if (!img.hasAttribute("alt")) imgsMissingAlt.push(img.src.slice(0, 120));
      });

      const mainCount = document.querySelectorAll("main").length;

      return { nested, unnamedButtons, imgsMissingAlt, mainCount };
    });

    expect(report.nested, `nested interactive: ${report.nested.join(", ")}`).toEqual([]);
    expect(
      report.unnamedButtons,
      `icon-only buttons without name:\n${report.unnamedButtons.join("\n")}`,
    ).toEqual([]);
    expect(report.imgsMissingAlt, `imgs without alt:\n${report.imgsMissingAlt.join("\n")}`).toEqual(
      [],
    );
    expect(report.mainCount, "expected exactly one <main> landmark").toBe(1);
    expect(probe.errors, probe.errors.join("\n")).toEqual([]);
  });
});
