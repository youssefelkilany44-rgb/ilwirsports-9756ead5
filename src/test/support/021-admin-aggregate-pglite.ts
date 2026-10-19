// 021 T029 — disposable PGlite database for the admin aggregate RPCs. Only the minimal tables the
// RPCs read are created here; the RPC bodies come from the shipped migration file, so the proof runs
// the real function text, not a copy.
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { join } from "node:path";

export const AGGREGATE_MIGRATION = join(
  __dirname,
  "..",
  "..",
  "..",
  "supabase",
  "migrations",
  "20261017091000_admin_aggregates_journey_audit.sql",
);

export const ADMIN_ACTOR = "00000000-0000-4000-8000-0000000000a1";
export const USER_ACTOR = "00000000-0000-4000-8000-0000000000a2";

export async function bootstrapAdminAggregateDb(): Promise<PGlite> {
  const db = new PGlite();
  await db.exec(`
    create role anon; create role authenticated; create role service_role;
    create type public.app_role as enum ('admin','super_admin','store_manager','tournament_manager','moderator','user');
    create table public.user_roles(user_id uuid, role public.app_role);
    create function public.has_role(_user_id uuid, _role public.app_role) returns boolean language sql stable as $$
      select exists(select 1 from public.user_roles where user_id = _user_id and (role = _role or (_role = 'admin' and role = 'super_admin')))
    $$;
    create table public.profiles(id uuid primary key, display_name text, username text,
      created_at timestamptz not null, onboarded boolean not null default false, updated_at timestamptz not null default now());
    create table public.account_classifications(user_id uuid primary key, account_kind text not null default 'real');
    create table public.analytics_events(id bigserial primary key, user_id uuid, name text not null, created_at timestamptz not null);
    create table public.orders(id uuid primary key, total_cents integer);
    -- Live type (2026-10-20): products.status is the store_entity_status ENUM, not text. Modelling it as
    -- text hid a crash in staff_store_overview_totals (coalesce(status, '') casts '' to the enum).
    create type public.store_entity_status as enum ('draft','scheduled','published','archived');
    create table public.products(id uuid primary key, is_active boolean, status public.store_entity_status, archived_at timestamptz);
    insert into public.user_roles(user_id, role) values ('${ADMIN_ACTOR}', 'admin'), ('${USER_ACTOR}', 'user');
  `);
  await db.exec(readFileSync(AGGREGATE_MIGRATION, "utf8"));
  // Forward fix for the enum cast (applied after 20261017091000, as live).
  await db.exec(readFileSync(AGGREGATE_MIGRATION.replace("20261017091000_admin_aggregates_journey_audit.sql", "20261020090000_fix_store_overview_status_enum.sql"), "utf8"));
  return db;
}

/** Insert rows in chunks so a 6,000-row fixture never becomes one oversized statement. */
export async function insertChunked(db: PGlite, head: string, rows: string[], chunk = 1000): Promise<void> {
  for (let start = 0; start < rows.length; start += chunk) {
    await db.exec(`${head} values ${rows.slice(start, start + chunk).join(",")};`);
  }
}
