// @vitest-environment node
// Phase C (R4) — host-side refund ledger rows through record_payment_refund_event.
// payment_refund_events has SELECT policies only, so a host's direct INSERT is
// refused (and the old code did not check the error, so the row silently never
// existed). PGlite runs the SHIPPED migration on a catalog that has RLS enabled
// with the same read-only policy shape, then proves: the RPC writes the manual_host_refund
// row for the session host and for an admin, refuses everyone else, pins actor_id to
// auth.uid(), and refuses every other action (2026-10-20 restriction). Decision and
// settlement rows are written only by the atomic RPCs (20261019170000).
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const MIG = join(__dirname, "../../supabase/migrations");
const LEDGER_MIG = "20261019150000_host_refund_ledger_rpc.sql";
const PLAYER = "00000000-0000-4000-8000-0000000000a1";
const STRANGER = "00000000-0000-4000-8000-0000000000a2";
const HOST = "00000000-0000-4000-8000-0000000000b1";
const ADMIN = "00000000-0000-4000-8000-0000000000c1";
const S_PLAIN = "00000000-0000-4000-8000-000000000101";
const P_PAID = "00000000-0000-4000-8000-0000000000d1";

let db: PGlite;

const SCHEMA = `
  create role anon; create role authenticated; create role service_role;
  create schema auth;
  create function auth.uid() returns uuid language sql stable as
    $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
  create function auth.role() returns text language sql stable as
    $$ select coalesce(nullif(current_setting('test.role', true), ''), 'authenticated') $$;
  create type public.app_role as enum ('admin','super_admin','store_manager','tournament_manager','moderator','user');
  create table public.user_roles(user_id uuid, role public.app_role);
  create function public.has_role(_user_id uuid, _role public.app_role) returns boolean language sql stable as $$
    select exists(select 1 from public.user_roles where user_id=_user_id and role=_role) $$;
  create table public.sessions(id uuid primary key, host_id uuid not null);
  create function public.is_session_host(_session_id uuid, _user_id uuid) returns boolean language sql stable as $$
    select exists(select 1 from public.sessions where id=_session_id and host_id=_user_id) $$;
  create table public.participant_payments(
    id uuid primary key,
    session_id uuid not null references public.sessions(id),
    user_id uuid not null,
    status text not null default 'approved',
    amount_cents integer
  );
  create table public.payment_refund_events(
    id uuid primary key default gen_random_uuid(),
    payment_id uuid not null references public.participant_payments(id) on delete cascade,
    action text not null, actor_id uuid not null, note text, amount_cents integer,
    created_at timestamptz not null default now()
  );
  -- Read-only policy shape, as shipped: parties may read, nobody may insert.
  alter table public.payment_refund_events enable row level security;
  create policy "pre read parties" on public.payment_refund_events for select to authenticated
    using (true);
  grant select, insert on public.payment_refund_events to authenticated;
  grant all on public.payment_refund_events to service_role;
  insert into public.sessions values ('${S_PLAIN}','${HOST}');
  insert into public.participant_payments(id, session_id, user_id, amount_cents) values
    ('${P_PAID}','${S_PLAIN}','${PLAYER}',1500);
  insert into public.user_roles values ('${ADMIN}','admin');
`;

async function as(uid: string | null, role = "authenticated") {
  await db.exec(`select set_config('test.uid', '${uid ?? ""}', false), set_config('test.role', '${role}', false)`);
}
async function ledger(): Promise<any[]> {
  await as(null, "service_role");
  return (await db.query<any>("select action, actor_id, note, amount_cents, payment_id from public.payment_refund_events order by created_at, id")).rows;
}
async function reset() {
  await as(null, "service_role");
  await db.query("delete from public.payment_refund_events");
}
async function record(uid: string, action: string, note: string | null = null, amount: number | null = null, paymentId = P_PAID) {
  await as(uid);
  return (await db.query<{ id: string }>(
    "select public.record_payment_refund_event($1::uuid, $2, $3, $4::integer) as id",
    [paymentId, action, note, amount],
  )).rows[0].id;
}

beforeAll(async () => {
  db = new PGlite();
  await db.exec(SCHEMA);
  await db.exec(readFileSync(join(MIG, LEDGER_MIG), "utf8"));
});
afterAll(async () => {
  await db?.close();
});

describe.sequential("the defect — a host's direct ledger insert is refused by RLS", () => {
  it("negative control: the host's direct INSERT into payment_refund_events is rejected (no INSERT policy)", async () => {
    await reset();
    await as(HOST);
    await db.exec("set role authenticated");
    try {
      await expect(
        db.query("insert into public.payment_refund_events(payment_id, action, actor_id, note) values ($1, 'approved', $2, 'x')", [P_PAID, HOST]),
      ).rejects.toThrow(/row-level security/);
    } finally {
      await db.exec("reset role");
    }
    expect(await ledger()).toEqual([]);
  });
});

describe.sequential("after 20261019150000 — record_payment_refund_event records manual_host_refund only", () => {
  it("the session host records a manual refund obligation; actor_id is the host", async () => {
    await reset();
    expect(await record(HOST, "manual_host_refund", "Left early, ok", 1500)).toMatch(/^[0-9a-f-]{36}$/);
    expect(await ledger()).toEqual([{ action: "manual_host_refund", actor_id: HOST, note: "Left early, ok", amount_cents: 1500, payment_id: P_PAID }]);
  });

  it("an admin may record a manual refund obligation for a session they do not host", async () => {
    await reset();
    await record(ADMIN, "manual_host_refund", "Receipt not legible", 500);
    expect((await ledger())[0]).toMatchObject({ action: "manual_host_refund", actor_id: ADMIN });
  });

  it("negative: a decision row is refused (approved, rejected, reupload_requested)", async () => {
    await reset();
    await expect(record(HOST, "approved", "Looks good")).rejects.toThrow(/INVALID_REFUND_ACTION/);
    await expect(record(HOST, "rejected", "Receipt not legible")).rejects.toThrow(/INVALID_REFUND_ACTION/);
    await expect(record(HOST, "reupload_requested", "Photo cut off")).rejects.toThrow(/INVALID_REFUND_ACTION/);
    expect(await ledger()).toEqual([]);
  });

  it("negative: a settled refund ('refunded') is refused here; settlement goes through record_refund_with_ledger", async () => {
    await reset();
    await expect(record(HOST, "refunded", "Processed by bank transfer", 1200)).rejects.toThrow(/INVALID_REFUND_ACTION/);
    expect(await ledger()).toEqual([]);
  });

  it("negative: the payer cannot write a manual refund row for their own payment", async () => {
    await reset();
    await expect(record(PLAYER, "manual_host_refund", "I want my money", 1500)).rejects.toThrow(/NOT_HOST/);
    expect(await ledger()).toEqual([]);
  });

  it("negative: a stranger cannot write a manual refund row", async () => {
    await reset();
    await expect(record(STRANGER, "manual_host_refund", "x", 100)).rejects.toThrow(/NOT_HOST/);
    expect(await ledger()).toEqual([]);
  });

  it("negative: the payer-side action refund_requested and an unknown action are refused", async () => {
    await reset();
    await expect(record(HOST, "refund_requested", "x y z")).rejects.toThrow(/INVALID_REFUND_ACTION/);
    await expect(record(HOST, "paid")).rejects.toThrow(/INVALID_REFUND_ACTION/);
    expect(await ledger()).toEqual([]);
  });

  it("negative: an unknown payment is refused", async () => {
    await reset();
    await expect(record(HOST, "manual_host_refund", null, null, "00000000-0000-4000-8000-00000000ffff")).rejects.toThrow(/PAYMENT_NOT_FOUND/);
  });

  it("negative: an over-long note and a negative amount are refused", async () => {
    await reset();
    await expect(record(HOST, "manual_host_refund", "x".repeat(501))).rejects.toThrow(/INVALID_NOTE/);
    await expect(record(HOST, "manual_host_refund", "ok", -1)).rejects.toThrow(/INVALID_AMOUNT/);
    expect(await ledger()).toEqual([]);
  });

  it("negative: signed-out callers are refused", async () => {
    await reset();
    await as(null);
    await expect(db.query("select public.record_payment_refund_event($1::uuid, 'manual_host_refund', null, null)", [P_PAID])).rejects.toThrow(/UNAUTHORIZED/);
  });

  it("negative: anon cannot execute the RPC (checked as the anon role)", async () => {
    await reset();
    await as(HOST);
    await db.exec("set role anon");
    try {
      await expect(db.query("select public.record_payment_refund_event($1::uuid, 'manual_host_refund', null, null)", [P_PAID])).rejects.toThrow(/permission denied/);
    } finally {
      await db.exec("reset role");
    }
    expect(await ledger()).toEqual([]);
  });

  it("the signed-in host can execute it as the authenticated role", async () => {
    await reset();
    await as(HOST);
    await db.exec("set role authenticated");
    try {
      const r = await db.query<{ id: string }>("select public.record_payment_refund_event($1::uuid, 'manual_host_refund', 'ok', null) as id", [P_PAID]);
      expect(r.rows[0].id).toBeTruthy();
    } finally {
      await db.exec("reset role");
    }
    expect(await ledger()).toHaveLength(1);
  });
});

describe.sequential("the shipped ledger migration — grants, no policy changes, one action", () => {
  const sql = () => readFileSync(join(MIG, LEDGER_MIG), "utf8");

  it("does not add, drop or alter any RLS policy", () => {
    expect(sql()).not.toMatch(/CREATE POLICY|DROP POLICY|ALTER POLICY/);
  });

  it("revokes from PUBLIC and anon, grants to authenticated only", () => {
    expect(sql()).toMatch(/REVOKE ALL ON FUNCTION public\.record_payment_refund_event\(uuid, text, text, integer\) FROM PUBLIC, anon/);
    expect(sql()).toMatch(/GRANT EXECUTE ON FUNCTION public\.record_payment_refund_event\(uuid, text, text, integer\) TO authenticated/);
  });

  it("accepts exactly one action, manual_host_refund", () => {
    expect(sql()).toMatch(/_action IS NULL OR _action <> 'manual_host_refund'/);
  });
});
