import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { matchWhen, matchWhenText } from "@/lib/tournament-schedule";

const NOW = new Date("2026-09-01T04:00:00.000Z"); // 12:00 noon in Kuala Lumpur

describe("matchWhen", () => {
  it("puts the result above the kick-off time once a match is done", () => {
    expect(
      matchWhen({ scheduled_at: "2026-09-05T12:00:00Z", completed_at: "2026-09-05T14:00:00Z" }, NOW),
    ).toEqual({ kind: "final" });
  });

  it("labels an upcoming kick-off in KL time", () => {
    // 12:00Z on 5 Sept is 20:00 in Kuala Lumpur.
    expect(matchWhen({ scheduled_at: "2026-09-05T12:00:00Z" }, NOW)).toEqual({
      kind: "upcoming",
      label: "Sat 5 Sept · 20:00",
    });
  });

  it("reads the KL calendar, not the machine's timezone", () => {
    const kl = matchWhen({ scheduled_at: "2026-09-05T17:00:00Z" }, NOW);
    const uk = matchWhen({ scheduled_at: "2026-09-05T17:00:00Z" }, NOW, "Europe/London");
    // The same instant is the 6th in KL and still the 5th in London.
    expect(kl.kind === "upcoming" && kl.label).toContain("6 Sept");
    expect(uk.kind === "upcoming" && uk.label).toContain("5 Sept");
  });

  it("marks a kick-off that has passed with no result as started, not upcoming", () => {
    const when = matchWhen({ scheduled_at: "2026-08-30T12:00:00Z" }, NOW);
    expect(when.kind).toBe("started");
  });

  it("says a match has no time rather than implying one", () => {
    // The card used to print "Scheduled" on every match, scheduled or not.
    expect(matchWhen({ scheduled_at: null }, NOW)).toEqual({ kind: "unscheduled" });
    expect(matchWhen({}, NOW)).toEqual({ kind: "unscheduled" });
  });

  it("treats an unparseable timestamp as unscheduled instead of throwing", () => {
    expect(matchWhen({ scheduled_at: "not-a-date" }, NOW)).toEqual({ kind: "unscheduled" });
    expect(matchWhen({ scheduled_at: "" }, NOW)).toEqual({ kind: "unscheduled" });
  });
});

describe("matchWhenText", () => {
  it("gives a card one string for every state", () => {
    expect(matchWhenText({ completed_at: "2026-09-05T14:00:00Z" }, NOW)).toBe("Final");
    expect(matchWhenText({}, NOW)).toBe("Not scheduled yet");
    expect(matchWhenText({ scheduled_at: "2026-09-05T12:00:00Z" }, NOW)).toBe("Sat 5 Sept · 20:00");
  });

  it("does not claim a match is live just because its kick-off passed", () => {
    // Nothing in the data proves anyone is on court.
    const text = matchWhenText({ scheduled_at: "2026-08-30T12:00:00Z" }, NOW);
    expect(text).toContain("Kicked off");
    expect(text.toLowerCase()).not.toContain("live");
  });

  it("never returns an empty string", () => {
    for (const m of [{}, { scheduled_at: null }, { scheduled_at: "x" }, { completed_at: "y" }]) {
      expect(matchWhenText(m, NOW).length).toBeGreaterThan(0);
    }
  });
});

describe("the kick-off actually reaches a player", () => {
  function read(file: string): string {
    return readFileSync(resolve(process.cwd(), file), "utf8");
  }

  it("is written onto the match, not only onto the private session", () => {
    const src = read("src/lib/tournament-registrations.functions.ts");
    // The session is created `visibility: "private"`, so a player in the
    // bracket cannot read the time through it.
    expect(src).toContain("scheduled_at: data.starts_at");
  });

  it("backfills matches scheduled before the fix", () => {
    const src = read("src/lib/tournament-registrations.functions.ts");
    expect(src).toContain("scheduled_at: prev.start_at");
  });

  it("is projected by both surfaces that render a match", () => {
    for (const file of [
      "src/routes/tournaments.$tournamentId.tsx",
      "src/routes/tournaments.$tournamentId.matches.$matchId.tsx",
    ]) {
      const select = read(file).match(/"id, tournament_id, round[^"]+"/)?.[0] ?? "";
      expect(select, `${file} does not project scheduled_at`).toContain("scheduled_at");
    }
  });

  it("no longer prints the bare word Scheduled on every card", () => {
    const src = read("src/components/tournaments/MatchCard.tsx").replace(/\/\*[\s\S]*?\*\//g, "");
    expect(src).toContain("matchWhenText(match");
    expect(src).not.toContain('"Scheduled"');
  });
});

describe("scheduling a match tells the people playing it", () => {
  const src = readFileSync(
    resolve(process.cwd(), "src/lib/tournament-registrations.functions.ts"),
    "utf8",
  );

  it("notifies both captains", () => {
    // Scheduling used to change the data and tell nobody.
    expect(src).toContain("tournament_match_scheduled");
    expect(src).toContain('.select("captain_id")');
  });

  it("keys the dedupe on the time, so a reschedule is not swallowed", () => {
    expect(src).toContain("tournament_match_scheduled:${data.match_id}:${data.starts_at}");
  });

  it("does not notify the organizer about their own action", () => {
    expect(src).toContain("filter((id) => id !== userId)");
  });

  it("cannot roll back a scheduling that already succeeded", () => {
    // The notify block is best-effort; the update above it is the real work.
    const after = src.slice(src.indexOf("scheduled_at: data.starts_at"));
    expect(after).toMatch(/try \{[\s\S]*notifyUsers[\s\S]*\} catch/);
  });
});
