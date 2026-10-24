import { describe, expect, it } from "vitest";
import { readPublicFlexDivisions } from "@/lib/public-flex-players";

const DIVISIONS = [{ id: "d1", code: "A", name: "Division A", sort: 0, min_rating: 1600, max_rating: 1799 }];

function reader(league: Record<string, unknown> | null) {
  const calls: string[] = [];
  const admin = {
    from(table: string) {
      calls.push(table);
      const q: any = {
        select: () => q,
        eq: () => q,
        maybeSingle: async () => ({ data: league, error: null }),
        order: async () => ({ data: DIVISIONS, error: null }),
      };
      return q;
    },
  };
  return { admin, calls };
}

describe("public Flex division reader", () => {
  it("returns divisions for an approved visible Flex league", async () => {
    const { admin, calls } = reader({
      id: "league-1", status: "open", review_status: "approved", format: "flex_singles", is_hidden: false,
    });
    await expect(readPublicFlexDivisions(admin, "league-1")).resolves.toEqual(DIVISIONS);
    expect(calls).toEqual(["leagues", "league_divisions"]);
  });

  it.each([
    { status: "archived", is_hidden: false },
    { status: "open", is_hidden: true },
    { status: "draft", is_hidden: false },
  ])("does not query divisions for a hidden, archived, or draft league", async ({ status, is_hidden }) => {
    const { admin, calls } = reader({
      id: "league-2", status, review_status: "approved", format: "flex_singles", is_hidden,
    });
    await expect(readPublicFlexDivisions(admin, "league-2")).resolves.toEqual([]);
    expect(calls).toEqual(["leagues"]);
  });

  it("does not expose divisions for a non-Flex format", async () => {
    const { admin, calls } = reader({
      id: "league-3", status: "open", review_status: "approved", format: "team", is_hidden: false,
    });
    await expect(readPublicFlexDivisions(admin, "league-3")).resolves.toEqual([]);
    expect(calls).toEqual(["leagues"]);
  });
});
