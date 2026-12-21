import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/components/auth/turnstile-widget", async () => {
  const { createElement } = await import("react");
  return {
    TurnstileWidget: (props: { onToken: (token: string) => void }) =>
      createElement(
        "button",
        { type: "button", onClick: () => props.onToken("cf-turnstile-token-ok") },
        "Complete mock Turnstile",
      ),
  };
});

import { SessionReviewForm, VerifiedReviewBadge } from "@/components/reviews/SessionReviewForm";
import {
  REVIEW_I18N,
  SUPPORTED_REVIEW_LOCALES,
  formatReviewXpCopy,
  loadReviewDraftFromSessionStorage,
  saveReviewDraftToSessionStorage,
} from "@/lib/review-i18n";

beforeEach(() => {
  window.sessionStorage.clear();
});

afterEach(() => {
  cleanup();
  window.sessionStorage.clear();
});

describe("T181 review reviewer kinds, i18n, and ethical sign-in nudge", () => {
  it("renders VerifiedReviewBadge with the blue VerifiedTick for verified attendees", () => {
    render(
      <SessionReviewForm
        sessionId="session-181-verified"
        reviewerKind="verified"
        onSubmit={vi.fn()}
      />,
    );

    const badge = screen.getByTestId("verified-review-badge");
    expect(badge.textContent).toContain(REVIEW_I18N.en.verifiedBadge);
    const tick = screen.getByRole("img", { name: REVIEW_I18N.en.verifiedBadge });
    expect(tick).toBeTruthy();
    expect((tick as unknown as SVGElement).style.color).toBe("var(--emerald-core)");
  });

  it("shows the plain-text unverified tip for joined-but-unscanned members", () => {
    render(
      <SessionReviewForm sessionId="session-181-member" reviewerKind="member" onSubmit={vi.fn()} />,
    );

    const tip = screen.getByTestId("unverified-review-tip");
    expect(tip.textContent).toMatch(/without the blue tick/i);
    expect(tip.textContent).toMatch(/qr/i);
    expect(tip.textContent).toMatch(/\+10 xp/i);
    expect(screen.queryByTestId("verified-review-badge")).toBeNull();
  });

  it("shows the calm sign-in nudge for signed-out guests, saves draft to sessionStorage, and restores it on mount", async () => {
    const user = userEvent.setup();
    const onSignInClick = vi.fn();

    const { unmount } = render(
      <SessionReviewForm
        sessionId="session-181-draft"
        reviewerKind="guest"
        onSignInClick={onSignInClick}
        onSubmit={vi.fn()}
      />,
    );

    const nudge = screen.getByTestId("guest-signin-nudge");
    expect(nudge.textContent).toMatch(
      /Sign in to earn \+10 XP and link this review to your profile — your draft stays saved/i,
    );

    await user.click(screen.getByRole("button", { name: "Rate 4 stars" }));
    await user.click(screen.getByRole("button", { name: "Fair play" }));
    await user.type(screen.getByLabelText(/your review/i), "Great tempo and fair calls.");

    await user.click(screen.getByRole("button", { name: /sign in & keep draft/i }));
    expect(onSignInClick).toHaveBeenCalledTimes(1);

    const stored = loadReviewDraftFromSessionStorage("session-181-draft");
    expect(stored).toMatchObject({
      sessionId: "session-181-draft",
      stars: 4,
      tags: ["Fair play"],
      reviewText: "Great tempo and fair calls.",
    });

    unmount();

    // Simulate returning to #leave-review after signing in
    render(
      <SessionReviewForm
        sessionId="session-181-draft"
        reviewerKind="verified"
        onSubmit={vi.fn()}
      />,
    );

    expect(screen.getByRole("button", { name: "Rate 4 stars" }).getAttribute("aria-pressed")).toBe(
      "true",
    );
    expect(screen.getByRole("button", { name: "Fair play" }).getAttribute("aria-pressed")).toBe(
      "true",
    );
    expect((screen.getByLabelText(/your review/i) as HTMLTextAreaElement).value).toBe(
      "Great tempo and fair calls.",
    );
  });

  it("renders guest form fields (name, email with hash disclosure, Turnstile) and submits guest payload", async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn().mockResolvedValue(undefined);

    render(
      <SessionReviewForm sessionId="session-181-guest" reviewerKind="guest" onSubmit={onSubmit} />,
    );

    expect(screen.getByTestId("guest-review-badge").textContent).toContain("Guest");
    const nameInput = screen.getByLabelText(REVIEW_I18N.en.guestForm.guestName);
    const emailInput = screen.getByLabelText(REVIEW_I18N.en.guestForm.guestEmail);
    expect(screen.getByText(REVIEW_I18N.en.guestForm.turnstileLabel)).toBeTruthy();
    // M5: no free-text token field. The token comes only from the widget.
    expect(screen.queryByPlaceholderText("Turnstile verification token")).toBeNull();

    expect(REVIEW_I18N.en.guestForm.guestEmail).toMatch(/hashed.*never shown publicly/i);

    await user.click(screen.getByRole("button", { name: "Rate 5 stars" }));
    await user.type(nameInput, "Tariq Guest");
    await user.type(emailInput, "tariq@example.com");
    await user.click(screen.getByRole("button", { name: "Complete mock Turnstile" }));
    await user.type(screen.getByLabelText(/your review/i), "Solid run with the brothers.");
    await user.click(screen.getByRole("button", { name: /send review/i }));

    await waitFor(() =>
      expect(onSubmit).toHaveBeenCalledWith(
        expect.objectContaining({
          sessionId: "session-181-guest",
          stars: 5,
          reviewText: "Solid run with the brothers.",
          reviewerKind: "guest",
          guestName: "Tariq Guest",
          guestEmail: "tariq@example.com",
          turnstileToken: "cf-turnstile-token-ok",
        }),
      ),
    );
  });

  it("provides complete non-empty translations across the existing review locales and all app locales", () => {
    expect(SUPPORTED_REVIEW_LOCALES).toEqual([
      "en",
      "ms",
      "ar",
      "zh",
      "ta",
      "id",
      "tr",
      "ur",
      "fr",
    ]);

    for (const locale of SUPPORTED_REVIEW_LOCALES) {
      const entry = REVIEW_I18N[locale];
      expect(entry.verifiedBadge.trim().length, `${locale}.verifiedBadge`).toBeGreaterThan(2);
      expect(entry.unverifiedTip.trim().length, `${locale}.unverifiedTip`).toBeGreaterThan(20);
      expect(entry.signInNudge.trim().length, `${locale}.signInNudge`).toBeGreaterThan(15);
      expect(entry.guestForm.guestName.trim().length, `${locale}.guestName`).toBeGreaterThan(2);
      expect(entry.guestForm.guestEmail.trim().length, `${locale}.guestEmail`).toBeGreaterThan(10);
      expect(
        entry.guestForm.turnstileLabel.trim().length,
        `${locale}.turnstileLabel`,
      ).toBeGreaterThan(5);
      expect(entry.memoriesSaved.trim().length, `${locale}.memoriesSaved`).toBeGreaterThan(15);
      expect(
        entry.honestFeedbackPrompt.trim().length,
        `${locale}.honestFeedbackPrompt`,
      ).toBeGreaterThan(20);
      expect(
        entry.memberFeedbackPrompt.trim().length,
        `${locale}.memberFeedbackPrompt`,
      ).toBeGreaterThan(20);
      expect(entry.reviewSavedWithXp.trim().length, `${locale}.reviewSavedWithXp`).toBeGreaterThan(
        15,
      );
      expect(entry.memberReviewSaved.trim().length, `${locale}.memberReviewSaved`).toBeGreaterThan(
        20,
      );
      expect(entry.honestFeedbackPrompt).toContain("{xpAmount}");
      expect(entry.reviewSavedWithXp).toContain("{xpAmount}");
      expect(formatReviewXpCopy(entry.honestFeedbackPrompt, 14, locale)).not.toContain(
        "{xpAmount}",
      );
      expect(formatReviewXpCopy(entry.reviewSavedWithXp, 14, locale)).not.toContain("{xpAmount}");

      if (locale !== "en") {
        expect(entry.verifiedBadge).not.toBe(REVIEW_I18N.en.verifiedBadge);
        expect(entry.unverifiedTip).not.toBe(REVIEW_I18N.en.unverifiedTip);
        expect(entry.signInNudge).not.toBe(REVIEW_I18N.en.signInNudge);
        expect(entry.memberFeedbackPrompt).not.toBe(REVIEW_I18N.en.memberFeedbackPrompt);
        expect(entry.memberReviewSaved).not.toBe(REVIEW_I18N.en.memberReviewSaved);
      }
    }

    const { unmount } = render(<VerifiedReviewBadge locale="ar" />);
    expect(screen.getByTestId("verified-review-badge").textContent).toContain(
      REVIEW_I18N.ar.verifiedBadge,
    );
    unmount();

    saveReviewDraftToSessionStorage("s-helper", {
      stars: 3,
      tags: ["Organised"],
      reviewText: "ok",
    });
    expect(loadReviewDraftFromSessionStorage("s-helper")).toMatchObject({
      sessionId: "s-helper",
      stars: 3,
      tags: ["Organised"],
      reviewText: "ok",
    });
  });
});
