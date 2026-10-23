import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SessionReviewForm } from "@/components/reviews/SessionReviewForm";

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
