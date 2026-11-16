import "@testing-library/jest-dom/vitest";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";

const mock = vi.hoisted(() => ({ data: null as unknown }));
vi.mock("@tanstack/react-query", () => ({
  useQuery: () => ({
    isPending: false,
    isError: false,
    data: mock.data,
    refetch: vi.fn(),
  }),
}));
vi.mock("@tanstack/react-start", () => ({
  useServerFn: () => vi.fn(),
}));
vi.mock("@/lib/auth", () => ({
  useAuth: () => ({ user: { id: "authorised-player" } }),
}));
vi.mock("@/lib/session-reviews.functions", () => ({
  getOwnSessionReview: vi.fn(),
}));

import { OwnSessionReview } from "@/components/reviews/OwnSessionReview";

afterEach(cleanup);

describe("Spec036 R170 optional own-review tile never crashes public article", () => {
  it.each([
    { kind: "found" },
    { kind: "found", review: undefined },
    { kind: "found", review: null },
    { kind: "unavailable" },
    { status: "visible", stars: 5 },
    { kind: "found", review: { status: "visible", stars: NaN } },
  ])("shows inline retry instead of reading stars from malformed %j", (bad) => {
    mock.data = bad;
    render(<OwnSessionReview sessionId="fixture-session" />);
    expect(screen.getByText(/Your review status is temporarily unavailable/)).toBeVisible();
    expect(screen.getByRole("button", { name: "Retry review status" })).toBeVisible();
  });

  it("leaves a no-review response hidden", () => {
    mock.data = { kind: "none" };
    const view = render(<OwnSessionReview sessionId="fixture-session" />);
    expect(view.container.querySelector("section")).toBeNull();
  });

  it("shows authentic eligible review status only for the validated found response", () => {
    mock.data = {
      kind: "found",
      review: { stars: 5, status: "visible", consent_public: true, verified_attendance: false },
    };
    render(<OwnSessionReview sessionId="fixture-session" />);
    expect(screen.getByText("Your review · visible")).toBeVisible();
    expect(screen.getByLabelText("5 out of 5 stars")).toHaveTextContent("★★★★★");
    expect(screen.getByText("Not QR verified")).toBeVisible();
  });
});
