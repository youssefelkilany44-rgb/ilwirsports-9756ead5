import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SessionReviewForm } from "@/components/reviews/SessionReviewForm";
import { SessionReviewSection } from "@/components/reviews/SessionReviewSection";
import { reviewEligibility, reviewRefusalMessage } from "@/lib/session-reviews.functions";

vi.mock("@tanstack/react-start", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useServerFn: (fn: unknown) => fn,
}));

afterEach(() => cleanup());

describe("T142 session review UI", () => {
  it("shows the honest-feedback form with accessible stars, tags, copy, and consent", () => {
    render(<SessionReviewForm sessionId="session-142" onSubmit={vi.fn()} />);

    expect(screen.getByRole("heading", { name: /share your session review/i })).toBeInTheDocument();
    expect(screen.getByText(/honest feedback earns 10 xp/i)).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: /rate \d star/i })).toHaveLength(5);
    expect(screen.getByRole("group", { name: /rating/i })).toBeInTheDocument();
    expect(screen.getByRole("group", { name: /what stood out/i })).toBeInTheDocument();
    expect(screen.getByLabelText(/your review/i)).toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: /share this review publicly/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /send review/i })).toBeDisabled();
  });

  it("uses a keyboard-safe star picker and tag toggles without relying on color", async () => {
    const user = userEvent.setup();
    render(<SessionReviewForm sessionId="session-142" onSubmit={vi.fn()} />);

    await user.click(screen.getByRole("button", { name: "Rate 4 stars" }));
    expect(screen.getByRole("button", { name: "Rate 4 stars" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("status")).toHaveTextContent("4 out of 5 stars");

    const tag = screen.getByRole("button", { name: "Organised" });
    await user.click(tag);
    expect(tag).toHaveAttribute("aria-pressed", "true");
    await user.click(tag);
    expect(tag).toHaveAttribute("aria-pressed", "false");
  });

  it("submits the session-bound review draft and confirms the XP disclosure", async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    render(<SessionReviewForm sessionId="session-142" onSubmit={onSubmit} />);

    await user.click(screen.getByRole("button", { name: "Rate 5 stars" }));
    await user.click(screen.getByRole("button", { name: "Welcoming" }));
    await user.type(screen.getByLabelText(/your review/i), "Well organised and welcoming.");
    await user.click(screen.getByRole("checkbox", { name: /share this review publicly/i }));
    await user.click(screen.getByRole("button", { name: /send review/i }));

    await waitFor(() => expect(onSubmit).toHaveBeenCalledWith({
      sessionId: "session-142",
      stars: 5,
      tags: ["Welcoming"],
      reviewText: "Well organised and welcoming.",
      consentPublic: true,
    }));
    expect(await screen.findByRole("status")).toHaveTextContent(/review saved/i);
    expect(screen.getByText(/you earned 10 xp/i)).toBeInTheDocument();
  });

  it("keeps the form RTL-friendly and exposes reduced-motion-safe source contracts", () => {
    const { container } = render(<SessionReviewForm sessionId="session-142" onSubmit={vi.fn()} />);
    const form = container.querySelector("form");
    expect(form).toHaveAttribute("dir", "auto");
    expect(form).toHaveClass("text-start");
    expect(form?.querySelector("textarea")).toHaveAttribute("dir", "auto");
  });

  it("reports a clear validation message before a rating can be submitted", async () => {
    const onSubmit = vi.fn();
    render(<SessionReviewForm sessionId="session-142" onSubmit={onSubmit} />);

    fireEvent.submit(screen.getByRole("form", { name: /session review/i }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/choose a star rating/i);
    expect(onSubmit).not.toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------------------
// T142/T143 wiring — the session page must actually show these, and only to
// the viewer they belong to. A form nobody can reach is not a feature.
// ---------------------------------------------------------------------------

describe("T142/T143 session review section wiring", () => {
  const base = {
    sessionId: "session-142",
    sessionTitle: "Saturday football",
  };

  it("anchors #leave-review for a player who attended and has not reviewed yet", () => {
    const { container } = render(
      <SessionReviewSection {...base} isHost={false} canReview alreadyReviewed={false} onSubmit={vi.fn()} />,
    );
    expect(container.querySelector("#leave-review")).not.toBeNull();
    expect(screen.getByRole("form", { name: /session review/i })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /share your session review/i })).toBeInTheDocument();
  });

  it("offers the prompt link so a player can jump to the form from the summary", () => {
    render(
      <SessionReviewSection {...base} isHost={false} canReview alreadyReviewed={false} onSubmit={vi.fn()} />,
    );
    const link = screen.getByRole("link", { name: /leave an honest review/i });
    expect(link).toHaveAttribute("href", "/sessions/session-142#leave-review");
  });

  it("thanks a player who already reviewed instead of asking twice", () => {
    render(
      <SessionReviewSection {...base} isHost={false} canReview alreadyReviewed onSubmit={vi.fn()} />,
    );
    expect(screen.queryByRole("form", { name: /session review/i })).toBeNull();
    expect(screen.getByRole("status")).toHaveTextContent(/already reviewed/i);
  });

  it("gives the host the collect-reviews card, never the player form", () => {
    render(
      <SessionReviewSection {...base} isHost canReview={false} alreadyReviewed={false} onSubmit={vi.fn()} />,
    );
    expect(screen.getByRole("heading", { name: /collect reviews/i })).toBeInTheDocument();
    expect(screen.queryByRole("form", { name: /session review/i })).toBeNull();
  });

  it("renders nothing for a viewer who is neither the host nor eligible to review", () => {
    const { container } = render(
      <SessionReviewSection {...base} isHost={false} canReview={false} alreadyReviewed={false} onSubmit={vi.fn()} />,
    );
    expect(container.firstChild).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// The UI mirror of the RPC's rules. If these drift, the page offers a form the
// database will always reject — the worst of both worlds.
// ---------------------------------------------------------------------------

describe("reviewEligibility mirrors submit_session_review", () => {
  const NOW = Date.parse("2026-10-23T12:00:00.000Z");
  const endedYesterday = "2026-10-22T10:00:00.000Z";
  const attended = {
    isHost: false,
    endAt: endedYesterday,
    participantStatus: "attended",
    attendedAt: "2026-10-22T09:55:00.000Z",
    alreadyReviewed: false,
  };

  it("allows a QR-attended player inside the window", () => {
    expect(reviewEligibility({ ...attended, now: NOW })).toMatchObject({
      canReview: true,
      reason: null,
    });
  });

  it("refuses the host their own session", () => {
    const r = reviewEligibility({ ...attended, isHost: true, now: NOW });
    expect(r.canReview).toBe(false);
    expect(r.reason).toBe("host_cannot_review_own_session");
  });

  it("refuses before the session has ended", () => {
    const r = reviewEligibility({ ...attended, endAt: "2026-10-24T10:00:00.000Z", now: NOW });
    expect(r.reason).toBe("session_not_ended");
  });

  it("refuses after the 14-day window closes", () => {
    const day15 = Date.parse(endedYesterday) + 15 * 24 * 60 * 60 * 1000;
    expect(reviewEligibility({ ...attended, now: day15 }).reason).toBe("review_window_closed");
  });

  it("still allows the last moment of day 14", () => {
    const day14 = Date.parse(endedYesterday) + 14 * 24 * 60 * 60 * 1000;
    expect(reviewEligibility({ ...attended, now: day14 }).canReview).toBe(true);
  });

  it("requires the attended status AND the QR stamp for a verified review", () => {
    expect(reviewEligibility({ ...attended, attendedAt: null, now: NOW }).reason).toBe(
      "qr_verified_attendance_required",
    );
    // 023 (documented change): a joined player who did not scan in may review as a MEMBER.
    // This used to be refused; it is now eligible with kind "member". Waitlisted players stay refused.
    expect(reviewEligibility({ ...attended, participantStatus: "joined", now: NOW })).toMatchObject({
      canReview: true,
      kind: "member",
    });
    expect(reviewEligibility({ ...attended, participantStatus: "waitlist", now: NOW }).reason).toBe(
      "qr_verified_attendance_required",
    );
  });

  it("reports an existing review before the timing rules", () => {
    const r = reviewEligibility({ ...attended, alreadyReviewed: true, now: NOW });
    expect(r).toMatchObject({ canReview: false, alreadyReviewed: true, reason: "already_reviewed" });
  });

  it("has friendly copy for every refusal it can return", () => {
    for (const code of [
      "host_cannot_review_own_session",
      "session_not_ended",
      "review_window_closed",
      "qr_verified_attendance_required",
      "already_reviewed",
      "review_text_not_allowed",
    ]) {
      const msg = reviewRefusalMessage(code);
      expect(msg, code).not.toMatch(/_/);
      expect(msg.length).toBeGreaterThan(15);
    }
  });
});
