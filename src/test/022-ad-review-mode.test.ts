/**
 * 022 / lane AD / T106 — AdSense review window (FR-057).
 *
 * Google cannot approve a site whose ad code it cannot see, but a reader must
 * never see an empty ad box. Review mode separates the two: the loader is
 * injected site-wide, no unit renders, no ad request is made from content.
 */
import { afterEach, describe, expect, it } from "vitest";
import { adsAllowedOnRoute, adsEnabled, adsReviewMode, adsenseLoaderAllowed } from "@/lib/ads-config";

const saved = { ads: process.env.ADS_ENABLED, review: process.env.ADS_REVIEW_MODE };
afterEach(() => {
  if (saved.ads === undefined) delete process.env.ADS_ENABLED;
  else process.env.ADS_ENABLED = saved.ads;
  if (saved.review === undefined) delete process.env.ADS_REVIEW_MODE;
  else process.env.ADS_REVIEW_MODE = saved.review;
});

describe("review mode", () => {
  it("is off by default", () => {
    delete process.env.ADS_ENABLED;
    delete process.env.ADS_REVIEW_MODE;
    expect(adsEnabled()).toBe(false);
    expect(adsReviewMode()).toBe(false);
    expect(adsenseLoaderAllowed()).toBe(false);
  });

  it("loads the loader without enabling any unit", () => {
    delete process.env.ADS_ENABLED;
    process.env.ADS_REVIEW_MODE = "1";
    expect(adsReviewMode()).toBe(true);
    expect(adsenseLoaderAllowed()).toBe(true);
    // The whole point: a content route still renders no unit.
    expect(adsAllowedOnRoute("/blog/some-guide")).toBe(false);
    expect(adsAllowedOnRoute("/")).toBe(false);
  });

  it("treats falsey values as off", () => {
    process.env.ADS_REVIEW_MODE = "false";
    expect(adsReviewMode()).toBe(false);
    process.env.ADS_REVIEW_MODE = "0";
    expect(adsReviewMode()).toBe(false);
  });

  it("keeps the worship/privacy route gate when ads are genuinely on", () => {
    process.env.ADS_ENABLED = "true";
    delete process.env.ADS_REVIEW_MODE;
    expect(adsAllowedOnRoute("/blog/some-guide")).toBe(true);
    expect(adsAllowedOnRoute("/deen")).toBe(false);
  });
});
