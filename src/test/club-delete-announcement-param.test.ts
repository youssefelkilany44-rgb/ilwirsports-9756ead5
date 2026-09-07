import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";

/**
 * Deleting an announcement from the club page silently survived: the route
 * called `delAnn({ data: { announcementId: id } })` while the server fn
 * validates `{ id }`, so every delete failed closed at the validator and
 * the announcement stayed. This pins the contract at both ends.
 */
describe("deleteAnnouncement call contract", () => {
  it("server fn validates `{ id }`", () => {
    const src = readFileSync("src/lib/clubs.functions.ts", "utf8");
    const start = src.indexOf("export const deleteAnnouncement");
    const end = src.indexOf("export const updateMemberRole");
    const block = src.slice(start, end);
    expect(block).toContain("z.object({ id: z.string().uuid() })");
  });

  it("club detail route passes `{ data: { id } }`", () => {
    const src = readFileSync("src/routes/clubs.$clubId.tsx", "utf8");
    expect(src).toContain("await delAnn({ data: { id } })");
    expect(src).not.toContain("announcementId: id");
  });
});
