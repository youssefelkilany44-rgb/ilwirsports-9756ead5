import { describe, expect, it } from "vitest";
import { BRANDED_SHORTLINKS, brandedShortlinkRedirect } from "@/lib/branded-shortlinks.server";

describe("brandedShortlinkRedirect", () => {
  it("302s /25-duas to the product page with the campaign UTM baked in", () => {
    const res = brandedShortlinkRedirect(new Request("https://ilwirsports.app/25-duas"));
    expect(res).not.toBeNull();
    expect(res!.status).toBe(302);
    expect(res!.headers.get("location")).toBe(
      "https://ilwirsports.app/product/25-quranic-duas-for-kids-easy-to-master" +
        "?utm_source=whatsapp&utm_medium=group&utm_campaign=duas_launch",
    );
  });

  it("matches the path regardless of an incoming query string", () => {
    const res = brandedShortlinkRedirect(new Request("https://ilwirsports.app/25-duas?ref=group2"));
    expect(res!.status).toBe(302);
    expect(res!.headers.get("location")).toContain("utm_campaign=duas_launch");
  });

  it("leaves every other path and method alone", () => {
    expect(brandedShortlinkRedirect(new Request("https://ilwirsports.app/25-dua"))).toBeNull();
    expect(brandedShortlinkRedirect(new Request("https://ilwirsports.app/"))).toBeNull();
    expect(
      brandedShortlinkRedirect(new Request("https://ilwirsports.app/25-duas", { method: "POST" })),
    ).toBeNull();
  });

  it("keeps every target on the same origin with only tracking params", () => {
    for (const target of Object.values(BRANDED_SHORTLINKS)) {
      expect(target.startsWith("/")).toBe(true);
      const params = new URL(target, "https://ilwirsports.app").searchParams;
      for (const key of params.keys()) {
        expect(key.startsWith("utm_")).toBe(true);
      }
    }
  });
});
