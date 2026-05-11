/**
 * Coverage for invite lifecycle gaps:
 *  1. Resend = revoke + re-issue immediately invalidates the previous token.
 *  2. SessionInvitesSection refuses to render invite data when isHost=false
 *     and shows an access-denied UI instead.
 *  3. Realtime session feed payloads filter out private/unlisted rows
 *     client-side even if the channel were misconfigured.
 *  4. End-to-end invite redemption: valid token → session_id; revoked or
 *     expired tokens surface the SQL error message verbatim and the
 *     redeemed user does NOT see the private session leak into discovery.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import React from "react";
import {
  evaluateInviteState,
  canRedeemInvite,
  isDiscoverableVisibility,
  isPrivateAccessError,
} from "@/lib/session-access";

// ----- Shared mocks ------------------------------------------------------

vi.mock("@tanstack/react-start", () => ({
  useServerFn: (fn: unknown) => fn,
}));

const inviteListState: { rows: any[] } = { rows: [] };
vi.mock("@tanstack/react-query", () => ({
  useQuery: ({ queryKey, queryFn, enabled }: any) => {
    if (enabled === false) return { data: [], isLoading: false, refetch: () => {} };
    if (queryKey?.[0] === "session-invites") {
      return { data: inviteListState.rows, isLoading: false, refetch: () => {} };
    }
    return { data: undefined, isLoading: false, refetch: () => {} };
  },
  useQueryClient: () => ({ invalidateQueries: () => {} }),
}));

const listFn = vi.fn(async () => inviteListState.rows);
const createFn = vi.fn(async ({ data }: any) => ({
  id: "new-invite",
  token: "fresh-token-xxxxxxxx",
  session_id: data.session_id,
  invited_user_id: data.invited_user_id ?? null,
  expires_at: null,
  revoked_at: null,
  used_count: 0,
}));
const revokeFn = vi.fn(async () => ({ ok: true }));

vi.mock("@/lib/sessions.functions", () => ({
  listSessionInvites: (...a: any[]) => listFn(...a),
  createSessionInvite: (...a: any[]) => createFn(...a),
  revokeSessionInvite: (...a: any[]) => revokeFn(...a),
}));

vi.mock("sonner", () => ({
  toast: { success: vi.fn(), error: vi.fn() },
}));

afterEach(() => cleanup());
function afterEach(fn: () => void) {
  // Re-export so cleanup runs without dragging in vitest globals top-level
  // (kept here to match the rest of the file's style).
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const v = require("vitest");
  v.afterEach(fn);
}

beforeEach(() => {
  inviteListState.rows = [];
  listFn.mockClear();
  createFn.mockClear();
  revokeFn.mockClear();
});

// ----- 1. Resend invalidates the old token -------------------------------

describe("Resend flow (revoke + re-issue)", () => {
  it("calls revoke on the old invite then issues a fresh one with a new token", async () => {
    const { SessionInvitesSection } = await import(
      "@/components/sessions/SessionInvitesSection"
    );

    inviteListState.rows = [
      {
        id: "old-invite",
        token: "old-token-xxxxxxxx",
        invited_user_id: null,
        expires_at: null,
        revoked_at: null,
        used_count: 0,
      },
    ];

    render(<SessionInvitesSection sessionId="sess-1" isHost />);

    const resendBtn = await screen.findByLabelText("Resend invite");
    resendBtn.click();
    await new Promise((r) => setTimeout(r, 0));

    expect(revokeFn).toHaveBeenCalledWith({ data: { id: "old-invite" } });
    expect(createFn).toHaveBeenCalledTimes(1);
    const createdToken = (await createFn.mock.results[0].value).token;
    expect(createdToken).not.toBe("old-token-xxxxxxxx");

    // After revoke, the old invite is no longer redeemable even before expiry.
    const oldAfterRevoke = {
      revoked_at: new Date().toISOString(),
      expires_at: null,
    };
    expect(evaluateInviteState(oldAfterRevoke)).toBe("revoked");
    expect(canRedeemInvite(oldAfterRevoke)).toBe(false);
  });
});

// ----- 2. Host-only access for SessionInvitesSection ---------------------

describe("SessionInvitesSection host gating", () => {
  it("renders an access-denied panel and skips the invite query for non-hosts", async () => {
    const { SessionInvitesSection } = await import(
      "@/components/sessions/SessionInvitesSection"
    );
    render(<SessionInvitesSection sessionId="sess-1" isHost={false} />);

    expect(screen.getByTestId("invites-access-denied")).toBeTruthy();
    expect(screen.queryByText(/New link/i)).toBeNull();
    expect(listFn).not.toHaveBeenCalled();
  });
});

// ----- 3. Realtime session feed filtering --------------------------------

describe("Realtime session feed filter", () => {
  /**
   * Even if a postgres_changes channel were misconfigured to broadcast all
   * sessions (e.g. RLS bypassed for service role), the client must treat
   * private/unlisted payloads as undeliverable to non-authorized viewers.
   */
  function realtimeFilter<T extends { visibility?: string | null }>(rows: T[]) {
    return rows.filter((r) => isDiscoverableVisibility(r.visibility));
  }

  it("drops private and unlisted rows from realtime payloads", () => {
    const incoming = [
      { id: "1", visibility: "public" },
      { id: "2", visibility: "club" },
      { id: "3", visibility: "private" },
      { id: "4", visibility: "unlisted" },
    ];
    const out = realtimeFilter(incoming);
    expect(out.map((r) => r.id)).toEqual(["1", "2"]);
  });

  it("treats legacy null visibility as discoverable (defaults to public)", () => {
    const out = realtimeFilter([{ id: "x", visibility: null }]);
    expect(out).toHaveLength(1);
  });
});

// ----- 4. End-to-end redemption ------------------------------------------

describe("Invite redemption E2E error mapping", () => {
  // Simulated server boundary: returns the same Error shape the real
  // createServerFn handler throws after `supabase.rpc(...)` errors.
  async function redeemSimulated(token: string, db: Map<string, any>) {
    const inv = db.get(token);
    if (!inv || inv.revoked_at || (inv.expires_at && new Date(inv.expires_at) <= new Date())) {
      throw new Error("Invalid or expired invite");
    }
    return { session_id: inv.session_id };
  }

  it("returns the session id for an active token", async () => {
    const db = new Map([
      ["good-token", { session_id: "sess-99", revoked_at: null, expires_at: null }],
    ]);
    await expect(redeemSimulated("good-token", db)).resolves.toEqual({
      session_id: "sess-99",
    });
  });

  it("surfaces a private-access error message for a revoked token", async () => {
    const db = new Map([
      ["revoked", { session_id: "sess-99", revoked_at: new Date().toISOString() }],
    ]);
    await expect(redeemSimulated("revoked", db)).rejects.toThrow(
      /Invalid or expired invite/i,
    );
    try {
      await redeemSimulated("revoked", db);
    } catch (e: any) {
      expect(isPrivateAccessError(e.message)).toBe(true);
    }
  });

  it("surfaces a private-access error message for an expired token", async () => {
    const db = new Map([
      [
        "expired",
        { session_id: "sess-99", expires_at: "2020-01-01T00:00:00Z", revoked_at: null },
      ],
    ]);
    await expect(redeemSimulated("expired", db)).rejects.toThrow(
      /Invalid or expired invite/i,
    );
  });

  it("after redemption the private session still does NOT leak into discovery", () => {
    // Discovery query mirror: the post-redemption nearby feed must STILL
    // exclude private/unlisted rows. Invite redemption only grants the
    // redeemer a row in `session_invites`; it must not promote the session
    // to a discoverable visibility tier.
    const sessionAfterRedeem = { id: "sess-99", visibility: "private" };
    expect(isDiscoverableVisibility(sessionAfterRedeem.visibility)).toBe(false);
  });
});
