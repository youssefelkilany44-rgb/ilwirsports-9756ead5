/**
 * End-to-end share-URL simulation.
 *
 * Simulates opening every share surface (host ShareSheet + player
 * PlayerShareSheet) for sessions with different `visibility` values and
 * asserts the resulting outbound URL is always on the canonical
 * `/join/<slug>` (public) or `/invite/<TOKEN>` (private / club /
 * unlisted) shape — NEVER `/sessions/<uuid>` and NEVER the sandbox host.
 */
import { describe, it, expect } from "vitest";
import {
  APP_ORIGIN,
  buildSessionShareUrl,
  buildSessionInviteShareUrl,
  type SessionVisibility,
} from "@/lib/routes";

const UUID = "3ce53d69-d6e3-42b7-a299-a966aa9b8b98";
const SLUG = "friday-futsal-kl";
const CODE = "A7K9QX";
const REFERRAL = "yusuf42";

type SimSession = {
  id: string;
  slug: string | null;
  visibility: SessionVisibility | null;
  inviteCode: string | null;
};

// Mirrors the in-component builder used by ShareSheet + PlayerShareSheet.
function shareSheetUrl(s: SimSession): string {
  return buildSessionShareUrl({
    id: s.id,
    slug: s.slug,
    visibility: s.visibility,
    inviteCode: s.inviteCode,
  });
}

// Mirrors PlayerShareSheet.buildDeepLink — base URL + ?r=<referral>.
function playerDeepLink(s: SimSession, token: string): string {
  return `${shareSheetUrl(s)}?r=${encodeURIComponent(token)}`;
}

describe("e2e share URL simulation by visibility", () => {
  it("PUBLIC session → /join/<slug> on every surface", () => {
    const s: SimSession = {
      id: UUID,
      slug: SLUG,
      visibility: "public",
      inviteCode: null,
    };
    const host = shareSheetUrl(s);
    const player = playerDeepLink(s, REFERRAL);

    expect(host).toBe(`${APP_ORIGIN}/join/${SLUG}`);
    expect(player).toBe(`${APP_ORIGIN}/join/${SLUG}?r=${REFERRAL}`);

    for (const u of [host, player]) {
      expect(u.startsWith(APP_ORIGIN)).toBe(true);
      expect(u).not.toMatch(/\/sessions\//);
      expect(u).not.toMatch(/\/invite\//);
      expect(u).not.toMatch(/lovableproject\.com/);
      expect(u).not.toMatch(/[?&]invite=/);
      expect(u).not.toContain(UUID);
    }
  });

  for (const visibility of ["private", "club", "unlisted"] as const) {
    it(`${visibility.toUpperCase()} session → /invite/<CODE> on every surface`, () => {
      const s: SimSession = {
        id: UUID,
        slug: SLUG,
        visibility,
        inviteCode: CODE,
      };
      const host = shareSheetUrl(s);
      const player = playerDeepLink(s, REFERRAL);

      expect(host).toBe(`${APP_ORIGIN}/invite/${CODE}`);
      expect(player).toBe(`${APP_ORIGIN}/invite/${CODE}?r=${REFERRAL}`);

      for (const u of [host, player]) {
        expect(u.startsWith(APP_ORIGIN)).toBe(true);
        expect(u).not.toMatch(/\/sessions\//);
        expect(u).not.toMatch(/\/join\//);
        expect(u).not.toMatch(/lovableproject\.com/);
        expect(u).not.toMatch(/[?&]invite=/);
        expect(u).not.toContain(UUID);
      }
    });
  }

  it("gated session WITHOUT invite code degrades to canonical /sessions/<id>, never sandbox host", () => {
    const s: SimSession = {
      id: UUID,
      slug: SLUG,
      visibility: "private",
      inviteCode: null,
    };
    const host = shareSheetUrl(s);
    expect(host).toBe(`${APP_ORIGIN}/sessions/${UUID}`);
    expect(host).not.toMatch(/lovableproject\.com/);
    expect(host).not.toMatch(/[?&]invite=/);
  });

  it("invite vault links route through /invite/<TOKEN>, never ?invite=", () => {
    const longToken = "abc123_DEF-XYZ_0987654321";
    const url = buildSessionInviteShareUrl(longToken);
    expect(url).toBe(`${APP_ORIGIN}/invite/${longToken.toUpperCase()}`);
    expect(url).not.toMatch(/[?&]invite=/);
    expect(url).not.toMatch(/\?/);
  });

  it("PUBLIC session with missing slug degrades to /sessions/<id> on canonical origin", () => {
    const s: SimSession = {
      id: UUID,
      slug: null,
      visibility: "public",
      inviteCode: null,
    };
    const url = shareSheetUrl(s);
    expect(url).toBe(`${APP_ORIGIN}/sessions/${UUID}`);
    expect(url).not.toMatch(/lovableproject\.com/);
  });
});
