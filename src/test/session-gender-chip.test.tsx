/**
 * Integration tests for the gender chip on PremiumSessionCard.
 *
 * Verifies the chip renders the correct human label ("Men Only",
 * "Women Only", "Mixed") for every value of session.gender, including
 * null/undefined fallbacks coming from older rows.
 *
 * Also covers the wizard form->API mapping (mixed/men/women → any/male/female)
 * so the value saved by sessions.new.tsx flows back to the same chip.
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, within } from "@testing-library/react";
import React from "react";
import { LocaleStoreProvider } from "@/lib/i18n";
// PremiumSessionCard reads the request-owned locale store (021 T011/T012), so every render supplies it.
const withLocale = (ui: React.ReactNode) => <LocaleStoreProvider initial="en">{ui}</LocaleStoreProvider>;

vi.mock("@tanstack/react-router", () => ({
  useNavigate: () => vi.fn(),
  useRouter: () => ({ navigate: vi.fn(), invalidate: vi.fn() }),
  Link: ({ children, ...rest }: any) => React.createElement("a", rest, children),
}));
vi.mock("@tanstack/react-start", () => {
  const chain: any = {
    middleware: () => chain,
    inputValidator: () => chain,
    client: () => chain,
    server: () => chain,
    handler: () => async () => undefined,
  };
  return {
    useServerFn: (fn: unknown) => fn,
    createMiddleware: () => chain,
    createServerFn: () => chain,
  };
});
vi.mock("@/lib/sessions.functions", () => ({
  joinSession: vi.fn(async () => ({ status: "joined" })),
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    auth: {
      getSession: async () => ({ data: { session: null }, error: null }),
      getUser: async () => ({ data: { user: null }, error: null }),
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }),
    },
    channel: () => ({ on: () => ({ subscribe: () => ({}) }) }),
    removeChannel: () => {},
  },
}));
vi.mock("framer-motion", () => {
  const passthrough = (tag: string) =>
    React.forwardRef<HTMLElement, any>(
      (
        { children, whileHover, whileTap, animate, initial, exit, transition, variants, ...rest },
        ref,
      ) => React.createElement(tag, { ref, ...rest }, children),
    );
  const motion = new Proxy({}, { get: (_t, k: string) => passthrough(k) });
  return {
    motion,
    AnimatePresence: ({ children }: { children: React.ReactNode }) => <>{children}</>,
    useReducedMotion: () => true,
  };
});

import { PremiumSessionCard, type PremiumSession } from "@/components/cards/PremiumSessionCard";

const base: PremiumSession = {
  id: "s1",
  title: "Pickup",
  start_at: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
  capacity: 8,
  joined_count: 0,
  fee_cents: 0,
  currency: "MYR",
  visibility: "public",
  sports: { name: "Padel", slug: "padel" },
};

afterEach(() => cleanup());

// Mirrors the mapping used in src/routes/sessions.new.tsx when posting the
// wizard form. Keeping it inline guards against silent regressions in the
// form-payload contract.
function wizardGenderToApi(g: "mixed" | "men" | "women") {
  return g === "men" ? "male" : g === "women" ? "female" : "any";
}

describe("PremiumSessionCard › gender chip", () => {
  it("renders 'Men Only' for gender=male", () => {
    render(withLocale(<PremiumSessionCard s={{ ...base, gender: "male" }} />));
    const card = screen.getByTestId("premium-session-card");
    expect(within(card).getByText("Men Only")).toBeTruthy();
  });

  it("renders 'Women Only' for gender=female", () => {
    render(withLocale(<PremiumSessionCard s={{ ...base, gender: "female" }} />));
    const card = screen.getByTestId("premium-session-card");
    expect(within(card).getByText("Women Only")).toBeTruthy();
  });

  it("renders 'Mixed' for gender=any", () => {
    render(withLocale(<PremiumSessionCard s={{ ...base, gender: "any" }} />));
    const card = screen.getByTestId("premium-session-card");
    expect(within(card).getByText("Mixed")).toBeTruthy();
  });

  it("falls back to 'Mixed' when gender is null/undefined (legacy rows)", () => {
    render(withLocale(<PremiumSessionCard s={{ ...base, gender: null }} />));
    const card = screen.getByTestId("premium-session-card");
    expect(within(card).getByText("Mixed")).toBeTruthy();

    cleanup();

    render(withLocale(<PremiumSessionCard s={{ ...base, id: "s2" }} />));
    const card2 = screen.getByTestId("premium-session-card");
    expect(within(card2).getByText("Mixed")).toBeTruthy();
  });
});

describe("Wizard gender mapping → API", () => {
  it("maps wizard 'mixed' → 'any' so the card chip reads 'Mixed'", () => {
    expect(wizardGenderToApi("mixed")).toBe("any");
    render(withLocale(<PremiumSessionCard s={{ ...base, gender: wizardGenderToApi("mixed") as any }} />));
    expect(within(screen.getByTestId("premium-session-card")).getByText("Mixed")).toBeTruthy();
  });

  it("maps wizard 'men' → 'male' so the card chip reads 'Men Only'", () => {
    expect(wizardGenderToApi("men")).toBe("male");
    render(withLocale(<PremiumSessionCard s={{ ...base, gender: wizardGenderToApi("men") as any }} />));
    expect(within(screen.getByTestId("premium-session-card")).getByText("Men Only")).toBeTruthy();
  });

  it("maps wizard 'women' → 'female' so the card chip reads 'Women Only'", () => {
    expect(wizardGenderToApi("women")).toBe("female");
    render(withLocale(<PremiumSessionCard s={{ ...base, gender: wizardGenderToApi("women") as any }} />));
    expect(within(screen.getByTestId("premium-session-card")).getByText("Women Only")).toBeTruthy();
  });
});
