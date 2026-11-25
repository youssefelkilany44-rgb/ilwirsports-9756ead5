vi.mock("@/lib/store/visual-template.loader", () => ({
  loadEntityTemplate: async () => null,
  loadProductTemplate: async () => null,
}));
// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";

const scenario = vi.hoisted(() => ({
  locale: "en",
  fetched: { delivery_window_text: null, returns_policy_text: null } as {
    delivery_window_text: Record<string, string> | null;
    returns_policy_text: Record<string, string> | null;
  },
  loaderData: { delivery_window_text: null, returns_policy_text: null } as {
    delivery_window_text: Record<string, string> | null;
    returns_policy_text: Record<string, string> | null;
  },
  shouldThrow: false,
  loaderCalls: 0,
}));

vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => (config: Record<string, unknown>) => ({
    ...config,
    useLoaderData: () => scenario.loaderData,
  }),
}));
vi.mock("@tanstack/react-start", () => ({ useServerFn: (value: unknown) => value }));
vi.mock("@tanstack/react-query", () => ({
  useQuery: ({ initialData }: { initialData: unknown }) => ({
    data: initialData,
    isLoading: false,
  }),
}));
vi.mock("@/lib/store-trust.functions", () => ({
  getStoreTrustSettings: async () => {
    scenario.loaderCalls++;
    if (scenario.shouldThrow) throw new Error("public settings source unavailable");
    return scenario.fetched;
  },
}));
vi.mock("@/lib/routes", () => ({
  shareUrl: { shippingReturns: () => "https://ilwirsports.app/shipping-returns" },
}));
vi.mock("@/lib/i18n", () => ({
  useI18n: () => ({
    locale: scenario.locale,
    t: (key: string) =>
      (
        ({
          "store.shippingReturns.eyebrow": "Store · Shipping & Returns",
          "store.shippingReturns.title": "Shipping & Returns",
          "store.shippingReturns.deliveryHeading": "Delivery",
          "store.shippingReturns.returnsHeading": "Returns",
          "store.shippingReturns.contactNote": "Need assistance? Contact us about your order.",
          "store.trust.deliveryFallback":
            "Delivery depends on the address. Check details before payment.",
          "store.trust.returnsFallback": "Received a wrong or damaged item? Contact ILWIR support.",
        }) as Record<string, string>
      )[key] ?? key,
  }),
}));
import { Route, ShippingReturnsPage } from "@/routes/shipping-returns";

const loader = (Route as unknown as { loader: () => Promise<typeof scenario.fetched> }).loader;
const html = () => renderToStaticMarkup(<ShippingReturnsPage />);

describe("Spec036 R223 SSR shipping and returns trust policy", () => {
  it("renders the saved admin policy in SSR without a browser data request", async () => {
    scenario.shouldThrow = false;
    scenario.loaderCalls = 0;
    scenario.locale = "en";
    scenario.fetched = {
      delivery_window_text: { en: "An administrator-defined shipping policy." },
      returns_policy_text: { en: "An administrator-defined returns policy." },
    };
    scenario.loaderData = await loader();
    expect(scenario.loaderCalls).toBe(1);
    const output = html();
    expect(output).toContain("An administrator-defined shipping policy.");
    expect(output).toContain("An administrator-defined returns policy.");
    expect(output).not.toContain("<main");
    expect(output).toContain('aria-labelledby="shipping-returns-title"');
    expect(output).toContain("sr-delivery");
    expect(output).toContain("sr-returns");
    expect(output).not.toContain("Loading...");
  });
  it("honors selected locale, using supported fallback to English for missing locales", async () => {
    scenario.locale = "ms";
    scenario.fetched = {
      delivery_window_text: { en: "Delivery in English.", ms: "Penghantaran dalam Bahasa Melayu." },
      returns_policy_text: { en: "Return details in English." },
    };
    scenario.loaderData = await loader();
    expect(html()).toContain("Penghantaran dalam Bahasa Melayu.");
    expect(html()).toContain("Return details in English.");
    scenario.locale = "en";
  });
  it("renders useful existing fallback copy when DB has no customized policy", async () => {
    scenario.shouldThrow = false;
    scenario.fetched = { delivery_window_text: null, returns_policy_text: null };
    scenario.loaderData = await loader();
    const output = html();
    expect(output).toContain("Check details before payment.");
    expect(output).toContain("Contact ILWIR support.");
    expect(output).not.toContain("Loading...");
  });
  it("renders the same trusted fallback even if upstream settings throws", async () => {
    scenario.shouldThrow = true;
    scenario.loaderData = await loader();
    expect(scenario.loaderData).toEqual({
      delivery_window_text: null,
      returns_policy_text: null,
      template: null,
    });
    expect(html()).toContain("Delivery depends on the address.");
    expect(html()).not.toContain("public settings source unavailable");
    scenario.shouldThrow = false;
  });
  it("retains canonical SEO and a single SSR data source, without new invented return terms", () => {
    const source = readFileSync("src/routes/shipping-returns.tsx", "utf8");
    const head = (
      Route as unknown as { head: () => { links: Array<{ rel: string; href: string }> } }
    ).head();
    expect(head.links).toContainEqual({
      rel: "canonical",
      href: "https://ilwirsports.app/shipping-returns",
    });
    expect(source).toContain("loader: async () => {");
    expect(source).toContain("initialData: initialPolicy");
    expect(source).not.toContain("{isLoading ?");
    expect(source).toContain('t("store.trust.deliveryFallback")');
    expect(source).toContain('t("store.trust.returnsFallback")');
    expect(source).not.toContain("14-day satisfaction guarantee");
    expect(source).not.toContain("free worldwide delivery");
  });
});
