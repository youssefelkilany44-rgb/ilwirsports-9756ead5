/**
 * Footer clearance under the PDP sticky buy bar.
 *
 * Owner report (post-R-verification, /product/25-quranic-duas-for-kids-easy-to-master
 * at 375px): at max scroll the last footer link row ("Advertising choices",
 * "FAQ") sat fully behind the 79px sticky buy bar. The footer pads itself
 * with var(--pdp-buy-bar-height,0px), but the variable was published on the
 * PDP root div — which does NOT contain the storefront footer
 * (CommerceSupportFooter renders in __root.tsx, a sibling of the routed
 * page). The var fell back to 0px and 32px of padding lost to a 79px bar.
 *
 * Contract: the PDP publishes the measured bar height on
 * document.documentElement so every consumer outside the PDP root inherits
 * it, and the footer keeps consuming that variable.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (p: string) => readFileSync(p, "utf8");
const PDP = read("src/components/store/ProductDetail.tsx");
const ROOT = read("src/routes/__root.tsx");

describe("PDP footer bar clearance", () => {
  it("publishes the buy-bar height on document.documentElement, not the PDP root", () => {
    expect(PDP).toContain("document.documentElement.style");
    expect(PDP).toContain("publishPdpBuyBarHeight(stickyBarNode, target)");
    expect(PDP).toContain("releasePdpBuyBarHeight(target)");
    expect(PDP).not.toContain("publishPdpBuyBarHeight(stickyBarNode, root.style)");
  });

  it("storefront footer pads itself with the published variable", () => {
    expect(ROOT).toContain("pb-[calc(2rem+var(--pdp-buy-bar-height,0px))]");
  });

  it("PDP root keeps consuming the variable with its 9rem fallback", () => {
    expect(PDP).toContain(
      "pb-[calc(var(--action-bar-offset)+var(--pdp-buy-bar-height,9rem)+0.75rem)]",
    );
  });
});
