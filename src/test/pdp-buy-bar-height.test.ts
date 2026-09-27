import { describe, expect, it, vi } from "vitest";
import { PDP_BUY_BAR_HEIGHT_VAR, publishPdpBuyBarHeight, releasePdpBuyBarHeight } from
  "@/components/store/pdp-buy-bar-height";

describe("PDP buy-bar scroll clearance", () => {
  it("tracks wrapped and hidden bar heights instead of assuming 9rem", () => {
    const values = new Map<string, string>();
    const style = {
      getPropertyValue: vi.fn((key: string) => values.get(key) ?? ""),
      setProperty: vi.fn((key: string, value: string) => { values.set(key, value); }),
      removeProperty: vi.fn((key: string) => { values.delete(key); return ""; }),
    } as unknown as CSSStyleDeclaration;
    const bar = { offsetHeight: 246 };

    publishPdpBuyBarHeight(bar, style);
    expect(values.get(PDP_BUY_BAR_HEIGHT_VAR)).toBe("246px");
    expect(style.setProperty).toHaveBeenCalledTimes(1);
    publishPdpBuyBarHeight(bar, style);
    expect(style.setProperty).toHaveBeenCalledTimes(1);

    bar.offsetHeight = 0;
    publishPdpBuyBarHeight(bar, style);
    expect(values.get(PDP_BUY_BAR_HEIGHT_VAR)).toBe("0px");
    releasePdpBuyBarHeight(style);
    expect(values.has(PDP_BUY_BAR_HEIGHT_VAR)).toBe(false);
  });

  it("ignores invalid measurements", () => {
    const setProperty = vi.fn();
    publishPdpBuyBarHeight({ offsetHeight: Number.NaN }, {
      getPropertyValue: () => "",
      setProperty,
      removeProperty: vi.fn(),
    } as unknown as CSSStyleDeclaration);
    expect(setProperty).not.toHaveBeenCalled();
  });
});
