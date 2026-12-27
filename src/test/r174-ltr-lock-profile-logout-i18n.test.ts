import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { LOCALES, getLocaleDocumentAttributes, translate } from "@/lib/i18n";

function readRepo(rel: string): string {
  return readFileSync(resolve(process.cwd(), rel), "utf8");
}

describe("R174 permanent LTR layout lock, /profile header sign-out & OrderStatusTrack i18n", () => {
  it("locks getLocaleDocumentAttributes(locale).dir === 'ltr' for all 8 locales", () => {
    for (const locale of LOCALES) {
      const attrs = getLocaleDocumentAttributes(locale);
      expect(attrs.dir).toBe("ltr");
      expect(attrs.lang).toBe(locale === "zh" ? "zh-Hans" : locale);
    }
  });

  it("explicitly locks BottomNav to dir='ltr' so Home stays leftmost across all locales", () => {
    const nav = readRepo("src/components/layout/BottomNav.tsx");
    expect(nav).toContain('dir="ltr"');
    expect(nav).toContain("data-bottom-nav");
  });

  it("offers a two-tap header sign-out on /profile without one-tap sign-out", () => {
    const profile = readRepo("src/routes/_tabs.profile.tsx");
    expect(profile).toContain('data-testid="profile-header-signout"');
    expect(profile).toContain("if (confirmHeaderSignOut) void signOut();");
    expect(profile).toContain("else setConfirmHeaderSignOut(true);");
    expect(profile).not.toContain('data-testid="profile-header-logout-jump"');
    expect(profile).not.toContain("scrollToSignOut");
  });

  it("suppresses raw browser push-service technical errors in PushPromptBanner", () => {
    const banner = readRepo("src/components/notifications/PushPromptBanner.tsx");
    expect(banner).toContain("push service not available");
    expect(banner).not.toContain("setStatus(getLastFcmRegistrationError())");
  });

  it("localizes OrderStatusTrack and profile.action.signOut across all 8 locales", () => {
    const trackSrc = readRepo("src/components/orders/OrderStatusTrack.tsx");
    expect(trackSrc).toContain("useI18n");
    for (const locale of LOCALES) {
      expect(translate(locale, "profile.action.signOut")).not.toBe("profile.action.signOut");
      expect(translate(locale, "orders.track.placed")).not.toBe("orders.track.placed");
      expect(translate(locale, "orders.track.delivered")).not.toBe("orders.track.delivered");
      expect(translate(locale, "orders.track.cancelled")).not.toBe("orders.track.cancelled");
    }
  });
});
