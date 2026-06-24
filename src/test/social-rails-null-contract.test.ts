/**
 * Structural regression: the three home/notifications/chats social rails
 * must return null on loading / empty / error so mobile never shows an
 * empty box or throws. Source-grep style matches the existing PlayerChip
 * exception tests — no React renderer needed.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const read = (p: string) =>
  readFileSync(resolve(__dirname, "..", p), "utf8");

const rails = {
  FriendActivityRail: read("components/social/FriendActivityRail.tsx"),
  FriendRequestsCard: read("components/social/FriendRequestsCard.tsx"),
  PeopleYouMightKnowRail: read("components/social/PeopleYouMightKnowRail.tsx"),
};

describe("social rails — null contract on loading/empty/error", () => {
  for (const [name, src] of Object.entries(rails)) {
    describe(name, () => {
      it("returns null when there is nothing to show", () => {
        // each rail has at least one `return null` guard
        expect(src).toMatch(/return null/);
      });

      it("uses react-query with retry:false or tolerant array fallback", () => {
        // Either explicit retry:false (FriendActivityRail) or `?? []`
        // pattern that absorbs error/loading without throwing.
        const tolerant =
          /retry:\s*false/.test(src) ||
          /\?\?\s*\[\]/.test(src) ||
          /Array\.isArray\(/.test(src);
        expect(tolerant).toBe(true);
      });

      it("guards on empty array length before rendering list", () => {
        expect(src).toMatch(/length === 0|!\w+\.length|!visible\.length|!rows/);
      });

      it("does not throw at module scope (no top-level await / throw)", () => {
        expect(src).not.toMatch(/^\s*throw\s/m);
        expect(src).not.toMatch(/^\s*await\s/m);
      });
    });
  }
});
