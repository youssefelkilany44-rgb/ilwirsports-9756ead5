/**
 * T040 — the HitPay simulator ran on production (ilwirsports.app).
 *
 * Order 26624c92 was moved to paid via /admin/notifications/hitpay-simulator on
 * the live origin. The old gate keyed off NODE_ENV / PUBLIC_APP_ORIGIN, and on
 * Lovable production PUBLIC_APP_ORIGIN is unset and the Workers runtime does not
 * set NODE_ENV=production, so every check passed. This suite pins the new,
 * request-aware gate: production host, live mode, non-dev host, and non-admin
 * all refuse; a dev/preview host with an admin is the only allowed case.
 */
import { describe, expect, it } from "vitest";
import {
  checkSimulatorTransition,
  evaluateSimulatorAccess,
  isProductionHost,
  normalizeRequestHost,
} from "@/lib/simulator-gate";

const SANDBOX = { HITPAY_MODE: "sandbox" } as const;

describe("T040 — simulator request gate", () => {
  it("denies on the production host, even for an admin (the prod incident)", () => {
    for (const host of ["ilwirsports.app", "www.ilwirsports.app", "ilwirsports.lovable.app"]) {
      const verdict = evaluateSimulatorAccess({ isAdmin: true, requestHost: host, env: SANDBOX });
      expect(verdict.allowed, host).toBe(false);
      expect(verdict.reason, host).toContain("SIMULATOR_DISABLED_IN_PRODUCTION");
    }
  });

  it("denies on the production host even when the port is present", () => {
    expect(isProductionHost("ilwirsports.app:443")).toBe(true);
    expect(isProductionHost("ILWIRSPORTS.APP")).toBe(true);
    const verdict = evaluateSimulatorAccess({
      isAdmin: true,
      requestHost: "www.ilwirsports.app:443",
      env: SANDBOX,
    });
    expect(verdict.allowed).toBe(false);
  });

  it("denies when HITPAY_MODE is live, on any host", () => {
    for (const host of ["id-preview--abc.lovable.app", "localhost:5173"]) {
      const verdict = evaluateSimulatorAccess({
        isAdmin: true,
        requestHost: host,
        env: { HITPAY_MODE: "live" },
      });
      expect(verdict.allowed, host).toBe(false);
      expect(verdict.reason, host).toContain("SIMULATOR_DISABLED_IN_PRODUCTION");
    }
  });

  it("denies for a non-admin even on an allowed dev host", () => {
    const verdict = evaluateSimulatorAccess({
      isAdmin: false,
      requestHost: "id-preview--abc.lovable.app",
      env: SANDBOX,
    });
    expect(verdict.allowed).toBe(false);
    expect(verdict.reason).toContain("SIMULATOR_FORBIDDEN");
  });

  it("denies an unknown host and a missing host (fail closed)", () => {
    for (const host of ["evil.example.com", "ilwirsports.app.evil.com", "", null, undefined]) {
      const verdict = evaluateSimulatorAccess({ isAdmin: true, requestHost: host, env: SANDBOX });
      expect(verdict.allowed, String(host)).toBe(false);
    }
  });

  it("NEGATIVE CONTROL: allows a dev/preview host with an admin", () => {
    for (const host of [
      "id-preview--abc123.lovable.app",
      "project--feature-branch.lovable.app",
      "localhost:5173",
      "127.0.0.1",
      "my-app.local",
      "abc.lovableproject.com",
    ]) {
      const verdict = evaluateSimulatorAccess({ isAdmin: true, requestHost: host, env: SANDBOX });
      expect(verdict.allowed, host).toBe(true);
      expect(verdict.environment, host).toBe("non-production");
    }
  });
});

describe("T040 — the simulator never fabricates a payment", () => {
  it("refuses to move an order to paid", () => {
    const verdict = checkSimulatorTransition("paid");
    expect(verdict.allowed).toBe(false);
    expect(verdict.reason).toContain("SIMULATOR_PAID_FORBIDDEN");
  });

  it("still allows the shipped transition (notification-flow testing)", () => {
    expect(checkSimulatorTransition("shipped").allowed).toBe(true);
  });

  it("refuses any status other than the simulated set", () => {
    for (const status of ["delivered", "cancelled", "refunded", ""]) {
      expect(checkSimulatorTransition(status).allowed, status).toBe(false);
    }
  });
});

describe("T040 — host normalisation", () => {
  it("extracts a bare host from headers, URLs and forwarded chains", () => {
    expect(normalizeRequestHost("Ilwirsports.App")).toBe("ilwirsports.app");
    expect(normalizeRequestHost("localhost:5173")).toBe("localhost");
    expect(normalizeRequestHost("https://id-preview--x.lovable.app/path")).toBe(
      "id-preview--x.lovable.app",
    );
    expect(normalizeRequestHost("id-preview--x.lovable.app, proxy.internal")).toBe(
      "id-preview--x.lovable.app",
    );
    expect(normalizeRequestHost("  ")).toBe("");
    expect(normalizeRequestHost(null)).toBe("");
  });
});
