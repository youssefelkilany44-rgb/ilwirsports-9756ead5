import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";

const migrations = join(__dirname, "../../supabase/migrations");
const readMigration = (name: string) => readFileSync(join(migrations, name), "utf8");
const latest = "20261103030000_membership_tier_owner_boundary.sql";
const alice = "11111111-1111-4111-8111-111111111111";
const bob = "22222222-2222-4222-8222-222222222222";
const session = "33333333-3333-4333-8333-333333333333";

function definition(file: string, name: string): string {
  const source = readMigration(file);
  const found = new RegExp(
    `create or replace function public\\.${name}\\([\\s\\S]*?\\$\\$;`,
    "i",
  ).exec(source);
  if (!found) throw new Error(`Missing function ${name} in ${file}`);
  return found[0];
}

async function fixture(): Promise<PGlite> {
  const db = new PGlite();
  await db.exec(`
    create role anon;
    create role authenticated;
    create role service_role;
    create role outsider;
    create schema auth;
    create function auth.uid() returns uuid language sql stable as $$
      select nullif(nullif(current_setting('request.jwt.claims', true), '')::jsonb->>'sub', '')::uuid
    $$;
    create type public.membership_tier as enum ('free', 'plus', 'pro', 'elite');
    create type public.xp_reason as enum ('golden_tier_bonus');
    create table public.memberships (
      id uuid primary key default gen_random_uuid(), user_id uuid not null,
      tier public.membership_tier not null, status text not null, period_end timestamptz
    );
    create table public.profiles (id uuid primary key, display_tier text not null default 'free');
    create table public.xp_events (
      user_id uuid, amount int, reason public.xp_reason, ref_type text,
      ref_id uuid, metadata jsonb, unique (user_id, reason, ref_type, ref_id)
    );
    create function public.award_xp(uuid, int, public.xp_reason, text, uuid, jsonb)
    returns void language sql as $$
      insert into public.xp_events values ($1, $2, $3, $4, $5, $6)
      on conflict do nothing
    $$;
    insert into public.profiles(id) values ('${alice}'), ('${bob}');
  `);
  await db.exec(definition("20260616175913_40bb6421-3320-400c-a1be-39b0ef671d35.sql", "get_active_membership_tier"));
  await db.exec(definition("20260617011933_9a1ec1d0-b2ea-4c2a-b5da-7bc59f4c0bce.sql", "sync_profile_display_tier"));
  await db.exec(definition("20260617011933_9a1ec1d0-b2ea-4c2a-b5da-7bc59f4c0bce.sql", "trg_memberships_sync_display_tier"));
  await db.exec(definition("20260823140000_golden_session_tier_bonus.sql", "award_golden_session_tier_bonus"));
  await db.exec(`
    create trigger memberships_sync_display_tier after insert or update or delete on public.memberships
      for each row execute function public.trg_memberships_sync_display_tier();
    revoke execute on function public.sync_profile_display_tier(uuid) from public, anon, authenticated;
    revoke execute on function public.award_golden_session_tier_bonus(uuid,uuid,int) from public, anon, authenticated;
    grant execute on function public.sync_profile_display_tier(uuid) to service_role;
    grant execute on function public.award_golden_session_tier_bonus(uuid,uuid,int) to service_role;
    grant execute on function public.get_active_membership_tier(uuid) to anon, authenticated, service_role;
    create function public.test_admin_expire(_owner uuid) returns void
    language plpgsql security definer set search_path = public as $$
    begin update public.memberships set status = 'expired' where user_id = _owner; end $$;
    create function public.test_admin_transfer(_from uuid, _to uuid) returns void
    language plpgsql security definer set search_path = public as $$
    begin update public.memberships set user_id = _to where user_id = _from; end $$;
    create function public.test_admin_delete(_owner uuid) returns void
    language plpgsql security definer set search_path = public as $$
    begin delete from public.memberships where user_id = _owner; end $$;
    grant execute on function public.test_admin_expire(uuid) to authenticated;
    grant execute on function public.test_admin_transfer(uuid,uuid), public.test_admin_delete(uuid) to authenticated;
    insert into public.memberships(user_id, tier, status, period_end) values
      ('${alice}', 'plus', 'active', now() + interval '1 day'),
      ('${bob}', 'elite', 'active', now() + interval '1 day');
  `);
  return db;
}

async function role(db: PGlite, who: string, sub: string | null, jwtRole = who) {
  await db.exec("reset role");
  await db.exec(`set role ${who}`);
  await db.query("select set_config('request.jwt.claims', $1, false)", [
    JSON.stringify({ sub, role: jwtRole }),
  ]);
}

async function tier(db: PGlite, id: string | null): Promise<string | null> {
  return (await db.query<{ tier: string | null }>(
    "select public.get_active_membership_tier($1)::text as tier", [id],
  )).rows[0].tier;
}

describe("membership tier privacy boundary", () => {
  let db: PGlite;

  beforeAll(async () => {
    db = await fixture();
  }, 60_000);

  afterAll(async () => { await db?.close(); });

  it("reproduces the old cross-user read and the historical guard's admin-trigger break", async () => {
    await role(db, "anon", null);
    expect(await tier(db, bob)).toBe("elite");
    await role(db, "authenticated", alice);
    expect(await tier(db, bob)).toBe("elite");
    await db.exec("reset role");
    await db.exec(definition("20260914070000_membership_tier_owner_guard.sql", "get_active_membership_tier"));
    await role(db, "authenticated", alice);
    await expect(db.query("select public.test_admin_expire($1)", [bob])).rejects.toThrow("NOT_MEMBERSHIP_OWNER");
  });

  it("applies the forward migration", async () => {
    await db.exec("reset role");
    await db.exec(readMigration(latest));
  });

  describe("after repair", () => {
    beforeEach(async () => { await db.exec("reset role"); });

    it("permits only an authenticated owner's own lookup", async () => {
      await role(db, "authenticated", alice);
      expect(await tier(db, alice)).toBe("plus");
      await expect(tier(db, bob)).rejects.toThrow("NOT_MEMBERSHIP_OWNER");
      await expect(tier(db, null)).rejects.toThrow("NOT_MEMBERSHIP_OWNER");
    });

    it("does not equate a missing subject or a forged service JWT role with service authority", async () => {
      await role(db, "authenticated", null);
      await expect(tier(db, bob)).rejects.toThrow("NOT_MEMBERSHIP_OWNER");
      await role(db, "authenticated", null, "service_role");
      await expect(tier(db, bob)).rejects.toThrow("NOT_MEMBERSHIP_OWNER");
      await role(db, "authenticated", alice, "service_role");
      await expect(tier(db, bob)).rejects.toThrow("NOT_MEMBERSHIP_OWNER");
    });

    it("denies anonymous and inherited PUBLIC execution, including the internal helper", async () => {
      for (const who of ["anon", "outsider"]) {
        await role(db, who, null);
        await expect(tier(db, bob)).rejects.toThrow(/permission denied/i);
      }
      for (const who of ["anon", "outsider", "authenticated", "service_role"]) {
        await role(db, who, alice);
        await expect(db.query("select public._internal_membership_tier($1)", [bob])).rejects.toThrow(/permission denied/i);
      }
    });

    it("allows the actual service role with or without a subject", async () => {
      await role(db, "service_role", null);
      expect(await tier(db, bob)).toBe("elite");
      await role(db, "service_role", alice);
      expect(await tier(db, bob)).toBe("elite");
    });

    it("preserves ranking, cancellation, expiry, indefinite periods and empty results", async () => {
      await db.exec(`
        delete from public.memberships where user_id = '${bob}';
        insert into public.memberships(user_id, tier, status, period_end) values
          ('${bob}', 'elite', 'active', now() - interval '1 second'),
          ('${bob}', 'elite', 'active', now()),
          ('${bob}', 'pro', 'cancelled', now() + interval '1 day'),
          ('${bob}', 'plus', 'active', null),
          ('${bob}', 'elite', 'past_due', null);
      `);
      await role(db, "authenticated", bob);
      expect(await tier(db, bob)).toBe("pro");
      await db.exec("reset role");
      await db.exec(`update public.memberships set status='expired' where user_id='${bob}' and tier='pro'`);
      await role(db, "authenticated", bob);
      expect(await tier(db, bob)).toBe("plus");
      await db.exec("reset role");
      await db.exec(`delete from public.memberships where user_id='${bob}'`);
      await role(db, "authenticated", bob);
      expect(await tier(db, bob)).toBeNull();
    });

    it("keeps trigger and admin writes working when the JWT subject is a different user", async () => {
      await db.exec(`insert into public.memberships(user_id, tier, status, period_end)
        values ('${bob}', 'pro', 'active', now() + interval '1 day')`);
      await role(db, "authenticated", alice);
      await db.query("select public.test_admin_expire($1)", [bob]);
      await db.exec("reset role");
      const result = await db.query<{ display_tier: string }>("select display_tier from public.profiles where id=$1", [bob]);
      expect(result.rows[0].display_tier).toBe("free");
    });

    it("keeps direct profile sync service-only", async () => {
      await role(db, "authenticated", alice);
      await expect(db.query("select public.sync_profile_display_tier($1)", [bob])).rejects.toThrow(/permission denied/i);
      await role(db, "service_role", alice);
      await db.query("select public.sync_profile_display_tier($1)", [bob]);
    });

    it("recomputes both profiles on transfer and deletion by another user's admin call", async () => {
      await db.exec(`update public.memberships set status='active' where user_id='${bob}'`);
      await role(db, "authenticated", alice);
      await db.query("select public.test_admin_transfer($1,$2)", [bob, alice]);
      await db.exec("reset role");
      const transferred = await db.query<{ id: string; display_tier: string }>("select id, display_tier from public.profiles order by id");
      expect(transferred.rows).toEqual([{ id: alice, display_tier: "pro" }, { id: bob, display_tier: "free" }]);
      await role(db, "authenticated", bob);
      await db.query("select public.test_admin_delete($1)", [alice]);
      await db.exec("reset role");
      const deleted = await db.query<{ display_tier: string }>("select display_tier from public.profiles where id=$1", [alice]);
      expect(deleted.rows[0].display_tier).toBe("free");
      await db.exec(`insert into public.memberships(user_id, tier, status, period_end)
        values ('${bob}', 'pro', 'active', now() + interval '1 day')`);
    });

    it("keeps golden rewards service-only and idempotent for a different subject", async () => {
      await db.exec(`update public.memberships set status='active' where user_id='${bob}'`);
      await role(db, "authenticated", alice);
      await expect(db.query("select public.award_golden_session_tier_bonus($1,$2,60)", [bob, session])).rejects.toThrow(/permission denied/i);
      await role(db, "service_role", alice);
      await db.query("select public.award_golden_session_tier_bonus($1,$2,60)", [bob, session]);
      await db.query("select public.award_golden_session_tier_bonus($1,$2,60)", [bob, session]);
      await db.exec("reset role");
      const result = await db.query<{ amount: number; tier: string }>("select amount, metadata->>'tier' as tier from public.xp_events where user_id=$1", [bob]);
      expect(result.rows).toEqual([{ amount: 30, tier: "pro" }]);
    });

    // PGlite does not restore its original session user on RESET SESSION
    // AUTHORIZATION, so exercise a direct role login last in this fixture.
    it("allows a direct service_role session without SET ROLE", async () => {
      await db.exec("grant authenticated to service_role");
      await db.exec("set session authorization service_role");
      expect(await tier(db, bob)).toBe("pro");
      await db.exec("set role authenticated");
      await expect(tier(db, bob)).rejects.toThrow("NOT_MEMBERSHIP_OWNER");
    });
  });
});

describe("migration preflight failures", () => {
  it("rejects a changed trusted caller without installing a helper", async () => {
    const db = await fixture();
    try {
      const sync = definition("20260617011933_9a1ec1d0-b2ea-4c2a-b5da-7bc59f4c0bce.sql", "sync_profile_display_tier");
      await db.exec(sync.replace("IF _user_id IS NULL THEN RETURN; END IF;", "-- unreviewed drift\n  IF _user_id IS NULL THEN RETURN; END IF;"));
      await db.exec("begin");
      await expect(db.exec(readMigration(latest))).rejects.toThrow("MEMBERSHIP_TIER_SYNC_SOURCE_DRIFT");
      await db.exec("rollback");
      const found = await db.query<{ helper: string | null }>("select to_regprocedure('public._internal_membership_tier(uuid)')::text as helper");
      expect(found.rows[0].helper).toBeNull();
    } finally { await db.close(); }
  }, 60_000);

  it("rolls back when anon inherits the authenticated getter grant", async () => {
    const db = await fixture();
    try {
      await db.exec("grant authenticated to anon; begin");
      await expect(db.exec(readMigration(latest))).rejects.toThrow("MEMBERSHIP_TIER_ANON_INHERITED_EXECUTE");
      await db.exec("rollback");
      const found = await db.query<{ helper: string | null }>("select to_regprocedure('public._internal_membership_tier(uuid)')::text as helper");
      expect(found.rows[0].helper).toBeNull();
    } finally { await db.close(); }
  }, 60_000);

  it("rejects an unexpected named grant on a trusted caller", async () => {
    const db = await fixture();
    try {
      await db.exec("grant execute on function public.award_golden_session_tier_bonus(uuid,uuid,integer) to outsider; begin");
      await expect(db.exec(readMigration(latest))).rejects.toThrow("MEMBERSHIP_TIER_UNEXPECTED_NAMED_EXECUTE");
      await db.exec("rollback");
      const found = await db.query<{ helper: string | null }>("select to_regprocedure('public._internal_membership_tier(uuid)')::text as helper");
      expect(found.rows[0].helper).toBeNull();
    } finally { await db.close(); }
  }, 60_000);

  it("also upgrades the original unguarded getter", async () => {
    const db = await fixture();
    try {
      await db.exec(readMigration(latest));
      await role(db, "authenticated", alice);
      await expect(tier(db, bob)).rejects.toThrow("NOT_MEMBERSHIP_OWNER");
      expect(await tier(db, alice)).toBe("plus");
    } finally { await db.close(); }
  }, 60_000);
});
