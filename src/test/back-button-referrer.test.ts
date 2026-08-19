/**
 * Regression coverage for BackButton referrer-tracking.
 *
 * Verifies the resolution priority:
 *   1. router location.state.from
 *   2. sessionStorage["ilwir.back.referrer"]
 *   3. fallbackTo prop
 *
 * Plus the plant + one-shot consume contract for sessionStorage.
 */
import { describe, it, expect, beforeEach, vi } from "vitest";

const navigateMock = vi.fn();
let mockLocationState: { from?: string } | undefined;

vi.mock("@tanstack/react-router", () => ({
  useNavigate: () => navigateMock,
  useLocation: () => ({ state: mockLocationState }),
}));

import { useBackNavigation, plantBackReferrer } from "@/components/navigation/BackButton";

const REFERRER_KEY = "ilwir.back.referrer";

describe("BackButton referrer navigation", () => {
  beforeEach(() => {
    navigateMock.mockReset();
    mockLocationState = undefined;
    try {
      window.sessionStorage.clear();
    } catch {
      /* ignore */
    }
  });

  it("uses router location.state.from when present (highest priority)", () => {
    mockLocationState = { from: "/state-source" };
    window.sessionStorage.setItem(REFERRER_KEY, "/session-source");
    const go = useBackNavigation("/fallback");
    go();
    expect(navigateMock).toHaveBeenCalledWith(expect.objectContaining({ to: "/state-source" }));
  });

  it("falls back to sessionStorage referrer when state.from is missing", () => {
    window.sessionStorage.setItem(REFERRER_KEY, "/session-source");
    const go = useBackNavigation("/fallback");
    go();
    expect(navigateMock).toHaveBeenCalledWith(expect.objectContaining({ to: "/session-source" }));
  });

  it("falls back to fallbackTo when no referrer is planted", () => {
    const go = useBackNavigation("/fallback");
    go();
    expect(navigateMock).toHaveBeenCalledWith(expect.objectContaining({ to: "/fallback" }));
  });

  it("consumes the sessionStorage referrer (one-shot)", () => {
    window.sessionStorage.setItem(REFERRER_KEY, "/once");
    const go = useBackNavigation("/fallback");
    go();
    expect(window.sessionStorage.getItem(REFERRER_KEY)).toBeNull();
  });

  it("plantBackReferrer writes the referrer key", () => {
    plantBackReferrer("/some/origin");
    expect(window.sessionStorage.getItem(REFERRER_KEY)).toBe("/some/origin");
  });
});
