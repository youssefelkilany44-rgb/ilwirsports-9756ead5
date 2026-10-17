import { describe, expect, it, vi, afterEach } from "vitest";
import React from "react";
import { render, screen, cleanup } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { LOCALES } from "@/lib/i18n";
import { renderInLocale } from "@/test/support/locale-provider";

// The route module wires Route.useParams at import time through
// createFileRoute; stub the factory so the page renders detached.
vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => () => ({
    useParams: () => ({ clubId: "club-1" }),
  }),
  Link: ({ children, ...props }: any) => <a {...props}>{children}</a>,
  useNavigate: () => vi.fn(),
  useLocation: () => ({ pathname: "/clubs/club-1/room", state: {} }),
}));

vi.mock("@tanstack/react-start", () => {
  const chain: any = {
    middleware: () => chain,
    validator: () => chain,
    inputValidator: () => chain,
    input: () => chain,
    handler: (fn: unknown) => fn,
    server: () => chain,
    client: () => chain,
  };
  return {
    useServerFn: (fn: unknown) => fn,
    createServerFn: () => chain,
    createMiddleware: () => chain,
  };
});

const fixture = {
  club: { id: "club-1", name: "Test Club", member_count: 12, region: "KL" },
  rankings: [
    { user_id: "u1", points: 30, wins: 3, losses: 1, profiles: { display_name: "Aina" } },
    { user_id: "u2", points: 20, wins: 2, losses: 2, profiles: { display_name: "Rizal" } },
  ],
  announcements: [
    {
      id: "a1",
      title: "Saturday session on",
      body: "Meet at 8am.",
      pinned: true,
      created_at: "2026-09-01T08:00:00.000Z",
    },
  ],
};

vi.mock("@tanstack/react-query", () => ({
  useQuery: () => ({ data: fixture, isLoading: false }),
}));

import { ClubRoomPage } from "@/routes/clubs_.$clubId.room";

afterEach(() => {
  cleanup();
});

describe("004 T015: club room honest state (FR-E01/FR-E02)", () => {
  it("renders announcements and rankings â€” the route is NOT gated off (T013)", () => {
    renderInLocale(<ClubRoomPage />, "en");
    // Vacuity guard: the page renders real content, so the absences below are
    // proven against a live DOM, not an empty one.
    expect(screen.getByText("Saturday session on")).toBeInTheDocument();
    expect(screen.getByText("Aina")).toBeInTheDocument();
    expect(screen.getByText("Rizal")).toBeInTheDocument();
  });

  it("has no chat composer: no text input and no Send control (T010)", () => {
    renderInLocale(<ClubRoomPage />, "en");
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /send/i })).not.toBeInTheDocument();
  });

  it("claims nothing live and promises no delivery (T011/T012)", () => {
    renderInLocale(<ClubRoomPage />, "en");
    expect(screen.queryByText(/\bLive\b/)).not.toBeInTheDocument();
    expect(screen.queryByText(/warming up/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/deliver/i)).not.toBeInTheDocument();
  });

  it("renders the honest unavailable state instead (T011)", () => {
    renderInLocale(<ClubRoomPage />, "en");
    expect(screen.getByText("Club chat unavailable")).toBeInTheDocument();
  });

  it("T014: the honest-state strings resolve in all seven locales (never the raw key)", () => {
    for (const locale of LOCALES) {
      const { unmount } = renderInLocale(<ClubRoomPage />, locale);
      expect(
        screen.queryByText("club.room.chat.unavailableTitle"),
        `raw key leaked in ${locale}`,
      ).not.toBeInTheDocument();
      expect(
        screen.queryByText("club.room.chat.unavailableBody"),
        `raw key leaked in ${locale}`,
      ).not.toBeInTheDocument();
      unmount();
    }
  });
});
