// #7a — membership row selection.
//
// There is no row-selection or expiry logic in src/lib/membership-perks.ts
// (that file only holds the perk matrix and tier visuals), so this test runs
// the ACTUAL shipped SQL: the newest migration that defines
// `public.get_active_membership_tier` is executed in PGlite, then fed the rows
// [plus active expired, pro active valid]. The resolver must return the highest
// VALID (unexpired) tier — `pro`, not `plus`.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";

const ROOT = join(__dirname, "..", "..");
const MIGRATIONS = join(ROOT, "supabase", "migrations");
const USER_ID = "44444444-4444-4444-8444-444444444444";

/** Newest migration that (re)defines the resolver, in file order. */
function latestDefinition(): { file: string; sql: string } {
  const files = readdirSync(MIGRATIONS)
    .filter((f) => f.endsWith(".sql"))
    .sort();
  let found: { file: string; sql: string } | null = null;
  for (const file of files) {
    const src = readFileSync(join(MIGRATIONS, file), "utf8");
    const m = /create or replace function public\.get_active_membership_tier\([\s\S]*?\$\$;/i.exec(
      src,
    );
    if (m) {
      // The owner boundary delegates selection to a non-public helper. Execute
      // both real definitions so these checks still cover the shipped ranking.
      const helper = /create function public\._internal_membership_tier\([\s\S]*?\$\$;/i.exec(src);
      found = { file, sql: `${helper?.[0] ?? ""}\n${m[0]}` };
    }
  }
  if (!found) throw new Error("get_active_membership_tier definition not found in migrations");
  return found;
}

let db: PGlite;

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
    create schema if not exists auth;
    create or replace function auth.uid() returns uuid
      language sql stable as $$ select '${USER_ID}'::uuid $$;
    do $$ begin
      create type membership_tier as enum ('free','plus','pro','elite');
    exception when duplicate_object then null; end $$;
    create table if not exists public.memberships (
      id uuid primary key default gen_random_uuid(),
      user_id uuid not null,
      tier membership_tier not null,
      status text not null,
      period_start timestamptz,
      period_end timestamptz
    );
  `);
  const { sql } = latestDefinition();
  await db.exec(sql);
}, 60_000);

afterAll(async () => {
  await db?.close();
});

async function resolve(): Promise<string | null> {
  const res = await db.query<{ tier: string | null }>(
    `select public.get_active_membership_tier($1)::text as tier`,
    [USER_ID],
  );
  return res.rows[0]?.tier ?? null;
}

async function seed(rows: Array<[string, string, string | null]>) {
  await db.exec(`truncate public.memberships`);
  for (const [tier, status, periodEnd] of rows) {
    await db.query(
      `insert into public.memberships (user_id, tier, status, period_start, period_end)
       values ($1, $2, $3, now() - interval '60 days', $4::timestamptz)`,
      [USER_ID, tier, status, periodEnd],
    );
  }
}

describe("#7a: get_active_membership_tier picks the highest valid unexpired row", () => {
  it("runs the shipped SQL, not a copy", () => {
    const { file, sql } = latestDefinition();
    expect(file.length).toBeGreaterThan(0);
    // The filter is what makes an expired row lose.
    expect(sql).toMatch(/period_end\s+is\s+null\s+or\s+period_end\s*>\s*now\(\)/i);
    expect(sql).toMatch(/status\s+in\s*\('active',\s*'cancelled'\)/i);
  });

  it("[plus active expired, pro active valid] resolves to pro", async () => {
    await seed([
      ["plus", "active", null], // expired row below
      ["pro", "active", null],
    ]);
    // Give the expired/valid shape explicitly: plus ended yesterday, pro ends
    // in 30 days.
    await db.exec(`
      update public.memberships set period_end = now() - interval '1 day' where tier = 'plus';
      update public.memberships set period_end = now() + interval '30 days' where tier = 'pro';
    `);
    expect(await resolve()).toBe("pro");
  });

  it("an expired higher row never outranks a valid lower row", async () => {
    await seed([
      ["elite", "active", null],
      ["plus", "active", null],
    ]);
    await db.exec(`
      update public.memberships set period_end = now() - interval '1 day' where tier = 'elite';
      update public.memberships set period_end = now() + interval '30 days' where tier = 'plus';
    `);
    expect(await resolve()).toBe("plus");
  });

  it("a cancelled row still inside its paid period is still counted", async () => {
    await seed([["elite", "cancelled", null]]);
    await db.exec(`
      update public.memberships set period_end = now() + interval '10 days';
    `);
    expect(await resolve()).toBe("elite");
  });

  it("a cancelled row past period_end resolves to null (no tier)", async () => {
    await seed([["elite", "cancelled", null]]);
    await db.exec(`
      update public.memberships set period_end = now() - interval '1 day';
    `);
    expect(await resolve()).toBeNull();
  });
});
