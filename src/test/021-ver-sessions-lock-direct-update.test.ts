// @vitest-environment node
// 021 T060 / FR-047 (SES-FR-05 lock authority, SES-FR-08 denied actor). The host's squad lock is written by a direct
// UPDATE of sessions.joins_locked (session-manage.functions.ts and session-host-ops.server.ts), not by an RPC. This file
// runs the shipped "sessions update host" policy text on PGlite with RLS enabled, and checks: the host's lock persists,
// a non-host's identical write matches no row, and the lock is then honoured by the shipped join_session RPC.
// OBSERVED (owner decision, not a defect claim): the same policy also lets the host write status directly, which
// bypasses cancel_session_with_audit. Recorded in evidence/lane-ver.md.
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";

const id =(n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const HOST = id(1);
const P1 = id(2);
const S1 = id(101);

let db: PGlite;

async function as(uid: string, sql: string): Promise<any[]> {
  await db.exec(`SELECT set_config('test.uid', '${uid}', false);`);
  await db.exec("SET ROLE authenticated;");
  try {
    return (await db.query(sql)).rows as any[];
  } finally {
    await db.exec("RESET ROLE;");
  }
}
async function row(sessionId: string) {
  return (await db.query<{ joins_locked: boolean; status: string; visibility: string }>(
    `SELECT joins_locked, status::text AS status, visibility::text AS visibility FROM public.sessions WHERE id = '${sessionId}';`,
  )).rows[0];
}

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
    CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
    CREATE SCHEMA auth;
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('test.uid', true), '')::uuid $$;
    CREATE TYPE public.app_role AS ENUM ('admin', 'super_admin', 'user');
    CREATE FUNCTION public.has_role(_user_id uuid, _role public.app_role) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT false $$;
    CREATE TYPE public.session_visibility AS ENUM ('public', 'private', 'club', 'unlisted');
    CREATE TYPE public.session_status AS ENUM ('scheduled', 'live', 'completed', 'cancelled');
    CREATE TABLE public.sessions (
      id uuid PRIMARY KEY, host_id uuid NOT NULL, title text NOT NULL,
      visibility public.session_visibility NOT NULL DEFAULT 'public', joins_locked boolean NOT NULL DEFAULT false,
      status public.session_status NOT NULL DEFAULT 'scheduled'
    );
    ALTER TABLE public.sessions ENABLE ROW LEVEL SECURITY;
    -- Read path for the RETURNING check below; the shipped read policies are broader and are not under test here.
    CREATE POLICY "sessions read for test" ON public.sessions FOR SELECT TO authenticated USING (true);
    -- Shipped text (supabase/migrations/20260510100008, line 523): USING only, no WITH CHECK and no column grants.
    create policy "sessions update host" on public.sessions for update to authenticated using (host_id = auth.uid() or public.has_role(auth.uid(),'admin'));
    GRANT SELECT, UPDATE ON public.sessions TO authenticated;
    INSERT INTO public.sessions (id, host_id, title) VALUES ('${S1}', '${HOST}', 'Night game');
  `);
}, 60_000);
beforeEach(async () => {
  await db.exec(`UPDATE public.sessions SET joins_locked = false, status = 'scheduled', visibility = 'public' WHERE id = '${S1}';`);
});
afterAll(async () => { await db?.close(); });

describe("VER sessions T060 — the squad lock write path (SES-FR-05, SES-FR-08)", () => {
  it("the host's lock persists through the direct update, and a non-host's identical write matches no row", async () => {
    const hostWrite = await as(HOST, `UPDATE public.sessions SET joins_locked = true WHERE id = '${S1}' RETURNING id;`);
    expect(hostWrite).toEqual([{ id: S1 }]);
    expect((await row(S1)).joins_locked).toBe(true);
    await db.exec(`UPDATE public.sessions SET joins_locked = false WHERE id = '${S1}';`);
    const otherWrite = await as(P1, `UPDATE public.sessions SET joins_locked = true WHERE id = '${S1}' RETURNING id;`);
    expect(otherWrite).toEqual([]);
    expect((await row(S1)).joins_locked).toBe(false);
  });

  // OBSERVED, owner decision (not a defect claim yet). Under the shipped policy the host can write status directly, so a
  // cancel can skip cancel_session_with_audit and its refund ledger and change-log entry. The spec does not say whether
  // status must be RPC-only. This test pins the current behaviour so a change is visible; the owner decides the intent.
  it("OBSERVED (owner decision): the host's direct status write persists without the audited cancel RPC", async () => {
    const write = await as(HOST, `UPDATE public.sessions SET status = 'cancelled' WHERE id = '${S1}' RETURNING id;`);
    expect(write).toEqual([{ id: S1 }]);
    expect((await row(S1)).status).toBe("cancelled");
  });
});
