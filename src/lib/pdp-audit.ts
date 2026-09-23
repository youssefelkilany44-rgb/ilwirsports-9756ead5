type MeasurableElement = {
  clientWidth: number;
  scrollWidth: number;
};

export type PdpAuditDocument = {
  documentElement: Pick<MeasurableElement, "scrollWidth">;
  querySelector(selector: string): unknown;
};

const REQUIRED_REGIONS = [
  {
    selector: "[data-testid='pdp-success']",
    label: "Product page did not reach its ready state",
  },
  {
    selector:
      "[data-testid='pdp-effective-price'], [data-testid='pdp-price'], [data-testid='pdp-sticky-price']",
    label: "Authoritative product price is missing",
  },
  {
    selector: "[data-testid='pdp-primary-cta']",
    label: "Primary purchase action is missing",
  },
  { selector: "[data-testid='pdp-reviews']", label: "Reviews region is missing" },
  { selector: "[data-testid='pdp-faq']", label: "FAQ region is missing" },
  { selector: "[data-testid='pdp-trust']", label: "Trust region is missing" },
] as const;

/**
 * A PDP preview is useful only when it inspected a loaded, purchasable product.
 * Missing regions are evidence gaps, never a pass based solely on page width.
 */
export function inspectPdpDocument(doc: PdpAuditDocument, viewportWidth: number): string[] {
  const problems: string[] = [];

  if (doc.documentElement.scrollWidth > viewportWidth + 1) {
    problems.push(`Horizontal scroll: ${doc.documentElement.scrollWidth}px > ${viewportWidth}px`);
  }

  for (const region of REQUIRED_REGIONS) {
    const element = doc.querySelector(region.selector) as MeasurableElement | null;
    if (!element) {
      problems.push(region.label);
      continue;
    }
    if (element.scrollWidth > element.clientWidth + 1) {
      problems.push(`${region.label.replace(" is missing", "")} clips horizontally`);
    }
  }

  return problems;
}
