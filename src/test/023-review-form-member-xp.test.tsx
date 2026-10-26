import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/components/auth/turnstile-widget", async () => {
  const { createElement } = await import("react");
  return {
    TurnstileWidget: (props: { onToken: (token: string) => void }) =>
      createElement(
        "button",
        { type: "button", onClick: () => props.onToken("turnstile-ok") },
        "Complete mock Turnstile",
      ),
  };
});

import { SessionReviewForm } from "@/components/reviews/SessionReviewForm";
import { getReviewLocaleCopy } from "@/lib/review-i18n";

afterEach(() => {
  cleanup();
  window.sessionStorage.clear();
});

describe("review form XP honesty for joined members", () => {
  it("explains the pending attendance claim and does not promise immediate XP", async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    const copy = getReviewLocaleCopy("en");

    render(
      <SessionReviewForm
        sessionId="session-member-review"
        reviewerKind="member"
        xpAmount={14}
        onSubmit={onSubmit}
      />,
    );

    const memberPrompt = screen.getByText(copy.memberFeedbackPrompt);
    expect(memberPrompt).toBeTruthy();
    expect(memberPrompt.textContent ?? "").not.toMatch(/\b14 XP\b/);

    await user.click(screen.getByRole("button", { name: "Rate 5 stars" }));
    await user.click(screen.getByRole("button", { name: /send review/i }));

    await waitFor(() =>
      expect(screen.getByRole("status").textContent).toContain(copy.memberReviewSaved),
    );
    expect(screen.getByRole("status").textContent ?? "").not.toMatch(/\b14 XP\b/);
    expect(onSubmit).toHaveBeenCalledTimes(1);
  });

  it("keeps the configured XP copy for verified reviewers", async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    const copy = getReviewLocaleCopy("en");

    render(
      <SessionReviewForm
        sessionId="session-verified-review"
        reviewerKind="verified"
        xpAmount={14}
        onSubmit={onSubmit}
      />,
    );

    expect(
      screen.getByText(
        "Tell players what the session was like. Honest feedback earns 14 XP, whatever your rating.",
      ),
    ).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Rate 4 stars" }));
    await user.click(screen.getByRole("button", { name: /send review/i }));

    await waitFor(() =>
      expect(screen.getByRole("status").textContent).toContain(
        "Review saved. You earned 14 XP for honest feedback.",
      ),
    );
    expect(onSubmit).toHaveBeenCalledTimes(1);
  });

  it.each(["ur", "fr"] as const)("uses the %s member copy", (locale) => {
    const copy = getReviewLocaleCopy(locale);
    const english = getReviewLocaleCopy("en");

    expect(copy.memberFeedbackPrompt.trim()).not.toBe(english.memberFeedbackPrompt);
    expect(copy.memberReviewSaved.trim()).not.toBe(english.memberReviewSaved);
    expect(copy.memberFeedbackPrompt).not.toMatch(/\{xpAmount\}/);
    expect(copy.memberReviewSaved).not.toMatch(/\{xpAmount\}/);
  });
});
