import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen } from "@testing-library/react";

const h = vi.hoisted(() => ({
  user: { id: "signed-in" } as { id: string } | null,
  loading: false,
  useQuery: vi.fn(),
  initialPreview: {
    id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    title: "RSX Futsal", startAt: "2026-11-18T12:45:00Z",
  } as { id: string; title: string; startAt: string } | null,
  preview: vi.fn(),
  track: vi.fn(),
  stash: vi.fn(),
}));
vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => (options: any) => ({
    options,
    useParams: () => ({ slug: "rsx-9pm-to-11-pm-ampy" }),
    useLoaderData: () => ({ preview: h.initialPreview }),
  }),
  Navigate: ({ params }: any) =>
    <div data-testid="join-redirect">session={params.sessionId}</div>,
  Link: () => null,
}));
vi.mock("@tanstack/react-query", () => ({ useQuery: h.useQuery }));
vi.mock("@tanstack/react-start", () => ({ useServerFn: () => h.preview }));
vi.mock("@/lib/auth", () => ({
  useAuth: () => ({ user: h.user, loading: h.loading }),
}));
vi.mock("@/lib/analytics", () => ({ track: h.track }));
vi.mock("@/lib/slug.functions", () => ({ previewSessionBySlug: h.preview }));
vi.mock("@/lib/deferred-deeplink", () => ({ stashDeepLink: h.stash }));
vi.mock("@/components/sessions/PublicSessionPreview", () => ({
  PublicSessionPreview: ({ loading }: any) =>
    <div data-testid="join-public-preview">loading={String(loading)}</div>,
}));

import { Route, JOIN_CLIENT_PREVIEW_MS, JOIN_SSR_PREVIEW_MS } from "@/routes/join.$slug";
const JoinPage = Route.options.component as unknown as () => import("react").ReactElement;

beforeEach(() => {
  h.user = { id: "signed-in" };
  h.loading = false;
  h.initialPreview = {
    id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    title: "RSX Futsal", startAt: "2026-11-18T12:45:00Z",
  };
  h.track.mockReset();
  h.stash.mockReset();
  h.preview.mockReset().mockResolvedValue({ found: true });
  h.useQuery.mockReset().mockImplementation((_opts) => ({
    data: undefined,
    isLoading: true,
    isError: false,
  }));
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("Spec036 R202 signed-in WhatsApp session link fast path", () => {
  it("redirects from the public SSR session id without waiting for duplicate client fetch", () => {
    render(<JoinPage />);
    expect(screen.getByTestId("join-redirect").textContent)
      .toContain("aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa");
    expect(h.preview).not.toHaveBeenCalled();
    expect(JOIN_SSR_PREVIEW_MS).toBeLessThan(3_000);
  });

  it("does not skip authentication: a guest stays on the public session preview", () => {
    h.user = null;
    render(<JoinPage />);
    expect(screen.getByTestId("join-public-preview")).toBeTruthy();
    expect(screen.queryByTestId("join-redirect")).toBeNull();
  });

  it("bounds the client preview and disables retries on a weak network", async () => {
    vi.useFakeTimers();
    let opts: any;
    h.useQuery.mockImplementation((options) => {
      opts = options;
      return { data: undefined, isLoading: true, isError: false };
    });
    h.preview.mockReturnValue(new Promise(() => {}));
    render(<JoinPage />);
    expect(opts.retry).toBe(false);
    const pending = opts.queryFn();
    const assertion = expect(pending).resolves.toEqual({ found: false, unavailable: true });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(JOIN_CLIENT_PREVIEW_MS + 20);
    });
    await assertion;
    expect(h.track).toHaveBeenCalledWith("join.deeplink_load", expect.objectContaining({
      outcome: "timeout",
    }));
  });

  it("preserves the SSR invite and sign-in flow on an optional client timeout", () => {
    h.user = null;
    h.useQuery.mockReturnValue({
      data: { found: false, unavailable: true },
      isLoading: false, isError: false,
    });
    render(<JoinPage />);
    expect(screen.getByTestId("join-public-preview")).toBeTruthy();
    expect(screen.queryByText("This invite has expired")).toBeNull();
    expect(screen.queryByText("Session link is taking too long")).toBeNull();
  });

  it("shows retry rather than a fake expired invitation when SSR is unavailable", () => {
    h.user = null;
    h.initialPreview = null;
    const retry = vi.fn();
    h.useQuery.mockReturnValue({
      data: { found: false, unavailable: true },
      isLoading: false, isError: false, refetch: retry,
    });
    render(<JoinPage />);
    expect(screen.getByTestId("join-preview-recovery")).toBeTruthy();
    expect(screen.queryByText("This invite has expired")).toBeNull();
  });

  it("only shows expired for a completed, genuinely not-found lookup", () => {
    h.user = null;
    h.initialPreview = null;
    h.useQuery.mockReturnValue({
      data: { found: false },
      isLoading: false, isError: false, refetch: vi.fn(),
    });
    render(<JoinPage />);
    expect(screen.getByText("This invite has expired")).toBeTruthy();
  });

  it("never throws or adopts a malformed provider request as a session", async () => {
    h.preview.mockRejectedValueOnce(new Error("backend unavailable"));
    let options: any;
    h.useQuery.mockImplementation((opts) => {
      options = opts;
      return { isLoading: true, isError: false, data: undefined };
    });
    h.user = null;
    render(<JoinPage />);
    await expect(options.queryFn()).resolves.toEqual({ found: false, unavailable: true });
    expect(h.track).toHaveBeenCalledWith("join.deeplink_load", expect.objectContaining({
      outcome: "error",
    }));
  });
});
