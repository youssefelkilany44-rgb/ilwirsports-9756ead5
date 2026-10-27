/* eslint-disable @typescript-eslint/no-explicit-any -- the submit fake mirrors the loose server-fn result shape */
/**
 * RV4 — the guest success state offers the verified-email claim.
 *
 * After a guest review is saved, the form shows ONE sentence for everybody (no account
 * enumeration) and a button that asks the server to email a one-tap link. The button's result is
 * also the same sentence, whatever the server decided.
 */
import "@testing-library/jest-dom/vitest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const h = vi.hoisted(() => ({
  claimRequests: [] as Array<Record<string, unknown>>,
  claimResult: { ok: true } as { ok: boolean },
  claimRejects: false,
}));

vi.mock("@/lib/session-guest-claim.functions", () => ({
  requestGuestReviewClaim: async (args: { data: Record<string, unknown> }) => {
    h.claimRequests.push(args.data);
    if (h.claimRejects) throw new Error("claim_refused");
    return h.claimResult;
  },
}));

vi.mock("@/components/auth/turnstile-widget", async () => {
  const { createElement } = await import("react");
  return {
    TurnstileWidget: (props: { onToken: (token: string) => void }) =>
      createElement(
        "button",
        { type: "button", onClick: () => props.onToken("cf-turnstile-token-ok-123") },
        "Complete mock Turnstile",
      ),
  };
});

import { SessionReviewForm } from "@/components/reviews/SessionReviewForm";

const SESSION = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const REVIEW = "99999999-9999-4999-8999-999999999999";
const TOKEN = "claim-token-0123456789abcdef0123456789abcdef";

beforeEach(() => {
  h.claimRequests = [];
  h.claimResult = { ok: true };
  h.claimRejects = false;
});

afterEach(() => cleanup());

async function submitGuestReview(onSubmit: any) {
  const user = userEvent.setup();
  render(
    <SessionReviewForm sessionId={SESSION} reviewerKind="guest" locale="en" onSubmit={onSubmit} />,
  );

  await user.click(screen.getByRole("button", { name: /rate 5 stars/i }));
  await user.type(screen.getByLabelText(/your name/i), "Zayd");
  await user.type(screen.getByLabelText(/your email/i), "guest@example.com");
  await user.click(screen.getByRole("button", { name: /complete mock turnstile/i }));
  await user.click(screen.getByRole("button", { name: /send review/i }));
  return user;
}

/** Full guest submit + one claim request, returning the sentence the panel settled on. */
async function sendOnce(rejects: boolean): Promise<string> {
  h.claimRejects = rejects;
  const user = await submitGuestReview(async () => ({
    warning: null,
    guestClaim: { reviewId: REVIEW, claimToken: TOKEN },
  }));
  await user.click(await screen.findByRole("button", { name: /email me the link/i }));
  const sent = await screen.findByTestId("guest-review-claim-sent");
  return sent.textContent ?? "";
}

describe("RV4 — guest success state", () => {
  it("offers the one-tap claim with the same sentence for every guest", async () => {
    await submitGuestReview(async () => ({
      warning: null,
      guestClaim: { reviewId: REVIEW, claimToken: TOKEN },
    }));

    expect(await screen.findByTestId("guest-review-claim")).toBeInTheDocument();
    expect(screen.getByText(/played this session with an ilwir account/i)).toBeInTheDocument();
    expect(
      screen.getByText(
        /we'll email you a one-tap link to confirm it's you and count your attendance/i,
      ),
    ).toBeInTheDocument();
  });

  it("sends the review id, the browser's claim token and the typed email, and shows one neutral result", async () => {
    const user = await submitGuestReview(async () => ({
      warning: null,
      guestClaim: { reviewId: REVIEW, claimToken: TOKEN },
    }));

    await user.click(await screen.findByRole("button", { name: /email me the link/i }));

    await waitFor(() => expect(h.claimRequests).toHaveLength(1));
    expect(h.claimRequests[0]).toEqual({
      review_id: REVIEW,
      claim_token: TOKEN,
      guest_email: "guest@example.com",
    });
    expect(await screen.findByTestId("guest-review-claim-sent")).toHaveTextContent(
      /if that email belongs to a player who joined this session, we've sent a one-tap link/i,
    );
  });

  it("shows the same neutral sentence when the server refuses, so no branch is observable", async () => {
    const accepted = await sendOnce(false);
    cleanup();
    const refused = await sendOnce(true);
    expect(refused).toBe(accepted);
    expect(accepted).toMatch(/if that email belongs to a player who joined this session/i);
  });

  it("does not offer the claim when the guest submit returned no review id", async () => {
    await submitGuestReview(async () => ({ warning: null, guestClaim: null }));
    expect(screen.queryByTestId("guest-review-claim")).not.toBeInTheDocument();
  });

  it("never puts an email address into a link", async () => {
    await submitGuestReview(async () => ({
      warning: null,
      guestClaim: { reviewId: REVIEW, claimToken: TOKEN },
    }));
    const panel = await screen.findByTestId("guest-review-claim");
    const hrefs = Array.from(panel.querySelectorAll("a")).map((a) => a.getAttribute("href") ?? "");
    for (const href of hrefs) expect(href).not.toContain("@");
    expect(panel.innerHTML).not.toMatch(/mailto:/);
  });
});
