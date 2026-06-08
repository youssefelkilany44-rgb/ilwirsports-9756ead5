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

    // SVG download.
    const [svgDownload] = await Promise.all([
      page.waitForEvent("download"),
      page.locator("#download-svg-btn").click(),
    ]);
    expect(svgDownload.suggestedFilename()).toBe("ilwir-jersey-qr.svg");

    // No console errors during the run.
    const meaningful = consoleErrors.filter(
      (e) => !/favicon|manifest|net::ERR_BLOCKED_BY_CLIENT/i.test(e),
    );
    expect(meaningful, `console errors:\n${meaningful.join("\n")}`).toEqual([]);

    await ctx.close();
  });
});
