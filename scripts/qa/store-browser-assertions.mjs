import assert from "node:assert/strict";

export function publicProductPath(href, baseUrl) {
  const url = new URL(href, baseUrl);
  return url.origin === new URL(baseUrl).origin && /^\/product\/[^/]+$/.test(url.pathname)
    && !url.search && !url.hash ? url.pathname : null;
}

export function displayedPrice(text) {
  const match = text.match(/\b(MYR|RM|SGD|USD)\s*((?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d{2})?)(?![\d.,])\b/);
  assert.ok(match, "Missing formatted product price");
  const amount = Number(match[2].replaceAll(",", ""));
  assert.ok(Number.isFinite(amount) && amount >= 0, "Invalid product price");
  return { currency: match[1] === "RM" ? "MYR" : match[1], amount };
}

export async function pricedProductLinks(page, baseUrl) {
  const links = await page.locator('a[href*="/product/"]').evaluateAll((nodes) => nodes
    .filter((node) => node.getClientRects().length && getComputedStyle(node).visibility !== "hidden")
    .map((node) => ({ href: node.getAttribute("href"), text: node.textContent ?? "" })));
  return links.flatMap((link) => {
    const path = publicProductPath(link.href, baseUrl);
    if (!path) return [];
    try { return [{ path, price: displayedPrice(link.text) }]; } catch { return []; }
  });
}

export async function assertNoPageOverflow(page) {
  const geometry = await page.evaluate(() => ({
    content: document.documentElement.scrollWidth,
    viewport: document.documentElement.clientWidth,
  }));
  assert.ok(geometry.content <= geometry.viewport + 1, `Horizontal overflow: ${JSON.stringify(geometry)}`);
  return geometry;
}

export async function assertStickyBarClearance(page) {
  const geometry = await page.evaluate(() => {
    const root = document.querySelector('[data-testid="pdp-success"]');
    const bar = root?.querySelector('[data-testid="pdp-sticky-bar"]');
    if (!root || !bar) return null;
    if (getComputedStyle(bar).display === "none") return { hidden: true };
    return {
      hidden: false,
      barHeight: bar.getBoundingClientRect().height,
      bottom: Number.parseFloat(getComputedStyle(bar).bottom),
      padding: Number.parseFloat(getComputedStyle(root).paddingBottom),
    };
  });
  assert.ok(geometry, "PDP buy-bar clearance target missing");
  if (geometry.hidden) return geometry;
  assert.ok(Number.isFinite(geometry.bottom) && Number.isFinite(geometry.padding) &&
    geometry.padding >= geometry.barHeight + geometry.bottom + 8,
  `Insufficient PDP scroll clearance: ${JSON.stringify(geometry)}`);
  return geometry;
}

export async function assertPdpShellPadding(page) {
  const geometry = await page.getByTestId("app-shell-content").evaluate((node) => ({
    actual: Number.parseFloat(getComputedStyle(node).paddingBottom),
    keyboard: Number.parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--kb-inset")) || 0,
  }));
  assert.ok(Number.isFinite(geometry.actual) && geometry.actual <= geometry.keyboard + 1,
    `Hidden bottom-nav gap on PDP: ${JSON.stringify(geometry)}`);
  return geometry;
}

export async function assertFullTarget(locator, { minimumSize = 44 } = {}) {
  await locator.scrollIntoViewIfNeeded({ timeout: 5000 });
  // Check actionability without submitting a cart or purchase.
  await locator.click({ trial: true, timeout: 3000 });
  const geometry = await locator.evaluate((node) => {
    const rect = node.getBoundingClientRect();
    const viewport = window.visualViewport;
    const bounds = { x: viewport?.offsetLeft ?? 0, y: viewport?.offsetTop ?? 0,
      width: viewport?.width ?? innerWidth, height: viewport?.height ?? innerHeight };
    let opaque = true;
    for (let ancestor = node; ancestor; ancestor = ancestor.parentElement) {
      if (Number(getComputedStyle(ancestor).opacity) === 0) opaque = false;
    }
    const uncovered = [0.15, 0.5, 0.85].every((x) => [0.15, 0.5, 0.85].every((y) => {
      const target = document.elementFromPoint(rect.left + rect.width * x, rect.top + rect.height * y);
      return target === node || node.contains(target);
    }));
    const range = document.createRange();
    range.selectNodeContents(node);
    const textFits = [...range.getClientRects()].every((r) => r.width === 0 ||
      (r.left >= rect.left - 1 && r.right <= rect.right + 1 && r.top >= rect.top - 1 && r.bottom <= rect.bottom + 1));
    return { x: rect.x, y: rect.y, width: rect.width, height: rect.height,
      inside: rect.left >= bounds.x - 1 && rect.top >= bounds.y - 1 &&
        rect.right <= bounds.x + bounds.width + 1 && rect.bottom <= bounds.y + bounds.height + 1,
      opaque, uncovered, textFits };
  });
  assert.ok(geometry.inside, `Clipped control: ${JSON.stringify(geometry)}`);
  assert.ok(geometry.opaque && geometry.uncovered, "Occluded or transparent control");
  assert.ok(geometry.width >= minimumSize && geometry.height >= minimumSize, "Undersized control");
  assert.ok(geometry.textFits, "Control text overflows its bounds");
  return geometry;
}

export async function verifyGateControls(browser) {
  const page = await browser.newPage({ viewport: { width: 375, height: 812 } });
  try {
    await page.setContent('<button style="position:fixed;left:20px;top:20px;width:180px;height:48px">Buy fixture</button>');
    const button = page.getByRole("button");
    await assertFullTarget(button);
    await page.evaluate(() => {
      const cover = document.createElement("div");
      cover.id = "cover";
      cover.style.cssText = "position:fixed;inset:0;z-index:2;background:white";
      document.body.append(cover);
    });
    await assert.rejects(() => assertFullTarget(button), /Timeout|Occluded/);
    await page.evaluate(() => { document.getElementById("cover").remove(); document.querySelector("button").style.left = "350px"; });
    await assert.rejects(() => assertFullTarget(button), /Clipped|Timeout/);
    await page.evaluate(() => { const node = document.querySelector("button"); node.style.left = "20px"; node.style.opacity = "0"; });
    await assert.rejects(() => assertFullTarget(button), /transparent/);
    await page.evaluate(() => { const node = document.querySelector("button"); node.style.opacity = "1"; node.style.height = "20px"; });
    await assert.rejects(() => assertFullTarget(button), /Undersized/);
    await page.evaluate(() => { const node = document.querySelector("button"); node.style.height = "48px"; node.disabled = true; });
    await assert.rejects(() => assertFullTarget(button), /Timeout/);
    await page.evaluate(() => {
      const node = document.querySelector("button");
      node.disabled = false;
      node.style.whiteSpace = "nowrap";
      node.textContent = "A very long fixture label that must not fit within this button";
    });
    await assert.rejects(() => assertFullTarget(button), /text overflows/);
    await page.setContent('<div style="width:600px">Overflow fixture</div>');
    await assert.rejects(() => assertNoPageOverflow(page), /Horizontal overflow/);
    await page.setContent('<div data-testid="pdp-success" style="padding-bottom:278px"><div data-testid="pdp-sticky-bar" style="position:fixed;bottom:16px;height:246px;width:100%">Buy fixture</div></div>');
    assert.equal((await assertStickyBarClearance(page)).barHeight, 246);
    await page.locator('[data-testid="pdp-success"]').evaluate((node) => { node.style.paddingBottom = "144px"; });
    await assert.rejects(() => assertStickyBarClearance(page), /Insufficient PDP scroll clearance/);
    await page.setContent('<div data-testid="app-shell-content" style="padding-bottom:0"></div>');
    await assertPdpShellPadding(page);
    await page.locator('[data-testid="app-shell-content"]').evaluate((node) => { node.style.paddingBottom = "80px"; });
    await assert.rejects(() => assertPdpShellPadding(page), /Hidden bottom-nav gap/);
    const base = "https://qa.invalid";
    await page.setContent('<a href="/store/orders">Orders MYR 89.00</a><a href="https://foreign.invalid/product/item">MYR 89.00</a><a href="/product/loading">Loading</a>');
    assert.deepEqual(await pricedProductLinks(page, base), []);
    await page.setContent('<a href="/product/fixture-jersey">QA jersey MYR 89.00</a>');
    assert.deepEqual(await pricedProductLinks(page, base), [{ path: "/product/fixture-jersey", price: { currency: "MYR", amount: 89 } }]);
    for (const value of ["MYR NaN", "Free", "MYR 12.345", "MYR 1,23.00"]) {
      assert.throws(() => displayedPrice(value), /price/);
    }
    return ["uncovered-control", "covered-control-rejected", "clipped-control-rejected",
      "transparent-control-rejected", "undersized-control-rejected", "disabled-control-rejected", "text-overflow-rejected",
      "overflow-rejected", "measured-sticky-clearance", "under-padded-sticky-rejected",
      "pdp-shell-clearance", "hidden-nav-gap-rejected",
      "false-product-links-rejected", "real-priced-link", "invalid-price-rejected"];
  } finally { await page.close(); }
}
