/**
 * Spec 024 T029 (M2, FR-021, FR-026, SC-006): league_staff_decide_sheet executed in PGlite.
 *
 * Proves: who may decide (ILWIR competition staff, or a league stage grant for this league only, never
 * an expired or revoked grant, never anon); the reason rule; the four actions and their state rules;
 * amend replaces events and scores atomically; the sheet lock still refuses direct event writes; one
 * audit row per decision and none for a refused one. Local PGlite evidence only.
 */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createM2Db, IDS, SEED, USERS, type M2Db } from "./support/league-m2-pglite";

const REASON = "Scorer confirmed on the video";

let t: M2Db;

beforeEach(async () => {
  t = await createM2Db();
}, 60_000);

afterEach(async () => {
  await t.close();
});

async function fixture(id: string) {
  const rows = await t.owner<{
    status: string;
    sheet_status: string;
    home_score: number | null;
    away_score: number | null;
  }>("SELECT status, sheet_status, home_score, away_score FROM public.league_fixtures WHERE id = $1", [id]);
  return rows[0];
}

async function auditCount(): Promise<number> {
  const rows = await t.owner<{ n: string }>("SELECT count(*)::text AS n FROM public.admin_audit_log");
  return Number(rows[0].n);
}

async function eventCount(id: string): Promise<number> {
  const rows = await t.owner<{ n: string }>(
    "SELECT count(*)::text AS n FROM public.league_match_events WHERE fixture_id = $1",
    [id],
  );
  return Number(rows[0].n);
}

describe("who may decide a sheet (T029, FR-024, FR-025)", () => {
  it("lets an ILWIR admin, super admin and tournament manager confirm", async () => {
    for (const uid of [USERS.ADMIN, USERS.SUPER, USERS.TM]) {
      const fresh = await createM2Db();
      try {
        await fresh.asUser(uid);
        const res = await fresh.decide(IDS.FX_PENDING, "confirm", REASON, undefined);
        expect(res.ok, `role of ${uid}`).toBe(true);
      } finally {
        await fresh.close();
      }
    }
  });

  it("lets a results-stage grant on this league confirm", async () => {
    await t.asUser(USERS.STAFF_RESULTS);
    const res = await t.decide(IDS.FX_PENDING, "confirm", REASON, undefined);
    expect(res.ok).toBe(true);
    expect((await fixture(IDS.FX_PENDING)).sheet_status).toBe("confirmed");
  });

  it("lets a disputes-stage grant on this league uphold a dispute", async () => {
    await t.asUser(USERS.STAFF_DISPUTES);
    const res = await t.decide(IDS.FX_DISPUTED, "uphold", REASON, undefined);
    expect(res.ok).toBe(true);
    expect((await fixture(IDS.FX_DISPUTED)).sheet_status).toBe("confirmed");
  });

  it("refuses a signed-in user with no staff role, and changes nothing", async () => {
    await t.asUser(USERS.PLAIN);
    const before = await fixture(IDS.FX_PENDING);
    const res = await t.decide(IDS.FX_PENDING, "confirm", REASON, undefined);
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.code).toBe("42501");
      expect(res.message).toBe("You cannot decide this score sheet");
    }
    expect(await fixture(IDS.FX_PENDING)).toEqual(before);
    expect(await auditCount()).toBe(0);
  });

  it("refuses league-2 staff on a league-1 fixture (no cross-league decision)", async () => {
    await t.asUser(USERS.STAFF_OTHER_LEAGUE);
    const res = await t.decide(IDS.FX_PENDING, "confirm", REASON, undefined);
    expect(res.ok).toBe(false);
    expect((await fixture(IDS.FX_PENDING)).sheet_status).toBe("pending_confirm");
  });

  it("refuses an expired grant and a revoked grant", async () => {
    for (const uid of [USERS.STAFF_EXPIRED, USERS.STAFF_REVOKED]) {
      await t.asUser(uid);
      const res = await t.decide(IDS.FX_PENDING, "confirm", REASON, undefined);
      expect(res.ok, `grant of ${uid}`).toBe(false);
    }
    expect((await fixture(IDS.FX_PENDING)).sheet_status).toBe("pending_confirm");
  });

  it("gives anon no EXECUTE at all", async () => {
    await t.asUser(null);
    const res = await t.decide(IDS.FX_PENDING, "confirm", REASON, undefined);
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.message).toMatch(/permission denied/i);
    expect((await fixture(IDS.FX_PENDING)).sheet_status).toBe("pending_confirm");
  });

  it("answers an unknown fixture with the same message as a refused caller (no existence oracle)", async () => {
    await t.asUser(USERS.PLAIN);
    const refused = await t.decide(IDS.FX_PENDING, "confirm", REASON, undefined);
    const unknown = await t.decide("99999999-9999-4999-8999-999999999999", "confirm", REASON, undefined);
    expect(refused.ok).toBe(false);
    expect(unknown.ok).toBe(false);
    if (!refused.ok && !unknown.ok) expect(unknown.message).toBe(refused.message);
  });
});

describe("the reason rule, server side (T029, FR-021)", () => {
  it("refuses a 7-character reason and writes nothing", async () => {
    await t.asUser(USERS.ADMIN);
    const res = await t.decide(IDS.FX_PENDING, "confirm", "abcdefg", undefined);
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.code).toBe("22023");
      expect(res.message).toBe("The reason must be at least 8 characters");
    }
    expect((await fixture(IDS.FX_PENDING)).sheet_status).toBe("pending_confirm");
    expect(await auditCount()).toBe(0);
  });

  it("refuses a reason that is only spaces", async () => {
    await t.asUser(USERS.ADMIN);
    const res = await t.decide(IDS.FX_PENDING, "confirm", "          ", undefined);
    expect(res.ok).toBe(false);
  });

  it("counts characters, not bytes: seven emoji is refused, eight is accepted", async () => {
    await t.asUser(USERS.ADMIN);
    expect((await t.decide(IDS.FX_PENDING, "confirm", "🙂🙂🙂🙂🙂🙂🙂", undefined)).ok).toBe(false);
    expect((await t.decide(IDS.FX_PENDING, "confirm", "🙂🙂🙂🙂🙂🙂🙂🙂", undefined)).ok).toBe(true);
  });
});

describe("actions and their state rules (T029)", () => {
  it("refuses an unknown action", async () => {
    await t.asUser(USERS.ADMIN);
    const res = await t.decide(IDS.FX_PENDING, "delete", REASON, undefined);
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.code).toBe("22023");
  });

  it("refuses to confirm a sheet that is already confirmed", async () => {
    await t.asUser(USERS.ADMIN);
    const res = await t.decide(IDS.FX_CONFIRMED, "confirm", REASON, undefined);
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.message).toBe("This sheet is already confirmed");
  });

  it("refuses to confirm a match that is not played", async () => {
    await t.asUser(USERS.ADMIN);
    const res = await t.decide(IDS.FX_SCHEDULED, "confirm", REASON, undefined);
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.message).toBe("Only a played match can be confirmed");
  });

  it("refuses an uphold on a sheet that is not disputed", async () => {
    await t.asUser(USERS.ADMIN);
    const res = await t.decide(IDS.FX_PENDING, "uphold", REASON, undefined);
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.message).toBe("Only a disputed sheet can be upheld");
  });

  it("refuses a second void of the same match", async () => {
    await t.asUser(USERS.ADMIN);
    expect((await t.decide(IDS.FX_SCHEDULED, "void", REASON, undefined)).ok).toBe(true);
    const again = await t.decide(IDS.FX_SCHEDULED, "void", REASON, undefined);
    expect(again.ok).toBe(false);
    if (!again.ok) expect(again.message).toBe("This match is already void");
  });

  it("refuses an event list on anything but an amend", async () => {
    await t.asUser(USERS.ADMIN);
    const res = await t.decide(IDS.FX_PENDING, "confirm", REASON, { home_score: 2, away_score: 1, events: [] });
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.message).toBe("Only an amend takes an event list");
  });

  it("refuses an amend with no event list, and one with a bad score", async () => {
    await t.asUser(USERS.ADMIN);
    expect((await t.decide(IDS.FX_PENDING, "amend", REASON, undefined)).ok).toBe(false);
    expect((await t.decide(IDS.FX_PENDING, "amend", REASON, { home_score: 100, away_score: 0, events: [] })).ok).toBe(false);
    expect((await t.decide(IDS.FX_PENDING, "amend", REASON, { home_score: 1.5, away_score: 0, events: [] })).ok).toBe(false);
    expect((await fixture(IDS.FX_PENDING)).sheet_status).toBe("pending_confirm");
  });

  it("refuses a minute of 201, a note of 201 characters, and a player outside the squad, atomically", async () => {
    await t.asUser(USERS.ADMIN);
    const before = await eventCount(IDS.FX_CONFIRMED);
    const base = { home_score: 3, away_score: 0 };

    const badMinute = await t.decide(IDS.FX_CONFIRMED, "amend", REASON, {
      ...base,
      events: [{ side: "home", user_id: USERS.PLAYER_HOME, kind: "goal", minute: 201 }],
    });
    expect(badMinute.ok).toBe(false);

    const longNote = await t.decide(IDS.FX_CONFIRMED, "amend", REASON, {
      ...base,
      events: [{ side: "home", user_id: USERS.PLAYER_HOME, kind: "goal", note: "x".repeat(201) }],
    });
    expect(longNote.ok).toBe(false);

    const outside = await t.decide(IDS.FX_CONFIRMED, "amend", REASON, {
      ...base,
      events: [{ side: "home", user_id: USERS.PLAYER_OUTSIDE, kind: "goal" }],
    });
    expect(outside.ok).toBe(false);
    if (!outside.ok) expect(outside.message).toBe("That player was not named for this match");

    // Atomic: the original event survives every refused amend, and the sheet stays confirmed.
    expect(await eventCount(IDS.FX_CONFIRMED)).toBe(before);
    expect((await fixture(IDS.FX_CONFIRMED)).sheet_status).toBe("confirmed");
    expect(await auditCount()).toBe(0);
  });
});

describe("outcomes and the audit trail (T029, FR-026)", () => {
  it("confirms a pending sheet and writes one audit row with the reason and before and after", async () => {
    await t.asUser(USERS.ADMIN);
    const res = await t.decide(IDS.FX_PENDING, "confirm", REASON, undefined);
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.value.sheet_status).toBe("confirmed");
      expect(res.value.fixture_status).toBe("played");
    }

    const rows = await t.owner<{ action: string; resource_type: string; resource_id: string; metadata: Record<string, unknown> }>(
      "SELECT action, resource_type, resource_id, metadata FROM public.admin_audit_log",
    );
    expect(rows).toHaveLength(1);
    expect(rows[0].action).toBe("league_sheet.confirm");
    expect(rows[0].resource_type).toBe("league_fixture");
    expect(rows[0].resource_id).toBe(IDS.FX_PENDING);
    expect(rows[0].metadata.reason).toBe(REASON);
    expect(rows[0].metadata.league_id).toBe(IDS.LEAGUE_1);
    expect(rows[0].metadata.before).toMatchObject({ sheet_status: "pending_confirm", home_score: SEED.FX_PENDING.home });
    expect(rows[0].metadata.after).toMatchObject({ sheet_status: "confirmed" });
  });

  it("voids a match: fixture status void, sheet closed as draft, one audit row", async () => {
    await t.asUser(USERS.ADMIN);
    const res = await t.decide(IDS.FX_CONFIRMED, "void", REASON, undefined);
    expect(res.ok).toBe(true);
    const row = await fixture(IDS.FX_CONFIRMED);
    expect(row.status).toBe("void");
    expect(row.sheet_status).toBe("draft");
    expect(await auditCount()).toBe(1);
  });

  it("amends a pending sheet: events replaced, score written, sheet confirmed, unlock recorded", async () => {
    await t.asUser(USERS.ADMIN);
    const res = await t.decide(IDS.FX_PENDING, "amend", REASON, {
      home_score: 0,
      away_score: 0,
      events: [
        { side: "home", user_id: USERS.PLAYER_HOME, kind: "yellow", minute: 30, note: "Late challenge" },
        { side: "away", user_id: USERS.PLAYER_AWAY, kind: "assist", minute: null },
      ],
    });
    expect(res.ok).toBe(true);

    const row = await fixture(IDS.FX_PENDING);
    expect(row).toMatchObject({ status: "played", sheet_status: "confirmed", home_score: 0, away_score: 0 });
    const events = await t.owner<{ kind: string; team_id: string; minute: number | null; note: string | null }>(
      "SELECT kind, team_id, minute, note FROM public.league_match_events WHERE fixture_id = $1 ORDER BY kind",
      [IDS.FX_PENDING],
    );
    expect(events).toEqual([
      { kind: "assist", team_id: IDS.TEAM_AWAY, minute: null, note: null },
      { kind: "yellow", team_id: IDS.TEAM_HOME, minute: 30, note: "Late challenge" },
    ]);

    const audit = await t.owner<{ metadata: Record<string, unknown> }>("SELECT metadata FROM public.admin_audit_log");
    expect(audit).toHaveLength(1);
    expect(audit[0].metadata.unlocked).toBe(true);
    expect(audit[0].metadata.before).toMatchObject({ event_count: 0 });
    expect(audit[0].metadata.after).toMatchObject({ event_count: 2, home_score: 0, away_score: 0 });
  });

  it("amends a confirmed sheet that already has an event, replacing it", async () => {
    await t.asUser(USERS.STAFF_RESULTS);
    // FX_CONFIRMED is on league 1 and the results grant is on league 1.
    const res = await t.decide(IDS.FX_CONFIRMED, "amend", REASON, {
      home_score: 3,
      away_score: 0,
      events: [{ side: "home", user_id: USERS.PLAYER_HOME, kind: "goal", minute: 12 }],
    });
    expect(res.ok).toBe(true);
    const events = await t.owner<{ minute: number }>(
      "SELECT minute FROM public.league_match_events WHERE fixture_id = $1",
      [IDS.FX_CONFIRMED],
    );
    expect(events.map((e) => e.minute)).toEqual([12]);
    expect((await fixture(IDS.FX_CONFIRMED)).sheet_status).toBe("confirmed");
  });

  it("keeps the sheet lock: a direct event write on a pending sheet is still refused", async () => {
    const refused = await t.owner(
      "INSERT INTO public.league_match_events (fixture_id, team_id, user_id, kind, created_by) VALUES ($1, $2, $3, 'goal', $3)",
      [IDS.FX_PENDING, IDS.TEAM_HOME, USERS.PLAYER_HOME],
    ).then(
      () => null,
      (e: Error) => e.message,
    );
    expect(refused).toMatch(/score sheet has been submitted/);
  });
});
