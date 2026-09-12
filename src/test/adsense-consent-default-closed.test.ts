import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/analytics", () => ({ track: vi.fn() }));

import { getAdsConsent, setAdsConsent } from "@/components/ads/AdSenseLoader";

// CONSENT_KEY is module-private in AdSenseLoader.tsx ("ilwir.ads_consent").
const CONSENT_KEY = "ilwir.ads_consent";

type StorageStub = {
  getItem: ReturnType<typeof vi.fn>;
  setItem: ReturnType<typeof vi.fn>;
  _store: Map<string, string>;
};

function makeStorage(initial: Record<string, string> = {}): StorageStub {
  const store = new Map<string, string>(Object.entries(initial));
  return {
    getItem: vi.fn((k: string) => (store.has(k) ? store.get(k)! : null)),
    setItem: vi.fn((k: string, v: string) => {
      store.set(k, String(v));
    }),
    _store: store,
  };
}

/** Install a minimal `window` global backed by the given storage stub. */
function stubWindow(storage: Pick<StorageStub, "getItem" | "setItem">, gtag?: ReturnType<typeof vi.fn>) {
  const dispatchEvent = vi.fn();
  const w: Record<string, unknown> = {
    localStorage: storage,
    sessionStorage: { getItem: vi.fn(() => null), setItem: vi.fn() },
    dispatchEvent,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  };
  if (gtag) w.gtag = gtag;
  vi.stubGlobal("window", w);
  if (typeof (globalThis as { CustomEvent?: unknown }).CustomEvent === "undefined") {
    // Minimal CustomEvent fallback so `new CustomEvent(type, { detail })`
    // inside the module under test keeps working on bare node.
    class FakeCustomEvent {
      type: string;
      detail: unknown;
      constructor(type: string, init?: { detail?: unknown }) {
        this.type = type;
        this.detail = init?.detail;
      }
    }
    vi.stubGlobal("CustomEvent", FakeCustomEvent);
  }
  return { dispatchEvent };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("AdSense consent defaults closed (GDPR / Consent Mode v2 opt-in)", () => {
  it("returns denied when window is undefined (SSR)", () => {
    vi.unstubAllGlobals();
    delete (globalThis as { window?: unknown }).window;
    expect(typeof window).toBe("undefined");
    expect(getAdsConsent()).toBe("denied");
  });

  it("returns denied when localStorage has no consent item (new visitor, opt-in)", () => {
    stubWindow(makeStorage());
    expect(getAdsConsent()).toBe("denied");
  });

  it('returns denied when localStorage holds "denied"', () => {
    stubWindow(makeStorage({ [CONSENT_KEY]: "denied" }));
    expect(getAdsConsent()).toBe("denied");
  });

  it('returns granted only on an explicit "granted" value', () => {
    stubWindow(makeStorage({ [CONSENT_KEY]: "granted" }));
    expect(getAdsConsent()).toBe("granted");
  });

  it("fails closed to denied when localStorage throws (private browsing / disabled storage)", () => {
    stubWindow({
      getItem: vi.fn(() => {
        throw new Error("SecurityError: storage blocked");
      }),
      setItem: vi.fn(),
    });
    expect(getAdsConsent()).toBe("denied");
  });

  it('setAdsConsent("granted") persists, pushes granted Consent Mode v2 update, and dispatches the event', () => {
    const storage = makeStorage();
    const gtag = vi.fn();
    const { dispatchEvent } = stubWindow(storage, gtag);

    setAdsConsent("granted");

    expect(storage.setItem).toHaveBeenCalledWith(CONSENT_KEY, "granted");
    expect(gtag).toHaveBeenCalledWith("consent", "update", {
      ad_storage: "granted",
      ad_user_data: "granted",
      ad_personalization: "granted",
      analytics_storage: "granted",
    });
    const consentCalls = dispatchEvent.mock.calls.filter(
      ([evt]) => (evt as { type?: string }).type === "ilwir:ads-consent",
    );
    expect(consentCalls).toHaveLength(1);
    expect((consentCalls[0][0] as { detail?: unknown }).detail).toBe("granted");
  });

  it('setAdsConsent("denied") persists, pushes denied Consent Mode v2 update, and dispatches the event', () => {
    const storage = makeStorage({ [CONSENT_KEY]: "granted" });
    const gtag = vi.fn();
    const { dispatchEvent } = stubWindow(storage, gtag);

    setAdsConsent("denied");

    expect(storage.setItem).toHaveBeenCalledWith(CONSENT_KEY, "denied");
    expect(gtag).toHaveBeenCalledWith("consent", "update", {
      ad_storage: "denied",
      ad_user_data: "denied",
      ad_personalization: "denied",
      analytics_storage: "denied",
    });
    const consentCalls = dispatchEvent.mock.calls.filter(
      ([evt]) => (evt as { type?: string }).type === "ilwir:ads-consent",
    );
    expect(consentCalls).toHaveLength(1);
    expect((consentCalls[0][0] as { detail?: unknown }).detail).toBe("denied");
  });
});
