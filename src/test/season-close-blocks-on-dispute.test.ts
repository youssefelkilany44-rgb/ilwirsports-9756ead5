import { describe, it, expect, vi } from "vitest";
import { executeSeasonCloseWorkflow } from "@/lib/leagues/season-close";

describe("season close dispute blocking", () => {
  it("halts execution when unresolved match disputes exist and overrideDisputes is false", async () => {
    const mockSb = {
      from: vi.fn((table: string) => {
        if (table === "league_seasons") {
          return {
            select: vi.fn().mockReturnThis(),
            eq: vi.fn().mockReturnThis(),
            single: vi.fn().mockResolvedValue({
              data: { id: "s-2", status: "in_progress", season_number: 1 },
              error: null,
            }),
          };
        }
        if (table === "league_matches") {
          return {
            select: vi.fn().mockReturnThis(),
            eq: vi.fn().mockResolvedValue({
              data: [
                { id: "m-1", status: "completed", is_disputed: false },
                { id: "m-2", status: "disputed", is_disputed: true },
              ],
              error: null,
            }),
          };
        }
        return {};
      }),
    };

    const report = await executeSeasonCloseWorkflow(mockSb as any, {
      seasonId: "s-2",
      actorId: "staff-1",
      dryRun: false,
      overrideDisputes: false,
    });

    expect(report.ok).toBe(false);
    expect(report.status).toBe("blocked");
    expect(report.unmetConditions.some(c => c.includes("dispute"))).toBe(true);
  });
});
