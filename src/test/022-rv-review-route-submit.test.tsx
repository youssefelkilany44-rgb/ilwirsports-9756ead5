/**
 * 022 / lane RV / Phase C W3a — review route submit path.
 *
 * Proves:
 * - C2: a signed-out viewer's review goes to submitGuestSessionReview with name, email
 *   and the Turnstile token, and resolves only on the server's OK.
 * - C2: a guest server failure surfaces a friendly message, never a silent success.
 * - M3: a photo-upload failure AFTER a saved review is a warning, not a save failure,
 *   and the insert is never retried.
 * - M5/C2 form: a rejected guest submit never shows the "queued for verification" status.
 */
import "@testing-library/jest-dom/vitest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => (options: Record<string, unknown>) => ({ ...options, useParams: () => ({}) }),
  Link: () => null,
}));
vi.mock("@tanstack/react-start", () => ({
  useServerFn: (fn: unknown) => fn,
  createServerFn: () => {
    const chain: any = {
      inputValidator: () => chain,
      middleware: () => chain,
      handler: () => async () => null,
    };
    return chain;
  },
}));
vi.mock("@tanstack/react-start/server", () => ({
  getRequestIP: () => undefined,
  getRequestHeader: () => undefined,
}));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("@/lib/turnstile.functions", () => ({ verifyTurnstile: async () => ({ ok: true }) }));
vi.mock("@/lib/auth", () => ({ useAuth: () => ({ user: null, loading: false }) }));
vi.mock("@/lib/sessions.functions", () => ({ getSessionDetail: async () => null }));
vi.mock("@/components/navigation/BackButton", () => ({ BackButton: () => null }));
vi.mock("@/lib/review-photos", () => ({
  MAX_REVIEW_PHOTOS: 4,
  REVIEW_MEMORIES_SAVED_COPY: "Saved to your Memories",
  uploadReviewPhotosToGallery: vi.fn(),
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

import { submitRouteReview } from "@/routes/sessions_.$sessionId.review";
import { SessionReviewForm } from "@/components/reviews/SessionReviewForm";

const SESSION_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";

function guestDraft(overrides: Record<string, unknown> = {}) {
  return {
    sessionId: SESSION_ID,
    stars: 5,
    tags: ["Organised"],
    reviewText: "Solid run.",
    consentPublic: true,
    reviewerKind: "guest" as const,
    guestName: "Tariq Guest",
    guestEmail: "tariq@example.com",
    turnstileToken: "cf-turnstile-token-ok-123",
    ...overrides,
  };
}

function makeDeps(overrides: Partial<Record<string, unknown>> = {}) {
  return {
    submitReview: vi.fn(async () => ({ ok: true })),
    submitGuestReview: vi.fn(async () => ({ ok: true, status: "pending" })),
    uploadPhotos: vi.fn(async () => ({ albumId: "a", uploadedCount: 1, items: [], confirmationCopy: "" })),
    ...overrides,
  };
}

beforeEach(() => {
  window.sessionStorage.clear();
});

afterEach(() => {
  cleanup();
});

describe("C2 review route guest path", () => {
  it("sends name, email and the Turnstile token to submitGuestSessionReview and never to the member RPC", async () => {
    const deps = makeDeps();
    const result = await submitRouteReview(
      { signedIn: false, sessionId: SESSION_ID, sessionTitle: "KL Futsal", draft: guestDraft() },
      deps as any,
    );

    expect(result).toEqual({ warning: null });
    expect(deps.submitGuestReview).toHaveBeenCalledWith({
      data: expect.objectContaining({
        session_id: SESSION_ID,
        stars: 5,
        guest_name: "Tariq Guest",
        guest_email: "tariq@example.com",
        turnstile_token: "cf-turnstile-token-ok-123",
      }),
    });
    expect(deps.submitReview).not.toHaveBeenCalled();
  });

  it("rejects with a friendly captcha message when the server refuses the Turnstile token", async () => {
    const deps = makeDeps({
      submitGuestReview: vi.fn(async () => {
        throw new Error("captcha_invalid");
      }),
    });

    await expect(
      submitRouteReview(
        { signedIn: false, sessionId: SESSION_ID, sessionTitle: "KL Futsal", draft: guestDraft() },
        deps as any,
      ),
    ).rejects.toMatchObject({ friendlyMessage: expect.stringMatching(/security check/i) });
  });

  it("does not call the server when the guest details are incomplete", async () => {
    const deps = makeDeps();

    await expect(
      submitRouteReview(
        {
          signedIn: false,
          sessionId: SESSION_ID,
          sessionTitle: "KL Futsal",
          draft: guestDraft({ guestName: "   " }),
        },
        deps as any,
      ),
    ).rejects.toMatchObject({ friendlyMessage: expect.stringMatching(/name/i) });
    expect(deps.submitGuestReview).not.toHaveBeenCalled();
  });
});

describe("M3 photo failure after a saved review", () => {
  it("returns a non-blocking warning, never a save failure, and does not retry the insert", async () => {
    const deps = makeDeps({
      uploadPhotos: vi.fn(async () => {
        throw new Error("storage unavailable");
      }),
    });

    const result = await submitRouteReview(
      {
        signedIn: true,
        sessionId: SESSION_ID,
        sessionTitle: "KL Futsal",
        draft: {
          sessionId: SESSION_ID,
          stars: 4,
          tags: [],
          reviewText: "",
          consentPublic: false,
          photoFiles: [new File(["x"], "a.jpg", { type: "image/jpeg" })],
        },
      },
      deps as any,
    );

    expect(result.warning).toMatch(/saved/i);
    expect(result.warning).not.toMatch(/couldn't save|could not be saved/i);
    expect(deps.submitReview).toHaveBeenCalledTimes(1);
    expect(deps.uploadPhotos).toHaveBeenCalledTimes(1);
  });

  it("maps a refused member submit to the stable copy for that code", async () => {
    const deps = makeDeps({
      submitReview: vi.fn(async () => {
        throw new Error("already_reviewed");
      }),
    });

    await expect(
      submitRouteReview(
        {
          signedIn: true,
          sessionId: SESSION_ID,
          sessionTitle: "KL Futsal",
          draft: { sessionId: SESSION_ID, stars: 3, tags: [], reviewText: "", consentPublic: false },
        },
        deps as any,
      ),
    ).rejects.toMatchObject({ friendlyMessage: "You already reviewed this session." });
    expect(deps.uploadPhotos).not.toHaveBeenCalled();
  });
});

describe("C2 form: a rejected guest submit is never reported as queued", () => {
  it("shows the friendly error and no verification success", async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn(async () => {
      throw Object.assign(new Error("captcha_invalid"), {
        friendlyMessage: "The security check did not pass. Please complete it again and retry.",
      });
    });

    render(<SessionReviewForm sessionId={SESSION_ID} reviewerKind="guest" onSubmit={onSubmit} />);

    await user.click(screen.getByRole("button", { name: "Rate 5 stars" }));
    await user.type(screen.getByLabelText(/your name/i), "Tariq Guest");
    await user.type(screen.getByLabelText(/your email/i), "tariq@example.com");
    await user.click(screen.getByRole("button", { name: "Complete mock Turnstile" }));
    await user.click(screen.getByRole("button", { name: /send review/i }));

    await waitFor(() =>
      expect(screen.getByRole("alert")).toHaveTextContent(/security check did not pass/i),
    );
    expect(screen.queryByText(/queued for verification/i)).toBeNull();
    expect(screen.getByRole("button", { name: /send review/i })).not.toBeDisabled();
  });
});
