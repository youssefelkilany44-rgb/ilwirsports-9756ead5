export const PDP_BUY_BAR_HEIGHT_VAR = "--pdp-buy-bar-height";

type HeightStyle = Pick<CSSStyleDeclaration, "getPropertyValue" | "setProperty" | "removeProperty">;

export function publishPdpBuyBarHeight(
  bar: Pick<HTMLElement, "offsetHeight">,
  style: HeightStyle,
): void {
  const height = Math.ceil(bar.offsetHeight);
  if (!Number.isFinite(height) || height < 0) return;
  const next = `${height}px`;
  if (style.getPropertyValue(PDP_BUY_BAR_HEIGHT_VAR) !== next) {
    style.setProperty(PDP_BUY_BAR_HEIGHT_VAR, next);
  }
}

export function releasePdpBuyBarHeight(style: HeightStyle): void {
  style.removeProperty(PDP_BUY_BAR_HEIGHT_VAR);
}
