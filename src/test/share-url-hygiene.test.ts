/**
 * Share URL hygiene — guards against regressions where club/session
 * share helpers leak sandbox hosts, raw UUIDs, or `?invite=` query
 * tokens. The canonical contract is enforced in `src/lib/routes.ts`,
 * but this test asserts it from the *consumer* side by exercising the
 * builders directly and by scanning share-surface source files.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  APP_ORIGIN,
  buildSessionShareUrl,
  buildSessionInviteShareUrl,
  shareUrl,
} from "@/lib/routes";

const UUID = "3ce53d69-d6e3-42b7-a299-a966aa9b8b98";

describe("shareUrl hygiene", () => {
  it("shareUrl.club always returns canonical /club/<slug>", () => {
    const url = shareUrl.club("ikhlas-fc");
    expect(url).toBe(`${APP_ORIGIN}/club/ikhlas-fc`);
    expect(url.startsWith(APP_ORIGIN)).toBe(true);
    expect(url).not.toMatch(/lovableproject\.com/);
    expect(url).not.toMatch(/\/clubs\//);
    expect(url).not.toMatch(/\?invite=/);
  });

  it("shareUrl.session always returns canonical /session/<slug>", () => {
    const url = shareUrl.session("friday-futsal-kl");
    expect(url).toBe(`${APP_ORIGIN}/session/friday-futsal-kl`);
    expect(url).not.toMatch(/\?invite=/);
  });

  it("PUBLIC visibility builds /join/<slug>, NEVER /session/", () => {
    const url = buildSessionShareUrl({
      slug: "friday-futsal-kl",
      id: UUID,
      visibility: "public",
    });
    expect(url).toBe(`${APP_ORIGIN}/join/friday-futsal-kl`);
    expect(url).not.toMatch(/\/session\//);
  });

  it("PRIVATE / CLUB / UNLISTED visibility builds /invite/<CODE>", () => {
    for (const v of ["private", "club", "unlisted"] as const) {
      const url = buildSessionShareUrl({
        slug: "friday-futsal-kl",
        id: UUID,
        visibility: v,
        inviteCode: "A7K9QX",
      });
      expect(url).toBe(`${APP_ORIGIN}/invite/A7K9QX`);
      expect(url).not.toMatch(/\/join\//);
      expect(url).not.toMatch(/\/session\//);
    }
  });

  it("fallbacks degrade to canonical /sessions/<id>, never window.location", () => {
    const noSlug = buildSessionShareUrl({ slug: null, id: UUID, visibility: "public" });
    expect(noSlug).toBe(`${APP_ORIGIN}/sessions/${UUID}`);
    const noCode = buildSessionShareUrl({
      slug: "x",
      id: UUID,
      visibility: "private",
      inviteCode: null,
    });
    expect(noCode).toBe(`${APP_ORIGIN}/sessions/${UUID}`);
    expect(noSlug).not.toMatch(/lovableproject\.com/);
    expect(noCode).not.toMatch(/lovableproject\.com/);
  });

  it("buildSessionInviteShareUrl puts token in path, never in ?invite=", () => {
    const url = buildSessionInviteShareUrl("A7K9QX-V8M3K2");
    expect(url).toBe(`${APP_ORIGIN}/invite/A7K9QX-V8M3K2`);
    expect(url).not.toMatch(/\?invite=/);
    expect(url).not.toMatch(/\?/);
  });

});

describe("share surfaces never embed forbidden patterns", () => {
  const SURFACES = [
    "src/components/clubs/ClubShareSheet.tsx",
    "src/components/sessions/ShareSheet.tsx",
    "src/components/sessions/PlayerShareSheet.tsx",
    "src/components/sessions/SessionInvitesSection.tsx",
    "src/components/sessions/PrivacyManagerSheet.tsx",
  ];

  for (const rel of SURFACES) {
    it(`${rel} never uses window.location.origin / raw UUID / ?invite=`, () => {
      const abs = resolve(process.cwd(), rel);
      const src = readFileSync(abs, "utf8");
      // Strip line comments so doc references like "never `?invite=`"
      // don't trigger false positives.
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
      // UUIDs in URL template literals are forbidden — share helpers
      // build paths from slugs (or shareUrl.sessionById as a fallback).
      expect(
        code,
        "must not hardcode raw UUIDs in URL literals",
      ).not.toMatch(
        /[`"][^`"]*\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i,
      );
    });
  }
});
