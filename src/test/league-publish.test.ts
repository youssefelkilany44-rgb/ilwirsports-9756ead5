/**
 * A league somebody creates must be able to become visible.
 *
 * Every league is born `status: "draft"`, and the SELECT policy on `leagues` is
 *
 *   USING (review_status = 'approved' AND status <> 'draft'::league_status)
 *
 * so a freshly created league is readable by its organizer and by admins, and
 * by nobody else. There was no publish control anywhere outside the admin
 * screen, and nothing told the organizer — the league they made stayed
 * invisible forever. Worse, `createLeague` fired the club fanout at creation
 * time, so every club member got "X launched a new league" pointing at
 * `/leagues/<id>`, a page RLS hid from all of them.
 *
 * These tests pin the publish path, and pin the RLS rule that is the reason it
 * exists — change the policy and the failure lands here with the why attached.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const read = (p: string) => readFileSync(resolve(process.cwd(), p), "utf8");
const leagues = read("src/lib/leagues.functions.ts");
const createEngine = read("src/lib/leagues/lifecycle-create.server.ts");
const createRpc = read("supabase/migrations/20261103040000_league_create_review_status_compat.sql");
const console_ = read("src/routes/leagues.$leagueId.console.tsx");

/** The body of one exported server fn, from its name to the next banner. */
function fnBody(src: string, name: string): string {
  const start = src.indexOf(`export const ${name} =`);
  expect(start).toBeGreaterThan(-1);
  const after = src.slice(start + 10);
  const end = after.indexOf("\nexport const ");
  return end === -1 ? after : after.slice(0, end);
}

const createBody = fnBody(leagues, "createLeague");
const publishBody = fnBody(leagues, "publishLeague");

describe("the RLS rules that make a publish control necessary", () => {
  const policy = read("supabase/migrations/20260620224824_2a05c582-e6fe-407c-a19c-763808ec8c5d.sql");

  it("a draft league is unreadable by the public", () => {
    expect(policy).toContain("review_status = 'approved' AND status <> 'draft'::league_status");
  });

  it("only organizer_user_id may update a league", () => {
    expect(policy).toContain('CREATE POLICY "leagues organizer_user update own"');
    expect(policy).toContain("USING (organizer_user_id = auth.uid())");
  });

  it("the DB has always expected a draft -> open transition", () => {
    const trg = read("supabase/migrations/20260623200954_23095946-81c5-4ea2-8a18-dbb4cacb71a8.sql");
    expect(trg).toContain("trg_leagues_publish_notify");
    expect(trg).toContain("OLD.status = 'draft'");
  });
});

describe("createLeague", () => {
  // Creation moved into the SQL engine so the league row, its divisions and its
  // audit entry land in one transaction. The two properties this suite exists
  // for are still asserted — against the layer that now owns them.
  it("still creates a draft", () => {
    expect(createBody).toContain("createLeagueWithLifecycleAudit(");
    expect(createEngine).toContain('"create_league_with_lifecycle_audit_v2"');
    expect(createRpc).toContain("'draft'::public.league_status");
  });

  it("sets organizer_user_id, so the organizer can actually update their own league", () => {
    expect(createRpc).toContain("organizer_id, organizer_user_id");
    expect(createRpc).toContain("p_actor_id, p_actor_id,");
  });

  it("no longer announces a page the club cannot open", () => {
    expect(createBody).not.toContain("notifyClubCompetitionPublished(");
  });
});

describe("publishLeague", () => {
  it("exists", () => {
    expect(leagues).toContain("export const publishLeague = createServerFn");
  });

  it("takes the league from draft to open", () => {
    expect(publishBody).toContain('const nextStatus = data.publish ? "open" : "draft";');
  });

  it("refuses anyone who is neither the organizer nor an admin", () => {
    expect(publishBody).toContain("if (!isOwner && !gate.isAdmin) throw new Error(\"Forbidden\");");
    expect(publishBody).toContain("row.organizer_id === userId || row.organizer_user_id === userId");
  });

  it("will not let a pending league publish itself past the review queue", () => {
    expect(publishBody).toContain('row.review_status !== "approved"');
    expect(publishBody).toContain("still under review");
  });

  it("refuses to unpublish a league that has already started", () => {
    expect(publishBody).toContain("no longer be unpublished");
  });

  it("announces to the club only on publish, and links to the league", () => {
    expect(publishBody).toContain("if (data.publish && row.club_id)");
    expect(publishBody).toContain("`/leagues/${data.league_id}`");
  });

  it("writes an audit row for both directions", () => {
    expect(publishBody).toContain('data.publish ? "league.published" : "league.unpublished"');
  });
});

describe("the organizer console shows the state and offers the control", () => {
  it("reads the league status at all — it used not to be selected", () => {
    expect(console_).toMatch(/select\(\s*\n?\s*"id, name, sport, status,/);
  });

  it("tells a draft organizer that nobody else can see it", () => {
    expect(console_).toContain("This league is a draft");
    expect(console_).toContain("Nobody but you can see it yet");
  });

  it("offers publish, and blocks it while review is pending", () => {
    expect(console_).toContain("Publish league");
    expect(console_).toContain("Waiting on ILWIR review");
    expect(console_).toContain('disabled={busy || (league as any).review_status !== "approved"}');
  });

  it("lets a legacy league organizer through the gate", () => {
    expect(console_).toContain(
      '(league.organizer_id === uid || (league as any).organizer_user_id === uid)',
    );
  });
});
