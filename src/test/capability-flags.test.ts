/**
 * Capability flags — safe OFF defaults for money/ads/autopublish (§30).
 */
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";

const ENV_KEYS = [
  "ADS_ENABLED",
  "VITE_ADS_ENABLED",
  "HITPAY_MODE",
  "HITPAY_LIVE_API_KEY",
  "HITPAY_SALT",
  "DUITNOW_ENABLED",
  "VITE_DUITNOW_ENABLED",
  "AUTO_CONTENT_ENABLED",
  "VITE_AUTO_CONTENT_ENABLED",
  "AUTO_CONTENT_AUTOPUBLISH",
  "VITE_AUTO_CONTENT_AUTOPUBLISH",
  "MERCHANT_FEEDS_ENABLED",
  "VITE_MERCHANT_FEEDS_ENABLED",
];

let saved: Record<string, string | undefined> = {};

beforeEach(() => {
  saved = {};
  for (const k of ENV_KEYS) {
    saved[k] = process.env[k];
    delete process.env[k];
  }
  vi.resetModules();
});

afterEach(() => {
  for (const k of ENV_KEYS) {
    if (saved[k] === undefined) delete process.env[k];
    else process.env[k] = saved[k];
  }
  vi.resetModules();
});

async function flags() {
  return await import("@/lib/capability-flags");
}

describe("capability flags default OFF", () => {
  it("ads, duitnow, auto-content, autopublish, merchant feeds are all off when unconfigured", async () => {
    const f = await flags();
    expect(f.adsCapability()).toBe(false);
    expect(f.duitnowEnabled()).toBe(false);
    expect(f.autoContentEnabled()).toBe(false);
    expect(f.autoContentAutopublish()).toBe(false);
    expect(f.merchantFeedsEnabled()).toBe(false);
  });

  it("live money is off when mode is not live", async () => {
    const f = await flags();
    expect(f.hitpayMode()).toBe("sandbox");
    expect(f.hitpayLiveEnabled()).toBe(false);
  });

  it("live money is off when mode is live but credentials are missing", async () => {
    process.env.HITPAY_MODE = "live";
    const f = await flags();
    expect(f.hitpayMode()).toBe("live");
    expect(f.hitpayLiveEnabled()).toBe(false);
  });

  it("autopublish requires auto-content first (independent OFF)", async () => {
    process.env.AUTO_CONTENT_AUTOPUBLISH = "true";
    const f = await flags();
    expect(f.autoContentEnabled()).toBe(false);
    expect(f.autoContentAutopublish()).toBe(false);
  });
});

describe("capability flags turn on explicitly", () => {
  it("each flag enables on truthy, ignores falsey spellings", async () => {
    process.env.AUTO_CONTENT_ENABLED = "true";
    process.env.MERCHANT_FEEDS_ENABLED = "1";
    process.env.DUITNOW_ENABLED = "false";
    const f = await flags();
    expect(f.autoContentEnabled()).toBe(true);
    expect(f.merchantFeedsEnabled()).toBe(true);
    expect(f.duitnowEnabled()).toBe(false);
  });
});
