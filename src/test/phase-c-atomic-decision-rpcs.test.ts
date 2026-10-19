// @vitest-environment node
// Phase C follow-up — the host's decision and refund write the payment status and its
// ledger row in ONE transaction (20261019170000). PGlite runs the SHIPPED migrations on
// a catalogue that mirrors what the RPCs touch: the payment_review_status enum, the
// payment columns, the read-only payment_refund_events policy, and the guard function
// from 20261019130000 (the guard the live database runs) with its trigger. A test trigger,
// which fires only on sentinel values, makes the status update fail, so the negative
// control is a real failure inside the same transaction.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const MIG = join(__dirname, "../../supabase/migrations");
const GUARD_MIG = "20261019130000_payer_payment_rpcs.sql";
const ATOMIC_MIG = "20261019170000_atomic_payment_decision_rpcs.sql";
const PLAYER = "00000000-0000-4000-8000-0000000000a1";
const STRANGER = "00000000-0000-4000-8000-0000000000a2";
const HOST = "00000000-0000-4000-8000-0000000000b1";
const S_PLAIN = "00000000-0000-4000-8000-000000000101";
const P_PAID = "00000000-0000-4000-8000-0000000000d1";
const SENTINEL_REASON = "FORCE_FAIL";
const SENTINEL_AMOUNT = 4242;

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
  create type public.payment_review_status as enum
    ('pending','approved','rejected','refund_requested','refunded','reupload_requested');
  create table public.participant_payments(
    id uuid primary key,
    session_id uuid not null references public.sessions(id),
    user_id uuid not null,
    status public.payment_review_status not null default 'pending',
    amount_cents integer,
    manual_review_status text,
    approved_by uuid,
    approved_at timestamptz,
    rejection_reason text,
    refund_reason text,
    refund_amount_cents integer,
    refunded_at timestamptz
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
  insert into public.participant_payments(id, session_id, user_id, status, amount_cents) values
    ('${P_PAID}','${S_PLAIN}','${PLAYER}','pending',1500);
  -- Test-only: fails the status update on sentinel values, and nothing else.
  create function public.zz_force_update_failure() returns trigger language plpgsql as $$
  begin
    if new.rejection_reason = '${SENTINEL_REASON}' or new.refund_amount_cents = ${SENTINEL_AMOUNT} then
      raise exception 'FORCED_UPDATE_FAILURE';
    end if;
    return new;
  end $$;
  create trigger zz_force_update_failure before update on public.participant_payments
    for each row execute function public.zz_force_update_failure();
`;

async function as(uid: string | null, role = "authenticated") {
  await db.exec(`select set_config('test.uid', '${uid ?? ""}', false), set_config('test.role', '${role}', false)`);
}
async function reset(status = "pending") {
  await as(null, "service_role");
  await db.query("delete from public.payment_refund_events");
  await db.query(
    `update public.participant_payments
        set status = $1::public.payment_review_status, approved_by = null, approved_at = null,
            rejection_reason = null, refund_reason = null, refund_amount_cents = null, refunded_at = null
      where id = $2`,
    [status, P_PAID],
  );
}
async function payment(): Promise<any> {
  await as(null, "service_role");
  return (
    await db.query<any>(
      `select status::text as status, approved_by, approved_at, rejection_reason,
              refund_amount_cents, refunded_at
         from public.participant_payments where id = $1`,
      [P_PAID],
    )
  ).rows[0];
}
async function ledger(): Promise<any[]> {
  await as(null, "service_role");
  return (
    await db.query<any>(
      "select action, actor_id, note, amount_cents, payment_id from public.payment_refund_events order by created_at, id",
    )
  ).rows;
}
/** Calls the RPC as the signed-in client would: the authenticated role, with the caller's uid. */
async function decide(uid: string, decision: string, reason: string | null = null, paymentId = P_PAID) {
  await as(uid);
  await db.exec("set role authenticated");
  try {
    return (
      await db.query<{ id: string | null }>(
        "select public.decide_payment_with_ledger($1::uuid, $2, $3) as id",
        [paymentId, decision, reason],
      )
    ).rows[0].id;
  } finally {
    await db.exec("reset role");
  }
}
async function settle(uid: string, amount: number, note: string | null = null, paymentId = P_PAID) {
  await as(uid);
  await db.exec("set role authenticated");
  try {
    return (
      await db.query<{ id: string }>(
        "select public.record_refund_with_ledger($1::uuid, $2::integer, $3) as id",
        [paymentId, amount, note],
      )
    ).rows[0].id;
  } finally {
    await db.exec("reset role");
  }
}

beforeAll(async () => {
  db = new PGlite();
  await db.exec(SCHEMA);
  // The guard function and its trigger, as the shipped 20261019130000 defines them.
  // Its host and admin branch returns NEW, so the host's write through the RPC passes.
  const guardSql = readFileSync(join(MIG, GUARD_MIG), "utf8");
  await db.exec(
    guardSql.slice(
      guardSql.indexOf("CREATE OR REPLACE FUNCTION public.guard_participant_payment_update()"),
      guardSql.indexOf("REVOKE EXECUTE ON FUNCTION public.guard_participant_payment_update()"),
    ),
  );
  await db.exec(
    "create trigger participant_payments_guard before update on public.participant_payments for each row execute function public.guard_participant_payment_update();",
  );
  await db.exec(readFileSync(join(MIG, ATOMIC_MIG), "utf8"));
});
afterAll(async () => {
  await db?.close();
});

describe.sequential("decide_payment_with_ledger — the status and the ledger row commit together", () => {
  it("the session host approves: status, approver and one ledger row change together", async () => {
    await reset("pending");
    expect(await decide(HOST, "approved")).toMatch(/^[0-9a-f-]{36}$/);
    expect(await payment()).toMatchObject({ status: "approved", approved_by: HOST, rejection_reason: null });
    expect(await ledger()).toEqual([
      { action: "approved", actor_id: HOST, note: null, amount_cents: null, payment_id: P_PAID },
    ]);
  });

  it("a rejection with a reason stores the reason on the payment and in the ledger", async () => {
    await reset("pending");
    await decide(HOST, "rejected", "Receipt not legible");
    expect(await payment()).toMatchObject({ status: "rejected", rejection_reason: "Receipt not legible" });
    expect((await ledger())[0]).toMatchObject({ action: "rejected", note: "Receipt not legible", actor_id: HOST });
  });

  it("a re-upload request is accepted", async () => {
    await reset("pending");
    await decide(HOST, "reupload_requested", "Photo cut off at the total");
    expect(await payment()).toMatchObject({ status: "reupload_requested" });
    expect(await ledger()).toHaveLength(1);
  });

  it("the same decision again writes nothing: NULL returned, one row, approver unchanged", async () => {
    await reset("pending");
    await decide(HOST, "approved");
    const before = await payment();
    expect(await decide(HOST, "approved")).toBeNull();
    expect(await ledger()).toHaveLength(1);
    expect(await payment()).toEqual(before);
  });

  it("a changed decision is applied and appends a second row", async () => {
    await reset("pending");
    await decide(HOST, "approved");
    await decide(HOST, "rejected", "Duplicate payment");
    expect(await payment()).toMatchObject({ status: "rejected", rejection_reason: "Duplicate payment" });
    expect((await ledger()).map((r) => r.action)).toEqual(["approved", "rejected"]);
  });

  it("negative control: a failed status update leaves no ledger row (one transaction)", async () => {
    await reset("pending");
    await expect(decide(HOST, "rejected", SENTINEL_REASON)).rejects.toThrow(/FORCED_UPDATE_FAILURE/);
    expect(await payment()).toMatchObject({ status: "pending", rejection_reason: null });
    expect(await ledger()).toEqual([]);
  });

  it("characterization: the two statements the old code issued left an orphan row when the update failed", async () => {
    await reset("pending");
    // The order before this migration: the ledger row, then the status update as its own
    // statement. Each commits on its own. The row is inserted directly, as the superuser:
    // the restricted ledger RPC refuses decision actions now (2026-10-20).
    await db.query(
      "insert into public.payment_refund_events(payment_id, action, actor_id, note) values ($1, 'rejected', $2, $3)",
      [P_PAID, HOST, SENTINEL_REASON],
    );
    await as(HOST);
    await expect(
      db.query("update public.participant_payments set status = 'rejected', rejection_reason = $2 where id = $1", [
        P_PAID,
        SENTINEL_REASON,
      ]),
    ).rejects.toThrow(/FORCED_UPDATE_FAILURE/);
    expect(await payment()).toMatchObject({ status: "pending" });
    expect(await ledger()).toHaveLength(1); // the orphan this migration closes
  });

  it("the stranger and the payer are refused, with no row and no change", async () => {
    await reset("pending");
    await expect(decide(STRANGER, "approved")).rejects.toThrow(/NOT_HOST/);
    await expect(decide(PLAYER, "approved")).rejects.toThrow(/NOT_HOST/);
    expect(await payment()).toMatchObject({ status: "pending" });
    expect(await ledger()).toEqual([]);
  });

  it("signed-out callers are refused", async () => {
    await reset("pending");
    await as(null);
    await expect(
      db.query("select public.decide_payment_with_ledger($1::uuid, 'approved', null)", [P_PAID]),
    ).rejects.toThrow(/UNAUTHORIZED/);
    expect(await ledger()).toEqual([]);
  });

  it("an unknown payment is refused", async () => {
    await reset("pending");
    await expect(decide(HOST, "approved", null, "00000000-0000-4000-8000-00000000ffff")).rejects.toThrow(
      /PAYMENT_NOT_FOUND/,
    );
  });

  it("refund requests and other non-decisions are refused, and so is an over-long reason", async () => {
    await reset("pending");
    await expect(decide(HOST, "refunded")).rejects.toThrow(/INVALID_DECISION/);
    await expect(decide(HOST, "refund_requested")).rejects.toThrow(/INVALID_DECISION/);
    await expect(decide(HOST, "approved", "x".repeat(501))).rejects.toThrow(/INVALID_NOTE/);
    expect(await payment()).toMatchObject({ status: "pending" });
    expect(await ledger()).toEqual([]);
  });

  it("anon cannot execute the decision RPC (checked as the anon role)", async () => {
    await reset("pending");
    await as(HOST);
    await db.exec("set role anon");
    try {
      await expect(
        db.query("select public.decide_payment_with_ledger($1::uuid, 'approved', null)", [P_PAID]),
      ).rejects.toThrow(/permission denied/);
    } finally {
      await db.exec("reset role");
    }
    expect(await ledger()).toEqual([]);
  });
});

describe.sequential("record_refund_with_ledger — the host settles a refund in one transaction", () => {
  it("the session host settles: status, amount and time change, with one refunded row carrying the amount", async () => {
    await reset("refund_requested");
    expect(await settle(HOST, 1200, "Processed by bank transfer")).toMatch(/^[0-9a-f-]{36}$/);
    const row = await payment();
    expect(row).toMatchObject({ status: "refunded", refund_amount_cents: 1200 });
    expect(row.refunded_at).not.toBeNull();
    expect(await ledger()).toEqual([
      { action: "refunded", actor_id: HOST, note: "Processed by bank transfer", amount_cents: 1200, payment_id: P_PAID },
    ]);
  });

  it("negative control: a failed status update leaves no ledger row (one transaction)", async () => {
    await reset("refund_requested");
    await expect(settle(HOST, SENTINEL_AMOUNT, "should not stick")).rejects.toThrow(/FORCED_UPDATE_FAILURE/);
    expect(await payment()).toMatchObject({ status: "refund_requested", refund_amount_cents: null });
    expect(await ledger()).toEqual([]);
  });

  it("the payer and a stranger cannot settle a refund", async () => {
    await reset("refund_requested");
    await expect(settle(PLAYER, 1500, "I want my money")).rejects.toThrow(/NOT_HOST/);
    await expect(settle(STRANGER, 1500)).rejects.toThrow(/NOT_HOST/);
    expect(await payment()).toMatchObject({ status: "refund_requested" });
    expect(await ledger()).toEqual([]);
  });

  it("a negative amount and an over-long note are refused, with no row", async () => {
    await reset("refund_requested");
    await expect(settle(HOST, -1)).rejects.toThrow(/INVALID_AMOUNT/);
    await expect(settle(HOST, 100, "x".repeat(501))).rejects.toThrow(/INVALID_NOTE/);
    expect(await ledger()).toEqual([]);
  });

  it("anon cannot execute the refund RPC (checked as the anon role)", async () => {
    await reset("refund_requested");
    await as(HOST);
    await db.exec("set role anon");
    try {
      await expect(
        db.query("select public.record_refund_with_ledger($1::uuid, 100::integer, null)", [P_PAID]),
      ).rejects.toThrow(/permission denied/);
    } finally {
      await db.exec("reset role");
    }
    expect(await ledger()).toEqual([]);
  });

  it("current behaviour, pinned: refunds are not deduplicated, so a second deliberate settlement writes a second row", async () => {
    await reset("refund_requested");
    await settle(HOST, 1200, "first");
    await settle(HOST, 1200, "second");
    expect((await ledger()).map((r) => r.note)).toEqual(["first", "second"]);
  });
});

describe.sequential("the shipped migration — grants and no policy changes", () => {
  const sql = () => readFileSync(join(MIG, ATOMIC_MIG), "utf8");

  it("does not add, drop or alter any RLS policy", () => {
    expect(sql()).not.toMatch(/CREATE POLICY|DROP POLICY|ALTER POLICY/);
  });

  it("revokes both functions from PUBLIC and anon, and grants them to authenticated only", () => {
    expect(sql()).toMatch(/REVOKE ALL ON FUNCTION public\.decide_payment_with_ledger\(uuid, text, text\) FROM PUBLIC, anon/);
    expect(sql()).toMatch(/GRANT EXECUTE ON FUNCTION public\.decide_payment_with_ledger\(uuid, text, text\) TO authenticated/);
    expect(sql()).toMatch(/REVOKE ALL ON FUNCTION public\.record_refund_with_ledger\(uuid, integer, text\) FROM PUBLIC, anon/);
    expect(sql()).toMatch(/GRANT EXECUTE ON FUNCTION public\.record_refund_with_ledger\(uuid, integer, text\) TO authenticated/);
  });

  it("the catalogue agrees: anon has no EXECUTE on either function, authenticated has it", async () => {
    await as(null, "service_role");
    const r = await db.query<{ anon_decide: boolean; auth_decide: boolean; anon_refund: boolean; auth_refund: boolean }>(
      `select has_function_privilege('anon', 'public.decide_payment_with_ledger(uuid,text,text)', 'EXECUTE') as anon_decide,
              has_function_privilege('authenticated', 'public.decide_payment_with_ledger(uuid,text,text)', 'EXECUTE') as auth_decide,
              has_function_privilege('anon', 'public.record_refund_with_ledger(uuid,integer,text)', 'EXECUTE') as anon_refund,
              has_function_privilege('authenticated', 'public.record_refund_with_ledger(uuid,integer,text)', 'EXECUTE') as auth_refund`,
    );
    expect(r.rows[0]).toEqual({ anon_decide: false, auth_decide: true, anon_refund: false, auth_refund: true });
  });
});
