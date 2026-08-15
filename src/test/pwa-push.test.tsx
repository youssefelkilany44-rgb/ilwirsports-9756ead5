import { describe, expect, it, afterEach, beforeEach, vi } from "vitest";
import { cleanup, render, screen, fireEvent, act } from "@testing-library/react";
import React from "react";
import { isInstalledPWA, isStandalone, openInstallPrompt } from "@/hooks/use-pwa-install";
import { PushPromptBanner } from "@/components/notifications/PushPromptBanner";
import { buildFcmPayload } from "@/lib/fcm.server";

const mocks = vi.hoisted(() => ({
  user: { id: "user-123", email: "test@ilwirsports.app" } as { id: string; email: string } | null,
  authLoading: false,
  pushSupported: true,
  currentPermission: "default" as NotificationPermission | "unsupported",
  cachedFcmToken: null as string | null,
  registrationError: null as string | null,
  requestPushPermission: vi.fn().mockResolvedValue("granted"),
  getDeviceToken: vi.fn().mockResolvedValue("mock-fcm-token-1234567890"),
}));

vi.mock("@/lib/auth", () => ({
  useAuth: () => ({
    user: mocks.user,
    loading: mocks.authLoading,
  }),
}));

vi.mock("@/lib/fcm", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/fcm")>();
  return {
    ...actual,
    isPushSupported: () => mocks.pushSupported,
    getCurrentPermission: () => mocks.currentPermission,
    getCachedFcmToken: () => mocks.cachedFcmToken,
    getLastFcmRegistrationError: () => mocks.registrationError,
    requestPushPermission: mocks.requestPushPermission,
    getDeviceToken: mocks.getDeviceToken,
    subscribePushState: () => () => {},
  };
});

describe("PWA Push suite", () => {
  const originalMatchMedia = window.matchMedia;
  const originalUserAgent = navigator.userAgent;

  beforeEach(() => {
    sessionStorage.clear();
    localStorage.clear();
    mocks.user = { id: "user-123", email: "test@ilwirsports.app" };
    mocks.authLoading = false;
    mocks.pushSupported = true;
    mocks.currentPermission = "default";
    mocks.cachedFcmToken = null;
    mocks.registrationError = null;
    mocks.requestPushPermission.mockClear();
    mocks.getDeviceToken.mockClear();
  });

  afterEach(() => {
    cleanup();
    window.matchMedia = originalMatchMedia;
    Object.defineProperty(navigator, "userAgent", {
      value: originalUserAgent,
      configurable: true,
    });
    delete (window.navigator as unknown as { standalone?: boolean }).standalone;
  });

  describe("FIX 1: isInstalledPWA / isStandalone detection", () => {
    it("returns true when matchMedia('(display-mode: standalone)') matches", () => {
      window.matchMedia = vi.fn().mockImplementation((query: string) => ({
        matches: query === "(display-mode: standalone)",
        media: query,
        onchange: null,
        addListener: vi.fn(),
        removeListener: vi.fn(),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        dispatchEvent: vi.fn(),
      }));

      expect(isInstalledPWA()).toBe(true);
      expect(isStandalone()).toBe(true);
    });

    it("returns true when iOS navigator.standalone is true", () => {
      window.matchMedia = vi.fn().mockImplementation((query: string) => ({
        matches: false,
        media: query,
        onchange: null,
        addListener: vi.fn(),
        removeListener: vi.fn(),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        dispatchEvent: vi.fn(),
      }));
      Object.defineProperty(window.navigator, "standalone", {
        value: true,
        configurable: true,
      });

      expect(isInstalledPWA()).toBe(true);
      expect(isStandalone()).toBe(true);
    });

    it("returns false when neither standalone matchMedia nor navigator.standalone is true", () => {
      window.matchMedia = vi.fn().mockImplementation((query: string) => ({
        matches: false,
        media: query,
        onchange: null,
        addListener: vi.fn(),
        removeListener: vi.fn(),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        dispatchEvent: vi.fn(),
      }));
      Object.defineProperty(window.navigator, "standalone", {
        value: false,
        configurable: true,
      });

      expect(isInstalledPWA()).toBe(false);
      expect(isStandalone()).toBe(false);
    });
  });

  describe("FIX 2: PushPromptBanner iOS install-gate", () => {
    it("shows install CTA on iOS when NOT installed (and does not request web push permission directly)", async () => {
      // Mock iOS UserAgent
      Object.defineProperty(navigator, "userAgent", {
        value: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1",
        configurable: true,
      });
      // Not standalone
      window.matchMedia = vi.fn().mockImplementation((query: string) => ({
        matches: false,
        media: query,
        onchange: null,
        addListener: vi.fn(),
        removeListener: vi.fn(),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        dispatchEvent: vi.fn(),
      }));
      Object.defineProperty(window.navigator, "standalone", {
        value: false,
        configurable: true,
      });

      const openInstallListener = vi.fn();
      window.addEventListener("ilwir:open-install", openInstallListener);

      render(<PushPromptBanner />);

      // Should show iOS install prompt
      expect(screen.getAllByText("Add to Home Screen").length).toBeGreaterThanOrEqual(1);
      expect(screen.getByText("Add to Home Screen to get alerts")).toBeDefined();

      const ctaBtn = screen.getByRole("button", { name: "Add to Home Screen" });
      expect(ctaBtn).toBeDefined();

      // Click CTA
      await act(async () => {
        fireEvent.click(ctaBtn);
      });

      // Should trigger open install event
      expect(openInstallListener).toHaveBeenCalled();
      // Should NOT have called push permission request
      expect(mocks.requestPushPermission).not.toHaveBeenCalled();

      window.removeEventListener("ilwir:open-install", openInstallListener);
    });

    it("shows normal push CTA on iOS when IS installed as standalone PWA", async () => {
      // Mock iOS UserAgent
      Object.defineProperty(navigator, "userAgent", {
        value: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1",
        configurable: true,
      });
      // Standalone true
      Object.defineProperty(window.navigator, "standalone", {
        value: true,
        configurable: true,
      });

      render(<PushPromptBanner />);

      // Should show standard notification prompt
      expect(screen.getByText("Turn on notifications")).toBeDefined();
      const enableBtn = screen.getByRole("button", { name: "Enable" });
      expect(enableBtn).toBeDefined();

      // Click Enable
      await act(async () => {
        fireEvent.click(enableBtn);
      });

      // Should request push permission
      expect(mocks.requestPushPermission).toHaveBeenCalled();
    });

    it("shows normal push CTA on non-iOS (Android/Desktop)", async () => {
      // Mock Android / Desktop UserAgent
      Object.defineProperty(navigator, "userAgent", {
        value: "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Mobile Safari/537.36",
        configurable: true,
      });

      render(<PushPromptBanner />);

      expect(screen.getByText("Turn on notifications")).toBeDefined();
      const enableBtn = screen.getByRole("button", { name: "Enable" });
      expect(enableBtn).toBeDefined();

      await act(async () => {
        fireEvent.click(enableBtn);
      });

      expect(mocks.requestPushPermission).toHaveBeenCalled();
    });
  });

  describe("FIX 3: Closed-delivery TTL in FCM payload", () => {
    it("sets default 86400s TTL across webpush, android, and apns", () => {
      const payload = buildFcmPayload({
        token: "mock-token-abc",
        title: "Match Confirmation",
        body: "Your session at Setia Alam is confirmed for 8:00 PM.",
        url: "/sessions/123",
      });

      const msg = payload.message as {
        webpush?: { headers?: Record<string, string> };
        android?: { ttl?: string };
        apns?: { headers?: Record<string, string> };
      };

      expect(msg.webpush?.headers?.TTL).toBe("86400");
      expect(msg.android?.ttl).toBe("86400s");
      expect(msg.apns?.headers?.["apns-expiration"]).toBeDefined();

      const expiration = Number(msg.apns?.headers?.["apns-expiration"]);
      const expectedMin = Math.floor(Date.now() / 1000) + 86390;
      const expectedMax = Math.floor(Date.now() / 1000) + 86410;
      expect(expiration).toBeGreaterThanOrEqual(expectedMin);
      expect(expiration).toBeLessThanOrEqual(expectedMax);
    });

    it("supports custom ttlSeconds override", () => {
      const payload = buildFcmPayload({
        topic: "session-updates",
        title: "Session Starting Soon",
        body: "Warm up begins in 15 minutes.",
        ttlSeconds: 3600,
      });

      const msg = payload.message as {
        webpush?: { headers?: Record<string, string> };
        android?: { ttl?: string };
        apns?: { headers?: Record<string, string> };
      };

      expect(msg.webpush?.headers?.TTL).toBe("3600");
      expect(msg.android?.ttl).toBe("3600s");

      const expiration = Number(msg.apns?.headers?.["apns-expiration"]);
      const expectedMin = Math.floor(Date.now() / 1000) + 3590;
      const expectedMax = Math.floor(Date.now() / 1000) + 3610;
      expect(expiration).toBeGreaterThanOrEqual(expectedMin);
      expect(expiration).toBeLessThanOrEqual(expectedMax);
    });
  });
});
