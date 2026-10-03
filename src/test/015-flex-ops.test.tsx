/**
 * Spec 015 T071 / FR-H01 — Flex withdraw UI, dispute list, auto-confirm status.
 *
 * - Snapshot carries seasonId + hasPlayedMatch (played = any non-proposed,
 *   non-void match); the Compete card offers withdraw only before the first
 *   played match, confirm-gated with the honest forfeit warning.
 * - Admin: platform-admin list + auto-confirm status fns, index route with
 *   last-settle/overdue visibility and per-dispute timeline links.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { withdrawFlexEntry } from "@/lib/flex-leagues.functions";

const read = (p: string) => readFileSync(resolve(process.cwd(), p), "utf8");
const SERVER = read("src/lib/flex-leagues.functions.ts");
const COMPETE = read("src/routes/compete.tsx");
const INDEX = read("src/routes/admin.flex-disputes.index.tsx");
const TREE = read("src/routeTree.gen.ts");

function bodyOf(source: string, startMarker: string, endMarker: string): string {
  const start = source.indexOf(startMarker);
  const end = source.indexOf(endMarker, start + startMarker.length);
  expect(start, `missing ${startMarker}`).toBeGreaterThanOrEqual(0);
  expect(end, `missing ${endMarker}`).toBeGreaterThan(start);
  return source.slice(start, end);
}

describe("T071 withdraw gating — before the first played match only", () => {
  const snap = bodyOf(SERVER, "export const getMyCompeteSnapshot", "export const scanFlexMatchQR");

  it("snapshot carries seasonId + hasPlayedMatch on myPlayer", () => {
    expect(snap).toContain("seasonId");
    expect(snap).toContain("hasPlayedMatch");
    // Played = left proposed/void behind (accepted and beyond counts).
    expect(snap).toContain('.not("status", "in", "(proposed,void)")');
  });

  it("snapshot stays additive (existing cards keep working)", () => {
    expect(snap).toContain("nextMatch,");
    expect(snap).toContain("myTeam,");
    expect(snap).toContain("nextFixture,");
  });

  it("Compete offers withdraw only pre-first-match, confirm-gated, honest about forfeit", () => {
    expect(COMPETE).toContain("WithdrawFlexButton");
    expect(COMPETE).toContain("!snapshot.myPlayer.hasPlayedMatch");
    expect(COMPETE).toContain("window.confirm");
    expect(COMPETE).toContain("forfeited");
    expect(COMPETE).toContain("withdrawFlexEntry");
  });

  it("withdrawFlexEntry itself stays self-only and idempotent", () => {
    expect(typeof withdrawFlexEntry).toBe("function");
    const fn = bodyOf(SERVER, "export const withdrawFlexEntry", "export const getMyCompeteSnapshot");
    expect(fn).toContain(".eq(\"user_id\", userId)");
    expect(fn).toContain("already: true");
  });
});

describe("T071 admin disputes index + auto-confirm visibility", () => {
  it("exposes platform-admin list + status functions (no player PII beyond rows)", () => {
    for (const name of ["listFlexDisputesAdmin", "getFlexAutoConfirmStatus"]) {
      expect(SERVER).toContain(`export const ${name}`);
    }
    const list = bodyOf(SERVER, "export const listFlexDisputesAdmin", "export const getFlexAutoConfirmStatus");
    expect(list).toContain("isPlatformAdmin");
    expect(list).toContain('.eq("status", "disputed")');
    const status = bodyOf(SERVER, "export const getFlexAutoConfirmStatus", "export const closeFlexSeason");
    expect(status).toContain("isPlatformAdmin");
    expect(status).toContain("auto_confirmed");
    expect(status).toContain("pending_confirm");
    expect(status).toContain("threshold_hours");
  });

  it("index route shows last settle + overdue count and links each timeline", () => {
    expect(INDEX).toContain('createFileRoute("/admin/flex-disputes/")');
    expect(INDEX).toContain("last_auto_confirmed_at");
    expect(INDEX).toContain("pending_overdue_count");
    expect(INDEX).toContain('to="/admin/flex-disputes/$matchId"');
    expect(INDEX).toContain("flex-disputes-list");
    expect(INDEX).toContain("No open disputes");
  });

  it("registers the index route in the route tree", () => {
    expect(TREE).toContain("AdminFlexDisputesIndexRoute");
    expect(TREE).toContain("'/admin/flex-disputes/': typeof AdminFlexDisputesIndexRoute");
    expect(TREE).toContain("'/admin/flex-disputes': typeof AdminFlexDisputesIndexRoute");
    expect(TREE).toContain("| '/admin/flex-disputes/'");
  });
});
