import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

const read = (path: string) => readFileSync(path, "utf8");

describe("release-train runtime guards", () => {
  it("never lets manual approval activate a HitPay membership intent", () => {
    const src = read("src/lib/membership-billing.functions.ts");
    const start = src.indexOf("export const approveMembershipIntent");
    const body = src.slice(start, src.indexOf("export type MembershipReturnAmountVerdict", start));
    expect(body).toContain('intent.provider !== "manual"');
    expect(body.indexOf('intent.provider !== "manual"')).toBeLessThan(
      body.indexOf('rpc("apply_membership_event"'),
    );
  });

  it("requires acceptance before self-attested Flex attendance", () => {
    const src = read("src/lib/flex-leagues.functions.ts");
    const start = src.indexOf("export const recordMatchAttendance");
    const body = src.slice(start, src.indexOf("export const reportFlexResult", start));
    expect(body).toContain('matchState.status !== "accepted"');
    expect(body).toContain('throw new Error("match_not_accepted")');
    expect(body.indexOf("match_not_accepted")).toBeLessThan(body.indexOf('from("flex_match_attendance")'));
  });

  it("mounts opponent accept and decline actions on the Flex match route", () => {
    const route = read("src/routes/flexmatch.$leagueId.$matchId.tsx");
    expect(route).toContain("useServerFn(acceptFlexMatch)");
    expect(route).toContain("useServerFn(declineFlexMatch)");
    expect(route).toContain('mySide === "b"');
  });

  it("persists a draft season from the competition wizard", () => {
    const route = read("src/routes/admin.competitions.new.tsx");
    expect(route).toContain("createFlexSeasonFn");
    expect(route).toContain("createTeamSeasonFn");
    expect(route).toContain('status: "draft"');
    expect(route).toContain("entry_fee_cents: Math.round");
  });
});