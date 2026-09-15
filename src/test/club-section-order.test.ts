import { describe, expect, it } from "vitest";
import {
  CLUB_SECTIONS,
  visibleSections,
  type ClubSectionSlot,
} from "@/lib/club-section-order";
import type { Authority } from "@/lib/club-authority";

/** Compact a slot list to what the order assertions compare: canonical place. */
const shape = (slots: ClubSectionSlot[]) =>
  slots.map((s) => `${s.section.position}:${s.section.id}`);

describe("T040 — CLUB_SECTIONS positions are exactly 1..17", () => {
  it("has no gaps and no duplicates", () => {
    expect(CLUB_SECTIONS).toHaveLength(17);
    const positions = CLUB_SECTIONS.map((s) => s.position);
    expect(new Set(positions).size).toBe(17);
    expect([...positions].sort((a, b) => a - b)).toEqual(
      Array.from({ length: 17 }, (_, i) => i + 1),
    );
  });

  it("carries the FR-016 canonical ids in the owner's order", () => {
    expect(CLUB_SECTIONS.map((s) => s.id)).toEqual([
      "identity",
      "primary_action",
      "sport_location",
      "summary_stats",
      "next_session",
      "teams",
      "leagues",
      "tournaments",
      "upcoming_sessions",
      "announcements",
      "club_chat",
      "crew_leadership",
      "roster",
      "rankings",
      "history_achievements",
      "social",
      "about_membership",
    ]);
  });

  it("declares source as data, never guesses it at render time (FR-017)", () => {
    for (const s of CLUB_SECTIONS) {
      expect(["live", "unshipped"]).toContain(s.source);
    }
  });

  it("keeps genuinely unbuilt club slots unavailable", () => {
    expect(CLUB_SECTIONS.find((s) => s.id === "history_achievements")?.source).toBe("unshipped");
    expect(CLUB_SECTIONS.find((s) => s.id === "about_membership")?.source).toBe("unshipped");
    expect(CLUB_SECTIONS.find((s) => s.id === "club_chat")?.source).toBe("live");
  });

  it("does not reuse the taken ClubSection name from club-sections.ts", async () => {
    // The tasks file flags this collision explicitly; the guard lives in a
    // test so a future rename cannot reintroduce it silently.
    const { readFileSync } = await import("node:fs");
    const src = readFileSync("src/lib/club-section-order.ts", "utf8");
    expect(src).not.toMatch(/export (type|interface|const) ClubSection\b/);
    expect(src).toMatch(/export interface ClubSectionDef/);
  });
});

describe("T039 — one order for all eight states (FR-016b)", () => {
  const eightStates: { label: string; input: Parameters<typeof visibleSections>[0] }[] = [
    { label: "owner", input: { authority: "owner" as Authority, detail: true } },
    { label: "member", input: { authority: "member" as Authority, detail: true } },
    { label: "non-member", input: { authority: "visitor" as Authority, detail: true } },
    { label: "private club", input: { authority: "visitor" as Authority, detail: true } },
    { label: "empty", input: { authority: "member" as Authority, detail: true, flags: { next_session: true } } },
    { label: "loading", input: { authority: "member" as Authority, detail: true, flags: { social: true } } },
    { label: "failed", input: { authority: "member" as Authority, detail: true } },
    { label: "unavailable", input: { authority: "owner" as Authority, detail: true } },
  ];

  // The reference order: owner with everything loaded.
  const reference = shape(visibleSections({ authority: "owner", detail: true }));

  it.each(eightStates.map((s) => [s.label, s.input] as const))(
    "%s sees the same array length and canonical order",
    (_label, input) => {
      const slots = visibleSections(input);
      expect(slots).toHaveLength(17);
      expect(shape(slots)).toEqual(reference);
    },
  );

  it("never omits a slot — hidden is a state, not an absence (FR-016c)", () => {
    // A visitor is below club_chat's member gate: the slot must still be IN
    // the array, marked hidden, so its absence cannot reflow the others.
    const slots = visibleSections({ authority: "visitor", detail: true });
    const chat = slots.find((s) => s.section.id === "club_chat");
    expect(chat?.state).toBe("hidden");
    expect(chat?.section.position).toBe(11);
  });

  it("holds every slot hidden when the club detail itself failed (Principle V)", () => {
    const slots = visibleSections({ authority: "owner", detail: false });
    expect(slots).toHaveLength(17);
    expect(slots.every((s) => s.state === "hidden")).toBe(true);
  });

  it("marks each unshipped slot unavailable with reason unshipped", () => {
    const slots = visibleSections({ authority: "owner", detail: true });
    const unshipped = CLUB_SECTIONS.filter((s) => s.source === "unshipped").map((s) => s.id);
    for (const id of unshipped) {
      const slot = slots.find((s) => s.section.id === id);
      expect(slot?.state).toBe("unavailable");
      expect(slot?.reason).toBe("unshipped");
    }
  });

  it("is pure — the same input always yields the same output", () => {
    const a = visibleSections({ authority: "member", detail: true, flags: { social: true } });
    const b = visibleSections({ authority: "member", detail: true, flags: { social: true } });
    expect(shape(a)).toEqual(shape(b));
  });
});
