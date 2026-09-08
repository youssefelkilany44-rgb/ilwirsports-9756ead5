import { describe, expect, it, vi } from "vitest";
import {
  BOARD_GUIDE,
  showsPeriodScopeControls,
  periodScopeNote,
} from "@/routes/leaderboards";
import type { BoardType } from "@/lib/leaderboards.functions";

vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => () => null,
  Link: ({ children }: any) => children,
}));

/**
 * 004 S-Z05: board copy is derived, not written twice.
 *
 * Three board descriptions used to hand-write whether period and scope are
 * shown. Now `BoardGuide` copy and the period-row render condition read the
 * same `showsPeriodScopeControls` source, so the two can never disagree
 * again (the S-X16 class).
 */
const ALL_BOARDS: BoardType[] = [
  "xp",
  "sessions_hosted",
  "attendance",
  "mvp",
  "goals",
  "assists",
  "streak",
  "club",
  "top_scorers",
  "top_assists",
  "top_run_scorers",
  "top_wicket_takers",
];

describe("004 S-Z05: period/scope copy derived from the render condition", () => {
  it("hides period+scope controls exactly on streak and club", () => {
    for (const board of ALL_BOARDS) {
      expect(showsPeriodScopeControls(board), board).toBe(board !== "streak" && board !== "club");
    }
  });

  it("derives a matching sentence for every guided board", () => {
    for (const board of Object.keys(BOARD_GUIDE)) {
      const note = periodScopeNote(board as BoardType);
      if (showsPeriodScopeControls(board as BoardType)) {
        expect(note, board).toMatch(/period and scope filters below/);
      } else {
        expect(note, board).toMatch(/hidden|no period filter/);
      }
    }
  });

  it("keeps the XP board period-aware and the club board hidden-aware", () => {
    expect(periodScopeNote("xp")).toMatch(/Week, Month, or All-time/);
    expect(periodScopeNote("club")).toMatch(/stay hidden/);
    expect(periodScopeNote("streak")).toMatch(/no period filter/);
  });

  it("NEGATIVE CONTROL: a hand-written contradiction fails the invariant", () => {
    // Simulate the old S-X16 shape: copy claiming TOTAL-only beside controls.
    const staleNote = "This board is your TOTAL XP";
    const board: BoardType = "xp";
    const claimsHidden = /hidden|TOTAL XP/.test(staleNote);
    // The invariant: note-claims-hidden must equal NOT-shows-controls.
    expect(claimsHidden).toBe(true);
    expect(showsPeriodScopeControls(board)).toBe(true);
    expect(claimsHidden).not.toBe(!showsPeriodScopeControls(board));
  });
});
