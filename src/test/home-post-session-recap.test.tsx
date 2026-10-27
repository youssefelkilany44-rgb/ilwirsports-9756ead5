import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { LocaleStoreProvider } from "@/lib/i18n";
import { PostSessionRecapCard } from "@/components/sessions/PostSessionRecapCard";

afterEach(() => cleanup());

describe("PostSessionRecapCard", () => {
  it("shows only the session title with recap and review links", () => {
    render(
      <LocaleStoreProvider initial="en">
        <PostSessionRecapCard
          session={{
            id: "session-1",
            title: "Evening football",
            slug: "evening-football",
            endAt: "2026-10-26T20:00:00.000Z",
            role: "attended",
            alreadyReviewed: false,
          }}
        />
      </LocaleStoreProvider>,
    );

    expect(screen.getByText("Evening football")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Write a review" }).getAttribute("href")).toBe(
      "/session/evening-football/review",
    );
    expect(screen.getByRole("link", { name: "View recap" }).getAttribute("href")).toBe(
      "/sessions/session-1/recap",
    );
    expect(screen.queryByText(/another player|hosted by/i)).toBeNull();
  });

  it.each([
    { role: "host" as const, alreadyReviewed: false },
    { role: "attended" as const, alreadyReviewed: true },
  ])("does not offer a review to host or an already-reviewed attendee: %o", (state) => {
    render(
      <LocaleStoreProvider initial="en">
        <PostSessionRecapCard session={{ id: "s", title: "Game", slug: null, endAt: "2026-10-26T20:00:00.000Z", ...state }} />
      </LocaleStoreProvider>,
    );
    expect(screen.queryByRole("link", { name: "Write a review" })).toBeNull();
    expect(screen.getByRole("link", { name: "View recap" })).toBeTruthy();
  });

  it("uses the session id for review when no slug is available and stays hidden without a session", () => {
    const { rerender } = render(
      <LocaleStoreProvider initial="en">
        <PostSessionRecapCard
          session={{
            id: "session-2",
            title: "Futsal",
            slug: null,
            endAt: "2026-10-26T20:00:00.000Z",
            role: "attended",
            alreadyReviewed: false,
          }}
        />
      </LocaleStoreProvider>,
    );
    expect(screen.getByRole("link", { name: "Write a review" }).getAttribute("href")).toBe(
      "/sessions/session-2/review",
    );

    rerender(
      <LocaleStoreProvider initial="en">
        <PostSessionRecapCard session={null} />
      </LocaleStoreProvider>,
    );
    expect(screen.queryByTestId("post-session-recap-card")).toBeNull();
  });
});
