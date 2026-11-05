import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

// This is intentionally a protocol-level concurrency test. It installs only
// 1100's helper and trigger in an isolated database and models the production
// parent-row-lock -> count -> insert order; it does not run the whole migration
// chain or invoke the full join_session RPC.
const DATABASE_URL = process.env.ILWIR_CAPACITY_TEST_DATABASE_URL;
const ENABLED = Boolean(DATABASE_URL);
if (!ENABLED) {
  console.warn(
    "[lineup-capacity-postgres] SKIP: set ILWIR_CAPACITY_TEST_DATABASE_URL to a dedicated disposable PostgreSQL database.",
  );
}

const MIGRATION_PATH = resolve(
  process.cwd(),
  "supabase/migrations/20261104110000_session_lineup_capacity_invariant.sql",
);
const CAPACITY_MIGRATION = readFileSync(MIGRATION_PATH, "utf8");
const HOST = "00000000-0000-4000-8000-000000000001";

function functionSql(name: string): string {
  const start = CAPACITY_MIGRATION.indexOf(`CREATE OR REPLACE FUNCTION public.${name}`);
  if (start < 0) throw new Error(`Missing ${name} in ${MIGRATION_PATH}`);
  const end = CAPACITY_MIGRATION.indexOf("\n$$;", start);
  if (end < 0) throw new Error(`Missing function terminator for ${name}`);
  return CAPACITY_MIGRATION.slice(start, end + "\n$$;".length);
}

function deferred<T>() {
  let resolvePromise!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolvePromise = done;
  });
  return { promise, resolve: (value: T) => resolvePromise(value) };
}

async function waitForLock(observer: ReturnType<typeof postgres>, pid: number) {
  const deadline = Date.now() + 5_000;
  while (Date.now() < deadline) {
    const [activity] = await observer<{ wait_event_type: string | null }[]>`
      SELECT wait_event_type
        FROM pg_stat_activity
       WHERE pid = ${pid}
    `;
    if (activity?.wait_event_type === "Lock") return;
    await new Promise((done) => setTimeout(done, 20));
  }
  throw new Error(`PostgreSQL backend ${pid} did not enter a lock wait`);
}

describe.skipIf(!ENABLED)("R028-49 capacity trigger row-lock protocol — disposable PostgreSQL", () => {
  let admin: ReturnType<typeof postgres>;
  let joinConnection: ReturnType<typeof postgres>;
  let capacityConnection: ReturnType<typeof postgres>;
  let observer: ReturnType<typeof postgres>;
  let ownsPublicObjects = false;
  let createdAuthSchema = false;
  let createdAuthUid = false;
  let createdAuthenticatedRole = false;
  let grantedAuthSchemaUsage = false;
  let grantedAuthUidExecute = false;

  beforeAll(async () => {
    if (!DATABASE_URL) throw new Error("ILWIR_CAPACITY_TEST_DATABASE_URL is required");
    const connectionUrl = new URL(DATABASE_URL);
    if (
      connectionUrl.hostname !== "127.0.0.1" ||
      connectionUrl.port !== "55433" ||
      decodeURIComponent(connectionUrl.pathname.replace(/^\//, "")) !==
        "ilwir_028_capacity_20261105"
    ) {
      throw new Error(
        "This protocol test is restricted to 127.0.0.1:55433/ilwir_028_capacity_20261105, the dedicated disposable fixture.",
      );
    }
    admin = postgres(DATABASE_URL, { max: 1 });
    joinConnection = postgres(DATABASE_URL, { max: 1 });
    capacityConnection = postgres(DATABASE_URL, { max: 1 });
    observer = postgres(DATABASE_URL, { max: 1 });

    const [database] = await admin<{ name: string }[]>`SELECT current_database() AS name`;
    if (database.name !== "ilwir_028_capacity_20261105") {
      throw new Error(
        "Connected database does not match the dedicated capacity fixture; refusing to modify it.",
      );
    }

    const [existing] = await admin<{
      sessions: string | null;
      participants: string | null;
      lineups: string | null;
      sports: string | null;
      capacity_helper: string | null;
      capacity_trigger: string | null;
    }[]>`
      SELECT to_regclass('public.sessions')::text AS sessions,
             to_regclass('public.session_participants')::text AS participants,
             to_regclass('public.session_lineup_settings')::text AS lineups,
             to_regclass('public.sports')::text AS sports,
             to_regprocedure('public._session_lineup_capacity(text,text,integer,text,jsonb)')::text AS capacity_helper,
             to_regprocedure('public.guard_session_lineup_capacity_update()')::text AS capacity_trigger
    `;
    if (
      existing?.sessions ||
      existing?.participants ||
      existing?.lineups ||
      existing?.sports ||
      existing?.capacity_helper ||
      existing?.capacity_trigger
    ) {
      throw new Error(
        "This test requires the dedicated fixture to have no target tables or capacity functions; refusing to replace existing objects.",
      );
    }
    // The empty-database guard establishes that this suite owns any objects it creates.
    ownsPublicObjects = true;

    const [role] = await admin<{ exists: boolean }[]>`
      SELECT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') AS exists
    `;
    if (!role.exists) {
      await admin.unsafe(`CREATE ROLE authenticated NOLOGIN`);
      createdAuthenticatedRole = true;
    }
    const [authSchema] = await admin<{ exists: boolean }[]>`
      SELECT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = 'auth') AS exists
    `;
    if (!authSchema.exists) {
      await admin.unsafe(`CREATE SCHEMA auth`);
      createdAuthSchema = true;
    }

    const [authUid] = await admin<{ uid: string | null }[]>`
      SELECT to_regprocedure('auth.uid()')::text AS uid
    `;
    if (!authUid?.uid) {
      await admin.unsafe(`
        CREATE FUNCTION auth.uid() RETURNS uuid
        LANGUAGE sql STABLE
        AS $$ SELECT nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
      `);
      createdAuthUid = true;
    }
    const [priorGrants] = await admin<{ schema_usage: boolean; uid_execute: boolean }[]>`
      SELECT has_schema_privilege('authenticated', 'auth', 'USAGE') AS schema_usage,
             has_function_privilege('authenticated', 'auth.uid()', 'EXECUTE') AS uid_execute
    `;
    grantedAuthSchemaUsage = !priorGrants.schema_usage;
    grantedAuthUidExecute = !priorGrants.uid_execute;
    await admin.unsafe(`
      CREATE TABLE public.sessions (
        id uuid PRIMARY KEY,
        host_id uuid NOT NULL,
        capacity integer NOT NULL,
        sport_id uuid,
        play_format text
      );
      CREATE TABLE public.sports (id uuid PRIMARY KEY, name text NOT NULL);
      CREATE TABLE public.session_participants (
        session_id uuid NOT NULL,
        user_id uuid NOT NULL,
        status text NOT NULL
      );
      CREATE TABLE public.session_lineup_settings (
        session_id uuid PRIMARY KEY,
        enabled boolean NOT NULL,
        team_count integer NOT NULL,
        formation text NOT NULL,
        position_limits jsonb NOT NULL
      );
      ALTER TABLE public.sessions ENABLE ROW LEVEL SECURITY;
      CREATE POLICY capacity_test_host_read ON public.sessions
        FOR SELECT TO authenticated USING (host_id = auth.uid());
      CREATE POLICY capacity_test_host_update ON public.sessions
        FOR UPDATE TO authenticated
        USING (host_id = auth.uid())
        WITH CHECK (host_id = auth.uid());
      GRANT SELECT, UPDATE ON public.sessions TO authenticated;
    `);
    if (grantedAuthSchemaUsage) {
      await admin.unsafe(`GRANT USAGE ON SCHEMA auth TO authenticated`);
    }
    if (grantedAuthUidExecute) {
      await admin.unsafe(`GRANT EXECUTE ON FUNCTION auth.uid() TO authenticated`);
    }
    await admin.unsafe(functionSql("_session_lineup_capacity"));
    await admin.unsafe(functionSql("guard_session_lineup_capacity_update"));
    await admin.unsafe(`
      CREATE TRIGGER sessions_lineup_capacity_guard
        BEFORE UPDATE OF capacity ON public.sessions
        FOR EACH ROW EXECUTE FUNCTION public.guard_session_lineup_capacity_update();
    `);
  }, 30_000);

  afterAll(async () => {
    if (admin) {
      try {
        if (ownsPublicObjects) {
          await admin.unsafe(`
            DROP TABLE IF EXISTS public.sessions CASCADE;
            DROP TABLE IF EXISTS public.session_participants CASCADE;
            DROP TABLE IF EXISTS public.session_lineup_settings CASCADE;
            DROP TABLE IF EXISTS public.sports CASCADE;
            DROP FUNCTION IF EXISTS public.guard_session_lineup_capacity_update();
            DROP FUNCTION IF EXISTS public._session_lineup_capacity(text, text, integer, text, jsonb);
          `);
        }
        if (grantedAuthUidExecute) {
          await admin.unsafe(`REVOKE EXECUTE ON FUNCTION auth.uid() FROM authenticated`);
        }
        if (grantedAuthSchemaUsage) {
          await admin.unsafe(`REVOKE USAGE ON SCHEMA auth FROM authenticated`);
        }
        if (createdAuthUid) await admin.unsafe(`DROP FUNCTION IF EXISTS auth.uid()`);
        if (createdAuthSchema) await admin.unsafe(`DROP SCHEMA IF EXISTS auth`);
        if (createdAuthenticatedRole) await admin.unsafe(`DROP ROLE IF EXISTS authenticated`);
      } finally {
        const pools = [admin, joinConnection, capacityConnection, observer].filter(
          (pool): pool is ReturnType<typeof postgres> => Boolean(pool),
        );
        await Promise.allSettled(pools.map((pool) => pool.end()));
      }
    }
  });

  async function seedSession(capacity: number, participants: string[]) {
    const sessionId = randomUUID();
    await admin`INSERT INTO public.sessions (id, host_id, capacity) VALUES (${sessionId}, ${HOST}, ${capacity})`;
    for (const status of participants) {
      await admin`INSERT INTO public.session_participants (session_id, user_id, status)
        VALUES (${sessionId}, ${randomUUID()}, ${status})`;
    }
    return sessionId;
  }

  async function authorizedCapacityUpdate(sessionId: string, capacity: number, waitAtLock?: (pid: number) => void) {
    return capacityConnection.begin(async (tx) => {
      await tx`SET LOCAL ROLE authenticated`;
      await tx`SELECT set_config('request.jwt.claim.sub', ${HOST}, true)`;
      const [backend] = await tx<{ pid: number }[]>`SELECT pg_backend_pid() AS pid`;
      waitAtLock?.(backend.pid);
      await tx`UPDATE public.sessions SET capacity = ${capacity} WHERE id = ${sessionId}`;
      return backend.pid;
    });
  }

  it("serializes an authorized capacity reduction behind a join and preserves every seated player", async () => {
    const sessionId = await seedSession(3, ["joined", "attended"]);
    const joinLocked = deferred<void>();
    const releaseJoin = deferred<void>();
    const joinPromise = joinConnection.begin(async (tx) => {
      await tx`SELECT capacity FROM public.sessions WHERE id = ${sessionId} FOR UPDATE`;
      const [session] = await tx<{ capacity: number }[]>`
        SELECT capacity FROM public.sessions WHERE id = ${sessionId}
      `;
      const [count] = await tx<{ occupied: number }[]>`
        SELECT count(*)::integer AS occupied FROM public.session_participants
         WHERE session_id = ${sessionId} AND status IN ('joined', 'attended')
      `;
      expect(count.occupied).toBe(2);
      expect(count.occupied).toBeLessThan(session.capacity);
      joinLocked.resolve(undefined);
      await releaseJoin.promise;
      await tx`INSERT INTO public.session_participants (session_id, user_id, status)
        VALUES (${sessionId}, ${randomUUID()}, 'joined')`;
    });

    let updatePromise: ReturnType<typeof authorizedCapacityUpdate> | undefined;
    let updatePid: number | undefined;
    try {
      await joinLocked.promise;
      updatePromise = authorizedCapacityUpdate(sessionId, 2, (pid) => {
        updatePid = pid;
      });
      while (updatePid === undefined) await new Promise((done) => setTimeout(done, 5));
      await waitForLock(observer, updatePid);
    } finally {
      releaseJoin.resolve(undefined);
    }

    await joinPromise;
    await expect(updatePromise).rejects.toThrow("CAPACITY_BELOW_OCCUPIED");
    const [row] = await admin<{ capacity: number }[]>`
      SELECT capacity FROM public.sessions WHERE id = ${sessionId}
    `;
    const [count] = await admin<{ occupied: number }[]>`
      SELECT count(*)::integer AS occupied FROM public.session_participants
       WHERE session_id = ${sessionId} AND status IN ('joined', 'attended')
    `;
    expect(row.capacity).toBe(3);
    expect(count.occupied).toBe(3);
  });

  it("serializes a join behind an authorized capacity reduction", async () => {
    const sessionId = await seedSession(3, ["joined", "attended"]);
    const updateWritten = deferred<void>();
    const releaseUpdate = deferred<void>();
    const updaterPid = deferred<number>();
    const updatePromise = capacityConnection.begin(async (tx) => {
      await tx`SET LOCAL ROLE authenticated`;
      await tx`SELECT set_config('request.jwt.claim.sub', ${HOST}, true)`;
      const [backend] = await tx<{ pid: number }[]>`SELECT pg_backend_pid() AS pid`;
      updaterPid.resolve(backend.pid);
      await tx`UPDATE public.sessions SET capacity = 2 WHERE id = ${sessionId}`;
      updateWritten.resolve(undefined);
      await releaseUpdate.promise;
      return backend.pid;
    });

    let joinPromise: Promise<boolean> | undefined;
    let joinPid: number | undefined;
    try {
      await updateWritten.promise;
      joinPromise = joinConnection.begin(async (tx) => {
        const [backend] = await tx<{ pid: number }[]>`SELECT pg_backend_pid() AS pid`;
        joinPid = backend.pid;
        await tx`SELECT capacity FROM public.sessions WHERE id = ${sessionId} FOR UPDATE`;
        const [session] = await tx<{ capacity: number }[]>`
          SELECT capacity FROM public.sessions WHERE id = ${sessionId}
        `;
        const [count] = await tx<{ occupied: number }[]>`
          SELECT count(*)::integer AS occupied FROM public.session_participants
           WHERE session_id = ${sessionId} AND status IN ('joined', 'attended')
        `;
        if (count.occupied >= session.capacity) return false;
        await tx`INSERT INTO public.session_participants (session_id, user_id, status)
          VALUES (${sessionId}, ${randomUUID()}, 'joined')`;
        return true;
      });
      while (joinPid === undefined) await new Promise((done) => setTimeout(done, 5));
      await waitForLock(observer, joinPid);
    } finally {
      releaseUpdate.resolve(undefined);
    }

    const committedUpdaterPid = await updatePromise;
    expect(await updaterPid.promise).toBe(committedUpdaterPid);
    await expect(joinPromise).resolves.toBe(false);
    const [row] = await admin<{ capacity: number }[]>`
      SELECT capacity FROM public.sessions WHERE id = ${sessionId}
    `;
    const [count] = await admin<{ occupied: number }[]>`
      SELECT count(*)::integer AS occupied FROM public.session_participants
       WHERE session_id = ${sessionId} AND status IN ('joined', 'attended')
    `;
    expect(row.capacity).toBe(2);
    expect(count.occupied).toBe(2);
  });
});
