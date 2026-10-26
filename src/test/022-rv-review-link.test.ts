import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  authenticated: true,
  userId: "host-183",
  roles: [] as string[],
  session: {
    id: "11111111-1111-4111-8111-111111111183",
    title: "Sunday Night Padel",
    slug: "sunday-night-padel",
    host_id: "host-183",
  } as Record<string, unknown> | null,
  participants: [
    { session_id: "11111111-1111-4111-8111-111111111183", user_id: "player-183", status: "attended" },
  ] as Array<Record<string, unknown>>,
}));

vi.mock("@lovable.dev/mcp-js", () => ({ defineTool: (tool: unknown) => tool }));
vi.mock("@/components/auth/turnstile-widget", () => ({
  TurnstileWidget: () => null,
}));
vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => (opts: unknown) => opts,
  Link: ({ children, to, ...rest }: any) => createElement("a", { href: to, ...rest }, children),
}));
vi.mock("@tanstack/react-start", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useServerFn: (fn: unknown) => fn,
}));
vi.mock("@/components/navigation/BackButton", () => ({
  BackButton: ({ fallbackTo }: { fallbackTo: string }) =>
    createElement("a", { href: fallbackTo }, "Back"),
}));
vi.mock("@/lib/mcp/tools/_admin", () => {
  const makeDb = () => ({
    from: (table: string) => {
      const filters: Array<(row: Record<string, unknown>) => boolean> = [];
      const q: any = {
        select: () => q,
        eq: (col: string, val: unknown) => {
          filters.push((row) => row[col] === val);
          return q;
        },
        in: (col: string, vals: unknown[]) => {
          filters.push((row) => vals.includes(row[col]));
          return q;
        },
        maybeSingle: async () => {
          if (table === "sessions") {
            const match =
              h.session && filters.every((f) => f(h.session as Record<string, unknown>)) ? h.session : null;
            return { data: match, error: null };
          }
          if (table === "session_participants") {
            const match = h.participants.find((row) => filters.every((f) => f(row))) ?? null;
            return { data: match, error: null };
          }
          return { data: null, error: null };
        },
      };
      return q;
    },
    rpc: async (_fn: string, args: { _role?: string }) => ({
      data: h.roles.includes(String(args?._role)),
      error: null,
    }),
  });

  return {
    supabaseServiceRole: () => makeDb(),
    supabaseForUser: () => makeDb(),
    jsonResult: (payload: unknown) => ({
      content: [{ type: "text", text: JSON.stringify(payload) }],
      structuredContent: payload,
    }),
    errorResult: (message: string, code = "tool_error") => ({
      isError: true,
      content: [{ type: "text", text: `[${code}] ${message}` }],
      structuredContent: { error: { code, message } },
    }),
  };
});

import getSessionReviewLink from "@/lib/mcp/tools/get-session-review-link";
import { SessionReviewDeepLinkSheet } from "@/routes/sessions_.$sessionId.review";

const sessionId = "11111111-1111-4111-8111-111111111183";
const ctx = {
  isAuthenticated: () => h.authenticated,
  getUserId: () => h.userId,
  getToken: () => "test-token",
} as any;

beforeEach(() => {
  h.authenticated = true;
  h.userId = "host-183";
  h.roles = [];
  h.participants = [
    { session_id: "11111111-1111-4111-8111-111111111183", user_id: "player-183", status: "attended" },
  ];
  h.session = {
    id: sessionId,
    title: "Sunday Night Padel",
    slug: "sunday-night-padel",
    host_id: "host-183",
    // The session ended two hours ago, so reviews are open and the link is returned.
    end_at: new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString(),
    status: "completed",
  };
  window.sessionStorage.clear();
});

afterEach(() => {
  cleanup();
  window.sessionStorage.clear();
});

describe("T183 get_session_review_link MCP tool and /sessions/$sessionId/review deep link", () => {
  const reviewUrl = "https://ilwirsports.app/session/sunday-night-padel/review";
  it("returns review_url, whatsapp_text, and og_image_url for the session host or participant", async () => {
    const hostResult: any = await (getSessionReviewLink as any).handler(
      { session_id: sessionId },
      ctx,
    );

    expect(hostResult.isError).toBeUndefined();
    expect(hostResult.structuredContent).toMatchObject({
      session_id: sessionId,
      review_url: reviewUrl,
      og_image_url: `https://ilwirsports.app/api/og/session/${sessionId}`,
      whatsapp_text: expect.stringContaining(
        reviewUrl,
      ),
    });
    expect(hostResult.structuredContent.whatsapp_text).toContain("Sunday Night Padel");

    // Participant can also request the link
    h.userId = "player-183";
    const playerResult: any = await (getSessionReviewLink as any).handler(
      { session_id: sessionId },
      ctx,
    );
    expect(playerResult.structuredContent.review_url).toBe(
      reviewUrl,
    );
  });

  it("M8: a waitlisted participant may get the link, a cancelled one may not", async () => {
    h.participants = [
      { session_id: sessionId, user_id: "wait-183", status: "waitlist" },
      { session_id: sessionId, user_id: "gone-183", status: "cancelled" },
    ];
    h.userId = "wait-183";
    const waitlisted: any = await (getSessionReviewLink as any).handler({ session_id: sessionId }, ctx);
    expect(waitlisted.isError).toBeUndefined();

    h.userId = "gone-183";
    const cancelled: any = await (getSessionReviewLink as any).handler({ session_id: sessionId }, ctx);
    expect(cancelled.isError).toBe(true);
    expect(cancelled.structuredContent.error.code).toBe("session_not_found");
  });

  it("M8: a stranger gets the same error as a missing session", async () => {
    h.userId = "stranger-183";
    const stranger: any = await (getSessionReviewLink as any).handler({ session_id: sessionId }, ctx);
    h.session = null;
    const missing: any = await (getSessionReviewLink as any).handler({ session_id: sessionId }, ctx);
    expect(stranger.isError).toBe(true);
    expect(stranger.structuredContent.error).toEqual(missing.structuredContent.error);
    expect(stranger.structuredContent.error.code).toBe("session_not_found");
  });

  it("M8: staff (moderator) may get the link for a session they neither host nor joined", async () => {
    h.userId = "mod-183";
    h.roles = ["moderator"];
    const res: any = await (getSessionReviewLink as any).handler({ session_id: sessionId }, ctx);
    expect(res.isError).toBeUndefined();
    expect(res.structuredContent.review_url).toBe(reviewUrl);
  });

  it("M8: a store_manager who is not a session staff role is refused", async () => {
    h.userId = "store-183";
    h.roles = ["store_manager"];
    const res: any = await (getSessionReviewLink as any).handler({ session_id: sessionId }, ctx);
    expect(res.isError).toBe(true);
    expect(res.structuredContent.error.code).toBe("session_not_found");
  });

  it("refuses unauthenticated callers and non-existent sessions", async () => {
    h.authenticated = false;
    const unauth: any = await (getSessionReviewLink as any).handler(
      { session_id: sessionId },
      ctx,
    );
    expect(unauth.isError).toBe(true);
    expect(unauth.structuredContent.error.code).toBe("unauthenticated");

    h.authenticated = true;
    h.session = null;
    const missing: any = await (getSessionReviewLink as any).handler(
      { session_id: sessionId },
      ctx,
    );
    expect(missing.isError).toBe(true);
    expect(missing.structuredContent.error.code).toBe("session_not_found");
  });

  it("lands signed-out viewers directly on the guest review form with the calm sign-in nudge", () => {
    render(
      createElement(SessionReviewDeepLinkSheet, {
        sessionId,
        sessionTitle: "Sunday Night Padel",
        signedIn: false,
      }),
    );

    expect(screen.getByRole("heading", { name: "Sunday Night Padel" })).toBeInTheDocument();
    expect(screen.getByTestId("guest-review-badge")).toHaveTextContent("Guest");
    expect(screen.getByTestId("guest-signin-nudge")).toHaveTextContent(
      /Sign in to earn \+10 XP and link this review to your profile — your draft stays saved/i,
    );
    expect(screen.getByLabelText(/your name/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/hashed for verification/i)).toBeInTheDocument();
  });
});
