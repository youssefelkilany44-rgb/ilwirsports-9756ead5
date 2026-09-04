/**
 * Verification of Router-level referrer tracking, scroll restoration key generation,
 * loop prevention, open-redirect defense, and search query preservation.
 */
import { describe, it, expect, beforeEach, vi } from "vitest";
import {
  isSafeInternalPath,
  parsePathDestination,
  useBackNavigation,
  plantBackReferrer,
} from "@/components/navigation/BackButton";
import { getRouter } from "@/router";

const navigateMock = vi.fn();
let mockLocation: { pathname: string; state?: { from?: string } } = {
  pathname: "/current/page",
  state: undefined,
};

vi.mock("@tanstack/react-router", async () => {
  const actual = await vi.importActual("@tanstack/react-router");
  return {
    ...actual,
    useNavigate: () => navigateMock,
    useLocation: () => mockLocation,
  };
});

const REFERRER_KEY = "ilwir.back.referrer";

describe("isSafeInternalPath security gate", () => {
  it("approves valid in-app relative paths", () => {
    expect(isSafeInternalPath("/")).toBe(true);
    expect(isSafeInternalPath("/clubs")).toBe(true);
    expect(isSafeInternalPath("/clubs/123/details?tab=overview")).toBe(true);
    expect(isSafeInternalPath("/compete#top")).toBe(true);
  });

  it("rejects external schemes and protocol-relative links (open redirect defense)", () => {
    expect(isSafeInternalPath("https://malicious.example.com")).toBe(false);
    expect(isSafeInternalPath("http://evil.com/clubs")).toBe(false);
    expect(isSafeInternalPath("//evil.com/phish")).toBe(false);
    expect(isSafeInternalPath("javascript:alert(1)")).toBe(false);
    expect(isSafeInternalPath("data:text/html,evil")).toBe(false);
    expect(isSafeInternalPath("/\\evil.com")).toBe(false);
    expect(isSafeInternalPath("")).toBe(false);
    expect(isSafeInternalPath(null)).toBe(false);
    expect(isSafeInternalPath(undefined)).toBe(false);
  });
});

describe("parsePathDestination query and hash parser", () => {
  it("parses pure pathname without query or hash", () => {
    const res = parsePathDestination("/store/products");
    expect(res.pathname).toBe("/store/products");
    expect(res.search).toBeUndefined();
    expect(res.hash).toBeUndefined();
  });

  it("parses query parameters into an object", () => {
    const res = parsePathDestination("/clubs/my-club?tab=members&sort=asc");
    expect(res.pathname).toBe("/clubs/my-club");
    expect(res.search).toEqual({ tab: "members", sort: "asc" });
    expect(res.hash).toBeUndefined();
  });

  it("parses hash fragments and strips leading #", () => {
    const res = parsePathDestination("/tournaments/t1?stage=knockout#fixture-4");
    expect(res.pathname).toBe("/tournaments/t1");
    expect(res.search).toEqual({ stage: "knockout" });
    expect(res.hash).toBe("fixture-4");
  });
});

describe("useBackNavigation loop & open-redirect defenses", () => {
  beforeEach(() => {
    navigateMock.mockReset();
    mockLocation = { pathname: "/current/subpage", state: undefined };
    try {
      window.sessionStorage.clear();
    } catch {
      /* ignore */
    }
  });

  it("rejects malicious open-redirect in state.from and falls back to fallbackTo", () => {
    mockLocation.state = { from: "https://phishing.site/login" };
    const go = useBackNavigation("/safe-root");
    go();
    expect(navigateMock).toHaveBeenCalledWith(
      expect.objectContaining({ to: "/safe-root" })
    );
  });

  it("rejects protocol-relative URL in sessionStorage and falls back to fallbackTo", () => {
    window.sessionStorage.setItem(REFERRER_KEY, "//attacker.com/steal");
    const go = useBackNavigation("/safe-root");
    go();
    expect(navigateMock).toHaveBeenCalledWith(
      expect.objectContaining({ to: "/safe-root" })
    );
  });

  it("prevents loops when candidate path matches current pathname", () => {
    // Current is /current/subpage. Referrer erroneously planted same path.
    window.sessionStorage.setItem(REFERRER_KEY, "/current/subpage?tab=overview");
    const go = useBackNavigation("/clubs");
    go();
    // Candidate matches current pathname, so it diverts to fallbackTo
    expect(navigateMock).toHaveBeenCalledWith(
      expect.objectContaining({ to: "/clubs" })
    );
  });

  it("falls back to root '/' if both candidate and fallbackTo match current pathname", () => {
    mockLocation.pathname = "/clubs";
    window.sessionStorage.setItem(REFERRER_KEY, "/clubs");
    const go = useBackNavigation("/clubs");
    go();
    expect(navigateMock).toHaveBeenCalledWith(
      expect.objectContaining({ to: "/" })
    );
  });

  it("preserves search parameters and hash when navigating back", () => {
    window.sessionStorage.setItem(
      REFERRER_KEY,
      "/clubs/123?tab=members&sort=recent#list"
    );
    const go = useBackNavigation("/clubs");
    go();

    expect(navigateMock).toHaveBeenCalledWith(
      expect.objectContaining({
        to: "/clubs/123",
        hash: "list",
      })
    );

    // Verify search updater function merges parsed parameters
    const callArg = navigateMock.mock.calls[0][0];
    const computedSearch = callArg.search({ existingParam: "kept" });
    expect(computedSearch).toEqual({
      existingParam: "kept",
      tab: "members",
      sort: "recent",
    });
  });
});

describe("Router scroll restoration key and auto-referrer tracking", () => {
  it("generates scroll restoration keys that include query parameters and hash", () => {
    const router = getRouter();
    const getKey = router.options.getScrollRestorationKey;
    expect(getKey).toBeDefined();

    const plainKey = getKey!({
      pathname: "/store",
      searchStr: "",
      hash: "",
    } as any);
    expect(plainKey).toBe("/store");

    const tabKey = getKey!({
      pathname: "/clubs/kl-club",
      searchStr: "?tab=fixtures",
      hash: "match-12",
    } as any);
    expect(tabKey).toBe("/clubs/kl-club?tab=fixtures#match-12");
  });

  it("plantBackReferrer discards external URLs to prevent poisoning", () => {
    plantBackReferrer("https://malicious.org");
    expect(window.sessionStorage.getItem(REFERRER_KEY)).toBeNull();

    plantBackReferrer("/legit/source?view=grid");
    expect(window.sessionStorage.getItem(REFERRER_KEY)).toBe(
      "/legit/source?view=grid"
    );
  });
});
