import { test, expect } from "@playwright/test";

/**
 * /admin/qr — Jersey QR section smoke.
 *
 * Verifies:
 *  - canvas renders (non-blank ImageData)
 *  - changing EC level / colors mutates the canvas pixels
 *  - PNG download with chosen size produces a file using `<size>px` filename
 *  - SVG download triggers an .svg file
 *  - no console errors during interaction
 *
 * Requires an admin-authenticated storage state; skipped otherwise so the
 * spec is safe to run as a smoke gate on PRs.
 */
const STORAGE = process.env.ADMIN_STORAGE_STATE;

async function canvasHash(page: import("@playwright/test").Page) {
  return await page.evaluate(() => {
    const c = document.querySelector<HTMLCanvasElement>('[data-testid="jersey-qr-canvas"]');
    if (!c) return "missing";
    const ctx = c.getContext("2d");
    if (!ctx) return "no-ctx";
    const d = ctx.getImageData(0, 0, c.width, c.height).data;
    // Sample 200 evenly-spaced bytes for a stable fingerprint.
    let h = 0;
    const step = Math.max(1, Math.floor(d.length / 200));
    for (let i = 0; i < d.length; i += step) h = (h * 31 + d[i]) | 0;
    return String(h);
  });
}

test.describe("/admin/qr — Jersey QR section", () => {
  test.skip(!STORAGE, "Set ADMIN_STORAGE_STATE to run this smoke test");

  test("renders, reacts to EC + color changes, downloads PNG/SVG", async ({ browser }) => {
    const ctx = await browser.newContext({ storageState: STORAGE });
    const page = await ctx.newPage();

    const consoleErrors: string[] = [];
    page.on("console", (m) => m.type() === "error" && consoleErrors.push(m.text()));
    page.on("pageerror", (e) => consoleErrors.push(`pageerror: ${e.message}`));

    await page.goto("/admin/qr", { waitUntil: "domcontentloaded" });

    const canvas = page.locator('[data-testid="jersey-qr-canvas"]');
    await expect(canvas).toBeVisible({ timeout: 10_000 });

    // Wait until the canvas has non-empty pixels.
    await expect.poll(async () => await canvasHash(page), { timeout: 10_000 }).not.toBe("0");
    const initialHash = await canvasHash(page);
    expect(initialHash).not.toBe("0");

    // Change EC level to L → preview must change.
    await page.getByRole("radio", { name: /Error correction level L/i }).check();
    await expect.poll(async () => await canvasHash(page)).not.toBe(initialHash);

    // Change foreground color → preview must change again.
    const afterEc = await canvasHash(page);
    await page.getByLabel("Foreground color hex value").fill("#ff0066");
    await expect.poll(async () => await canvasHash(page)).not.toBe(afterEc);

    // PNG download at 1024px.
    await page.getByRole("radio", { name: /Download size 1024 pixels/i }).check();
    const [pngDownload] = await Promise.all([
      page.waitForEvent("download"),
      page.locator("#download-png-btn").click(),
    ]);
    expect(pngDownload.suggestedFilename()).toBe("ilwir-jersey-qr-1024px.png");

    // SVG download — at 1024px, downloaded SVG must include width="1024".
    const [svgDownload] = await Promise.all([
      page.waitForEvent("download"),
      page.locator("#download-svg-btn").click(),
    ]);
    expect(svgDownload.suggestedFilename()).toBe("ilwir-jersey-qr-1024px.svg");
    const svgPath = await svgDownload.path();
    const fs = await import("node:fs/promises");
    const svgText = await fs.readFile(svgPath!, "utf8");
    expect(svgText).toMatch(/<svg[^>]*\swidth="1024"/);
    expect(svgText).toMatch(/<svg[^>]*\sheight="1024"/);

    // Try 256 as well to prove size is reflected, not hard-coded.
    await page.getByRole("radio", { name: /Download size 256 pixels/i }).check();
    const [svgSmall] = await Promise.all([
      page.waitForEvent("download"),
      page.locator("#download-svg-btn").click(),
    ]);
    expect(svgSmall.suggestedFilename()).toBe("ilwir-jersey-qr-256px.svg");
    const smallText = await fs.readFile((await svgSmall.path())!, "utf8");
    expect(smallText).toMatch(/<svg[^>]*\swidth="256"/);

    // Error alert: force the preview render to fail by making getContext
    // return null for the jersey canvas, then mutate an input to retrigger
    // the effect. The alert must appear, then disappear after we unset the
    // override and change another input.
    await page.evaluate(() => {
      const proto = HTMLCanvasElement.prototype as any;
      proto.__origGetContext = proto.getContext;
      (window as any).__jerseyQrFail = true;
      proto.getContext = function (...args: any[]) {
        if ((window as any).__jerseyQrFail && this.dataset?.testid === "jersey-qr-canvas") {
          return null;
        }
        return proto.__origGetContext.apply(this, args);
      };
    });
    await page.getByLabel("Foreground color hex value").fill("#112233");
    const alert = page.locator('[data-testid="jersey-qr-error"]');
    await expect(alert).toBeVisible({ timeout: 5_000 });
    await expect(alert).toHaveAttribute("role", "alert");

    await page.evaluate(() => {
      (window as any).__jerseyQrFail = false;
    });
    await page.getByLabel("Foreground color hex value").fill("#445566");
    await expect(alert).toBeHidden({ timeout: 5_000 });

    // No console errors during the run (warnings from forced failure are fine).
    const meaningful = consoleErrors.filter(
      (e) => !/favicon|manifest|net::ERR_BLOCKED_BY_CLIENT|jersey-qr/i.test(e),
    );
    expect(meaningful, `console errors:\n${meaningful.join("\n")}`).toEqual([]);

    await ctx.close();
  });

  test("variants, modes, crest, print sheet, quiet zone, size matrix", async ({ browser }) => {
    const ctx = await browser.newContext({ storageState: STORAGE });
    const page = await ctx.newPage();
    const consoleErrors: string[] = [];
    page.on("console", (m) => m.type() === "error" && consoleErrors.push(m.text()));
    page.on("pageerror", (e) => consoleErrors.push(`pageerror: ${e.message}`));
    await page.goto("/admin/qr", { waitUntil: "domcontentloaded" });

    const canvas = page.locator('[data-testid="jersey-qr-canvas"]');
    await expect(canvas).toBeVisible({ timeout: 10_000 });

    const tabs = page.locator('[data-testid="qr-variant-tabs"] [role="tab"]');
    await expect(tabs).toHaveCount(5);
    for (const label of ["Event QR", "Club QR", "Invite QR", "Store QR", "Jersey QR"]) {
      await page.getByRole("tab", { name: label }).click();
      await expect(page.getByRole("tab", { name: label })).toHaveAttribute("aria-selected", "true");
    }

    await page.getByLabel("Premium mode king").check();
    await expect(page.locator('[data-testid="qr-king-crown"]')).toBeVisible();
    await page.getByLabel("Premium mode legend").check();
    await expect(page.locator('[data-testid="qr-legend-wings"]')).toBeVisible();
    await page.getByLabel("Premium mode classic").check();

    await page.getByTestId("qr-crest-toggle").check();
    const centerWhite = await page.evaluate(() => {
      const c = document.querySelector<HTMLCanvasElement>('[data-testid="jersey-qr-canvas"]');
      if (!c) return null;
      const ctx = c.getContext("2d")!;
      const p = ctx.getImageData(c.width / 2, c.height / 2, 1, 1).data;
      return [p[0], p[1], p[2]];
    });
    expect(centerWhite).toEqual([255, 255, 255]);

    const quietBg = await page.locator('[data-testid="qr-quiet-zone"]').evaluate(
      (el) => getComputedStyle(el as HTMLElement).backgroundColor,
    );
    expect(quietBg.replace(/\s/g, "")).toMatch(/rgba?\(255,255,255/);

    for (const size of [256, 512, 1024] as const) {
      await page.getByRole("radio", { name: new RegExp(`Download size ${size} pixels`, "i") }).check();
      const [png] = await Promise.all([
        page.waitForEvent("download"),
        page.locator("#download-png-btn").click(),
      ]);
      expect(png.suggestedFilename()).toMatch(new RegExp(`-${size}px\\.png$`));
      const [svg] = await Promise.all([
        page.waitForEvent("download"),
        page.locator("#download-svg-btn").click(),
      ]);
      expect(svg.suggestedFilename()).toMatch(new RegExp(`-${size}px\\.svg$`));
      const fs = await import("node:fs/promises");
      const svgText = await fs.readFile((await svg.path())!, "utf8");
      expect(svgText).toMatch(new RegExp(`<svg[^>]*\\swidth="${size}"`));
    }

    const [popup] = await Promise.all([
      page.waitForEvent("popup"),
      page.getByTestId("qr-print-sheet").click(),
    ]);
    await popup.waitForLoadState("domcontentloaded");
    await expect(popup.locator(".tile")).toHaveCount(5);
    await expect(popup.locator(".jersey")).toHaveCount(1);
    await popup.close();

    const meaningful = consoleErrors.filter(
      (e) => !/favicon|manifest|net::ERR_BLOCKED_BY_CLIENT|jersey-qr/i.test(e),
    );
    expect(meaningful, `console errors:\n${meaningful.join("\n")}`).toEqual([]);
    await ctx.close();
  });
});
