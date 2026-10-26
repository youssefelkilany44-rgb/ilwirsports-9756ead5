/**
 * Spec 024 T049 (US7, FR-030): a pending club league reaches the admin competitions queue, and approve sets
 * review_status to approved and notifies the organizer. Regression on the existing path: the queue already lists
 * leagues (plan.md T001: listCompetitionsPendingReview filters on review_status). This file pins that path.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const read = (p: string) => readFileSync(resolve(process.cwd(), p), "utf8");
const queue = read("src/routes/admin.competitions-queue.tsx");
const organizer = read("src/lib/organizer.functions.ts");

/** The body of one exported server fn, from its name to the next export. */
function fnBody(src: string, name: string): string {
  const start = src.indexOf(`export const ${name} =`);
  expect(start, `export ${name} must exist`).toBeGreaterThan(-1);
  const after = src.slice(start + 10);
  const end = after.indexOf("\nexport const ");
  return end === -1 ? after : after.slice(0, end);
}

describe("the queue lists pending league submissions (T049)", () => {
  it("opens on the pending filter", () => {
    expect(queue).toMatch(/useState<StatusFilter>\("pending_review"\)/);
  });

  it("loads the list through listCompetitionsPendingReview for the chosen status", () => {
    expect(queue).toMatch(/listFn\(\{ data: \{ status \} \}\)/);
  });

  it("marks each row as a league or a tournament, so the right table is approved", () => {
    expect(queue).toMatch(/const isLeague = r\._type === "league";/);
  });

  it("the list function reads leagues by review_status", () => {
    const body = fnBody(organizer, "listCompetitionsPendingReview");
    expect(body).toMatch(/from\("leagues"\)/);
    expect(body).toMatch(/\.eq\("review_status", reviewStatus\)/);
  });
});

describe("approve and reject for a league (T049)", () => {
  it("the approve button calls decide for the league row", () => {
    expect(queue).toMatch(/decide\.mutate\(\{ type: r\._type, id: r\.id, decision: "approve" \}\)/);
  });

  it("the server function is admin only", () => {
    const body = fnBody(organizer, "decideCompetitionReview");
    expect(body).toMatch(/loadIsAdmin\(supabase, userId\)/);
    expect(body).toMatch(/Forbidden: admin only\./);
  });

  it("approve sets review_status to approved on the leagues table", () => {
    const body = fnBody(organizer, "decideCompetitionReview");
    expect(body).toMatch(/nextStatus = data\.decision === "approve" \? "approved" : "rejected"/);
    expect(body).toMatch(/const table = data\.competitionType === "league" \? "leagues" : "tournaments";/);
    expect(body).toMatch(/review_status: nextStatus/);
  });

  it("approve writes an audit row and notifies the organizer", () => {
    const body = fnBody(organizer, "decideCompetitionReview");
    expect(body).toMatch(/writeAdminAudit\(/);
    expect(body).toMatch(/const organizerId = \(before as any\)\.organizer_user_id/);
    expect(body).toMatch(/notifyUsers\(\{\s*userIds: \[organizerId\]/);
  });
});
