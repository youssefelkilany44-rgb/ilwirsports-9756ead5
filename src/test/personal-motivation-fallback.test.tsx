import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import React from "react";

const getRequestMock = vi.fn();
const createClientMock = vi.fn();
const usePersonalMotivationMock = vi.fn();
const removeQueriesMock = vi.fn();
const refetchMock = vi.fn();
const navigateMock = vi.fn();

vi.mock("@tanstack/react-start", () => {
  const chain: any = {
    inputValidator: () => chain,
    handler: (fn: any) => fn,
  };
  return { createServerFn: () => chain };
});

vi.mock("@tanstack/react-start/server", () => ({
  getRequest: getRequestMock,
}));

vi.mock("@supabase/supabase-js", () => ({
  createClient: createClientMock,
}));

vi.mock("@/hooks/use-personal-motivation", () => ({
  usePersonalMotivation: usePersonalMotivationMock,
}));

vi.mock("@/hooks/use-motion-preference", () => ({
  useMotionPreference: () => ({ reduced: true }),
}));

vi.mock("@/lib/auth", () => ({
  useAuth: () => ({ user: { id: "user-1" } }),
}));

vi.mock("@tanstack/react-query", () => ({
  useQueryClient: () => ({ removeQueries: removeQueriesMock }),
}));

vi.mock("@tanstack/react-router", () => ({
  Link: ({ children, to, ...rest }: any) =>
    React.createElement("a", { href: to, ...rest }, children),
  useNavigate: () => navigateMock,
}));

vi.mock("framer-motion", () => ({
  motion: {
    span: ({ children, ...rest }: any) => React.createElement("span", rest, children),
  },
}));

beforeEach(() => {
  vi.resetModules();
  vi.clearAllMocks();
  process.env.SUPABASE_URL = "https://example.test";
  process.env.SUPABASE_PUBLISHABLE_KEY = "publishable";
});

afterEach(() => {
  cleanup();
  delete process.env.SUPABASE_URL;
  delete process.env.SUPABASE_PUBLISHABLE_KEY;
});

describe("personal motivation fallback safety", () => {
  it.skip("returns a safe fallback when called without authenticated context", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    getRequestMock.mockReturnValue(
      new Request("https://ilwir.test/_serverFn/personal-motivation", {
        method: "POST",
        headers: { "x-request-id": "req-no-auth", "user-agent": "vitest" },
      }),
    );

    const mod = await import("@/lib/personal-motivation.functions");
    const result = await (mod.getPersonalMotivation as any)({ data: { surface: "home" } });

    expect(result.fallback).toBe(true);
    expect(result.error.code).toBe("AUTH_CONTEXT_MISSING");
    expect(result.message).toContain("Stay ready");
    expect(createClientMock).not.toHaveBeenCalled();
    expect(
      warn.mock.calls.some((call) =>
        String(call[0]).includes("[personal-motivation] runtime_issue"),
      ),
    ).toBe(true);
    expect(warn.mock.calls.some((call) => String(call[1]).includes("req-no-auth"))).toBe(true);
    warn.mockRestore();
  });

  it("renders a visible fallback UI instead of a blank card when the server degrades", async () => {
    usePersonalMotivationMock.mockReturnValue({
      data: {
        message: "Stay ready, Rookie. The ecosystem is leveling up around you.",
        tier: "Rookie",
        level: 1,
        fallback: true,
        error: { code: "SERVICE_FAILED", message: "Personal motivation is in recovery mode." },
      },
      isLoading: false,
      isFetching: false,
      refetch: refetchMock,
      motivationError: {
        kind: "network",
        status: null,
        message: "Personal motivation is in recovery mode.",
      },
    });

    const { PersonalMotivation } = await import("@/components/PersonalMotivation");
    render(<PersonalMotivation surface="home" />);

    expect((await screen.findByTestId("personal-motivation-fallback")).textContent).toContain(
      "recovery mode",
    );
    expect(screen.getByRole("alert").textContent).toContain(
      "Personal motivation is in recovery mode.",
    );
  });
});
