import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/i18n", async (importOriginal) => {
  // Spec 023 T20: components translate through useI18n. Give the mock the real English copy so
  // assertions keep their English text.
  const actual = await importOriginal<typeof import("@/lib/i18n")>();
  return {
    ...actual,
    useI18n: () => ({
      t: (key: string, values?: Record<string, string | number>) => actual.translate("en", key, values),
      locale: "en",
      dir: "ltr",
    }),
  };
});
import type { ComponentProps } from "react";

const storyFn = vi.hoisted(() => vi.fn());

vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("@/lib/session-article/session-article.functions", () => ({
  getSessionStoryLink: storyFn,
}));

import { SessionReviewCard } from "@/components/sessions/SessionReviewCard";

const SESSION_ID = "11111111-2222-4333-8444-555555555555";
const SLUG = "sunday-football-abc";

function renderCard(props: Partial<ComponentProps<typeof SessionReviewCard>> = {}) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <SessionReviewCard
        sessionId={SESSION_ID}
        sessionTitle="Sunday Football"
        sessionSlug={SLUG}
        ended
        isHost={false}
        hasVerifiedCheckIn={false}
        alreadyReviewed={false}
        {...props}
      />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  storyFn.mockReset();
  storyFn.mockResolvedValue({ article_url: null, article_status: "none" });
});

afterEach(() => {
  cleanup();
});

describe("SessionReviewCard (FR-024)", () => {
  it("is not shown before the session ends", () => {
    renderCard({ ended: false });

    expect(screen.queryByLabelText("Review link")).not.toBeInTheDocument();
    expect(storyFn).not.toHaveBeenCalled();
  });

  it("promises +10 XP only when the viewer has a verified check-in", () => {
    const { unmount } = renderCard({ hasVerifiedCheckIn: true });
    expect(screen.getByText("Review and earn +10 XP")).toBeInTheDocument();
    unmount();

    renderCard({ hasVerifiedCheckIn: false });
    expect(screen.getByText("Leave a review")).toBeInTheDocument();
    expect(screen.queryByText(/\+10 XP/)).not.toBeInTheDocument();
    expect(screen.queryByText(/XP/)).not.toBeInTheDocument();
  });

  it("gives the host the review link without an XP promise", () => {
    renderCard({ isHost: true, hasVerifiedCheckIn: false });

    const input = screen.getByLabelText("Review link") as HTMLInputElement;
    expect(input.value).toContain(`/session/${SLUG}/review`);
    expect(screen.queryByText(/\+10 XP/)).not.toBeInTheDocument();
  });

  it("copies the review link and opens WhatsApp with the same link in the text", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText },
      configurable: true,
    });
    renderCard({ hasVerifiedCheckIn: true });

    fireEvent.click(screen.getByRole("button", { name: /copy/i }));
    await waitFor(() => expect(writeText).toHaveBeenCalledTimes(1));
    const copied = String(writeText.mock.calls[0][0]);
    expect(copied).toContain(`/session/${SLUG}/review`);

    const wa = screen.getByRole("link", { name: /whatsapp/i });
    const href = wa.getAttribute("href") ?? "";
    expect(href.startsWith("whatsapp://send?text=")).toBe(true);
    const text = decodeURIComponent(href.slice("whatsapp://send?text=".length));
    expect(text).toContain(`/session/${SLUG}/review`);
  });

  it("shows the story link when an article URL exists", async () => {
    storyFn.mockResolvedValue({
      article_url: "https://ilwirsports.app/blog/sunday-football-story",
      article_status: "live_noindex",
    });
    renderCard();

    const link = await screen.findByRole("link", { name: /read the session story/i });
    expect(link).toHaveAttribute("href", "https://ilwirsports.app/blog/sunday-football-story");
  });

  it("hides the story link when the article URL is null", async () => {
    renderCard();

    await waitFor(() => expect(storyFn).toHaveBeenCalled());
    await waitFor(() =>
      expect(
        screen.queryByRole("link", { name: /read the session story/i }),
      ).not.toBeInTheDocument(),
    );
  });

  it("hides the story link and does not crash when the lookup throws", async () => {
    storyFn.mockRejectedValue(new Error("network"));
    renderCard();

    await waitFor(() => expect(storyFn).toHaveBeenCalled());
    expect(screen.queryByRole("link", { name: /read the session story/i })).not.toBeInTheDocument();
    expect(screen.getByLabelText("Review link")).toBeInTheDocument();
  });
});
