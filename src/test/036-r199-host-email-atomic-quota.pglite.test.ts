// @vitest-environment node
/** Spec036 R199: atomic rolling-24h host email reservations, database-only. */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";

const MIGRATION = readFileSync(
  "supabase/migrations/20261118073000_spec036_r199_atomic_host_email_quota.sql", "utf8",
);
const SID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const SID2 = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const HOST = "11111111-1111-4111-8111-111111111111";
const WRONG = "22222222-2222-4222-8222-222222222222";
const batch = (name: string) =>
  "session:" + SID + ":host-announcement:" + name;

let db: PGlite;
async function claim(key: string, host = HOST, session = SID) {
  const result = await db.query<{ value: { allowed: boolean; reason: string; remaining?: number } }>(
    "SELECT public.reserve_session_host_email_slot($1::uuid,$2::uuid,$3::text) AS value",
    [session, host, key],
  );
  return result.rows[0].value;
}
async function quota(session = SID, host = HOST) {
  const result = await db.query<{ value: { allowed: boolean; used: number; remaining: number; cap: number } }>(
    "SELECT public.read_session_host_email_quota($1::uuid,$2::uuid) AS value",
    [session, host],
  );
  return result.rows[0].value;
}

beforeAll(async () => {
  db = new PGlite();
  await db.exec(
    "CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;" +
    "CREATE TABLE public.sessions (id uuid PRIMARY KEY, host_id uuid NOT NULL);" +
    "CREATE TABLE public.session_email_dispatches (" +
    "id uuid PRIMARY KEY DEFAULT gen_random_uuid(), session_id uuid NOT NULL," +
    "created_at timestamptz DEFAULT now(), source text, window_key text, idempotency_key text);",
  );
  await db.exec(MIGRATION);
});
beforeEach(async () => {
  await db.exec(
    "DELETE FROM public.session_host_email_quota_slots;" +
    "DELETE FROM public.session_email_dispatches;" +
    "DELETE FROM public.sessions;",
  );
  await db.query(
    "INSERT INTO public.sessions (id,host_id) VALUES ($1::uuid,$2::uuid),($3::uuid,$2::uuid)",
    [SID, HOST, SID2],
  );
});
afterAll(async () => { await db.close(); });

describe("Spec036 R199 / atomic host email quota", () => {
  it("reserves exactly two same-session manual batches, denies the third and retry of an existing key", async () => {
    expect(await claim(batch("00000000-0000-4000-8000-000000000001"))).toMatchObject({
      allowed: true, reason: "reserved", remaining: 1,
    });
    expect(await claim(batch("00000000-0000-4000-8000-000000000001"))).toMatchObject({
      allowed: false, reason: "duplicate_batch",
    });
    expect(await claim(batch("00000000-0000-4000-8000-000000000002"))).toMatchObject({
      allowed: true, remaining: 0,
    });
    expect(await claim(batch("00000000-0000-4000-8000-000000000003"))).toMatchObject({
      allowed: false, reason: "daily_cap_reached",
    });
    expect(await quota()).toMatchObject({ allowed: true, used: 2, cap: 2, remaining: 0 });
    const rows = await db.query<{ n: number }>(
      "SELECT count(*)::integer AS n FROM public.session_host_email_quota_slots",
    );
    expect(rows.rows[0].n).toBe(2);
  });

  it("rechecks session ownership and rejects malformed or cross-session batch keys without inserting", async () => {
    expect(await claim(batch("00000000-0000-4000-8000-000000000004"), WRONG))
      .toMatchObject({ allowed: false, reason: "host_only" });
    expect(await claim("bad-batch")).toMatchObject({ allowed: false, reason: "invalid_batch" });
    expect(await claim(batch("00000000-0000-4000-8000-000000000005"), HOST, SID2))
      .toMatchObject({ allowed: false, reason: "invalid_batch" });
    expect((await quota()).used).toBe(0);
  });

  it("counts legacy manual dispatches once per batch, but excludes automatic critical event email rows", async () => {
    const legacy = batch("00000000-0000-4000-8000-000000000006");
    await db.query(
      "INSERT INTO public.session_email_dispatches(session_id,source,window_key,idempotency_key) VALUES" +
      "($1::uuid,'host','host',$2::text),($1::uuid,'host','host',$3::text)," +
      "($1::uuid,'host','auto-edit',$4::text),($1::uuid,'cron','24h',$5::text)",
      [SID, legacy + ":" + WRONG, legacy + ":" + HOST, legacy + ":auto", legacy + ":cron"],
    );
    expect((await quota()).used).toBe(1);
    expect((await claim(batch("00000000-0000-4000-8000-000000000007"))).allowed).toBe(true);
    expect(await claim(batch("00000000-0000-4000-8000-000000000008"))).toMatchObject({
      allowed: false, reason: "daily_cap_reached",
    });
    // Receipt rows for the newly reserved batch must not increase the count again.
    await db.query(
      "INSERT INTO public.session_email_dispatches(session_id,source,window_key,idempotency_key) VALUES" +
      "($1::uuid,'host','host',$2::text)",
      [SID, batch("00000000-0000-4000-8000-000000000007") + ":" + HOST],
    );
    expect((await quota()).used).toBe(2);
  });

  it("expires reservations outside rolling 24h, preserving another session's independent quota", async () => {
    const first = batch("00000000-0000-4000-8000-000000000009");
    expect((await claim(first)).allowed).toBe(true);
    await db.query(
      "UPDATE public.session_host_email_quota_slots SET claimed_at = now() - interval '25 hours' WHERE batch_key=$1",
      [first],
    );
    expect((await quota()).used).toBe(0);
    const other = "session:" + SID2 + ":host-announcement:00000000-0000-4000-8000-000000000010";
    expect((await claim(other, HOST, SID2)).allowed).toBe(true);
    expect((await quota()).used).toBe(0);
    expect((await quota(SID2)).used).toBe(1);
  });

  it("keeps quota/claim RPCs service-role only; no client role can mutate leases", async () => {
    const { rows } = await db.query<{ service_claim: boolean; auth_claim: boolean; anon_claim: boolean; public_read: boolean }>(
      "SELECT has_function_privilege('service_role','public.reserve_session_host_email_slot(uuid,uuid,text)','EXECUTE') AS service_claim," +
      "has_function_privilege('authenticated','public.reserve_session_host_email_slot(uuid,uuid,text)','EXECUTE') AS auth_claim," +
      "has_function_privilege('anon','public.reserve_session_host_email_slot(uuid,uuid,text)','EXECUTE') AS anon_claim," +
      "has_function_privilege('authenticated','public.read_session_host_email_quota(uuid,uuid)','EXECUTE') AS public_read",
    );
    expect(rows[0]).toMatchObject({
      service_claim: true, auth_claim: false, anon_claim: false, public_read: false,
    });
    const source = readFileSync(
      "supabase/migrations/20261118073000_spec036_r199_atomic_host_email_quota.sql", "utf8",
    );
    expect(source).toContain("pg_catalog.pg_advisory_xact_lock");
    expect(source).toContain("ENABLE ROW LEVEL SECURITY");
    expect(source).not.toMatch(/TRUNCATE|DROP TABLE|DELETE FROM public.session_email_dispatches/);
  });
});
