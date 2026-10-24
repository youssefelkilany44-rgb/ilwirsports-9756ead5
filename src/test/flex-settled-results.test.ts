/**
 * `auto_confirmed` is a settled result. Two screens did not think so.
 *
 * `flex_match_results.status` has four values, and two of them mean the result
 * counts: 'confirmed' (the opponent agreed) and 'auto_confirmed' (nobody
 * answered for 48 hours). The database has always known that — the standings
 * trigger and the rating trigger both fire on
 * `status IN ('confirmed','auto_confirmed')`.
 *
 * The activity feed and the playoff bracket filtered on `= 'confirmed'`. So a
 * match whose opponent went quiet was counted in the table, moved both
 * players' ratings, and then vanished: absent from the feed, and a played
 * knockout tie showing TBD with the bracket advancing nobody. The seeding for
 * that bracket came from the very standings that included the match.
 *
 * Separately, the match row and the result row had drifted apart:
 * `flex_matches.status` was moved to 'confirmed' only by resolveFlexDispute.
 * Both the ordinary confirm and the 48-hour runner left the match on
 * 'reported', so a settled match still read "awaiting confirmation".
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const read = (p: string) => readFileSync(resolve(process.cwd(), p), "utf8");
const feed = read("src/components/leagues/flex/FlexActivityFeed.tsx");
const playoffs = read("src/components/leagues/flex/FlexPlayoffs.tsx");
const fns = read("src/lib/flex-leagues.functions.ts");
const trigger = read(
  "supabase/migrations/20260618020703_4fd10f63-9c20-4f66-8145-d29a7817e3d6.sql",
);

function fnBody(src: string, marker: string, len = 2400): string {
  const i = src.indexOf(marker);
  expect(i, `${marker} not found`).toBeGreaterThan(-1);
  return src.slice(i, i + len);
}

describe("the screens agree with the triggers about what counts", () => {
  it("the database counts both settled states", () => {
    expect(trigger).toContain("IN ('confirmed','auto_confirmed')");
  });

  it("the activity feed shows an auto-confirmed result", () => {
    expect(feed).toContain('.in("status", ["confirmed", "auto_confirmed"])');
    expect(feed).not.toContain('.eq("status", "confirmed")');
  });

  it("the playoff bracket advances on an auto-confirmed result", () => {
    expect(playoffs).toContain('.in("status", ["confirmed", "auto_confirmed"])');
    expect(playoffs).not.toContain('.eq("status", "confirmed")');
  });
});

describe("the match row is settled with the result row", () => {
  it("the ordinary confirm moves the match, not only the result", () => {
    const body = fnBody(fns, "export const confirmFlexResult");
    expect(body).toContain('from("flex_matches").update({ status: "confirmed" })');
  });

  it("the 48-hour runner moves the match too", () => {
    const body = fnBody(fns, "export async function runAutoConfirmStaleFlexResults");
    expect(body).toContain('.from("flex_matches")');
    expect(body).toContain('.update({ status: "confirmed" })');
  });

  it("counts the result it settled, not the follow-up write", () => {
    // The result is already auto_confirmed and already in the table. Reporting
    // fewer than were settled because a secondary update failed would send the
    // operator looking for results that are not stuck.
    const body = fnBody(fns, "export async function runAutoConfirmStaleFlexResults");
    const flip = body.indexOf("flipped += 1;");
    const matchUpdate = body.indexOf('.from("flex_matches")');
    expect(flip).toBeGreaterThan(-1);
    expect(flip).toBeLessThan(matchUpdate);
  });
});

describe("a doubles partner may record a result", () => {
  const rls = read("supabase/migrations/20260901030000_flex_doubles_rls_and_play_format.sql");

  it("the server has always let all four players report", () => {
    expect(fns).toContain("const participants = [aUser, bUser, paUser, pbUser]");
  });

  it("and now the row-level policies name all four as well", () => {
    for (const policy of [
      "flex_matches side or organizer update",
      "flex_match_results reporter insert",
      "flex_match_results opponent or organizer update",
    ]) {
      expect(rls).toContain(`CREATE POLICY "${policy}"`);
    }
    // Three policies, each naming both partners in both USING and WITH CHECK.
    expect(rls.match(/partner_a_id/g)?.length ?? 0).toBeGreaterThanOrEqual(5);
    expect(rls.match(/partner_b_id/g)?.length ?? 0).toBeGreaterThanOrEqual(5);
  });

  it("keeps the organizer and admin escape hatch each policy already had", () => {
    // Four: USING + WITH CHECK on each of the two UPDATE policies. The INSERT
    // policy deliberately has no organizer branch — an organizer does not
    // report a result on a player's behalf, they resolve a dispute.
    expect(rls.match(/l\.organizer_id = auth\.uid\(\)/g)?.length ?? 0).toBe(4);
  });
});

describe("a competition entry records which money it was", () => {
  const entry = read("src/lib/entry-checkout.server.ts");

  it("league and tournament entry stamp the resolved mode in the INSERT", () => {
    // Spec 019 T404: the mode rides in the orders INSERT, not a follow-up
    // update that a crash or a stale deploy can drop.
    expect(entry).toContain("payment_mode: mode");
    expect(entry).not.toContain("stampOrderPaymentMode(supabaseAdmin, order.id as string, mode)");
  });

  it("flex entry stamps it too", () => {
    expect(fns).toContain("payment_mode: mode");
    expect(fns).not.toContain("stampOrderPaymentMode(supabaseAdmin, order.id as string, mode)");
  });

  it("uses the resolver, never a raw env comparison", () => {
    // resolveHitpayMode exists because HITPAY_MODE=LIVE once resolved to a real
    // charge while the code called it sandbox.
    expect(entry).toContain("resolveHitpayRuntime()");
    expect(fns).not.toContain('process.env.HITPAY_MODE === "live"');
  });
});
