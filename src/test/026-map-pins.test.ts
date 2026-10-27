import { describe, expect, it } from "vitest";
import { createSessionClusterIcon, createSessionPinIcon } from "@/lib/map/pins";

function fakeLeaflet() {
  return {
    divIcon(options: Record<string, unknown>) {
      return { options };
    },
  };
}

describe("branded session map pins", () => {
  it("includes an accessible label with the escaped session title and a sport glyph", () => {
    const icon = createSessionPinIcon(fakeLeaflet(), {
      title: "Futsal <under lights>",
      sportSlug: "futsal",
      isJoinedOrHosted: true,
    });

    const html = String(icon.options.html);
    expect(html).toContain('aria-label="Futsal &lt;under lights&gt;"');
    expect(html).toContain("<svg");
    expect(html).toContain("ilwir-map-pin--personal");
    expect(String(icon.options.className)).toContain("ilwir-map-pin-icon");
    expect(icon.options.iconSize).toEqual([44, 44]);
  });

  it("adds the selected class only to the selected pin", () => {
    const leaflet = fakeLeaflet();
    const regular = createSessionPinIcon(leaflet, { title: "Open court" });
    const selected = createSessionPinIcon(leaflet, { title: "Open court", selected: true });

    expect(String(regular.options.html)).not.toContain("ilwir-map-pin--selected");
    expect(String(selected.options.html)).toContain("ilwir-map-pin--selected");
  });

  it("renders the cluster count inside the dark glass cluster icon", () => {
    const icon = createSessionClusterIcon(fakeLeaflet(), 23);

    expect(String(icon.options.html)).toContain('aria-label="23 nearby sessions"');
    expect(String(icon.options.html)).toContain(">23</span>");
    expect(String(icon.options.html)).toContain("ilwir-map-cluster");
  });
});
