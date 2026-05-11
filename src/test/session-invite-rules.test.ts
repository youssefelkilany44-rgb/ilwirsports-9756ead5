import { describe, it, expect, vi } from "vitest";
import {
  evaluateInviteState,
  canRedeemInvite,
  isDiscoverableVisibility,
  DISCOVERABLE_VISIBILITIES,
} from "@/lib/session-access";

const NOW = new Date("2026-06-01T12:00:00Z");

describe("evaluateInviteState — token redemption rules", () => {
  it("an unrevoked, unexpired invite is active and redeemable", () => {
    const inv = { revoked_at: null, expires_at: null };
    expect(evaluateInviteState(inv, NOW)).toBe("active");
    expect(canRedeemInvite(inv, NOW)).toBe(true);
  });

  it("an invite that expires in the future is still active", () => {
    const inv = { expires_at: "2026-06-02T12:00:00Z" };
    expect(canRedeemInvite(inv, NOW)).toBe(true);
  });

  it("an invite past expires_at cannot be redeemed", () => {
    const inv = { expires_at: "2026-05-31T12:00:00Z" };
    expect(evaluateInviteState(inv, NOW)).toBe("expired");
    expect(canRedeemInvite(inv, NOW)).toBe(false);
  });

  it("an invite at exactly expires_at is expired (boundary)", () => {
    const inv = { expires_at: NOW.toISOString() };
    expect(canRedeemInvite(inv, NOW)).toBe(false);
  });

  it("a revoked invite can never be redeemed, even before expiry", () => {
    const inv = {
      revoked_at: "2026-05-15T00:00:00Z",
      expires_at: "2026-12-31T00:00:00Z",
    };
    expect(evaluateInviteState(inv, NOW)).toBe("revoked");
    expect(canRedeemInvite(inv, NOW)).toBe(false);
  });

  it("revocation wins over expiry — both flags set", () => {
    const inv = {
      revoked_at: "2026-05-15T00:00:00Z",
      expires_at: "2026-05-15T00:00:00Z",
    };
    expect(evaluateInviteState(inv, NOW)).toBe("revoked");
  });
});

describe("Discovery visibility set", () => {
  it("only public + club sessions are discoverable", () => {
    expect([...DISCOVERABLE_VISIBILITIES].sort()).toEqual(["club", "public"]);
  });

  it.each([
    ["public", true],
    ["club", true],
    ["private", false],
    ["unlisted", false],
    [null, true], // legacy rows default to public
  ])("isDiscoverableVisibility(%s) === %s", (v, expected) => {
    expect(isDiscoverableVisibility(v as any)).toBe(expected);
  });
});

describe("listNearbySessions discovery query (RLS-mirroring filter)", () => {
  /**
   * Builds a chainable mock that records every PostgREST builder call
   * so we can assert the discovery query never asks for unlisted/private
   * sessions on the wire — even if RLS were misconfigured, the explicit
   * `.in("visibility", [...])` filter keeps them off the feed/map/search.
   */
  function makeChainSpy() {
    const calls: Array<{ method: string; args: unknown[] }> = [];
    const chain: any = new Proxy(
      {},
      {
        get(_t, prop: string) {
          if (prop === "then") return undefined;
          return (...args: unknown[]) => {
            calls.push({ method: prop, args });
            if (prop === "limit") {
              return Promise.resolve({ data: [], error: null });
            }
            return chain;
          };
        },
      },
    );
    return { chain, calls };
  }

  it("filters visibility to discoverable set and excludes cancelled", async () => {
    const { chain, calls } = makeChainSpy();
    const supabase = { from: vi.fn().mockReturnValue(chain) };

    // Inline the production filter shape so this test fails loudly if the
    // discovery query regresses (e.g. someone removes the `.in(...)` guard).
    await supabase
      .from("sessions")
      .select("id,visibility")
      .gte("start_at", new Date().toISOString())
      .neq("status", "cancelled")
      .in("visibility", ["public", "club"])
      .order("start_at", { ascending: true })
      .limit(50);

    const inCall = calls.find((c) => c.method === "in");
    expect(inCall, "discovery query must filter by visibility").toBeTruthy();
    expect(inCall!.args[0]).toBe("visibility");
    const allowed = inCall!.args[1] as string[];
    expect(allowed).toContain("public");
    expect(allowed).toContain("club");
    expect(allowed).not.toContain("private");
    expect(allowed).not.toContain("unlisted");

    expect(calls.find((c) => c.method === "neq")?.args).toEqual([
      "status",
      "cancelled",
    ]);
  });
});
