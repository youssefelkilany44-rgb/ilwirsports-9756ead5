/**
 * The approval chain for who a Flex player represents.
 *
 * 20260901040000 (live) gave flex_players.club_id with two owner rules
 * enforced by tg_flex_players_club_affiliation: membership verified, value
 * frozen after a settled result. The owner wants a real approval chain on
 * top. 20260902010000 models it; this file pins its contract.
 *
 * These are migration-file assertions (the owner has not run the file), so
 * they verify the SQL text, not a live schema.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const read = (p: string) => readFileSync(resolve(process.cwd(), p), "utf8");
const sql = read("supabase/migrations/20260902010000_flex_club_representation_states.sql");

describe("the state machine", () => {
  it("models the owner's five states exactly", () => {
    expect(sql).toContain(
      "('requested','club_approved','organizer_approved','active','frozen'",
    );
  });

  it("keeps rejected and withdrawn as terminal side states", () => {
    expect(sql).toContain("'rejected','withdrawn'");
  });

  it("one live chain per player-club pair", () => {
    expect(sql).toContain("UNIQUE (flex_player_id, club_id, state)");
  });
});

describe("the two existing guarantees survive unchanged", () => {
  it("never recreates, replaces, or drops the affiliation trigger", () => {
    // The only mentions are comments. Any DDL touching
    // tg_flex_players_club_affiliation would weaken the 20260901040000 boundary.
    const ddl = sql
      .split("\n")
      .filter((l) => !l.trimStart().startsWith("--"))
      .join("\n");
    expect(ddl).not.toContain("tg_flex_players_club_affiliation");
  });

  it("still refuses nothing the affiliation trigger allows — the new trigger only records", () => {
    // No RAISE EXCEPTION in the state-keeper: it must not introduce a second,
    // possibly divergent refusal path.
    const keeper = sql.slice(sql.indexOf("tg_flex_players_representation_state()"));
    const keeperBody = keeper.slice(0, keeper.indexOf("$$;"));
    expect(keeperBody).not.toContain("RAISE EXCEPTION");
  });

  it("independent players never enter the chain", () => {
    const keeper = sql.slice(sql.indexOf("tg_flex_players_representation_state()"));
    const nullCheck = keeper.indexOf("IF NEW.club_id IS NULL THEN");
    const chainInsert = keeper.indexOf("INSERT INTO public.flex_club_representation_requests");
    expect(nullCheck).toBeGreaterThan(-1);
    expect(chainInsert).toBeGreaterThan(nullCheck);
  });

  it("freezes on the same settled-result boundary as 20260901040000", () => {
    expect(sql).toContain(
      "WHEN (NEW.status IN ('confirmed','auto_confirmed')\n      AND OLD.status IS DISTINCT FROM NEW.status)",
    );
    expect(sql).toContain("representation_status = 'frozen'");
  });
});

describe("backfill and idempotency", () => {
  it("marks pre-existing affiliations active, not requested", () => {
    expect(sql).toContain("SET representation_status = 'active'");
    expect(sql).toContain("representation_status IS NULL");
  });

  it("is safe to run twice", () => {
    expect(sql).toContain("IF NOT EXISTS");
    expect(sql).toContain("IF EXISTS");
    expect(sql).toContain("EXCEPTION WHEN duplicate_object THEN NULL");
  });

  it("names offending rows instead of failing on a bare constraint", () => {
    expect(sql).toContain("RAISE EXCEPTION");
    expect(sql).toContain("% flex_player(s)");
  });
});

describe("RLS", () => {
  it("enables RLS on the chain table", () => {
    expect(sql).toContain(
      "ALTER TABLE public.flex_club_representation_requests ENABLE ROW LEVEL SECURITY",
    );
  });

  it("grants reads only — no client-side approve", () => {
    // Two SELECT policies (own + club members); no INSERT/UPDATE/DELETE
    // policy for authenticated anywhere in the file.
    const policies = sql.match(/CREATE POLICY "[^"]+"/g) ?? [];
    expect(policies).toHaveLength(2);
    for (const p of policies) expect(p).toContain("read");
    expect(sql).not.toMatch(/FOR (INSERT|UPDATE|DELETE)\b[^;]*TO authenticated/);
  });
});
