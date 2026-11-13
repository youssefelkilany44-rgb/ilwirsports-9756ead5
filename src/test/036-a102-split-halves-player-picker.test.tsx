import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { SplitHalvesPlayerPicker } from "@/components/sessions/SplitHalvesPlayerPicker";
import { splitHalvesConfigSchema } from "@/lib/sessions/split-halves";
import { readFileSync } from "node:fs";

describe("A102 — Pick Your Spot package selection (source-only until release)", () => {
  const config = splitHalvesConfigSchema.parse({
    enabled: true, halves_count: 3, segment_minutes_note: 25,
    currency: "MYR", tiers: [
      { halves: 1, price_cents: 700 },
      { halves: 2, price_cents: 1300 },
      { halves: 3, price_cents: 1800 },
    ],
  });
  it("shows exact three host-controlled tier prices and informational minutes", () => {
    const html = renderToStaticMarkup(createElement(SplitHalvesPlayerPicker, {
      config, value: 2, onChange: () => {},
    }));
    expect(html).toContain("How many playing halves");
    expect(html).toContain("25 min");
    expect(html).toContain("RM 7.00");
    expect(html).toContain("RM 13.00");
    expect(html).toContain("RM 18.00");
    expect(html).toContain('aria-checked="true"');
  });
  it("is mounted inside existing Pick Your Spot and not before the Dua", () => {
    const sheet = readFileSync("src/components/lineup/PickSpotSheet.tsx", "utf8");
    const detail = readFileSync("src/routes/sessions.$sessionId.tsx", "utf8");
    expect(sheet).toContain("<SplitHalvesPlayerPicker");
    expect(detail).toContain("splitHalvesConfig={splitConfig}");
    expect(detail.indexOf("<DuaBeforeLeavingModal")).toBeLessThan(detail.indexOf("<PickSpotSheet"));
    expect(detail).toContain("splitHalvesPackageLabel={splitPackageLabel}");
    expect(detail).toContain("splitPaymentReady");
  });
});
