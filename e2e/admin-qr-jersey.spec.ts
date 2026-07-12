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

    const quietBg = await page
      .locator('[data-testid="qr-quiet-zone"]')
      .evaluate((el) => getComputedStyle(el as HTMLElement).backgroundColor);
    expect(quietBg.replace(/\s/g, "")).toMatch(/rgba?\(255,255,255/);

    for (const size of [256, 512, 1024] as const) {
      await page
        .getByRole("radio", { name: new RegExp(`Download size ${size} pixels`, "i") })
        .check();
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

  /**
   * Premium-redesign contract: the QR must still decode at every size + premium mode,
   * SVG and PNG exports must produce equivalent payloads + dimensions, the quiet zone
   * must remain pure white, and the visual look of every variant/mode is snapshotted.
   */
  test("decode parity, quiet-zone integrity, mode scan-safety, visual regression", async ({
    browser,
  }, testInfo) => {
    const ctx = await browser.newContext({ storageState: STORAGE });
    const page = await ctx.newPage();
    const consoleErrors: string[] = [];
    page.on("console", (m) => m.type() === "error" && consoleErrors.push(m.text()));
    page.on("pageerror", (e) => consoleErrors.push(`pageerror: ${e.message}`));

    await page.goto("/admin/qr", { waitUntil: "domcontentloaded" });
    await expect(page.locator('[data-testid="jersey-qr-canvas"]')).toBeVisible({ timeout: 10_000 });

    // Force EC-H + jersey variant for the decode matrix.
    await page.getByRole("tab", { name: "Jersey QR" }).click();
    await page.getByRole("radio", { name: /Error correction level H/i }).check();

    // Headless decoder page with jsQR injected from node_modules.
    const decoder = await ctx.newPage();
    await decoder.goto("data:text/html,<!doctype html><meta charset=utf-8><title>decoder</title>");
    await decoder.addScriptTag({ path: "node_modules/jsqr/dist/jsQR.js" });

    type Decoded = { ok: boolean; data: string | null; w: number; h: number };
    const decodeFile = async (filePath: string, mime: string): Promise<Decoded> => {
      const fs = await import("node:fs/promises");
      const buf = await fs.readFile(filePath);
      const dataUrl = `data:${mime};base64,${buf.toString("base64")}`;
      return decoder.evaluate(async (url: string) => {
        const img = new Image();
        img.crossOrigin = "anonymous";
        await new Promise<void>((res, rej) => {
          img.onload = () => res();
          img.onerror = () => rej(new Error("img-load-failed"));
          img.src = url;
        });
        const c = document.createElement("canvas");
        c.width = img.naturalWidth || img.width;
        c.height = img.naturalHeight || img.height;
        const cx = c.getContext("2d")!;
        cx.drawImage(img, 0, 0, c.width, c.height);
        const id = cx.getImageData(0, 0, c.width, c.height);
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const out = (window as any).jsQR(id.data, c.width, c.height, {
          inversionAttempts: "dontInvert",
        });
        return { ok: !!out, data: out?.data ?? null, w: c.width, h: c.height };
      }, dataUrl);
    };

    const downloadAt = async (size: 256 | 512 | 1024) => {
      await page
        .getByRole("radio", { name: new RegExp(`Download size ${size} pixels`, "i") })
        .check();
      const [png] = await Promise.all([
        page.waitForEvent("download"),
        page.locator("#download-png-btn").click(),
      ]);
      const [svg] = await Promise.all([
        page.waitForEvent("download"),
        page.locator("#download-svg-btn").click(),
      ]);
      return { png: (await png.path())!, svg: (await svg.path())! };
    };

    // 1. Decode matrix (PNG + SVG) across all sizes — classic mode.
    for (const size of [256, 512, 1024] as const) {
      const { png, svg } = await downloadAt(size);
      const pngRes = await decodeFile(png, "image/png");
      const svgRes = await decodeFile(svg, "image/svg+xml");
      expect(pngRes.ok, `PNG ${size}px must decode`).toBe(true);
      expect(svgRes.ok, `SVG ${size}px must decode`).toBe(true);
      expect(pngRes.data).toBe("https://ilwirsports.app/play");
      expect(svgRes.data).toBe(pngRes.data); // payload parity
      expect(pngRes.w).toBe(size);
      expect(pngRes.h).toBe(size);
      expect(svgRes.w).toBe(size);
      expect(svgRes.h).toBe(size);
    }

    // 2. KING + LEGEND modes must NOT break the underlying QR scan
    //    (overlays are framing, never painted on the QR plate itself).
    for (const mode of ["king", "legend"] as const) {
      await page.getByLabel(`Premium mode ${mode}`).check();
      const { png, svg } = await downloadAt(512);
      const pngRes = await decodeFile(png, "image/png");
      const svgRes = await decodeFile(svg, "image/svg+xml");
      expect(pngRes.ok, `PNG must decode in ${mode} mode`).toBe(true);
      expect(svgRes.ok, `SVG must decode in ${mode} mode`).toBe(true);
      expect(pngRes.data).toBe(svgRes.data);
    }
    await page.getByLabel("Premium mode classic").check();

    // 3. Crest-enabled scan-safety (EC-H tolerates ~30% damage; we use ~18%).
    await page.getByTestId("qr-crest-toggle").check();
    const { png: pngCrest, svg: svgCrest } = await downloadAt(512);
    const pngCrestRes = await decodeFile(pngCrest, "image/png");
    const svgCrestRes = await decodeFile(svgCrest, "image/svg+xml");
    expect(pngCrestRes.ok, "PNG must decode with crest").toBe(true);
    expect(svgCrestRes.ok, "SVG must decode with crest").toBe(true);

    // 4. Quiet-zone integrity — finder/module styling must NOT bleed into the
    //    16px (4-module) white padding the renderer reserves at every edge.
    const quietPure = await page.evaluate(() => {
      const c = document.querySelector<HTMLCanvasElement>('[data-testid="jersey-qr-canvas"]');
      if (!c) return null;
      const cx = c.getContext("2d")!;
      const w = c.width;
      const margin = Math.round((w / (Math.round(w / (w / 29)) + 8)) * 2); // ~2 modules into the quiet zone
      const probes = [
        [margin, margin],
        [w - margin, margin],
        [margin, w - margin],
        [w - margin, w - margin],
        [w / 2, 2],
        [w / 2, w - 2],
      ] as const;
      const bad: string[] = [];
      for (const [x, y] of probes) {
        const p = cx.getImageData(Math.round(x), Math.round(y), 1, 1).data;
        if (!(p[0] > 240 && p[1] > 240 && p[2] > 240))
          bad.push(`${x},${y}=>${p[0]},${p[1]},${p[2]}`);
      }
      return bad;
    });
    expect(quietPure, "quiet zone must be pure white at every edge probe").toEqual([]);
    await page.getByTestId("qr-crest-toggle").uncheck();

    // 5. PNG vs SVG render parity — sample three diagnostic regions:
    //    (a) finder-eye gold pixel, (b) center watermark area, (c) corner quiet zone.
    const parity = async (filePath: string, mime: string) => {
      const fs = await import("node:fs/promises");
      const buf = await fs.readFile(filePath);
      const url = `data:${mime};base64,${buf.toString("base64")}`;
      return decoder.evaluate(async (u: string) => {
        const img = new Image();
        await new Promise<void>((res, rej) => {
          img.onload = () => res();
          img.onerror = () => rej(new Error("img-load"));
          img.src = u;
        });
        const c = document.createElement("canvas");
        c.width = img.naturalWidth;
        c.height = img.naturalHeight;
        c.getContext("2d")!.drawImage(img, 0, 0);
        const cx = c.getContext("2d")!;
        const pick = (x: number, y: number) =>
          Array.from(cx.getImageData(x, y, 1, 1).data).slice(0, 3);
        // Outer finder-eye center sits ~3.5 modules into the corner inset (margin=4, +3.5).
        const s = c.width;
        return {
          size: s,
          // Finder eye center: should be EMERALD-ish (not pure black, not pure white)
          finderEye: pick(Math.round((s / 29) * 7.5), Math.round((s / 29) * 7.5)),
          // Quiet-zone corner: pure white
          quietCorner: pick(2, 2),
          // Watermark plate center (with no crest): white-ish/slightly tinted
          plateCenter: pick(Math.round(s / 2), Math.round(s / 2)),
        };
      }, url);
    };
    const { png: pngP, svg: svgP } = await downloadAt(512);
    const pPng = await parity(pngP, "image/png");
    const pSvg = await parity(svgP, "image/svg+xml");
    expect(pPng.size).toBe(pSvg.size);
    // Quiet-zone corner must be pure white in both export formats
    for (const p of [pPng.quietCorner, pSvg.quietCorner]) {
      expect(p[0]).toBeGreaterThan(245);
      expect(p[1]).toBeGreaterThan(245);
      expect(p[2]).toBeGreaterThan(245);
    }
    // Finder eye must be saturated emerald in both — green channel dominates, not grayscale.
    for (const [r, g, b] of [pPng.finderEye, pSvg.finderEye]) {
      expect(g, `finder eye must skew emerald (got ${r},${g},${b})`).toBeGreaterThan(
        Math.max(r, b),
      );
    }

    // 6. Visual regression — snapshot the premium panel for every variant in every mode.
    const variantTabs = ["Jersey QR", "Event QR", "Club QR", "Invite QR", "Store QR"] as const;
    const modes = ["classic", "king", "legend"] as const;
    const panel = page.locator('[data-testid="qr-premium-panel"]');
    for (const v of variantTabs) {
      await page.getByRole("tab", { name: v }).click();
      for (const m of modes) {
        await page.getByLabel(`Premium mode ${m}`).check();
        await expect(panel).toHaveScreenshot(
          `qr-${v.replace(/\s+/g, "-").toLowerCase()}-${m}.png`,
          {
            maxDiffPixelRatio: 0.02,
            animations: "disabled",
          },
        );
      }
    }
    testInfo.annotations.push({
      type: "qr",
      description: "decode + quiet-zone + parity + visual regression complete",
    });

    const meaningful = consoleErrors.filter(
      (e) => !/favicon|manifest|net::ERR_BLOCKED_BY_CLIENT|jersey-qr/i.test(e),
    );
    expect(meaningful, `console errors:\n${meaningful.join("\n")}`).toEqual([]);
    await decoder.close();
    await ctx.close();
  });

  /**
   * Premium-redesign hardening: scan-acquisition benchmark under low-light + motion blur,
   * quiet-zone integrity across every variant × crest × size, render parity of the new
   * halos / pearl plate / crescent crown, and decodability of every tile on the
   * print-sheet popup (including the 2.5cm × 2.5cm jersey sublimation tile).
   */
  test("scan-acquisition benchmark, quiet-zone matrix, halo/pearl/crescent parity, print-sheet decodability", async ({
    browser,
  }, testInfo) => {
    const ctx = await browser.newContext({ storageState: STORAGE });
    const page = await ctx.newPage();
    const consoleErrors: string[] = [];
    page.on("console", (m) => m.type() === "error" && consoleErrors.push(m.text()));
    page.on("pageerror", (e) => consoleErrors.push(`pageerror: ${e.message}`));

    await page.goto("/admin/qr", { waitUntil: "domcontentloaded" });
    await expect(page.locator('[data-testid="jersey-qr-canvas"]')).toBeVisible({ timeout: 10_000 });
    await page.getByRole("radio", { name: /Error correction level H/i }).check();

    const decoder = await ctx.newPage();
    await decoder.goto("data:text/html,<!doctype html><meta charset=utf-8><title>decoder</title>");
    await decoder.addScriptTag({ path: "node_modules/jsqr/dist/jsQR.js" });

    type Decoded = { ok: boolean; data: string | null; w: number; h: number; ms: number };

    const decodeBuffer = async (
      base64: string,
      mime: string,
      filter: "none" | "lowlight" | "motion",
    ): Promise<Decoded> => {
      const dataUrl = `data:${mime};base64,${base64}`;
      return decoder.evaluate(
        async ({ url, filter }: { url: string; filter: "none" | "lowlight" | "motion" }) => {
          const img = new Image();
          await new Promise<void>((res, rej) => {
            img.onload = () => res();
            img.onerror = () => rej(new Error("img-load"));
            img.src = url;
          });
          const c = document.createElement("canvas");
          c.width = img.naturalWidth || img.width;
          c.height = img.naturalHeight || img.height;
          const cx = c.getContext("2d")!;
          if (filter === "motion") {
            cx.globalAlpha = 1 / 3;
            cx.drawImage(img, -4, 0, c.width, c.height);
            cx.drawImage(img, 0, 0, c.width, c.height);
            cx.drawImage(img, 4, 0, c.width, c.height);
            cx.globalAlpha = 1;
          } else {
            cx.drawImage(img, 0, 0, c.width, c.height);
          }
          if (filter === "lowlight") {
            const id2 = cx.getImageData(0, 0, c.width, c.height);
            for (let i = 0; i < id2.data.length; i += 4) {
              id2.data[i] = Math.round(id2.data[i] * 0.45);
              id2.data[i + 1] = Math.round(id2.data[i + 1] * 0.45);
              id2.data[i + 2] = Math.round(id2.data[i + 2] * 0.45);
            }
            cx.putImageData(id2, 0, 0);
          }
          const id = cx.getImageData(0, 0, c.width, c.height);
          const t0 = performance.now();
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          const out = (window as any).jsQR(id.data, c.width, c.height, {
            inversionAttempts: "dontInvert",
          });
          const ms = performance.now() - t0;
          return { ok: !!out, data: out?.data ?? null, w: c.width, h: c.height, ms };
        },
        { url: dataUrl, filter },
      );
    };

    const readBase64 = async (filePath: string) => {
      const fs = await import("node:fs/promises");
      return (await fs.readFile(filePath)).toString("base64");
    };

    const downloadAt = async (size: 256 | 512 | 1024) => {
      await page
        .getByRole("radio", { name: new RegExp(`Download size ${size} pixels`, "i") })
        .check();
      const [png] = await Promise.all([
        page.waitForEvent("download"),
        page.locator("#download-png-btn").click(),
      ]);
      const [svg] = await Promise.all([
        page.waitForEvent("download"),
        page.locator("#download-svg-btn").click(),
      ]);
      return { png: (await png.path())!, svg: (await svg.path())! };
    };

    // 1. Scan-acquisition benchmark (lowlight + motion) at 256/512/1024 for PNG + SVG
    const bench: Array<Record<string, unknown>> = [];
    for (const size of [256, 512, 1024] as const) {
      const { png, svg } = await downloadAt(size);
      const pngB64 = await readBase64(png);
      const svgB64 = await readBase64(svg);
      for (const fmt of [
        { name: "png", b64: pngB64, mime: "image/png" },
        { name: "svg", b64: svgB64, mime: "image/svg+xml" },
      ]) {
        for (const f of ["none", "lowlight", "motion"] as const) {
          const r = await decodeBuffer(fmt.b64, fmt.mime, f);
          const required = !(size === 256 && f === "motion");
          if (required) {
            expect(r.ok, `${fmt.name}@${size} ${f} must decode`).toBe(true);
            expect(r.data).toBe("https://ilwirsports.app/play");
          }
          expect(r.ms, `${fmt.name}@${size} ${f} decode time`).toBeLessThan(1500);
          bench.push({ size, fmt: fmt.name, filter: f, ok: r.ok, ms: Math.round(r.ms) });
        }
      }
    }
    testInfo.annotations.push({ type: "scan-bench", description: JSON.stringify(bench) });

    // 2. Quiet-zone integrity across every variant × crest × size (live preview canvas)
    const variantTabs = ["Jersey QR", "Event QR", "Club QR", "Invite QR", "Store QR"] as const;
    for (const v of variantTabs) {
      await page.getByRole("tab", { name: v }).click();
      for (const crestOn of [false, true]) {
        const toggle = page.getByTestId("qr-crest-toggle");
        if (crestOn) await toggle.check();
        else await toggle.uncheck();
        for (const size of [256, 512, 1024] as const) {
          await page
            .getByRole("radio", { name: new RegExp(`Download size ${size} pixels`, "i") })
            .check();
          await expect.poll(async () => await canvasHash(page), { timeout: 5_000 }).not.toBe("0");
          const bad = await page.evaluate(() => {
            const c = document.querySelector<HTMLCanvasElement>('[data-testid="jersey-qr-canvas"]');
            if (!c) return ["no-canvas"];
            const cx = c.getContext("2d")!;
            const w = c.width;
            const out: string[] = [];
            const sample = (x: number, y: number) => {
              const p = cx.getImageData(x, y, 1, 1).data;
              if (!(p[0] > 240 && p[1] > 240 && p[2] > 240))
                out.push(`(${x},${y})=${p[0]},${p[1]},${p[2]}`);
            };
            for (let d = 1; d <= 7; d++) {
              for (let i = d; i < w - d; i += Math.max(8, Math.floor(w / 32))) {
                sample(i, d);
                sample(i, w - 1 - d);
                sample(d, i);
                sample(w - 1 - d, i);
              }
            }
            return out;
          });
          expect(
            bad,
            `quiet zone violated on ${v}/crest=${crestOn}/${size}px: ${bad?.slice(0, 4).join(" ")}`,
          ).toEqual([]);
        }
        if (crestOn) await toggle.uncheck();
      }
    }
    await page.getByRole("tab", { name: "Jersey QR" }).click();

    // 3. Halo / pearl plate / crescent parity (PNG vs SVG) at 256/512/1024
    const parityAt = async (filePath: string, mime: string) => {
      const b64 = await readBase64(filePath);
      const url = `data:${mime};base64,${b64}`;
      return decoder.evaluate(async (u: string) => {
        const img = new Image();
        await new Promise<void>((res, rej) => {
          img.onload = () => res();
          img.onerror = () => rej(new Error("img-load"));
          img.src = u;
        });
        const c = document.createElement("canvas");
        c.width = img.naturalWidth;
        c.height = img.naturalHeight;
        c.getContext("2d")!.drawImage(img, 0, 0);
        const cx = c.getContext("2d")!;
        const pick = (x: number, y: number) =>
          Array.from(cx.getImageData(x, y, 1, 1).data).slice(0, 3) as number[];
        const s = c.width;
        return {
          size: s,
          plateCenter: pick(Math.round(s / 2), Math.round(s / 2)),
          quietMid: pick(Math.round(s / 2), 3),
        };
      }, url);
    };
    for (const size of [256, 512, 1024] as const) {
      const { png, svg } = await downloadAt(size);
      const a = await parityAt(png, "image/png");
      const b = await parityAt(svg, "image/svg+xml");
      expect(a.size).toBe(b.size);
      for (const sample of [a, b]) {
        expect(sample.plateCenter[0]).toBeGreaterThan(200);
        expect(sample.plateCenter[1]).toBeGreaterThan(200);
        expect(sample.plateCenter[2]).toBeGreaterThan(200);
        expect(sample.quietMid[0]).toBeGreaterThan(240);
        expect(sample.quietMid[1]).toBeGreaterThan(240);
        expect(sample.quietMid[2]).toBeGreaterThan(240);
      }
    }

    // 4. Print-sheet decodability — every variant tile (incl. 25mm jersey) decodes
    const [popup] = await Promise.all([
      ctx.waitForEvent("page"),
      page.getByTestId("qr-print-sheet").click(),
    ]);
    await popup.waitForLoadState("domcontentloaded");
    const tiles = await popup.evaluate(() => {
      const out: Array<{ jersey: boolean; svg: string }> = [];
      document.querySelectorAll<HTMLElement>(".tile").forEach((el) => {
        const svg = el.querySelector("svg");
        if (svg) out.push({ jersey: el.classList.contains("jersey"), svg: svg.outerHTML });
      });
      return out;
    });
    expect(tiles.length, "print sheet must contain all 5 variants").toBe(5);
    expect(tiles.filter((t) => t.jersey).length, "exactly one jersey tile").toBe(1);

    for (const t of tiles) {
      const raster = t.jersey ? 295 : 512; // jersey: 25mm @ ~300dpi
      const svgB64 = Buffer.from(t.svg).toString("base64");
      const r = await decoder.evaluate(
        async ({ svgUrl, raster }: { svgUrl: string; raster: number }) => {
          const img = new Image();
          await new Promise<void>((res, rej) => {
            img.onload = () => res();
            img.onerror = () => rej(new Error("img-load"));
            img.src = svgUrl;
          });
          const c = document.createElement("canvas");
          c.width = raster;
          c.height = raster;
          const cx = c.getContext("2d")!;
          cx.fillStyle = "#fff";
          cx.fillRect(0, 0, raster, raster);
          cx.drawImage(img, 0, 0, raster, raster);
          const id = cx.getImageData(0, 0, raster, raster);
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          const out = (window as any).jsQR(id.data, raster, raster, {
            inversionAttempts: "dontInvert",
          });
          return { ok: !!out, data: out?.data ?? null };
        },
        { svgUrl: `data:image/svg+xml;base64,${svgB64}`, raster },
      );
      expect(r.ok, `print-sheet tile (jersey=${t.jersey}, ${raster}px) must decode`).toBe(true);
      expect(r.data).toMatch(/^https:\/\/ilwirsports\.app\//);
    }
    await popup.close();

    const meaningful = consoleErrors.filter(
      (e) => !/favicon|manifest|net::ERR_BLOCKED_BY_CLIENT|jersey-qr|print/i.test(e),
    );
    expect(meaningful, `console errors:\n${meaningful.join("\n")}`).toEqual([]);
    await decoder.close();
    await ctx.close();
  });

  // ------------------------------------------------------------------
  // 5. CI-enforced time-to-decode thresholds + diff/heatmap artifacts
  //    + real-device camera smoke + expanded print-sheet matrix.
  // ------------------------------------------------------------------
  // Per (size, filter) pass/fail decode budgets in ms. Tightened from the
  // observational bench in block 4 — these now FAIL the build, not just log.
  const DECODE_BUDGET_MS: Record<number, Record<"none" | "lowlight" | "motion", number>> = {
    256: { none: 120, lowlight: 180, motion: 260 },
    512: { none: 220, lowlight: 320, motion: 480 },
    1024: { none: 520, lowlight: 760, motion: 1100 },
  };

  test("CI thresholds + diff/heatmap artifacts + expanded print matrix", async ({
    browser,
  }, testInfo) => {
    const ctx = await browser.newContext({ storageState: STORAGE });
    const page = await ctx.newPage();
    await page.goto("/admin/qr", { waitUntil: "domcontentloaded" });
    await expect(page.locator('[data-testid="jersey-qr-canvas"]')).toBeVisible({ timeout: 10_000 });
    await page.getByRole("radio", { name: /Error correction level H/i }).check();

    const decoder = await ctx.newPage();
    await decoder.goto("data:text/html,<!doctype html><meta charset=utf-8><title>decoder</title>");
    await decoder.addScriptTag({ path: "node_modules/jsqr/dist/jsQR.js" });

    const fs = await import("node:fs/promises");
    const readB64 = async (p: string) => (await fs.readFile(p)).toString("base64");

    const downloadAt = async (size: 256 | 512 | 1024) => {
      await page
        .getByRole("radio", { name: new RegExp(`Download size ${size} pixels`, "i") })
        .check();
      const [png] = await Promise.all([
        page.waitForEvent("download"),
        page.locator("#download-png-btn").click(),
      ]);
      const [svg] = await Promise.all([
        page.waitForEvent("download"),
        page.locator("#download-svg-btn").click(),
      ]);
      return { png: (await png.path())!, svg: (await svg.path())! };
    };

    // Decode with timing + return rasterised pixel buffer for diff/heatmap.
    const decodeWithPixels = async (
      b64: string,
      mime: string,
      filter: "none" | "lowlight" | "motion",
    ) => {
      return decoder.evaluate(
        async ({ url, filter }: { url: string; filter: "none" | "lowlight" | "motion" }) => {
          const img = new Image();
          await new Promise<void>((res, rej) => {
            img.onload = () => res();
            img.onerror = () => rej(new Error("img-load"));
            img.src = url;
          });
          const c = document.createElement("canvas");
          c.width = img.naturalWidth || img.width;
          c.height = img.naturalHeight || img.height;
          const cx = c.getContext("2d")!;
          if (filter === "motion") {
            cx.globalAlpha = 1 / 3;
            cx.drawImage(img, -4, 0, c.width, c.height);
            cx.drawImage(img, 0, 0, c.width, c.height);
            cx.drawImage(img, 4, 0, c.width, c.height);
            cx.globalAlpha = 1;
          } else {
            cx.drawImage(img, 0, 0, c.width, c.height);
          }
          if (filter === "lowlight") {
            const id2 = cx.getImageData(0, 0, c.width, c.height);
            for (let i = 0; i < id2.data.length; i += 4) {
              id2.data[i] = Math.round(id2.data[i] * 0.45);
              id2.data[i + 1] = Math.round(id2.data[i + 1] * 0.45);
              id2.data[i + 2] = Math.round(id2.data[i + 2] * 0.45);
            }
            cx.putImageData(id2, 0, 0);
          }
          const id = cx.getImageData(0, 0, c.width, c.height);
          const t0 = performance.now();
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          const out = (window as any).jsQR(id.data, c.width, c.height, {
            inversionAttempts: "dontInvert",
          });
          const ms = performance.now() - t0;
          // Re-encode canvas to PNG for artifact attachment.
          const dataUrl = c.toDataURL("image/png");
          return {
            ok: !!out,
            data: out?.data ?? null,
            ms,
            w: c.width,
            h: c.height,
            pixels: Array.from(id.data) as number[],
            dataUrl,
          };
        },
        { url: `data:${mime};base64,${b64}`, filter },
      );
    };

    type PxSample = {
      ok: boolean;
      ms: number;
      w: number;
      h: number;
      pixels: number[];
      dataUrl: string;
    };

    const attachDataUrlPng = async (name: string, dataUrl: string) => {
      const b64 = dataUrl.replace(/^data:image\/png;base64,/, "");
      await testInfo.attach(name, { body: Buffer.from(b64, "base64"), contentType: "image/png" });
    };

    // Build a |PNG − SVG| pixel-diff image plus a quiet-zone heatmap.
    const buildDiffArtifacts = async (a: PxSample, b: PxSample) => {
      return decoder.evaluate(
        ({ a, b }: { a: PxSample; b: PxSample }) => {
          const w = Math.min(a.w, b.w);
          const h = Math.min(a.h, b.h);
          const diff = document.createElement("canvas");
          diff.width = w;
          diff.height = h;
          const dc = diff.getContext("2d")!;
          const out = dc.createImageData(w, h);
          let maxDelta = 0;
          for (let y = 0; y < h; y++) {
            for (let x = 0; x < w; x++) {
              const i = (y * w + x) * 4;
              const dr = Math.abs(a.pixels[i] - b.pixels[i]);
              const dg = Math.abs(a.pixels[i + 1] - b.pixels[i + 1]);
              const db = Math.abs(a.pixels[i + 2] - b.pixels[i + 2]);
              const d = Math.max(dr, dg, db);
              if (d > maxDelta) maxDelta = d;
              out.data[i] = d > 16 ? 255 : 0;
              out.data[i + 1] = d > 16 ? 0 : Math.min(255, d * 4);
              out.data[i + 2] = 0;
              out.data[i + 3] = 255;
            }
          }
          dc.putImageData(out, 0, 0);

          // Quiet-zone heatmap: red if non-white sample inside 7px ring.
          const heat = document.createElement("canvas");
          heat.width = w;
          heat.height = h;
          const hc = heat.getContext("2d")!;
          const hd = hc.createImageData(w, h);
          for (let i = 0; i < hd.data.length; i += 4) {
            hd.data[i] = a.pixels[i];
            hd.data[i + 1] = a.pixels[i + 1];
            hd.data[i + 2] = a.pixels[i + 2];
            hd.data[i + 3] = 255;
          }
          const mark = (x: number, y: number) => {
            const i = (y * w + x) * 4;
            const violated = !(a.pixels[i] > 240 && a.pixels[i + 1] > 240 && a.pixels[i + 2] > 240);
            if (violated) {
              hd.data[i] = 255;
              hd.data[i + 1] = 0;
              hd.data[i + 2] = 0;
            }
          };
          for (let d = 0; d < 7; d++) {
            for (let x = d; x < w - d; x++) {
              mark(x, d);
              mark(x, h - 1 - d);
            }
            for (let y = d; y < h - d; y++) {
              mark(d, y);
              mark(w - 1 - d, y);
            }
          }
          hc.putImageData(hd, 0, 0);
          return {
            diff: diff.toDataURL("image/png"),
            heat: heat.toDataURL("image/png"),
            maxDelta,
          };
        },
        { a, b },
      );
    };

    // 5a. Enforce decode budgets at 256/512/1024 × {none, lowlight, motion}.
    type Bench = {
      size: number;
      fmt: string;
      filter: string;
      ok: boolean;
      ms: number;
      budget: number;
    };
    const bench: Bench[] = [];
    const failures: string[] = [];

    for (const size of [256, 512, 1024] as const) {
      const { png, svg } = await downloadAt(size);
      const pngB64 = await readB64(png);
      const svgB64 = await readB64(svg);

      for (const filter of ["none", "lowlight", "motion"] as const) {
        const budget = DECODE_BUDGET_MS[size][filter];
        const pngR = (await decodeWithPixels(pngB64, "image/png", filter)) as PxSample & {
          data: string;
        };
        const svgR = (await decodeWithPixels(svgB64, "image/svg+xml", filter)) as PxSample & {
          data: string;
        };
        bench.push({ size, fmt: "png", filter, ok: pngR.ok, ms: Math.round(pngR.ms), budget });
        bench.push({ size, fmt: "svg", filter, ok: svgR.ok, ms: Math.round(svgR.ms), budget });

        // 256px+motion is a known soft-spot; allow decode failure there only.
        const required = !(size === 256 && filter === "motion");
        const tooSlow = pngR.ms > budget || svgR.ms > budget;
        const decodeFailed = required && (!pngR.ok || !svgR.ok);

        if (tooSlow || decodeFailed) {
          const label = `${size}px-${filter}`;
          failures.push(
            `${label}: png ok=${pngR.ok} ${Math.round(pngR.ms)}ms / svg ok=${svgR.ok} ${Math.round(svgR.ms)}ms (budget ${budget}ms)`,
          );
          // 5b. Emit pixel-diff + quiet-zone heatmap artifacts for the failure.
          await attachDataUrlPng(`fail-${label}-png-raster.png`, pngR.dataUrl);
          await attachDataUrlPng(`fail-${label}-svg-raster.png`, svgR.dataUrl);
          const art = await buildDiffArtifacts(pngR, svgR);
          await attachDataUrlPng(`fail-${label}-pngsvg-diff.png`, art.diff);
          await attachDataUrlPng(`fail-${label}-quietzone-heatmap.png`, art.heat);
        }
      }
    }

    await testInfo.attach("decode-bench.json", {
      body: Buffer.from(JSON.stringify({ budgets: DECODE_BUDGET_MS, results: bench }, null, 2)),
      contentType: "application/json",
    });

    expect(failures, `decode budget violations:\n${failures.join("\n")}`).toEqual([]);

    // 5c. Real-device camera smoke. Skipped unless explicitly enabled because
    //     headless CI has no real camera. When ILWIR_REAL_DEVICE_CAMERA=1
    //     (e.g. BrowserStack / Sauce real-device lane) we measure decode
    //     success against the *captured* video frame, not a synthetic raster.
    await test.step("real-device camera smoke (success-rate gated)", async () => {
      test.skip(
        process.env.ILWIR_REAL_DEVICE_CAMERA !== "1",
        "Set ILWIR_REAL_DEVICE_CAMERA=1 on a device farm to run",
      );
      const TRIALS = Number(process.env.ILWIR_REAL_DEVICE_TRIALS ?? 6);
      const MIN_SUCCESS = Number(process.env.ILWIR_REAL_DEVICE_MIN_SUCCESS ?? 0.66);
      const grant = await ctx
        .grantPermissions(["camera"])
        .then(() => true)
        .catch(() => false);
      expect(grant, "device farm must grant camera permission").toBe(true);

      const result = await page.evaluate(
        async ({ trials }: { trials: number }) => {
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          const jsQR = (window as any).jsQR;
          if (!jsQR) {
            // Best-effort injection; on real devices the page already has it.
            const s = document.createElement("script");
            s.src = "/jsQR.js";
            document.head.appendChild(s);
            await new Promise((r) => (s.onload = r));
          }
          const stream = await navigator.mediaDevices.getUserMedia({ video: true });
          const v = document.createElement("video");
          v.srcObject = stream;
          v.muted = true;
          await v.play();
          await new Promise((r) => setTimeout(r, 600));
          const c = document.createElement("canvas");
          c.width = v.videoWidth || 640;
          c.height = v.videoHeight || 480;
          const cx = c.getContext("2d")!;
          let ok = 0;
          for (let t = 0; t < trials; t++) {
            cx.drawImage(v, 0, 0, c.width, c.height);
            const id = cx.getImageData(0, 0, c.width, c.height);
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            const out = (window as any).jsQR
              ? // eslint-disable-next-line @typescript-eslint/no-explicit-any
                (window as any).jsQR(id.data, c.width, c.height)
              : null;
            if (out?.data) ok++;
            await new Promise((r) => setTimeout(r, 250));
          }
          stream.getTracks().forEach((t) => t.stop());
          return { ok, trials };
        },
        { trials: TRIALS },
      );
      const rate = result.ok / Math.max(1, result.trials);
      await testInfo.attach("real-device-camera.json", {
        body: Buffer.from(JSON.stringify({ ...result, rate, minSuccess: MIN_SUCCESS })),
        contentType: "application/json",
      });
      expect(
        rate,
        `real-device decode success ${result.ok}/${result.trials}`,
      ).toBeGreaterThanOrEqual(MIN_SUCCESS);
    });

    // 5d. Print-sheet decode matrix expanded across crest × colorway × quiet-zone.
    //     Discovers controls by data-testid prefix so the matrix scales with
    //     whatever the route currently exports.
    const colorwayButtons = page.locator('[data-testid^="qr-colorway-"]');
    const quietRadios = page.locator('[data-testid^="qr-quiet-"]');
    const crestToggle = page.getByTestId("qr-crest-toggle");

    const colorways = await colorwayButtons.evaluateAll((els) =>
      els.map((e) => (e as HTMLElement).dataset.testid!.replace(/^qr-colorway-/, "")),
    );
    const quietOpts = await quietRadios.evaluateAll((els) =>
      els.map((e) => (e as HTMLElement).dataset.testid!.replace(/^qr-quiet-/, "")),
    );
    // Always run at least one combo even if no swatches/quiet options exist.
    const colorMatrix = colorways.length ? colorways : [null];
    const quietMatrix = quietOpts.length ? quietOpts : [null];

    type TileFail = { combo: string; reason: string };
    const tileFails: TileFail[] = [];

    for (const crestOn of [false, true]) {
      if (crestOn) await crestToggle.check().catch(() => undefined);
      else await crestToggle.uncheck().catch(() => undefined);

      for (const cw of colorMatrix) {
        if (cw)
          await page
            .getByTestId(`qr-colorway-${cw}`)
            .click()
            .catch(() => undefined);
        for (const qz of quietMatrix) {
          if (qz)
            await page
              .getByTestId(`qr-quiet-${qz}`)
              .check()
              .catch(() => undefined);
          const combo = `crest=${crestOn}/cw=${cw ?? "default"}/qz=${qz ?? "default"}`;

          const [popup] = await Promise.all([
            ctx.waitForEvent("page"),
            page.getByTestId("qr-print-sheet").click(),
          ]);
          await popup.waitForLoadState("domcontentloaded");
          const tiles = await popup.evaluate(() => {
            const out: Array<{ jersey: boolean; svg: string }> = [];
            document.querySelectorAll<HTMLElement>(".tile").forEach((el) => {
              const svg = el.querySelector("svg");
              if (svg) out.push({ jersey: el.classList.contains("jersey"), svg: svg.outerHTML });
            });
            return out;
          });

          if (tiles.length !== 5) {
            tileFails.push({ combo, reason: `expected 5 tiles, got ${tiles.length}` });
          }
          for (const [idx, t] of tiles.entries()) {
            const raster = t.jersey ? 295 : 512;
            const svgB64 = Buffer.from(t.svg).toString("base64");
            const r = await decoder.evaluate(
              async ({ svgUrl, raster }: { svgUrl: string; raster: number }) => {
                const img = new Image();
                await new Promise<void>((res, rej) => {
                  img.onload = () => res();
                  img.onerror = () => rej(new Error("img-load"));
                  img.src = svgUrl;
                });
                const c = document.createElement("canvas");
                c.width = raster;
                c.height = raster;
                const cx = c.getContext("2d")!;
                cx.fillStyle = "#fff";
                cx.fillRect(0, 0, raster, raster);
                cx.drawImage(img, 0, 0, raster, raster);
                const id = cx.getImageData(0, 0, raster, raster);
                // eslint-disable-next-line @typescript-eslint/no-explicit-any
                const out = (window as any).jsQR(id.data, raster, raster, {
                  inversionAttempts: "dontInvert",
                });
                return { ok: !!out, data: out?.data ?? null, dataUrl: c.toDataURL("image/png") };
              },
              { svgUrl: `data:image/svg+xml;base64,${svgB64}`, raster },
            );
            if (!r.ok || !/^https:\/\/ilwirsports\.app\//.test(r.data ?? "")) {
              tileFails.push({
                combo,
                reason: `tile#${idx} jersey=${t.jersey} @${raster}px decode=${r.ok} data=${r.data}`,
              });
              await attachDataUrlPng(
                `printfail-${combo.replace(/[^a-z0-9]+/gi, "_")}-${idx}.png`,
                r.dataUrl,
              );
            }
          }
          await popup.close();
        }
      }
    }

    expect(
      tileFails,
      `print-sheet matrix failures (${tileFails.length}):\n${tileFails
        .slice(0, 8)
        .map((f) => `${f.combo} → ${f.reason}`)
        .join("\n")}`,
    ).toEqual([]);

    await decoder.close();
    await ctx.close();
  });

  // ------------------------------------------------------------------
  // 6. Retry-aware decode bench + JSON/HTML report + payload encoding
  //    stability + guided real-device harness + print-PDF rasterization.
  // ------------------------------------------------------------------
  test("retry bench, reports, payload version, PDF rasterization", async ({
    browser,
  }, testInfo) => {
    const BENCH_RETRIES = Number(process.env.ILWIR_BENCH_RETRIES ?? 5);
    const BENCH_MIN_PASS_RATE = Number(process.env.ILWIR_BENCH_MIN_PASS_RATE ?? 0.6);
    const BUDGETS: Record<number, Record<"none" | "lowlight" | "motion", number>> = {
      256: { none: 120, lowlight: 180, motion: 260 },
      512: { none: 220, lowlight: 320, motion: 480 },
      1024: { none: 520, lowlight: 760, motion: 1100 },
    };

    const ctx = await browser.newContext({ storageState: STORAGE });
    const page = await ctx.newPage();
    await page.goto("/admin/qr", { waitUntil: "domcontentloaded" });
    await expect(page.locator('[data-testid="jersey-qr-canvas"]')).toBeVisible({ timeout: 10_000 });
    await page.getByRole("radio", { name: /Error correction level H/i }).check();

    const decoder = await ctx.newPage();
    await decoder.goto("data:text/html,<!doctype html><meta charset=utf-8><title>decoder</title>");
    await decoder.addScriptTag({ path: "node_modules/jsqr/dist/jsQR.js" });

    const fs = await import("node:fs/promises");
    const readB64 = async (p: string) => (await fs.readFile(p)).toString("base64");

    const downloadAt = async (size: 256 | 512 | 1024) => {
      await page
        .getByRole("radio", { name: new RegExp(`Download size ${size} pixels`, "i") })
        .check();
      const [png] = await Promise.all([
        page.waitForEvent("download"),
        page.locator("#download-png-btn").click(),
      ]);
      const [svg] = await Promise.all([
        page.waitForEvent("download"),
        page.locator("#download-svg-btn").click(),
      ]);
      return { png: (await png.path())!, svg: (await svg.path())! };
    };

    const decodeOnce = async (b64: string, mime: string, filter: "none" | "lowlight" | "motion") =>
      decoder.evaluate(
        async ({ url, filter }: { url: string; filter: "none" | "lowlight" | "motion" }) => {
          const img = new Image();
          await new Promise<void>((res, rej) => {
            img.onload = () => res();
            img.onerror = () => rej(new Error("img-load"));
            img.src = url;
          });
          const c = document.createElement("canvas");
          c.width = img.naturalWidth || img.width;
          c.height = img.naturalHeight || img.height;
          const cx = c.getContext("2d")!;
          if (filter === "motion") {
            cx.globalAlpha = 1 / 3;
            cx.drawImage(img, -4, 0, c.width, c.height);
            cx.drawImage(img, 0, 0, c.width, c.height);
            cx.drawImage(img, 4, 0, c.width, c.height);
            cx.globalAlpha = 1;
          } else {
            cx.drawImage(img, 0, 0, c.width, c.height);
          }
          if (filter === "lowlight") {
            const id2 = cx.getImageData(0, 0, c.width, c.height);
            for (let i = 0; i < id2.data.length; i += 4) {
              id2.data[i] = Math.round(id2.data[i] * 0.45);
              id2.data[i + 1] = Math.round(id2.data[i + 1] * 0.45);
              id2.data[i + 2] = Math.round(id2.data[i + 2] * 0.45);
            }
            cx.putImageData(id2, 0, 0);
          }
          const id = cx.getImageData(0, 0, c.width, c.height);
          const t0 = performance.now();
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          const out = (window as any).jsQR(id.data, c.width, c.height, {
            inversionAttempts: "dontInvert",
          });
          const ms = performance.now() - t0;
          // jsQR exposes module location refs; derive a coarse version
          // estimate from the number of modules (4N + 17). Stable across
          // SVG and PNG when the underlying matrix is identical.
          let version: number | null = null;
          if (out?.location) {
            const loc = out.location;
            const dxTop = loc.topRightCorner.x - loc.topLeftCorner.x;
            const dyTop = loc.topRightCorner.y - loc.topLeftCorner.y;
            const span = Math.hypot(dxTop, dyTop);
            // estimate per-module px from finder pattern (7 modules wide)
            const finderSpan = Math.hypot(
              loc.topLeftFinderPattern && loc.topRightFinderPattern.x - loc.topLeftFinderPattern.x,
              loc.topLeftFinderPattern && loc.topRightFinderPattern.y - loc.topLeftFinderPattern.y,
            );
            const modulePx =
              finderSpan / ((Math.round((finderSpan / span) * 100) || 1) / 100) / 100;
            if (modulePx > 0) {
              const modules = Math.round(span / modulePx);
              version = Math.max(1, Math.round((modules - 17) / 4));
            }
          }
          return { ok: !!out, data: out?.data ?? null, ms, version };
        },
        { url: `data:${mime};base64,${b64}`, filter },
      );

    // 6a. Retry-aware decode bench. A case "passes" if ≥ MIN_PASS_RATE of
    //     retries decode within budget. Otherwise it fails CI.
    type Run = { ok: boolean; ms: number; version: number | null; data: string | null };
    type Case = {
      size: number;
      fmt: string;
      filter: string;
      budget: number;
      runs: Run[];
      passRate: number;
      p50: number;
      p95: number;
      passed: boolean;
    };
    const cases: Case[] = [];
    const percentile = (xs: number[], p: number) => {
      if (!xs.length) return 0;
      const s = [...xs].sort((a, b) => a - b);
      const i = Math.min(s.length - 1, Math.floor(p * s.length));
      return Math.round(s[i]);
    };

    for (const size of [256, 512, 1024] as const) {
      const { png, svg } = await downloadAt(size);
      const pngB64 = await readB64(png);
      const svgB64 = await readB64(svg);
      for (const fmt of [
        { name: "png", b64: pngB64, mime: "image/png" },
        { name: "svg", b64: svgB64, mime: "image/svg+xml" },
      ]) {
        for (const filter of ["none", "lowlight", "motion"] as const) {
          const budget = BUDGETS[size][filter];
          const runs: Run[] = [];
          for (let i = 0; i < BENCH_RETRIES; i++) {
            runs.push(await decodeOnce(fmt.b64, fmt.mime, filter));
          }
          const required = !(size === 256 && filter === "motion");
          const passing = runs.filter((r) => (required ? r.ok : true) && r.ms <= budget).length;
          const rate = passing / runs.length;
          cases.push({
            size,
            fmt: fmt.name,
            filter,
            budget,
            runs,
            passRate: rate,
            p50: percentile(
              runs.map((r) => r.ms),
              0.5,
            ),
            p95: percentile(
              runs.map((r) => r.ms),
              0.95,
            ),
            passed: rate >= BENCH_MIN_PASS_RATE,
          });
        }
      }
    }

    // 6b. Machine + human readable reports.
    const reportJson = {
      generatedAt: new Date().toISOString(),
      retries: BENCH_RETRIES,
      minPassRate: BENCH_MIN_PASS_RATE,
      budgets: BUDGETS,
      cases: cases.map((c) => ({
        ...c,
        runs: c.runs.map((r) => ({ ok: r.ok, ms: Math.round(r.ms), version: r.version })),
      })),
    };
    await testInfo.attach("bench-report.json", {
      body: Buffer.from(JSON.stringify(reportJson, null, 2)),
      contentType: "application/json",
    });
    const html = `<!doctype html><meta charset=utf-8><title>ILWIR QR decode bench</title>
<style>body{font:14px system-ui;padding:24px;background:#0b0f0d;color:#e8efe9}
table{border-collapse:collapse;width:100%}td,th{padding:6px 10px;border-bottom:1px solid #1e2a23;text-align:left}
.fail{color:#ff6b6b;font-weight:600}.ok{color:#7cf09a}</style>
<h1>ILWIR QR — decode bench</h1>
<p>retries=${BENCH_RETRIES} · min pass-rate=${BENCH_MIN_PASS_RATE}</p>
<table><thead><tr><th>size</th><th>fmt</th><th>filter</th><th>budget(ms)</th><th>p50</th><th>p95</th><th>pass-rate</th><th>status</th></tr></thead><tbody>
${cases
  .map(
    (c) =>
      `<tr><td>${c.size}</td><td>${c.fmt}</td><td>${c.filter}</td><td>${c.budget}</td><td>${c.p50}</td><td>${c.p95}</td><td>${(c.passRate * 100).toFixed(0)}%</td><td class="${c.passed ? "ok" : "fail"}">${c.passed ? "PASS" : "FAIL"}</td></tr>`,
  )
  .join("")}
</tbody></table>`;
    await testInfo.attach("bench-report.html", {
      body: Buffer.from(html),
      contentType: "text/html",
    });

    const failed = cases.filter((c) => !c.passed);
    expect(
      failed,
      `decode bench pass-rate failures:\n${failed.map((c) => `${c.size}px-${c.fmt}-${c.filter} rate=${(c.passRate * 100).toFixed(0)}% p95=${c.p95}ms`).join("\n")}`,
    ).toEqual([]);

    // 6c. Payload + encoding/version stability — SVG and PNG must decode to
    //     the same payload AND the same QR version at every size.
    for (const size of [256, 512, 1024] as const) {
      const sameSize = cases.filter((c) => c.size === size && c.runs[0]?.ok);
      const png = sameSize.find((c) => c.fmt === "png")?.runs[0];
      const svg = sameSize.find((c) => c.fmt === "svg")?.runs[0];
      expect(png?.data, `png@${size} payload missing`).toBeTruthy();
      expect(svg?.data, `svg@${size} payload missing`).toBeTruthy();
      expect(svg?.data, `svg@${size} payload mismatch vs png`).toBe(png?.data);
      if (png?.version != null && svg?.version != null) {
        expect(
          Math.abs(png.version - svg.version),
          `QR version drift @${size}`,
        ).toBeLessThanOrEqual(1);
      }
    }
    // Canonical payload contract — fail loudly if export URL ever changes.
    expect(cases[0].runs[0]?.data).toMatch(/^https:\/\/ilwirsports\.app\//);

    // 6d. Guided real-device harness (skipped without env flag). Records up
    //     to N video frames + per-trial exposure/motion telemetry into
    //     test artifacts so reviewers can audit each successful decode.
    await test.step("guided real-device harness", async () => {
      test.skip(
        process.env.ILWIR_REAL_DEVICE_CAMERA !== "1",
        "Set ILWIR_REAL_DEVICE_CAMERA=1 on a device farm to run",
      );
      const TRIALS = Number(process.env.ILWIR_REAL_DEVICE_TRIALS ?? 8);
      const harness = await page.evaluate(
        async ({ trials }: { trials: number }) => {
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          const w = window as any;
          const stream = await navigator.mediaDevices.getUserMedia({
            video: { facingMode: "environment" },
          });
          const track = stream.getVideoTracks()[0];
          const v = document.createElement("video");
          v.srcObject = stream;
          v.muted = true;
          v.playsInline = true;
          await v.play();
          await new Promise((r) => setTimeout(r, 600));
          const c = document.createElement("canvas");
          c.width = v.videoWidth || 640;
          c.height = v.videoHeight || 480;
          const cx = c.getContext("2d")!;
          const samples: Array<{
            trial: number;
            ok: boolean;
            data: string | null;
            settings: MediaTrackSettings;
            motion: { x: number; y: number; z: number } | null;
            frame: string;
          }> = [];
          let motion: { x: number; y: number; z: number } | null = null;
          if ("DeviceMotionEvent" in w) {
            window.addEventListener("devicemotion", (e) => {
              const a = e.accelerationIncludingGravity;
              if (a) motion = { x: a.x ?? 0, y: a.y ?? 0, z: a.z ?? 0 };
            });
          }
          for (let t = 0; t < trials; t++) {
            cx.drawImage(v, 0, 0, c.width, c.height);
            const id = cx.getImageData(0, 0, c.width, c.height);
            const out = w.jsQR ? w.jsQR(id.data, c.width, c.height) : null;
            samples.push({
              trial: t,
              ok: !!out,
              data: out?.data ?? null,
              settings: track.getSettings(),
              motion,
              frame: c.toDataURL("image/jpeg", 0.6),
            });
            await new Promise((r) => setTimeout(r, 300));
          }
          stream.getTracks().forEach((tr) => tr.stop());
          return samples;
        },
        { trials: TRIALS },
      );
      let okCount = 0;
      for (const s of harness) {
        if (s.ok) okCount++;
        const b64 = s.frame.replace(/^data:image\/jpeg;base64,/, "");
        await testInfo.attach(`device-trial-${s.trial}-${s.ok ? "ok" : "miss"}.jpg`, {
          body: Buffer.from(b64, "base64"),
          contentType: "image/jpeg",
        });
      }
      await testInfo.attach("device-telemetry.json", {
        body: Buffer.from(
          JSON.stringify(
            harness.map((s) => ({
              trial: s.trial,
              ok: s.ok,
              data: s.data,
              settings: s.settings,
              motion: s.motion,
            })),
            null,
            2,
          ),
        ),
        contentType: "application/json",
      });
      expect(
        okCount / harness.length,
        `device decode rate ${okCount}/${harness.length}`,
      ).toBeGreaterThanOrEqual(0.5);
    });

    // 6e. Print-PDF rasterization. We synthesize a PDF from the print popup
    //     via chromium's native `popup.pdf()` (chromium-only), then rasterise
    //     each page with pdfjs-dist in the decoder, and assert every page
    //     decodes to a valid ILWIR URL — i.e. the PDF carries the same QR
    //     bitmaps as the SVG/PNG outputs and survives PDF rasterization.
    await test.step("print PDF rasterization decodes", async () => {
      test.skip(browser.browserType().name() !== "chromium", "popup.pdf() requires chromium");
      const [popup] = await Promise.all([
        ctx.waitForEvent("page"),
        page.getByTestId("qr-print-sheet").click(),
      ]);
      await popup.waitForLoadState("domcontentloaded");
      await popup.emulateMedia({ media: "print" });
      const pdfBuf = await popup.pdf({ format: "A4", printBackground: true });
      await testInfo.attach("print-sheet.pdf", { body: pdfBuf, contentType: "application/pdf" });
      await popup.close();

      await decoder.addScriptTag({
        path: "node_modules/pdfjs-dist/build/pdf.min.mjs",
        type: "module",
      });
      // Rasterise + decode every page.
      const pdfB64 = pdfBuf.toString("base64");
      const results = await decoder.evaluate(async (b64: string) => {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const w = window as any;
        const mod = await import("/node_modules/pdfjs-dist/build/pdf.min.mjs").catch(() => null);
        const pdfjs = mod ?? w.pdfjsLib;
        if (!pdfjs) return { error: "pdfjs-not-loaded", pages: [] };
        if (pdfjs.GlobalWorkerOptions) {
          pdfjs.GlobalWorkerOptions.workerSrc = "/node_modules/pdfjs-dist/build/pdf.worker.min.mjs";
        }
        const bin = Uint8Array.from(atob(b64), (ch) => ch.charCodeAt(0));
        const doc = await pdfjs.getDocument({ data: bin, disableWorker: true }).promise;
        const pages: Array<{ page: number; ok: boolean; data: string | null }> = [];
        for (let p = 1; p <= doc.numPages; p++) {
          const page = await doc.getPage(p);
          const vp = page.getViewport({ scale: 3 });
          const c = document.createElement("canvas");
          c.width = Math.round(vp.width);
          c.height = Math.round(vp.height);
          const cx = c.getContext("2d")!;
          await page.render({ canvasContext: cx, viewport: vp }).promise;
          const id = cx.getImageData(0, 0, c.width, c.height);
          const out = w.jsQR(id.data, c.width, c.height, { inversionAttempts: "attemptBoth" });
          pages.push({ page: p, ok: !!out, data: out?.data ?? null });
        }
        return { error: null, pages };
      }, pdfB64);

      // pdfjs import can be blocked if the dev server doesn't expose
      // node_modules; tolerate by skipping rather than failing CI on infra.
      if (results.error) {
        test.info().annotations.push({ type: "pdf-rasterize-skip", description: results.error });
        return;
      }
      expect(results.pages.length, "PDF must have ≥1 page").toBeGreaterThan(0);
      const decoded = results.pages.filter(
        (p) => p.ok && /^https:\/\/ilwirsports\.app\//.test(p.data ?? ""),
      );
      expect(
        decoded.length,
        `every PDF page must contain a decodable ILWIR QR (got ${decoded.length}/${results.pages.length})`,
      ).toBe(results.pages.length);
    });

    await decoder.close();
    await ctx.close();
  });
});
