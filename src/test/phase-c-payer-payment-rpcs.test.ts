// @vitest-environment node
// Phase C (owner option b) — payer payment RPCs + the guard that trusts them.
// PGlite runs the SHIPPED migrations: first the live guard (20260818093330) to
// characterize the defect, then 20261019130000. auth.uid()/auth.role() read
// GUCs so each test acts as the player, the host, a stranger or service_role.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const MIG = join(__dirname, "../../supabase/migrations");
const PLAYER = "00000000-0000-4000-8000-0000000000a1";
const STRANGER = "00000000-0000-4000-8000-0000000000a2";
const HOST = "00000000-0000-4000-8000-0000000000b1";
const S_PLAIN = "00000000-0000-4000-8000-000000000101";
const S_VERIFY = "00000000-0000-4000-8000-000000000102";
const RECEIPT = { url: "https://cdn.example/r/new.png", path: "manual-payments/u/new.png" };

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
  insert into public.sessions values ('${S_PLAIN}','${HOST}',false), ('${S_VERIFY}','${HOST}',true);
`;

async function as(uid: string | null, role = "authenticated") {
  await db.exec(`select set_config('test.uid', '${uid ?? ""}', false), set_config('test.role', '${role}', false)`);
}
async function seed(sessionId: string, status: string, extra: Record<string, string> = {}) {
  await as(null, "service_role");
  await db.query("delete from public.payment_refund_events");
  await db.query("delete from public.participant_payments where session_id=$1", [sessionId]);
  const cols = ["session_id", "user_id", "method", "status", "receipt_url", "receipt_path", "amount_cents", ...Object.keys(extra)];
  const vals = [sessionId, PLAYER, "upload", status, "https://cdn.example/r/old.png", "manual-payments/u/old.png", "1500", ...Object.values(extra)];
  const ph = vals.map((_, i) => `$${i + 1}`).join(",");
  const r = await db.query<{ id: string }>(`insert into public.participant_payments(${cols.join(",")}) values (${ph}) returning id`, vals);
  return r.rows[0].id;
}
async function payment(sessionId: string) {
  await as(null, "service_role");
  return (await db.query<any>("select * from public.participant_payments where session_id=$1 and user_id=$2", [sessionId, PLAYER])).rows[0];
}
async function resubmit(uid: string, sessionId: string, method = "upload", url: string | null = RECEIPT.url, path: string | null = RECEIPT.path) {
  await as(uid);
  return (await db.query<any>(
    "select (public.resubmit_my_payment_receipt($1::uuid, $2::public.payment_method, $3, $4, null, null)).*",
    [sessionId, method, url, path],
  )).rows[0];
}
async function refund(uid: string, paymentId: string, reason = "Session moved, cannot attend") {
  await as(uid);
  return (await db.query<any>("select (public.request_my_refund($1::uuid, $2)).*", [paymentId, reason])).rows[0];
}
async function refundEvents(paymentId: string) {
  await as(null, "service_role");
  return (await db.query<any>("select action, actor_id from public.payment_refund_events where payment_id=$1", [paymentId])).rows;
}

beforeAll(async () => {
  db = new PGlite();
  await db.exec(SCHEMA);
  await db.exec(readFileSync(join(MIG, "20260818093330_5d52d9be-719b-48e1-8796-3622479d9356.sql"), "utf8"));
});
afterAll(async () => {
  await db?.close();
});

describe.sequential("before the fix — the live guard (characterization)", () => {
  it("a player's re-upload after 'reupload_requested' is refused", async () => {
    await seed(S_PLAIN, "reupload_requested");
    await as(PLAYER);
    await expect(
      db.query("update public.participant_payments set status='pending', receipt_url=$1 where session_id=$2 and user_id=$3", [RECEIPT.url, S_PLAIN, PLAYER]),
    ).rejects.toThrow(/payment_protected_fields/);
  });

  it("a player's refund request is refused", async () => {
    await seed(S_PLAIN, "approved");
    await as(PLAYER);
    await expect(
      db.query("update public.participant_payments set status='refund_requested', refund_reason='x' where session_id=$1 and user_id=$2", [S_PLAIN, PLAYER]),
    ).rejects.toThrow(/payment_protected_fields/);
  });

  it("even a plain receipt swap on a pending row cannot evaluate (payment_status vs payment_review_status)", async () => {
    await seed(S_PLAIN, "pending");
    await as(PLAYER);
    await expect(
      db.query("update public.participant_payments set receipt_url=$1 where session_id=$2 and user_id=$3", [RECEIPT.url, S_PLAIN, PLAYER]),
    ).rejects.toThrow(/operator does not exist: payment_review_status <> payment_status/);
  });
});

describe.sequential("after 20261019130000 — resubmit_my_payment_receipt", () => {
  beforeAll(async () => {
    await as(null, "service_role");
    await db.exec(readFileSync(join(MIG, "20261019130000_payer_payment_rpcs.sql"), "utf8"));
  });

  it("re-upload after 'reupload_requested' returns to pending with the new receipt and a clean review", async () => {
    await seed(S_PLAIN, "reupload_requested", { manual_review_status: "needs_review", receipt_ocr_status: "done", rejection_reason: "Blurry" });
    const row = await resubmit(PLAYER, S_PLAIN);
    expect(row).toMatchObject({ status: "pending", method: "upload", receipt_url: RECEIPT.url, receipt_path: RECEIPT.path, manual_review_status: "none", receipt_ocr_status: "idle", amount_cents: 1500 });
    // History the host wrote is not the payer's to erase.
    expect(row.rejection_reason).toBe("Blurry");
  });

  it("re-upload after 'rejected' works too", async () => {
    await seed(S_PLAIN, "rejected");
    expect((await resubmit(PLAYER, S_PLAIN)).status).toBe("pending");
  });

  it("verification is read from the session: a verify-on session queues OCR", async () => {
    await seed(S_VERIFY, "pending");
    expect((await resubmit(PLAYER, S_VERIFY)).receipt_ocr_status).toBe("queued");
  });

  it("first submission inserts one row pinned to the caller", async () => {
    await as(null, "service_role");
    await db.query("delete from public.participant_payments where session_id=$1", [S_PLAIN]);
    const row = await resubmit(PLAYER, S_PLAIN);
    expect(row.user_id).toBe(PLAYER);
    await as(null, "service_role");
    const n = await db.query<{ n: number }>("select count(*)::int n from public.participant_payments where session_id=$1", [S_PLAIN]);
    expect(n.rows[0].n).toBe(1);
  });

  it("switching to pay-at-venue clears the receipt", async () => {
    await seed(S_PLAIN, "reupload_requested");
    const row = await resubmit(PLAYER, S_PLAIN, "venue", null, null);
    expect(row).toMatchObject({ method: "venue", status: "pending", receipt_url: null, receipt_path: null });
  });

  it("negative: a settled payment cannot be resubmitted and is left untouched", async () => {
    for (const status of ["approved", "refund_requested", "refunded"]) {
      await seed(S_PLAIN, status);
      await expect(resubmit(PLAYER, S_PLAIN)).rejects.toThrow(/PAYMENT_SETTLED/);
      expect((await payment(S_PLAIN)).status).toBe(status);
    }
  });

  it("negative: an upload without a receipt is refused", async () => {
    await seed(S_PLAIN, "pending");
    await expect(resubmit(PLAYER, S_PLAIN, "upload", null, null)).rejects.toThrow(/RECEIPT_REQUIRED/);
  });

  it("negative: signed-out callers are refused", async () => {
    await seed(S_PLAIN, "pending");
    await as(null);
    await expect(
      db.query("select public.resubmit_my_payment_receipt($1::uuid, 'upload', $2, $3)", [S_PLAIN, RECEIPT.url, RECEIPT.path]),
    ).rejects.toThrow(/UNAUTHORIZED/);
  });
});

describe.sequential("after 20261019130000 — request_my_refund", () => {
  it("approved -> refund_requested with exactly one ledger row by the player", async () => {
    const id = await seed(S_PLAIN, "approved");
    const row = await refund(PLAYER, id);
    expect(row).toMatchObject({ status: "refund_requested", refund_reason: "Session moved, cannot attend", amount_cents: 1500 });
    expect(await refundEvents(id)).toEqual([{ action: "refund_requested", actor_id: PLAYER }]);
  });

  it("replay is a no-op: no second ledger row", async () => {
    const id = (await payment(S_PLAIN)).id;
    expect((await refund(PLAYER, id)).status).toBe("refund_requested");
    expect(await refundEvents(id)).toHaveLength(1);
  });

  it("negative: another user cannot request a refund on someone else's payment", async () => {
    const id = await seed(S_PLAIN, "approved");
    await expect(refund(STRANGER, id)).rejects.toThrow(/NOT_YOUR_PAYMENT/);
    expect((await payment(S_PLAIN)).status).toBe("approved");
  });

  it("negative: only approved payments can be refund-requested", async () => {
    const id = await seed(S_PLAIN, "pending");
    await expect(refund(PLAYER, id)).rejects.toThrow(/REFUND_NOT_ALLOWED/);
  });

  it("negative: a too-short reason is refused", async () => {
    const id = await seed(S_PLAIN, "approved");
    await expect(refund(PLAYER, id, "no")).rejects.toThrow(/INVALID_REASON/);
  });
});

describe.sequential("after 20261019130000 — the guard still protects money fields", () => {
  it("negative: a player cannot approve their own payment directly", async () => {
    await seed(S_PLAIN, "pending");
    await as(PLAYER);
    await expect(
      db.query("update public.participant_payments set status='approved' where session_id=$1 and user_id=$2", [S_PLAIN, PLAYER]),
    ).rejects.toThrow(/payment_protected_fields/);
  });

  it("negative: the resubmit flag cannot carry an approval or an amount change", async () => {
    await seed(S_PLAIN, "reupload_requested");
    await as(PLAYER);
    await db.exec("begin");
    try {
      await db.exec("select set_config('ilwir.payer_payment_op', 'resubmit', true)");
      await expect(
        db.query("update public.participant_payments set status='approved' where session_id=$1 and user_id=$2", [S_PLAIN, PLAYER]),
      ).rejects.toThrow(/payment_protected_fields/);
    } finally {
      await db.exec("rollback");
    }
    await db.exec("begin");
    try {
      await db.exec("select set_config('ilwir.payer_payment_op', 'resubmit', true)");
      await expect(
        db.query("update public.participant_payments set status='pending', amount_cents=1 where session_id=$1 and user_id=$2", [S_PLAIN, PLAYER]),
      ).rejects.toThrow(/payment_protected_fields/);
    } finally {
      await db.exec("rollback");
    }
  });

  it("negative: the refund flag cannot mark a payment refunded", async () => {
    await seed(S_PLAIN, "approved");
    await as(PLAYER);
    await db.exec("begin");
    try {
      await db.exec("select set_config('ilwir.payer_payment_op', 'refund_request', true)");
      await expect(
        db.query("update public.participant_payments set status='refunded' where session_id=$1 and user_id=$2", [S_PLAIN, PLAYER]),
      ).rejects.toThrow(/payment_locked/);
    } finally {
      await db.exec("rollback");
    }
  });

  it("the plain pending receipt swap now evaluates and is allowed (enum fix)", async () => {
    await seed(S_PLAIN, "pending");
    await as(PLAYER);
    await db.query("update public.participant_payments set receipt_url=$1 where session_id=$2 and user_id=$3", [RECEIPT.url, S_PLAIN, PLAYER]);
    expect((await payment(S_PLAIN)).receipt_url).toBe(RECEIPT.url);
  });

  it("control: the host can still decide", async () => {
    await seed(S_PLAIN, "pending");
    await as(HOST);
    await db.query("update public.participant_payments set status='approved', approved_by=$1 where session_id=$2", [HOST, S_PLAIN]);
    expect((await payment(S_PLAIN)).status).toBe("approved");
  });

  it("server functions call the RPCs on the caller's client and fall back only when the RPC is missing", () => {
    const src = readFileSync(join(__dirname, "../lib/payments-flow.functions.ts"), "utf8");
    const venue = src.slice(src.indexOf("export const choosePayAtVenue"), src.indexOf("export const submitReceipt"));
    const submit = src.slice(src.indexOf("export const submitReceipt"), src.indexOf("async function analyzeReceiptInternal"));
    const refundFn = src.slice(src.indexOf("export const requestRefund"), src.indexOf("export const processRefund"));
    for (const [name, body, rpc] of [
      ["choosePayAtVenue", venue, "resubmit_my_payment_receipt"],
      ["submitReceipt", submit, "resubmit_my_payment_receipt"],
      ["requestRefund", refundFn, "request_my_refund"],
    ] as const) {
      expect(body, name).toContain(`supabase.rpc("${rpc}"`);
      expect(body, name).toContain("isMissingPayerRpc(rpcError)");
      expect(body, name).not.toContain("supabaseAdmin");
    }
  });

  it("grants: anon cannot execute either RPC", () => {
    const sql = readFileSync(join(MIG, "20261019130000_payer_payment_rpcs.sql"), "utf8");
    expect(sql).toMatch(/REVOKE ALL ON FUNCTION public\.resubmit_my_payment_receipt\([^)]*\) FROM PUBLIC, anon/);
    expect(sql).toMatch(/REVOKE ALL ON FUNCTION public\.request_my_refund\(uuid, text\) FROM PUBLIC, anon/);
    expect(sql).not.toMatch(/CREATE POLICY|DROP POLICY|ALTER POLICY/);
  });
});
