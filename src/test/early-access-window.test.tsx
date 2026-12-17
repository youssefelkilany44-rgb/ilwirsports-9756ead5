/**
 * Early access — the rule and the render branch.
 *
 * Until 2026-12-17 the gate only refused tier "free", so every paid tier could buy
 * an early-access product from the moment `early_access_until` was set and the
 * advertised 48h / 72h meant nothing. The rule is now measured back from the
 * public release (Elite 72h, ILWIR+ and Pro 48h, free at release).
 *
 * No product carries a window today, so this test is the only place the branch
 * runs. It exercises the real helpers - membership-perks is NOT mocked - and
 * asserts both the countdown branch and the buy branch.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import React from "react";

const membershipMock = vi.hoisted(() => vi.fn());

vi.mock("@/hooks/use-membership", () => ({ useMembership: membershipMock }));
vi.mock("@/lib/i18n", () => ({
  useI18n: () => ({
    t: (key: string, params?: Record<string, unknown>) =>
      params && "time" in params ? `${key}:${String(params.time)}` : key,
  }),
}));
vi.mock("@tanstack/react-router", () => ({
  Link: ({ children, ...props }: { children: React.ReactNode }) => <a {...props}>{children}</a>,
}));

import { EarlyAccessGate, isLockedByEarlyAccess } from "@/components/membership/EarlyAccessGate";
import {
  earlyAccessOpensAt,
  earlyAccessWindowHours,
  type MembershipTier,
} from "@/lib/membership-perks";

const HOUR = 3_600_000;

function releaseIn(hours: number): string {
  return new Date(Date.now() + hours * HOUR).toISOString();
}

function renderGate(tier: MembershipTier, hoursToRelease: number) {
  membershipMock.mockReturnValue({ tier, isResolved: true, isError: false });
  return render(
    <EarlyAccessGate earlyAccessUntil={releaseIn(hoursToRelease)}>
      <button type="button">Buy now</button>
    </EarlyAccessGate>,
  );
}

afterEach(() => {
  cleanup();
  membershipMock.mockReset();
});

describe("earlyAccessWindowHours", () => {
  it("gives Elite 72h, ILWIR+ and Pro 48h, and free nothing", () => {
    expect(earlyAccessWindowHours("elite")).toBe(72);
    expect(earlyAccessWindowHours("plus")).toBe(48);
    expect(earlyAccessWindowHours("pro")).toBe(48);
    expect(earlyAccessWindowHours("free")).toBe(0);
  });

  it("measures the window back from the public release", () => {
    const release = Date.parse("2026-12-20T00:00:00.000Z");
    expect(earlyAccessOpensAt(release, "elite")).toBe(release - 72 * HOUR);
    expect(earlyAccessOpensAt(release, "pro")).toBe(release - 48 * HOUR);
    expect(earlyAccessOpensAt(release, "free")).toBe(release);
  });
});

describe("EarlyAccessGate render branch", () => {
  it("shows free a countdown and no buy CTA", () => {
    renderGate("free", 36);
    expect(screen.queryByRole("button", { name: "Buy now" })).toBeNull();
    expect(screen.getByText(/gate\.unlockEarlyAccess/)).toBeTruthy();
  });

  it("lets ILWIR+ buy inside the 48h window", () => {
    renderGate("plus", 36);
    expect(screen.getByRole("button", { name: "Buy now" })).toBeTruthy();
  });

  it("holds ILWIR+ at a countdown outside the 48h window", () => {
    renderGate("plus", 60);
    expect(screen.queryByRole("button", { name: "Buy now" })).toBeNull();
    expect(screen.getByText(/membership\.earlyAccessOpensIn/)).toBeTruthy();
  });

  it("holds Pro at a countdown outside the 48h window", () => {
    renderGate("pro", 60);
    expect(screen.queryByRole("button", { name: "Buy now" })).toBeNull();
    expect(screen.getByText(/membership\.earlyAccessOpensIn/)).toBeTruthy();
  });

  it("lets Elite buy inside the 72h window where ILWIR+ cannot", () => {
    renderGate("elite", 60);
    expect(screen.getByRole("button", { name: "Buy now" })).toBeTruthy();
  });

  it("renders the buy CTA unchanged once the drop is public", () => {
    membershipMock.mockReturnValue({ tier: "free", isResolved: true, isError: false });
    render(
      <EarlyAccessGate earlyAccessUntil={new Date(Date.now() - HOUR).toISOString()}>
        <button type="button">Buy now</button>
      </EarlyAccessGate>,
    );
    expect(screen.getByRole("button", { name: "Buy now" })).toBeTruthy();
  });
});

describe("isLockedByEarlyAccess", () => {
  it("locks each tier until its own window opens", () => {
    const in36h = new Date(Date.now() + 36 * HOUR).toISOString();
    const in60h = new Date(Date.now() + 60 * HOUR).toISOString();
    expect(isLockedByEarlyAccess(in36h, "free")).toBe(true);
    expect(isLockedByEarlyAccess(in36h, "plus")).toBe(false);
    expect(isLockedByEarlyAccess(in60h, "plus")).toBe(true);
    expect(isLockedByEarlyAccess(in60h, "elite")).toBe(false);
    expect(isLockedByEarlyAccess(null, "free")).toBe(false);
  });
});
