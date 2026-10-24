/**
 * Integration tests for the Play format chip on PremiumSessionCard and
 * the server-side `sanitizePlayFormat` validation used by createSession.
 *
 * Verifies the chip renders for every Football/Futsal play format and that
 * invalid combinations (e.g. "11v11" Futsal, "9v9" Padel) are dropped to
 * null so legacy/malicious payloads never display a wrong format.
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, within } from "@testing-library/react";
import React from "react";
import { LocaleStoreProvider } from "@/lib/i18n";
// PremiumSessionCard reads the request-owned locale store (021 T011/T012), so every render supplies it.
const withLocale = (ui: React.ReactNode) => <LocaleStoreProvider initial="en">{ui}</LocaleStoreProvider>;

vi.mock("@tanstack/react-router", () => ({
  useNavigate: () => vi.fn(),
  useRouter: () => ({
    preloadRoute: vi.fn().mockResolvedValue(undefined),
    navigate: vi.fn(),
    invalidate: vi.fn(),
  }),
  Link: ({ children, to, ...rest }: any) =>
    React.createElement("a", { href: typeof to === "string" ? to : "#", ...rest }, children),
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
import { sanitizePlayFormat } from "@/lib/play-format";

const base: PremiumSession = {
  id: "s1",
  title: "Pickup",
  start_at: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
  capacity: 8,
  joined_count: 0,
  fee_cents: 0,
  currency: "MYR",
  visibility: "public",
  sports: { name: "Football", slug: "football" },
};

afterEach(() => cleanup());

describe("PremiumSessionCard › play_format chip", () => {
  for (const fmt of ["5v5", "7v7", "9v9", "11v11"]) {
    it(`renders Football ${fmt}`, () => {
      render(withLocale(<PremiumSessionCard s={{ ...base, play_format: fmt }} />));
      const card = screen.getByTestId("premium-session-card");
      expect(within(card).getByTestId("card-play-format").textContent).toBe(fmt);
    });
  }

  for (const fmt of ["4v4", "5v5", "6v6"]) {
    it(`renders Futsal ${fmt}`, () => {
      render(withLocale(
        <PremiumSessionCard
          s={{ ...base, sports: { name: "Futsal", slug: "futsal" }, play_format: fmt }}
        />),
      );
      const card = screen.getByTestId("premium-session-card");
      expect(within(card).getByTestId("card-play-format").textContent).toBe(fmt);
    });
  }

  it("omits the chip when play_format is null", () => {
    render(withLocale(<PremiumSessionCard s={{ ...base, play_format: null }} />));
    expect(screen.queryByTestId("card-play-format")).toBeNull();
  });
});

describe("sanitizePlayFormat › server validation", () => {
  it("accepts valid Football formats", () => {
    for (const f of ["5v5", "7v7", "9v9", "11v11"]) {
      expect(sanitizePlayFormat("Football", f)).toBe(f);
    }
  });
  it("accepts valid Futsal formats", () => {
    for (const f of ["4v4", "5v5", "6v6"]) {
      expect(sanitizePlayFormat("Futsal", f)).toBe(f);
    }
  });
  it("rejects 11v11 for Futsal (fallback null)", () => {
    expect(sanitizePlayFormat("Futsal", "11v11")).toBeNull();
  });
  it("rejects 4v4 for Football (fallback null)", () => {
    expect(sanitizePlayFormat("Football", "4v4")).toBeNull();
  });
  it("rejects play_format for unsupported sports (e.g. Padel)", () => {
    expect(sanitizePlayFormat("Padel", "5v5")).toBeNull();
  });
  it("returns null for null/empty/garbage values", () => {
    expect(sanitizePlayFormat("Football", null)).toBeNull();
    expect(sanitizePlayFormat("Football", "")).toBeNull();
    expect(sanitizePlayFormat("Football", "<script>")).toBeNull();
  });
});
