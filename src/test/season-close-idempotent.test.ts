import { describe, it, expect, vi } from "vitest";
import { executeSeasonCloseWorkflow } from "@/lib/leagues/season-close";

describe("season close idempotency", () => {
  it("returns already_closed if season status is completed", async () => {
    const mockSb = {
      from: vi.fn((table: string) => {
        if (table === "league_seasons") {
          return {
            select: vi.fn().mockReturnThis(),
            eq: vi.fn().mockReturnThis(),
            single: vi.fn().mockResolvedValue({
              data: { id: "s-1", status: "completed", season_number: 1 },
              error: null,
            }),
          };
        }
        if (table === "tournaments") {
          return {
            select: vi.fn().mockReturnThis(),
            eq: vi.fn().mockReturnThis(),
            maybeSingle: vi.fn().mockResolvedValue({
              data: { id: "tourn-playoff-1" },
              error: null,
            }),
          };
        }
        return {};
      }),
    };

    const report = await executeSeasonCloseWorkflow(mockSb as any, {
      seasonId: "s-1",
      actorId: "staff-1",
      dryRun: false,
    });

    expect(report.ok).toBe(true);
    expect(report.status).toBe("already_closed");
    expect(report.playoffTournamentId).toBe("tourn-playoff-1");
  });
});
