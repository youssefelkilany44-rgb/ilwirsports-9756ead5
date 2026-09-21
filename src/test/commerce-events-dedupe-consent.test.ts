/**
 * Spec 014 T-014-070 / T-014-071 — purchase dedupe and consent separation.
 *
 * T-014-070's own negative control is the exact case the old implementation
 * FAILED: "Clear sessionStorage, reload, and confirm NO second purchase."
 * That is tested directly below.
 *
 * T-014-071's acceptance is that a consent-refused buyer is still counted, with
 * no personalised identifier attached.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type Gtag = (...args: unknown[]) => void;

function freshModule() {
  vi.resetModules();
  return import("@/lib/commerce-events");
}

const ITEM = {
  item_id: "var-1",
  item_name: "Obsidian Energy",
  price: 259.8,
  quantity: 1,
  currency: "MYR",
};

const PURCHASE = {
  transaction_id: "order-abc-123",
  value: 259.8,
  currency: "MYR",
  items: [ITEM],
};

describe("T-014-070: server-authoritative purchase dedupe", () => {
  let gtag: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    gtag = vi.fn();
    (globalThis as unknown as { window: unknown }).window = globalThis;
    (globalThis as unknown as { gtag?: Gtag }).gtag = gtag as unknown as Gtag;
    (globalThis as unknown as { sessionStorage: unknown }).sessionStorage = {
      _d: {} as Record<string, string>,
      getItem(k: string) {
        return (this._d as Record<string, string>)[k] ?? null;
      },
      setItem(k: string, v: string) {
        (this._d as Record<string, string>)[k] = v;
      },
      removeItem(k: string) {
        delete (this._d as Record<string, string>)[k];
      },
      clear() {
        this._d = {};
      },
    };
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("dispatches once when the server claim is won", async () => {
    const mod = await freshModule();
    const claim = vi.fn().mockResolvedValue(true);
    await mod.trackPurchase(PURCHASE, claim);

    expect(claim).toHaveBeenCalledWith("order-abc-123");
    expect(gtag).toHaveBeenCalledTimes(1);
    expect(gtag.mock.calls[0][1]).toBe("purchase");
  });

  it("NEGATIVE CONTROL: a lost server claim emits NOTHING", async () => {
    const mod = await freshModule();
    const claim = vi.fn().mockResolvedValue(false);
    await mod.trackPurchase(PURCHASE, claim);

    expect(gtag).not.toHaveBeenCalled();
  });

  it("NEGATIVE CONTROL (the exact old failure): cleared sessionStorage + reload does NOT re-emit", async () => {
    // Tab A wins the claim and emits.
    const modA = await freshModule();
    await modA.trackPurchase(PURCHASE, vi.fn().mockResolvedValue(true));
    expect(gtag).toHaveBeenCalledTimes(1);

    // "Clear sessionStorage, reload" — the old guard loses its only memory.
    (globalThis as unknown as { sessionStorage: { clear(): void } }).sessionStorage.clear();
    gtag.mockClear();

    // A second browser/device: no local memory at all, and the SERVER says no.
    const modB = await freshModule();
    await modB.trackPurchase(PURCHASE, vi.fn().mockResolvedValue(false));
    expect(gtag).not.toHaveBeenCalled();
  });

  it("a second tab in the same session does not double-fire", async () => {
    const mod = await freshModule();
    const claim = vi.fn().mockResolvedValue(true);
    await mod.trackPurchase(PURCHASE, claim);
    await mod.trackPurchase(PURCHASE, claim);

    // The client guard stops the second call before any network round trip.
    expect(claim).toHaveBeenCalledTimes(1);
    expect(gtag).toHaveBeenCalledTimes(1);
  });

  it("a FAILED claim call never drops a real purchase", async () => {
    const mod = await freshModule();
    const claim = vi.fn().mockRejectedValue(new Error("network"));
    await mod.trackPurchase(PURCHASE, claim);
    expect(gtag).toHaveBeenCalledTimes(1);
  });

  it("with no claimer injected it degrades to the old client-only behaviour", async () => {
    const mod = await freshModule();
    await mod.trackPurchase(PURCHASE);
    expect(gtag).toHaveBeenCalledTimes(1);
    await mod.trackPurchase(PURCHASE);
    expect(gtag).toHaveBeenCalledTimes(1); // still guarded locally
  });
});

describe("T-014-071: consent is not the measurement switch", () => {
  let gtag: ReturnType<typeof vi.fn>;
  let fbq: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    gtag = vi.fn();
    fbq = vi.fn();
    (globalThis as unknown as { window: unknown }).window = globalThis;
    (globalThis as unknown as { gtag?: Gtag }).gtag = gtag as unknown as Gtag;
    (globalThis as unknown as { fbq?: Gtag }).fbq = fbq as unknown as Gtag;
    (globalThis as unknown as { sessionStorage: unknown }).sessionStorage = {
      _d: {} as Record<string, string>,
      getItem(k: string) {
        return (this._d as Record<string, string>)[k] ?? null;
      },
      setItem(k: string, v: string) {
        (this._d as Record<string, string>)[k] = v;
      },
      removeItem(k: string) {
        delete (this._d as Record<string, string>)[k];
      },
      clear() {
        this._d = {};
      },
    };
    // Consent REFUSED (the default when nothing is stored).
    (globalThis as unknown as { localStorage: unknown }).localStorage = {
      getItem: () => null,
      setItem: () => {},
    };
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("ACCEPTANCE: a consent-refused purchase is STILL measured in GA4", async () => {
    const mod = await freshModule();
    await mod.trackPurchase(PURCHASE, vi.fn().mockResolvedValue(true));

    expect(gtag).toHaveBeenCalledTimes(1);
    expect(gtag.mock.calls[0][1]).toBe("purchase");
  });

  it("NEGATIVE CONTROL: no personalised ad identifier is sent when consent is refused", async () => {
    const mod = await freshModule();
    await mod.trackPurchase(PURCHASE, vi.fn().mockResolvedValue(true));

    // Meta is the personalised channel — it must NOT receive the conversion.
    expect(fbq).not.toHaveBeenCalled();
  });

  it("NEGATIVE CONTROL: non-money events are still fully consent-gated", async () => {
    // The consent separation is deliberately narrow: only conversion events
    // (purchase/refund) measure without ad consent. Browsing events do not.
    const mod = await freshModule();
    mod.trackViewItem(ITEM);
    mod.trackAddToCart(ITEM);
    mod.trackViewCart({ items: [ITEM], value: 259.8, currency: "MYR" });

    expect(gtag).not.toHaveBeenCalled();
    expect(fbq).not.toHaveBeenCalled();
  });
});
