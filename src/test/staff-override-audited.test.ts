import { describe, it, expect, vi } from "vitest";
import { executeSeasonCloseWorkflow } from "@/lib/leagues/season-close";

describe("staff override audit logging", () => {
  it("records store_audit_log entry with override metadata when actorId is present", async () => {
    const insertAuditMock = vi.fn().mockResolvedValue({ data: null, error: null });

    const mockSb = {
      from: vi.fn((table: string) => {
        if (table === "league_seasons") {
          return {
            select: vi.fn().mockReturnThis(),
            eq: vi.fn().mockReturnThis(),
            single: vi.fn().mockResolvedValue({
              data: { id: "s-3", status: "in_progress", season_number: 1, promotion_slots: 1, relegation_slots: 1 },
              error: null,
            }),
            update: vi.fn().mockReturnThis(),
          };
        }
        if (table === "league_matches") {
          return {
            select: vi.fn().mockReturnThis(),
            eq: vi.fn().mockResolvedValue({
              data: [{ id: "m-1", status: "completed", is_disputed: false }],
              error: null,
            }),
          };
        }
        if (table === "league_standings") {
          return {
            select: vi.fn().mockReturnThis(),
            eq: vi.fn().mockResolvedValue({
              data: [
                { team_id: "t-1", points: 10, goal_difference: 5, goals_for: 8, teams: { name: "Team 1" } },
                { team_id: "t-2", points: 4, goal_difference: -2, goals_for: 3, teams: { name: "Team 2" } },
              ],
              error: null,
            }),
          };
        }
        if (table === "tournaments") {
          return {
            select: vi.fn().mockReturnThis(),
            eq: vi.fn().mockReturnThis(),
            maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }),
            insert: vi.fn().mockReturnThis(),
            single: vi.fn().mockResolvedValue({ data: { id: "new-tourn-1" }, error: null }),
          };
        }
        if (table === "tournament_teams") {
          return {
            insert: vi.fn().mockResolvedValue({ data: null, error: null }),
          };
        }
        if (table === "league_fixtures") {
          // S-Z29 added this read to build the head-to-head index. The mock had no
          // branch for it and the fallthrough returns {}, so .select() was undefined.
          return {
            select: vi.fn().mockReturnThis(),
            eq: vi.fn().mockReturnValue({
              eq: vi.fn().mockResolvedValue({
                data: [
                  {
                    home_team_id: "t-2",
                    away_team_id: "t-1",
                    home_score: 0,
                    away_score: 1,
                    status: "played",
                  },
                ],
                error: null,
              }),
            }),
          };
        }
        if (table === "store_audit_log") {
          return {
            insert: insertAuditMock,
          };
        }
        return {};
      }),
    };

    const report = await executeSeasonCloseWorkflow(mockSb as any, {
      seasonId: "s-3",
      actorId: "staff-super-1",
      dryRun: false,
      overrideDisputes: true,
      overrideReason: "Emergency incident signoff",
    });

    expect(report.ok).toBe(true);
    expect(report.status).toBe("completed");
    expect(insertAuditMock).toHaveBeenCalledWith(
      expect.objectContaining({
        actor_id: "staff-super-1",
        action: "close_season",
        entity_id: "s-3",
      }),
    );
  });
});
