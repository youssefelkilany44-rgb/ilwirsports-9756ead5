import { describe, expect, it } from "vitest";
import {
  eligibleWebVitalsPath,
  projectWebVital,
  webVitalEventSchema,
} from "@/lib/web-vitals-contract";

const metric = { name: "LCP", value: 2431.25, id: "v6-123-456", navigationType: "navigate" };
describe("numeric public Web Vitals contract", () => {
  it("keeps only approved numeric observations and drops DOM, URLs, text and attribution", () => {
    const projected = projectWebVital(
      {
        ...metric,
        entries: [{ target: "PRIVATE_NODE", name: "PRIVATE_URL" }],
        navigationURL: "https://example.test/private?token=PRIVATE",
        attribution: { target: "PRIVATE_CONTENT" },
      },
      375,
    );
    expect(projected).toEqual({
      measurement_version: 1,
      measurement_scope: "public_document",
      metric: "LCP",
      value: 2431.25,
      unit: "ms",
      viewport: "mobile",
      viewport_basis: "initial_width",
      navigation_type: "navigate",
      sample_id: "v6-123-456",
      sample_rate: 1,
    });
    expect(JSON.stringify(projected)).not.toContain("PRIVATE");
  });
  it("keeps a real zero CLS and does not invent an INP value when none was observed", () => {
    expect(projectWebVital({ ...metric, name: "CLS", value: 0 }, 768)).toMatchObject({
      metric: "CLS",
      value: 0,
      unit: "score",
      viewport: "desktop",
    });
    expect(projectWebVital({ ...metric, name: "INP", value: undefined }, 375)).toBeNull();
    expect(projectWebVital(null, 375)).toBeNull();
  });
  it.each([NaN, Infinity, -1])("refuses invalid numeric values: %s", (value) => {
    expect(projectWebVital({ ...metric, value }, 375)).toBeNull();
  });
  it("refuses unsupported metrics, soft navigations, unbounded identifiers and invalid viewport data", () => {
    for (const change of [
      { name: "FCP" },
      { navigationType: "soft-navigation" },
      { navigationType: undefined },
      { id: "https://example.test/private" },
      { id: "x".repeat(97) },
    ])
      expect(projectWebVital({ ...metric, ...change }, 375)).toBeNull();
    for (const width of [0, -1, NaN, Infinity]) expect(projectWebVital(metric, width)).toBeNull();
    const valid = projectWebVital(metric, 375)!;
    expect(webVitalEventSchema.safeParse({ ...valid, private: "not accepted" }).success).toBe(
      false,
    );
    expect(webVitalEventSchema.safeParse({ ...valid, unit: "score" }).success).toBe(false);
  });
  it.each([
    "/",
    "/store",
    "/product/real-kit",
    "/blog/real-guide",
    "/collections/training",
    "/pages/shipping",
    "/authors/yusuf-hatem",
    "/clubs",
    "/sessions",
    "/play",
    "/en/store",
    "/ms/store",
    "/ar/store",
    "/id/store",
    "/tr/store",
    "/ur/store",
    "/fr/store",
    "/AR/store",
    "/en-MY/store",
    "/ar-SA/blog/real-guide",
  ])("admits the explicit public route %s", (path) =>
    expect(eligibleWebVitalsPath(path)).toBe(true),
  );
  it.each([
    "/deen",
    "/ar/deen/quran",
    "/settings/barakah",
    "/profile",
    "/chats",
    "/dm/private",
    "/sessions/123/chat",
    "/clubs/123/chat",
    "/admin",
    "/orders",
    "/library",
    "/checkout",
    "/cart",
    "/auth",
    "/unknown",
    "/xx/store",
    "/zz-ZZ/store",
    "/AR/deen/quran",
    "/ar-SA/settings/barakah",
    "/fr/admin",
    "/en-MY/checkout",
    "/ar/product/kit?ilwir_template_preview=1",
    "/store?token=private",
    "/store#private",
    "/pages/%2e%2e",
    "//store",
    "/pages/../private",
    "/store\\private",
  ])("excludes private, worship or ambiguous route %s", (path) =>
    expect(eligibleWebVitalsPath(path)).toBe(false),
  );
});
