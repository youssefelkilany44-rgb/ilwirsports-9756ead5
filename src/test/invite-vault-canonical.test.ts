/**
 * Invite-vault surfaces must always emit canonical `/invite/<TOKEN>`
 * URLs regardless of session visibility. Covers:
 *   - Per-token URL builder used by SessionInvitesSection (QR, copy,
 *     WhatsApp, native share, PDF/CSV export).
 *   - Per-session URL builder used by ShareSheet / PlayerShareSheet —
 *     gated visibility (private / club / unlisted) MUST resolve to
 *     `/invite/<CODE>`, never `/sessions/<uuid>`.
 *   - `/invite/<code>` route head() metadata — OG/canonical/twitter
 *     tags all point at `/invite/<TOKEN>` on the canonical origin.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  APP_ORIGIN,
  buildSessionInviteShareUrl,
  buildSessionShareUrl,
  shareUrl,
  type SessionVisibility,
} from "@/lib/routes";

const UUID = "3ce53d69-d6e3-42b7-a299-a966aa9b8b98";
const SHORT_CODE = "A7K9QX";
const LONG_TOKEN = "abc123_DEF-XYZ_0987654321";

describe("invite-vault token URLs are canonical", () => {
  it("short signed code routes through /invite/<CODE>", () => {
    const url = buildSessionInviteShareUrl(SHORT_CODE);
    expect(url).toBe(`${APP_ORIGIN}/invite/${SHORT_CODE}`);
    expect(url).not.toMatch(/\?invite=/);
    expect(url).not.toMatch(/\/sessions\//);
    expect(url).not.toMatch(/lovableproject\.com/);
  });

  it("long session_invites token routes through /invite/<TOKEN>", () => {
    const url = buildSessionInviteShareUrl(LONG_TOKEN);
    expect(url).toBe(`${APP_ORIGIN}/invite/${LONG_TOKEN.toUpperCase()}`);
    expect(url).not.toMatch(/\?invite=/);
    expect(url).not.toMatch(/\/sessions\//);
  });

  it("shareUrl.invite mirrors buildSessionInviteShareUrl", () => {
    expect(shareUrl.invite(SHORT_CODE)).toBe(buildSessionInviteShareUrl(SHORT_CODE));
  });
});

describe("every gated session emits /invite/<CODE> across share surfaces", () => {
  for (const visibility of ["private", "club", "unlisted"] as const satisfies readonly SessionVisibility[]) {
    it(`${visibility.toUpperCase()} → /invite/<CODE> (host ShareSheet)`, () => {
      const url = buildSessionShareUrl({
        id: UUID,
        slug: "friday-futsal-kl",
        visibility,
        inviteCode: SHORT_CODE,
      });
      expect(url).toBe(`${APP_ORIGIN}/invite/${SHORT_CODE}`);
      expect(url).not.toMatch(/\/sessions\//);
      expect(url).not.toMatch(/\/join\//);
    });

    it(`${visibility.toUpperCase()} → /invite/<TOKEN> (long token, player surface)`, () => {
      const url = buildSessionShareUrl({
        id: UUID,
        slug: null,
        visibility,
        inviteCode: LONG_TOKEN,
      });
      expect(url).toBe(`${APP_ORIGIN}/invite/${LONG_TOKEN.toUpperCase()}`);
      expect(url).not.toMatch(/\/sessions\//);
    });
  }

  it("PUBLIC visibility never emits /invite/ even when a token is present", () => {
    const url = buildSessionShareUrl({
      id: UUID,
      slug: "friday-futsal-kl",
      visibility: "public",
      inviteCode: SHORT_CODE,
    });
    expect(url).toBe(`${APP_ORIGIN}/join/friday-futsal-kl`);
    expect(url).not.toMatch(/\/invite\//);
  });
});

describe("/invite/<code> OG + preview metadata point at canonical /invite/", () => {
  const raw = readFileSync(
    resolve(process.cwd(), "src/routes/invite.$code.tsx"),
    "utf8",
  );
  // Strip block comments AND line comments so doc references like
  // "never `?invite=`" don't trigger false positives.
  const src = raw
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .split("\n")
    .filter((l) => !/^\s*\/\//.test(l))
    .join("\n");

  it("og:url, canonical, and twitter:image are wired through shareUrl.invite()", () => {
    expect(src).toMatch(/property:\s*"og:url"[\s\S]*shareUrl\.invite\(/);
    expect(src).toMatch(/rel:\s*"canonical"[\s\S]*shareUrl\.invite\(/);
    expect(src).toMatch(/name:\s*"twitter:card"/);
    expect(src).toMatch(/name:\s*"twitter:image"/);
  });

  it("OG image is a WhatsApp-compatible static JPG (PNG/JPEG only), never SVG-only endpoint", () => {
    // WhatsApp/iMessage/Facebook drop SVG OG images. The invite route
    // must reference a static JPG/PNG so previews always render.
    expect(src).toMatch(/og-default\.jpg/);
    expect(src).not.toMatch(/\/api\/public\/og\/session\//);
  });


  it("invite route head metadata never emits ?invite= query tokens", () => {
    expect(src).not.toMatch(/\?invite=/);
  });
});

describe("invite-vault component surface uses canonical builders only", () => {
  const SURFACES = [
    "src/components/sessions/SessionInvitesSection.tsx",
    "src/components/sessions/InviteSharePreviewModal.tsx",
    "src/components/sessions/InviteQrTile.tsx",
  ];

  for (const rel of SURFACES) {
    it(`${rel} — no window.location.origin, no raw UUID paths, no ?invite=`, () => {
      const abs = resolve(process.cwd(), rel);
      let src = "";
      try {
        src = readFileSync(abs, "utf8");
      } catch {
        // Surface file optional — skip silently if not yet present.
        return;
      }
      const code = src
        .split("\n")
        .filter((l) => !/^\s*\*/.test(l) && !/^\s*\/\//.test(l))
        .join("\n");
      expect(code, "must not read window.location.origin").not.toMatch(
        /window\.location\.origin/,
      );
      expect(code, "must not build URLs with ?invite= query tokens").not.toMatch(
        /[?&]invite=/,
      );
      expect(
        code,
        "must not embed raw session UUIDs in URL literals",
      ).not.toMatch(
        /[`"][^`"]*\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i,
      );
    });
  }
});
