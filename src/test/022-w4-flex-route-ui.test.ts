/**
 * 022 / Phase C / W4 — flex match route, join sheet, register route and the corrupted comment.
 *
 * Source-level, like the other 022-lg suites: these are render-shape rules that a unit test would need a
 * full router to reach. Each rule carries the negative control it guards against.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const read = (p: string) => readFileSync(resolve(process.cwd(), p), "utf8");
const ROUTE = "src/routes/flexmatch.$leagueId.$matchId.tsx";
const route = read(ROUTE);
const competitionsHub = read("src/components/admin/MatchExceptionsCenter.tsx");
const adminHubFn = read("src/lib/admin-competitions-hub.functions.ts");
const staffMatchChip = read("src/components/staff/StaffFlexMatchChip.tsx");
const staffReschedule = read("src/components/staff/StaffFlexRescheduleAction.tsx");
const joinSheet = read("src/components/leagues/flex/FlexJoinSheet.tsx");
const register = read("src/routes/leagues.$leagueId.register.$seasonId.tsx");
const leagues = read("src/lib/leagues.functions.ts");

function componentBody(src: string, name: string, len = 4000): string {
  const i = src.indexOf(`function ${name}(`);
  expect(i, `${name} not found`).toBeGreaterThan(-1);
  return src.slice(i, i + len);
}

describe("flexmatch route — score card gate and walkover card", () => {
  it("renders ReportScoreCard only when both sides have scanned in", () => {
    // Negative control: the old render had no scan gate, so the score form opened on any accepted match.
    expect(route).toMatch(
      /match\.side_a_scanned_at && match\.side_b_scanned_at\s*\?\s*\(\s*<ReportScoreCard/,
    );
  });

  it("still offers the walkover card in the accepted and attended states", () => {
    expect(route).toMatch(/<FlexWalkoverCard matchId=\{matchId\}/);
  });
});

describe("FlexRescheduleCard — no new Date() in render, no raw codes in toasts", () => {
  const card = componentBody(route, "FlexRescheduleCard", 2600);

  it("computes the picker default in an effect, not in render", () => {
    expect(card).toMatch(
      /useEffect\(\(\) => \{\s*setWhen\(defaultRescheduleInput\(currentScheduledAt, Date\.now\(\)\)\)/,
    );
    expect(card).not.toMatch(/new Date\(\)/);
    // Negative control: the old useMemo built the default from new Date() during render.
    expect(card).not.toMatch(/useMemo/);
  });

  it("maps a server code to plain words and never shows the raw code", () => {
    expect(card).toContain("friendlyMessage(e, RESCHEDULE_ERROR_TEXT");
    expect(card).not.toMatch(/description:\s*message/);
  });
});

describe("staff reschedule surfaces", () => {
  it("shows the staff proposal action in Staff Lens on eligible flex matches", () => {
    expect(route).toContain("<StaffFlexMatchChip");
    expect(route).toContain("status={match.status}");
    expect(route).toContain("currentScheduledAt={match.scheduled_at}");
    expect(staffMatchChip).toContain("<StaffOnly>");
    expect(staffMatchChip).toContain("<StaffFlexRescheduleAction");
    expect(staffReschedule).toMatch(/status !== "proposed" && status !== "accepted"/);
    expect(staffReschedule).toContain("rescheduleFlexMatch");
    expect(staffReschedule).toContain('t("league.staff.reschedulePending")');
  });

  it("lists only live reschedulable flex matches on the admin competitions screen", () => {
    expect(competitionsHub).toContain("activeFlexMatches");
    expect(competitionsHub).toContain("StaffFlexRescheduleAction");
    expect(competitionsHub).toContain("scheduled_at");
    expect(competitionsHub).toContain("/flexmatch/$leagueId/$matchId");
    expect(adminHubFn).toContain('.in("status", ["proposed", "accepted"])');
  });
});

describe("FlexWalkoverCard — in-app confirm, no window.confirm, no raw codes", () => {
  const card = componentBody(route, "FlexWalkoverCard", 3500);

  it("uses the in-app AlertDialog instead of window.confirm", () => {
    expect(route).not.toMatch(/window\.confirm\(/);
    expect(card).toContain("<AlertDialog ");
    expect(card).toContain("setConfirmOpen(true)");
  });

  it("maps walkover codes to plain words", () => {
    expect(card).toContain("friendlyMessage(e, WALKOVER_ERROR_TEXT");
    expect(card).not.toMatch(/description:\s*message/);
  });
});

describe("join and register submit wait for the conduct hash", () => {
  it("checks an available payment rail before paid flex and team registration", () => {
    expect(joinSheet).toContain('!allowedRails.includes(method)');
    expect(joinSheet).toContain('isPlatformLeague && allowedRails.includes("hitpay")');
    expect(joinSheet).toContain('!allowedRails.includes(isPlatformLeague ? "hitpay" : rail)');
    expect(register).toContain('!allowedRails.includes(activeRail)');
    expect(register).toContain('(!isFree && allowedRails.length === 0)');
    expect(joinSheet).toContain('doJoin("free")');
  });
  it("FlexJoinSheet disables the paid submit and the free join until conductHash is set", () => {
    expect(joinSheet).toMatch(
      /doJoin\(isPlatformLeague \? "hitpay" : rail\)\}[\s\S]{0,200}disabled=\{\s*busy \|\| !conductHash \|\| !allowedRails\.includes/,
    );
    expect(joinSheet).toMatch(/doJoin\("free"\)\} disabled=\{busy \|\| !conductHash\}/);
    // Negative control: the old buttons were disabled only while busy.
    expect(joinSheet).not.toMatch(/doJoin\("free"\)\} disabled=\{busy\}/);
  });

  it("the register route disables submit until conductHash is set", () => {
    expect(register).toMatch(
      /onClick=\{handleSubmit\}\s*\n\s*\/\/ W4[^\n]*\n\s*disabled=\{busy \|\| !conductHash \|\| \(!isFree && allowedRails\.length === 0\)\}/,
    );
  });
});

describe("leagues.functions — corrupted comment", () => {
  it("the captain registration comment has no replacement character", () => {
    expect(leagues).not.toContain("�");
    expect(leagues).toContain("Spec 015 T074 — the captain's own team row");
  });
});
