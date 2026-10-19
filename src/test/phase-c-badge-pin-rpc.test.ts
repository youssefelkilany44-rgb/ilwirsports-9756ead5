// @vitest-environment node
// Phase C, review row R6 — badge pin write path.
// PGlite runs the SHIPPED SQL: the pin-limit trigger from 20260613083731 (sliced out of that
// file, not retyped) and the RPC migration 20261019160000. Policies match the shipped
// "user_achievements read own" / "insert own" pair (20260603053807): there is no UPDATE policy.
// Rows are visible to `authenticated` only through RLS, so the tests run as that role.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const MIG = join(__dirname, "../../supabase/migrations");
const PLAYER = "00000000-0000-4000-8000-0000000000a1";
const STRANGER = "00000000-0000-4000-8000-0000000000a2";
const PIN_LIMIT_SQL = (() => {
  const src = readFileSync(join(MIG, "20260613083731_89bc25bb-affc-40c5-b6c3-c65408a3febb.sql"), "utf8");
  const start = src.indexOf("CREATE OR REPLACE FUNCTION public.enforce_pin_limit()");
  const endMarker = "EXECUTE FUNCTION public.enforce_pin_limit();";
  const end = src.indexOf(endMarker);
  if (start < 0 || end < 0) throw new Error("pin-limit trigger not found in its shipped migration");
  return src.slice(start, end + endMarker.length);
})();
const RPC_SQL = readFileSync(join(MIG, "20261019160000_set_my_badge_pin.sql"), "utf8");

const SCHEMA = `
  create role anon; create role authenticated; create role service_role;
  create schema auth;
  create function auth.uid() returns uuid language sql stable as
    $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
  create type public.app_role as enum ('admin','super_admin','store_manager','tournament_manager','moderator','user');
  create table public.user_roles(user_id uuid, role public.app_role);
  create function public.has_role(_user_id uuid, _role public.app_role) returns boolean language sql stable as $$
    select exists(select 1 from public.user_roles where user_id=_user_id and role=_role) $$;
  create table public.user_achievements(
    user_id uuid not null,
    code text not null,
    unlocked_at timestamptz not null default now(),
    pinned boolean not null default false,
    primary key (user_id, code)
  );
  alter table public.user_achievements enable row level security;
  create policy "user_achievements read own" on public.user_achievements for select to authenticated
    using (user_id = auth.uid() or public.has_role(auth.uid(), 'admin'::public.app_role));
  create policy "user_achievements insert own" on public.user_achievements for insert to authenticated
    with check (user_id = auth.uid() or public.has_role(auth.uid(), 'admin'::public.app_role));
  -- Supabase grants table privileges to authenticated by default; RLS decides which rows.
  grant select, insert, update, delete on public.user_achievements to authenticated;
`;

let db: PGlite;

/** Act as a signed-in user (or signed out when uid is null) with the authenticated role. */
async function as(uid: string | null) {
  await db.exec("reset role");
  await db.exec(`select set_config('test.uid', '${uid ?? ""}', false)`);
  await db.exec("set role authenticated");
}
/** Superuser seed and inspection, bypassing RLS. */
async function admin() {
  await db.exec("reset role");
}
async function seed(rows: Array<[string, string, boolean]>) {
  await admin();
  await db.query("delete from public.user_achievements");
  for (const [uid, code, pinned] of rows) {
    await db.query("insert into public.user_achievements(user_id, code, pinned) values ($1,$2,$3)", [uid, code, pinned]);
  }
}
async function snapshot(uid: string) {
  await admin();
  const r = await db.query<any>(
    "select user_id, code, unlocked_at::text as unlocked_at, pinned from public.user_achievements where user_id=$1 order by code",
    [uid],
  );
  return r.rows;
}
async function pinnedCodes(uid: string) {
  return (await snapshot(uid)).filter((r) => r.pinned).map((r) => r.code).sort();
}
async function pinRpc(uid: string | null, code: string, pinned: boolean) {
  await as(uid);
  const r = await db.query<{ set_my_badge_pin: boolean }>("select public.set_my_badge_pin($1, $2) as set_my_badge_pin", [code, pinned]);
  return r.rows[0].set_my_badge_pin;
}

beforeAll(async () => {
  db = new PGlite();
  await db.exec(SCHEMA);
  // Before the RPC: the pin-limit trigger is the only shipped logic on this table.
  await db.exec(PIN_LIMIT_SQL);
});
afterAll(async () => {
  await db?.close();
});

describe.sequential("before the fix — the direct update the server function used", () => {
  it("a player's direct UPDATE of pinned matches zero rows (no UPDATE policy) — the silent failure", async () => {
    await seed([[PLAYER, "streak_7", false]]);
    await as(PLAYER);
    const res = await db.query("update public.user_achievements set pinned = true where user_id = $1 and code = $2", [PLAYER, "streak_7"]);
    expect(res.affectedRows).toBe(0);
    expect(await pinnedCodes(PLAYER)).toEqual([]);
  });
});

describe.sequential("after 20261019160000 — set_my_badge_pin", () => {
  beforeAll(async () => {
    await admin();
    await db.exec(RPC_SQL);
  });

  it("pins one of the caller's own earned badges and reports the change", async () => {
    await seed([[PLAYER, "streak_7", false], [PLAYER, "first_steps", false]]);
    expect(await pinRpc(PLAYER, "streak_7", true)).toBe(true);
    expect(await pinnedCodes(PLAYER)).toEqual(["streak_7"]);
  });

  it("unpins and re-pins", async () => {
    expect(await pinRpc(PLAYER, "streak_7", false)).toBe(true);
    expect(await pinnedCodes(PLAYER)).toEqual([]);
    expect(await pinRpc(PLAYER, "streak_7", true)).toBe(true);
    expect(await pinnedCodes(PLAYER)).toEqual(["streak_7"]);
  });

  it("only `pinned` changes: every other column of every row is byte-identical after pin and unpin", async () => {
    await seed([[PLAYER, "streak_7", false], [PLAYER, "first_steps", true], [STRANGER, "vault_key", false]]);
    const before = await snapshot(PLAYER);
    await pinRpc(PLAYER, "streak_7", true);
    await pinRpc(PLAYER, "first_steps", false);
    const after = await snapshot(PLAYER);
    expect(after.map(({ pinned: _p, ...rest }) => rest)).toEqual(before.map(({ pinned: _p, ...rest }) => rest));
    // Rows are ordered by code: first_steps (unpinned now), streak_7 (pinned now).
    expect(after.map((r) => [r.code, r.pinned])).toEqual([["first_steps", false], ["streak_7", true]]);
  });

  it("negative: a badge the caller does not hold cannot be pinned, and the row that does exist is untouched", async () => {
    await seed([[STRANGER, "vault_key", false]]);
    const before = await snapshot(STRANGER);
    expect(await pinRpc(PLAYER, "vault_key", true)).toBe(false);
    expect(await snapshot(STRANGER)).toEqual(before);
    expect(await pinnedCodes(STRANGER)).toEqual([]);
  });

  it("negative: another user's badge cannot be pinned even when the player knows its code", async () => {
    await seed([[STRANGER, "legend_2026", false]]);
    expect(await pinRpc(PLAYER, "legend_2026", true)).toBe(false);
    expect(await pinnedCodes(STRANGER)).toEqual([]);
  });

  it("negative: the three-pin cap is enforced for the definer too (pin_limit_exceeded)", async () => {
    await seed([
      [PLAYER, "a", true], [PLAYER, "b", true], [PLAYER, "c", true], [PLAYER, "d", false],
    ]);
    await expect(pinRpc(PLAYER, "d", true)).rejects.toThrow(/pin_limit_exceeded/);
    expect(await pinnedCodes(PLAYER)).toEqual(["a", "b", "c"]);
  });

  it("the cap does not count the badge being re-pinned (re-setting true on a pinned badge is allowed)", async () => {
    await seed([[PLAYER, "a", true], [PLAYER, "b", true], [PLAYER, "c", true]]);
    expect(await pinRpc(PLAYER, "a", true)).toBe(true);
    expect(await pinnedCodes(PLAYER)).toEqual(["a", "b", "c"]);
  });

  it("negative: a signed-out caller is refused", async () => {
    await seed([[PLAYER, "streak_7", false]]);
    await expect(pinRpc(null, "streak_7", true)).rejects.toThrow(/UNAUTHORIZED/);
    expect(await pinnedCodes(PLAYER)).toEqual([]);
  });

  it("negative: an empty code or a null pinned flag is refused", async () => {
    await seed([[PLAYER, "streak_7", false]]);
    await expect(pinRpc(PLAYER, "   ", true)).rejects.toThrow(/INVALID_BADGE/);
    await expect(pinRpc(PLAYER, "streak_7", null as unknown as boolean)).rejects.toThrow(/INVALID_BADGE/);
  });

  it("negative: the owner still cannot write user_achievements directly, so the RPC is the only pin path", async () => {
    await seed([[PLAYER, "streak_7", false]]);
    await as(PLAYER);
    const pin = await db.query("update public.user_achievements set pinned = true where user_id = $1", [PLAYER]);
    expect(pin.affectedRows).toBe(0);
    const rewrite = await db.query("update public.user_achievements set unlocked_at = now() where user_id = $1", [PLAYER]);
    expect(rewrite.affectedRows).toBe(0);
    expect(await pinnedCodes(PLAYER)).toEqual([]);
  });

  it("the grants: authenticated may execute, anon and PUBLIC may not", async () => {
    await admin();
    const grants = await db.query<{ anon: boolean; authenticated: boolean }>(
      "select has_function_privilege('anon', 'public.set_my_badge_pin(text,boolean)', 'EXECUTE') as anon, has_function_privilege('authenticated', 'public.set_my_badge_pin(text,boolean)', 'EXECUTE') as authenticated",
    );
    expect(grants.rows[0]).toEqual({ anon: false, authenticated: true });
    await db.exec("set role anon");
    await expect(db.query("select public.set_my_badge_pin('streak_7', true)")).rejects.toThrow(/permission denied/);
    await admin();
  });

  it("the migration adds no policy and widens no table grant", () => {
    expect(RPC_SQL).not.toMatch(/CREATE POLICY|DROP POLICY|ALTER POLICY|GRANT\s+(SELECT|INSERT|UPDATE|DELETE|ALL)\s+ON\s+(TABLE\s+)?public\.user_achievements/i);
    expect(RPC_SQL).toMatch(/REVOKE ALL ON FUNCTION public\.set_my_badge_pin\(text, boolean\) FROM PUBLIC, anon/);
    expect(RPC_SQL).toMatch(/SET search_path = public, pg_temp/);
  });
});
