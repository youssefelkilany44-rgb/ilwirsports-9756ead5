import React from "react";
import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { CountUpNumber } from "@/components/membership/CountUpNumber";
import { membershipPricingJsonLd } from "@/lib/membership-seo";
import { MEMBERSHIP_PRICING } from "@/lib/membership-perks";

describe("/membership server HTML pricing", () => {
  it("renders the visible price number in server markup", () => {
    const html = renderToStaticMarkup(<CountUpNumber value={12} />);
    expect(html).toContain(">12<");
    expect(html).not.toContain("opacity:0");
  });

  it("publishes both monthly and yearly prices for every plan as JSON-LD offers", () => {
    const ld = JSON.stringify(membershipPricingJsonLd());
    for (const tier of ["plus", "pro", "elite"] as const) {
      expect(ld).toContain(String(MEMBERSHIP_PRICING[tier].monthly));
      expect(ld).toContain(String(MEMBERSHIP_PRICING[tier].yearly));
    }
    expect(ld).toContain("ILWIR+");
    expect(ld).toContain("Pro");
    expect(ld).toContain("Elite");
  });
});
