// @vitest-environment node
// Phase C (R3) — payer-triggered receipt OCR through narrow RPCs.
// PGlite runs the SHIPPED migrations in order: the live guard (20260818093330),
// the payer RPCs (20261019130000) and the OCR RPCs (20261019140000). auth.uid()
// and auth.role() read GUCs, so each test acts as the player, the host, a
// stranger, anon or service_role. Timestamps are passed back as text, exactly as
// PostgREST returns them, so claim/record token equality is tested at the
// database's own precision.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const MIG = join(__dirname, "../../supabase/migrations");
const OCR_MIG = "20261019140000_payer_receipt_ocr_rpcs.sql";
const PLAYER = "00000000-0000-4000-8000-0000000000a1";
const STRANGER = "00000000-0000-4000-8000-0000000000a2";
const HOST = "00000000-0000-4000-8000-0000000000b1";
const S_PLAIN = "00000000-0000-4000-8000-000000000101";
const RECEIPT = { url: "https://cdn.example/r/new.png", path: "manual-payments/u/new.png" };
const OCR = { amount_cents: 1500, receiver_name: "ILWIR" };
const FLAGS = { suspicious: false, reasons: [] };

let db: PGlite;

// Same catalog as phase-c-payer-payment-rpcs.test.ts, plus the refund ledger.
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
  create table public.sessions(id uuid primary key, host_id uuid not null, payment_verification_enabled boolean default false);
  create function public.is_session_host(_session_id uuid, _user_id uuid) returns boolean language sql stable as $$
    select exists(select 1 from public.sessions where id=_session_id and host_id=_user_id) $$;
  create type public.payment_method as enum ('upload','venue');
  create type public.payment_review_status as enum ('pending','approved','rejected','refund_requested','refunded','reupload_requested');
  create type public.payment_status as enum ('pending','succeeded','failed','refunded','pending_review');
  create table public.participant_payments(
    id uuid primary key default gen_random_uuid(),
    session_id uuid not null references public.sessions(id),
    user_id uuid not null,
    method public.payment_method not null,
    receipt_url text, receipt_path text, receipt_hash text, notes text,
    status public.payment_review_status not null default 'pending',
    approved_by uuid, approved_at timestamptz, amount_cents integer,
    rejection_reason text, refund_reason text, refund_amount_cents integer, refunded_at timestamptz,
    reference_id text,
    receipt_ocr jsonb, receipt_flags jsonb, receipt_analyzed_at timestamptz,
    receipt_ocr_status text not null default 'idle', receipt_ocr_error text, receipt_ocr_started_at timestamptz,
    manual_review_status text not null default 'none', manual_reviewed_at timestamptz, manual_reviewed_by uuid,
    created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
    unique (session_id, user_id)
  );
  create table public.payment_refund_events(
    id uuid primary key default gen_random_uuid(),
    payment_id uuid not null references public.participant_payments(id) on delete cascade,
    action text not null, actor_id uuid not null, note text, amount_cents integer,
    created_at timestamptz not null default now()
  );
  -- Same touch trigger the live table has (BEFORE UPDATE, runs after the guard).
  create function public.pp_touch() returns trigger language plpgsql as $$
    begin new.updated_at := now(); return new; end $$;
  create trigger pp_touch before update on public.participant_payments
    for each row execute function public.pp_touch();
  insert into public.sessions values ('${S_PLAIN}','${HOST}',false);
`;

async function as(uid: string | null, role = "authenticated") {
  await db.exec(`select set_config('test.uid', '${uid ?? ""}', false), set_config('test.role', '${role}', false)`);
}
async function seed(status: string, extra: Record<string, unknown> = {}) {
  await as(null, "service_role");
  await db.query("delete from public.payment_refund_events");
  await db.query("delete from public.participant_payments where session_id=$1", [S_PLAIN]);
  const cols = ["session_id", "user_id", "method", "status", "receipt_url", "receipt_path", "amount_cents", ...Object.keys(extra)];
  const vals = [S_PLAIN, PLAYER, "upload", status, "https://cdn.example/r/old.png", "manual-payments/u/old.png", 1500, ...Object.values(extra)];
  const ph = vals.map((_, i) => `$${i + 1}`).join(",");
  const r = await db.query<{ id: string }>(`insert into public.participant_payments(${cols.join(",")}) values (${ph}) returning id`, vals);
  return r.rows[0].id;
}
async function row() {
  await as(null, "service_role");
  return (await db.query<any>("select * from public.participant_payments where session_id=$1 and user_id=$2", [S_PLAIN, PLAYER])).rows[0];
}
/** Returns the claim token as text, the way PostgREST hands it back. */
async function claim(uid: string, paymentId: string): Promise<string | null> {
  await as(uid);
  const r = await db.query<{ t: string | null }>("select public.claim_my_receipt_ocr($1::uuid)::text as t", [paymentId]);
  return r.rows[0].t;
}
async function record(
  uid: string,
  paymentId: string,
  claimedAt: string | null,
  status: "done" | "failed",
  opts: { ocr?: unknown; flags?: unknown; error?: string | null; needsReview?: boolean } = {},
): Promise<boolean> {
  await as(uid);
  const r = await db.query<{ ok: boolean }>(
    "select public.record_receipt_ocr_result($1::uuid, $2::timestamptz, $3, $4::jsonb, $5::jsonb, $6, $7::boolean) as ok",
    [
      paymentId,
      claimedAt,
      status,
      opts.ocr === undefined ? null : JSON.stringify(opts.ocr),
      opts.flags === undefined ? null : JSON.stringify(opts.flags),
      opts.error ?? null,
      opts.needsReview ?? false,
    ],
  );
  return r.rows[0].ok;
}
/** Runs one statement inside a transaction that carries a forged OCR flag, then rolls back. */
async function withForgedFlag(flag: string, sql: string, params: unknown[]) {
  await db.exec("begin");
  try {
    await db.exec(`select set_config('ilwir.payer_payment_op', '${flag}', true)`);
    await db.query(sql, params);
  } finally {
    await db.exec("rollback");
  }
}

beforeAll(async () => {
  db = new PGlite();
  await db.exec(SCHEMA);
  await db.exec(readFileSync(join(MIG, "20260818093330_5d52d9be-719b-48e1-8796-3622479d9356.sql"), "utf8"));
});
afterAll(async () => {
  await db?.close();
});

describe.sequential("before the fix — the live guard refuses a payer's OCR write (characterization)", () => {
  it("a payer cannot move receipt_ocr_status to running directly", async () => {
    await seed("pending");
    await as(PLAYER);
    await expect(
      db.query("update public.participant_payments set receipt_ocr_status='running', receipt_ocr_started_at=now() where session_id=$1 and user_id=$2", [S_PLAIN, PLAYER]),
    ).rejects.toThrow(/payment_protected_fields/);
  });
});

describe.sequential("after 20261019140000 — the OCR RPCs", () => {
  beforeAll(async () => {
    await as(null, "service_role");
    await db.exec(readFileSync(join(MIG, "20261019130000_payer_payment_rpcs.sql"), "utf8"));
    await db.exec(readFileSync(join(MIG, OCR_MIG), "utf8"));
  });

  it("the payer claims a queued receipt: returns the token and the row is running", async () => {
    await seed("pending", { receipt_ocr_status: "queued" });
    const token = await claim(PLAYER, await payment());
    expect(token).toMatch(/^\d{4}-\d{2}-\d{2} /);
    expect(await row()).toMatchObject({ status: "pending", receipt_ocr_status: "running", receipt_ocr_error: null });
  });

  it("the host can claim the same receipt", async () => {
    await seed("pending", { receipt_ocr_status: "failed", receipt_ocr_error: "old" });
    expect(await claim(HOST, await payment())).not.toBeNull();
    expect((await row()).receipt_ocr_status).toBe("running");
  });

  it("a second claim while the first is still running returns null (no double scan)", async () => {
    await seed("pending", { receipt_ocr_status: "queued" });
    const id = await payment();
    expect(await claim(PLAYER, id)).not.toBeNull();
    expect(await claim(PLAYER, id)).toBeNull();
    expect(await claim(HOST, id)).toBeNull();
  });

  it("a claim older than two minutes is reclaimed (timeout safety)", async () => {
    await seed("pending", { receipt_ocr_status: "running", receipt_ocr_started_at: "2000-01-01T00:00:00Z" });
    expect(await claim(PLAYER, await payment())).not.toBeNull();
  });

  it("negative: a stranger gets null and the row is untouched", async () => {
    await seed("pending", { receipt_ocr_status: "queued" });
    expect(await claim(STRANGER, await payment())).toBeNull();
    expect((await row()).receipt_ocr_status).toBe("queued");
  });

  it("negative: signed-out callers are refused", async () => {
    await seed("pending", { receipt_ocr_status: "queued" });
    await as(null);
    await expect(db.query("select public.claim_my_receipt_ocr($1::uuid)", [await payment()])).rejects.toThrow(/UNAUTHORIZED/);
  });

  // Re-anchored (owner decision, 2026-10-20): a payer's done verdict is never clean. It is
  // stored, and manual_review_status goes to needs_review. The old expectation (none)
  // pinned the behaviour the owner reversed; status, approval and the OCR columns are
  // still asserted as before.
  it("the payer's clean verdict is stored, status and approval stay put, and needs_review is set", async () => {
    await seed("approved", { receipt_ocr_status: "queued" });
    const id = await payment();
    const token = await claim(PLAYER, id);
    expect(await record(PLAYER, id, token, "done", { ocr: OCR, flags: FLAGS })).toBe(true);
    const r = await row();
    expect(r).toMatchObject({ status: "approved", receipt_ocr_status: "done", receipt_ocr_error: null, manual_review_status: "needs_review" });
    expect(r.receipt_ocr).toEqual(OCR);
    expect(r.receipt_flags).toEqual(FLAGS);
    expect(r.receipt_analyzed_at).not.toBeNull();
  });

  it("the payer records a suspicious verdict: the review flag goes to needs_review and nothing else", async () => {
    await seed("pending", { receipt_ocr_status: "queued" });
    const id = await payment();
    const token = await claim(PLAYER, id);
    expect(await record(PLAYER, id, token, "done", { ocr: OCR, flags: { suspicious: true }, needsReview: true })).toBe(true);
    expect(await row()).toMatchObject({ status: "pending", manual_review_status: "needs_review", receipt_ocr_status: "done" });
  });

  // Owner decision (2026-10-20): players can only escalate. The payer's verdict is stored
  // as sent, but it can never be clean, and a payer's call can never lower the review flag.
  it("(a) a payer sends _needs_review=false with clean flags, and the database still sets needs_review", async () => {
    await seed("pending", { receipt_ocr_status: "queued" });
    const id = await payment();
    const token = await claim(PLAYER, id);
    expect(await record(PLAYER, id, token, "done", { ocr: OCR, flags: FLAGS, needsReview: false })).toBe(true);
    expect(await row()).toMatchObject({ receipt_ocr_status: "done", manual_review_status: "needs_review", status: "pending" });
  });

  it("(b) the host's clean verdict leaves manual_review_status none", async () => {
    await seed("pending", { receipt_ocr_status: "queued" });
    const id = await payment();
    const token = await claim(HOST, id);
    expect(token).not.toBeNull();
    expect(await record(HOST, id, token, "done", { ocr: OCR, flags: FLAGS, needsReview: false })).toBe(true);
    expect(await row()).toMatchObject({ receipt_ocr_status: "done", manual_review_status: "none", status: "pending" });
  });

  it("(c) a payer cannot change amount_cents, status, approved_by or approved_at through the receipt_ocr flag", async () => {
    await seed("pending", { receipt_ocr_status: "queued" });
    await as(PLAYER);
    const forged: Array<[string, unknown[]]> = [
      ["update public.participant_payments set amount_cents=1 where session_id=$1 and user_id=$2", [S_PLAIN, PLAYER]],
      ["update public.participant_payments set status='approved' where session_id=$1 and user_id=$2", [S_PLAIN, PLAYER]],
      ["update public.participant_payments set approved_by=$1 where session_id=$2 and user_id=$3", [PLAYER, S_PLAIN, PLAYER]],
      ["update public.participant_payments set approved_at=now() where session_id=$1 and user_id=$2", [S_PLAIN, PLAYER]],
    ];
    for (const [sql, params] of forged) {
      await expect(withForgedFlag("receipt_ocr", sql, params)).rejects.toThrow(/payment_protected_fields/);
    }
    expect(await row()).toMatchObject({ amount_cents: 1500, status: "pending", approved_by: null, approved_at: null });
  });

  it("(d) a payer's re-run never resets needs_review to none, whether the new verdict is done or failed", async () => {
    await seed("pending", { receipt_ocr_status: "queued", manual_review_status: "needs_review" });
    const id = await payment();
    let token = await claim(PLAYER, id);
    expect(await record(PLAYER, id, token, "done", { ocr: OCR, flags: FLAGS, needsReview: false })).toBe(true);
    expect((await row()).manual_review_status).toBe("needs_review");
    token = await claim(PLAYER, id);
    expect(await record(PLAYER, id, token, "failed", { error: "blurry" })).toBe(true);
    expect((await row()).manual_review_status).toBe("needs_review");
  });

  it("(d, cont.) a payer's re-run after a host review sets needs_review again: a payer's done verdict always needs a host look", async () => {
    await seed("pending", { receipt_ocr_status: "queued", manual_review_status: "reviewed" });
    const id = await payment();
    const token = await claim(PLAYER, id);
    expect(await record(PLAYER, id, token, "done", { ocr: OCR, flags: FLAGS })).toBe(true);
    expect((await row()).manual_review_status).toBe("needs_review");
  });

  it("a failed scan stores the error and keeps the previous analysis", async () => {
    await seed("pending", { receipt_ocr_status: "queued", receipt_ocr: { old: true } });
    const id = await payment();
    const token = await claim(PLAYER, id);
    expect(await record(PLAYER, id, token, "failed", { error: "AI gateway error 503" })).toBe(true);
    expect(await row()).toMatchObject({ receipt_ocr_status: "failed", receipt_ocr_error: "AI gateway error 503", receipt_ocr: { old: true } });
  });

  it("a stale result (the receipt was re-claimed or replaced) is ignored and reports false", async () => {
    await seed("pending", { receipt_ocr_status: "queued" });
    const id = await payment();
    const stale = await claim(PLAYER, id);
    await seed("pending", { receipt_ocr_status: "running", receipt_ocr_started_at: "2026-10-19T09:00:00.123456+00:00" });
    expect(await record(PLAYER, await payment(), stale, "done", { ocr: OCR, flags: FLAGS })).toBe(false);
    expect(await row()).toMatchObject({ receipt_ocr_status: "running", receipt_ocr: null });
  });

  it("negative: a stranger cannot record a verdict on someone else's receipt", async () => {
    await seed("pending", { receipt_ocr_status: "queued" });
    const id = await payment();
    const token = await claim(PLAYER, id);
    await expect(record(STRANGER, id, token, "done", { ocr: OCR, flags: FLAGS })).rejects.toThrow(/NOT_YOUR_PAYMENT/);
    expect((await row()).receipt_ocr_status).toBe("running");
  });

  it("negative: only done or failed can be recorded", async () => {
    await seed("pending", { receipt_ocr_status: "queued" });
    const id = await payment();
    const token = await claim(PLAYER, id);
    await expect(
      db.query("select public.record_receipt_ocr_result($1::uuid, $2::timestamptz, 'approved', null, null, null, false)", [id, token]),
    ).rejects.toThrow(/INVALID_OCR_STATUS/);
  });

  it("negative: a missing claim token is refused", async () => {
    await seed("pending", { receipt_ocr_status: "running", receipt_ocr_started_at: "2026-10-19T09:00:00Z" });
    await expect(record(PLAYER, await payment(), null, "done", { ocr: OCR, flags: FLAGS })).rejects.toThrow(/CLAIM_REQUIRED/);
  });

  it("negative: anon cannot execute either OCR RPC (checked as the anon role)", async () => {
    await seed("pending", { receipt_ocr_status: "queued" });
    const id = await payment();
    await db.exec("set role anon");
    try {
      await expect(db.query("select public.claim_my_receipt_ocr($1::uuid)", [id])).rejects.toThrow(/permission denied/);
    } finally {
      await db.exec("reset role");
    }
    await db.exec("set role anon");
    try {
      await expect(
        db.query("select public.record_receipt_ocr_result($1::uuid, now(), 'done', null, null, null, false)", [id]),
      ).rejects.toThrow(/permission denied/);
    } finally {
      await db.exec("reset role");
    }
    expect((await row()).receipt_ocr_status).toBe("queued");
  });

  it("the signed-in role (authenticated) can execute the claim, so the grant is not over-narrow", async () => {
    await seed("pending", { receipt_ocr_status: "queued" });
    const id = await payment();
    await db.exec("set role authenticated");
    try {
      await as(PLAYER);
      const r = await db.query<{ t: string | null }>("select public.claim_my_receipt_ocr($1::uuid)::text as t", [id]);
      expect(r.rows[0].t).not.toBeNull();
    } finally {
      await db.exec("reset role");
    }
  });
});

describe.sequential("after 20261019140000 — the forged-flag negatives (the flag grants OCR columns only)", () => {
  it("a forged OCR flag cannot approve a payment", async () => {
    await seed("pending", { receipt_ocr_status: "queued" });
    await as(PLAYER);
    await expect(withForgedFlag("receipt_ocr", "update public.participant_payments set status='approved', approved_by=$1 where session_id=$2 and user_id=$3", [PLAYER, S_PLAIN, PLAYER])).rejects.toThrow(/payment_protected_fields/);
    expect((await row()).status).toBe("pending");
  });

  it("a forged OCR flag cannot change the amount, the receipt or the notes", async () => {
    await seed("pending", { receipt_ocr_status: "queued" });
    await as(PLAYER);
    const forged: Array<[string, unknown[]]> = [
      ["update public.participant_payments set amount_cents=1 where session_id=$1 and user_id=$2", [S_PLAIN, PLAYER]],
      ["update public.participant_payments set receipt_url='https://evil.example/x.png' where session_id=$1 and user_id=$2", [S_PLAIN, PLAYER]],
      ["update public.participant_payments set notes='x' where session_id=$1 and user_id=$2", [S_PLAIN, PLAYER]],
      ["update public.participant_payments set method='venue' where session_id=$1 and user_id=$2", [S_PLAIN, PLAYER]],
    ];
    for (const [sql, params] of forged) {
      await expect(withForgedFlag("receipt_ocr", sql, params)).rejects.toThrow(/payment_protected_fields/);
    }
  });

  it("a forged OCR flag cannot clear or mark a manual review as reviewed", async () => {
    await seed("pending", { receipt_ocr_status: "queued", manual_review_status: "needs_review" });
    await as(PLAYER);
    await expect(
      withForgedFlag("receipt_ocr", "update public.participant_payments set manual_review_status='reviewed' where session_id=$1 and user_id=$2", [S_PLAIN, PLAYER]),
    ).rejects.toThrow(/payment_protected_fields/);
    await expect(
      withForgedFlag("receipt_ocr", "update public.participant_payments set manual_review_status='none' where session_id=$1 and user_id=$2", [S_PLAIN, PLAYER]),
    ).rejects.toThrow(/payment_protected_fields/);
    expect((await row()).manual_review_status).toBe("needs_review");
  });

  it("a forged OCR flag cannot write the refund or settlement columns", async () => {
    await seed("approved", { receipt_ocr_status: "queued" });
    await as(PLAYER);
    await expect(
      withForgedFlag("receipt_ocr", "update public.participant_payments set status='refunded', refund_amount_cents=1500 where session_id=$1 and user_id=$2", [S_PLAIN, PLAYER]),
    ).rejects.toThrow(/payment_protected_fields/);
    expect((await row()).status).toBe("approved");
  });

  it("control: the same flag may write the OCR columns and needs_review", async () => {
    await seed("pending", { receipt_ocr_status: "queued" });
    await as(PLAYER);
    await db.exec("begin");
    try {
      await db.exec("select set_config('ilwir.payer_payment_op', 'receipt_ocr', true)");
      await db.query("update public.participant_payments set receipt_ocr_status='done', receipt_ocr=$3::jsonb, manual_review_status='needs_review' where session_id=$1 and user_id=$2", [S_PLAIN, PLAYER, JSON.stringify(OCR)]);
      await db.exec("commit");
    } catch (e) {
      await db.exec("rollback");
      throw e;
    }
    expect(await row()).toMatchObject({ receipt_ocr_status: "done", manual_review_status: "needs_review", status: "pending" });
  });

  it("the earlier resubmit and refund flags still cannot carry an approval (20261019130000 holds)", async () => {
    await seed("reupload_requested");
    await as(PLAYER);
    await expect(withForgedFlag("resubmit", "update public.participant_payments set status='approved' where session_id=$1 and user_id=$2", [S_PLAIN, PLAYER])).rejects.toThrow(/payment_protected_fields/);
    await seed("approved");
    await as(PLAYER);
    await expect(withForgedFlag("refund_request", "update public.participant_payments set status='refunded' where session_id=$1 and user_id=$2", [S_PLAIN, PLAYER])).rejects.toThrow(/payment_locked/);
  });

  it("control: the host still writes any column through the guard's host branch", async () => {
    await seed("pending", { receipt_ocr_status: "queued" });
    await as(HOST);
    await db.query("update public.participant_payments set status='approved', approved_by=$1 where session_id=$2", [HOST, S_PLAIN]);
    expect((await row()).status).toBe("approved");
  });
});

describe.sequential("the shipped OCR migration — grants, no policy changes, and wiring", () => {
  const sql = () => readFileSync(join(MIG, OCR_MIG), "utf8");

  it("does not add, drop or alter any RLS policy", () => {
    expect(sql()).not.toMatch(/CREATE POLICY|DROP POLICY|ALTER POLICY/);
  });

  it("revokes both RPCs from PUBLIC and anon, grants them to authenticated only", () => {
    expect(sql()).toMatch(/REVOKE ALL ON FUNCTION public\.claim_my_receipt_ocr\(uuid\) FROM PUBLIC, anon/);
    expect(sql()).toMatch(/GRANT EXECUTE ON FUNCTION public\.claim_my_receipt_ocr\(uuid\) TO authenticated/);
    expect(sql()).toMatch(/REVOKE ALL ON FUNCTION public\.record_receipt_ocr_result\([^)]*\) FROM PUBLIC, anon/);
    expect(sql()).toMatch(/GRANT EXECUTE ON FUNCTION public\.record_receipt_ocr_result\([^)]*\) TO authenticated/);
  });

  it("the OCR branch of the guard lists exactly the OCR columns (plus the bookkeeping timestamp)", () => {
    const block = sql().slice(sql().indexOf("ocr_cols text[]"), sql().indexOf("];", sql().indexOf("ocr_cols text[]")));
    expect([...block.matchAll(/'([a-z_]+)'/g)].map((m) => m[1]).sort()).toEqual(
      [
        "manual_review_status",
        "receipt_analyzed_at",
        "receipt_flags",
        "receipt_ocr",
        "receipt_ocr_error",
        "receipt_ocr_started_at",
        "receipt_ocr_status",
        "updated_at",
      ].sort(),
    );
  });

  it("keeps every branch 20261019130000 added", () => {
    for (const needle of ["op = 'resubmit'", "op = 'refund_request'", "payment_locked", "resubmit_my_payment_receipt", "request_my_refund"]) {
      expect(sql(), needle).toContain(needle);
    }
    const prior = readFileSync(join(MIG, "20261019130000_payer_payment_rpcs.sql"), "utf8");
    expect(prior).toContain("op = 'resubmit'");
  });

  it("the app calls the new RPCs on the caller's own client and falls back to the previous path only when they are missing", () => {
    const src = readFileSync(join(__dirname, "../lib/payments-flow.functions.ts"), "utf8");
    const start = src.indexOf("async function claimReceiptOcr");
    const end = src.indexOf("export const analyzeReceipt", start);
    const body = src.slice(start, end);
    expect(body).toContain('"claim_my_receipt_ocr"');
    expect(body).toContain('"record_receipt_ocr_result"');
    expect(body).toContain('"claim_receipt_ocr"');
    expect(body).toContain("isMissingRpc(");
    expect(body).not.toContain("supabaseAdmin");
  });
});

async function payment(): Promise<string> {
  await as(null, "service_role");
  return (await db.query<{ id: string }>("select id from public.participant_payments where session_id=$1 and user_id=$2", [S_PLAIN, PLAYER])).rows[0].id;
}
