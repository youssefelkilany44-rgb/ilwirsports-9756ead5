// @vitest-environment node
/**
 * R231: execute the EXACT migration under PostgreSQL (PGlite), not a
 * TypeScript reimplementation. The Supabase auth.uid() JWT claim reader
 * is mocked solely within this throwaway in-memory database.
 */
import { beforeAll, afterAll, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";

const migration = readFileSync(
  "supabase/migrations/20261120124000_spec036_r231_atomic_player_category.sql", "utf8");
const playerA = "11111111-1111-4111-8111-111111111111";
const playerB = "22222222-2222-4222-8222-222222222222";
const missing = "33333333-3333-4333-8333-333333333333";
let db: PGlite;
async function asPlayer(userId: string | null) {
  await db.exec(userId
    ? "SET request.jwt.claim.sub = '" + userId + "'"
    : "RESET request.jwt.claim.sub");
}
async function choose(category: string): Promise<string> {
  const result = await db.query<{ code: string }>(
    "SELECT public.set_my_player_category_once($1) AS code", [category]);
  return result.rows[0]?.code ?? "";
}
async function selected(playerId: string) {
  const result = await db.query<{ gender: string | null }>(
    "SELECT gender FROM public.profiles WHERE id=$1", [playerId]);
  return result.rows[0]?.gender ?? null;
}

describe("Spec036 R231 — actual PostgreSQL atomic category migration", () => {
  beforeAll(async () => {
    db = new PGlite();
    await db.exec([
      "CREATE ROLE anon;",
      "CREATE ROLE authenticated;",
      "CREATE SCHEMA auth;",
      "CREATE OR REPLACE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE",
      "AS $$ SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;",
      "CREATE TABLE public.profiles (id uuid PRIMARY KEY, gender text);",
      "INSERT INTO public.profiles(id,gender) VALUES",
      "('" + playerA + "',null), ('" + playerB + "',null);",
    ].join("\n"));
    await db.exec(migration);
  });
  afterAll(async () => { await db?.close(); });

  it("grants EXECUTE to authenticated only, never PUBLIC or anon", async () => {
    const result = await db.query<{ anon: boolean; authenticated: boolean }>(
      "SELECT has_function_privilege('anon','public.set_my_player_category_once(text)','EXECUTE') AS anon," +
      " has_function_privilege('authenticated','public.set_my_player_category_once(text)','EXECUTE') AS authenticated");
    expect(result.rows[0]).toMatchObject({ anon: false, authenticated: true });
  });
  it("sets an empty category on the current player only", async () => {
    await asPlayer(playerA);
    expect(await choose("male")).toBe("saved");
    expect(await selected(playerA)).toBe("male");
    expect(await selected(playerB)).toBeNull();
  });
  it("cannot flip an already set category on a second request", async () => {
    await asPlayer(playerA);
    expect(await choose("female")).toBe("already_set");
    expect(await selected(playerA)).toBe("male");
  });
  it("refuses an anonymous caller without changing a profile", async () => {
    await asPlayer(null);
    expect(await choose("female")).toBe("unauthorized");
    expect(await selected(playerB)).toBeNull();
  });
  it("refuses invalid category choices without touching the row", async () => {
    await asPlayer(playerB);
    expect(await choose("other")).toBe("invalid_category");
    expect(await selected(playerB)).toBeNull();
  });
  it("distinguishes a signed-in account with no profile row", async () => {
    await asPlayer(missing);
    expect(await choose("female")).toBe("profile_missing");
    expect(await selected(playerB)).toBeNull();
  });
  it("overlapping first-time choices can produce only one saved category", async () => {
    await asPlayer(playerB);
    const results = await Promise.all([choose("female"), choose("male")]);
    expect(results.sort()).toEqual(["already_set", "saved"]);
    expect(["male","female"]).toContain(await selected(playerB));
    // PGlite serializes calls on a single connection; SQL UPDATE with
    // a gender IS NULL predicate is the actual atomic CAS invariant.
  });
});
