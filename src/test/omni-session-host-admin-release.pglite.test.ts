// @vitest-environment node
// Real committed SQL in a disposable single-connection engine. No live DB,
// provider refund, multi-connection race, or production migration claim.
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";

const SESSION = "11111111-1111-4111-8111-111111111111";
const HOST = "22222222-2222-4222-8222-222222222222";
const PLAYER = "33333333-3333-4333-8333-333333333333";
const FIRST = "44444444-4444-4444-8444-444444444444";
const SECOND = "55555555-5555-4555-8555-555555555555";
const ACTOR = "66666666-6666-4666-8666-666666666666";
const OTHER_SESSION = "77777777-7777-4777-8777-777777777777";
const OTHER_HOST = "88888888-8888-4888-8888-888888888888";
const PLAYER_ROW = "00000000-0000-4000-8000-000000000001";
const FIRST_ROW = "00000000-0000-4000-8000-000000000002";
const SECOND_ROW = "00000000-0000-4000-8000-000000000003";
const PAYMENT = "00000000-0000-4000-8000-000000000004";
const RSVP_AT = "2026-11-25T09:00:00.000Z";
const RELEASE_SIGNATURE =
  "public.release_session_participant_and_promote_waitlist(uuid,uuid,timestamptz,uuid,text)";
const CALL_RELEASE = `SELECT public.release_session_participant_and_promote_waitlist(
  $1::uuid,$2::uuid,$3::timestamptz,$4::uuid,$5::text) AS result`;
const migration = readFileSync(
  "supabase/migrations/20261125090000_omnicommerce_host_admin_release.sql",
  "utf8",
);
const predecessor = readFileSync(
  "supabase/migrations/20261101113000_session_host_seat_safe.sql",
  "utf8",
);
const roleMigration = readFileSync(
  "supabase/migrations/20261022092000_rpc_exposure_d10.sql",
  "utf8",
);

type DatabaseRole = "anon" | "authenticated" | "service_role";
type AppRole =
  | "admin"
  | "super_admin"
  | "store_manager"
  | "tournament_manager"
  | "moderator"
  | "user";
type ParticipantStatus = "joined" | "waitlist" | "left" | "kicked" | "attended";
interface Transition {
  updated: boolean;
  status: ParticipantStatus | null;
  previous_status?: ParticipantStatus;
  promoted_user_id: string | null;
}
interface ParticipantRow {
  id: string;
  session_id: string;
  user_id: string;
  status: ParticipantStatus;
  promoted_at: string | null;
  rsvp_status: string | null;
}
let db: PGlite;

function functionSql(source: string, name: string): string {
  const start = source.indexOf(`CREATE OR REPLACE FUNCTION public.${name}(`);
  const end = source.indexOf("$$;", start);
  if (start < 0 || end <= start) throw new Error(`Missing canonical function ${name}`);
  return source.slice(start, end + 3);
}

async function setClaims(role: DatabaseRole, userId: string | null) {
  await db.query(
    "SELECT set_config('request.jwt.claim.role',$1,false), set_config('request.jwt.claim.sub',$2,false), set_config('request.jwt.claims','',false)",
    [role, userId ?? ""],
  );
}

async function asCaller<T>(
  databaseRole: DatabaseRole,
  userId: string | null,
  work: () => Promise<T>,
  claimedRole: DatabaseRole = databaseRole,
): Promise<T> {
  await setClaims(claimedRole, userId);
  await db.exec(`SET ROLE ${databaseRole}`);
  try {
    return await work();
  } finally {
    await db.exec("RESET ROLE");
    await setClaims("service_role", null);
  }
}

async function assignRole(role: AppRole, userId = ACTOR) {
  await db.query("INSERT INTO public.user_roles(user_id,role) VALUES ($1,$2::public.app_role)", [
    userId,
    role,
  ]);
}

async function seat(
  userId: string,
  status: ParticipantStatus = "joined",
  id: string | null = null,
  sessionId = SESSION,
) {
  await db.query(
    "INSERT INTO public.session_participants(id,session_id,user_id,status,joined_at) VALUES (coalesce($1::uuid,gen_random_uuid()),$2,$3,$4::public.participant_status,'2026-11-01T00:00:00Z')",
    [id, sessionId, userId, status],
  );
}

async function seedWaiters() {
  // Reverse insertion order: the canonical tie-break is joined_at then id.
  await seat(SECOND, "waitlist", SECOND_ROW);
  await seat(FIRST, "waitlist", FIRST_ROW);
}

async function rows() {
  return (
    await db.query<ParticipantRow>(
      "SELECT id::text,session_id::text,user_id::text,status::text,promoted_at::text,rsvp_status FROM public.session_participants ORDER BY session_id,user_id",
    )
  ).rows;
}

async function transition(
  userId: string,
  actorId: string | null,
  action = "host_kick",
  sessionId = SESSION,
): Promise<Transition> {
  // Service JWT identity is not the human actor. Pass the verified actor
  // unchanged as the RPC argument; never substitute the host's UUID.
  return asCaller(
    "service_role",
    null,
    async () =>
      (
        await db.query<{ result: Transition }>(CALL_RELEASE, [
          sessionId,
          userId,
          RSVP_AT,
          actorId,
          action,
        ])
      ).rows[0].result,
  );
}

async function canonicalAdmin(userId: string): Promise<boolean> {
  return asCaller(
    "service_role",
    null,
    async () =>
      (
        await db.query<{ allowed: boolean }>(
          "SELECT public.has_role($1::uuid,'admin'::public.app_role) AS allowed",
          [userId],
        )
      ).rows[0].allowed,
  );
}

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
    CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
    CREATE SCHEMA auth;
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
      SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
    CREATE FUNCTION auth.role() RETURNS text LANGUAGE sql STABLE AS $$
      SELECT nullif(current_setting('request.jwt.claim.role',true),'') $$;
    CREATE TYPE public.app_role AS ENUM ('admin','super_admin','store_manager','tournament_manager','moderator','user');
    CREATE TYPE public.participant_status AS ENUM ('joined','waitlist','left','kicked','attended');
    CREATE TYPE public.session_visibility AS ENUM ('public','private','club','unlisted');
    CREATE TABLE public.user_roles (user_id uuid NOT NULL, role public.app_role NOT NULL, UNIQUE(user_id,role));
    CREATE TABLE public.sessions (
      id uuid PRIMARY KEY, host_id uuid NOT NULL, include_host boolean NOT NULL DEFAULT false,
      capacity integer NOT NULL, status text NOT NULL DEFAULT 'scheduled', end_at timestamptz,
      visibility public.session_visibility DEFAULT 'public', access text DEFAULT 'open',
      club_id uuid, gender text DEFAULT 'any', joins_locked boolean DEFAULT false
    );
    CREATE TABLE public.session_participants (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(), session_id uuid NOT NULL REFERENCES public.sessions(id),
      user_id uuid NOT NULL, status public.participant_status NOT NULL DEFAULT 'joined',
      moderation_status text DEFAULT 'active', joined_at timestamptz NOT NULL DEFAULT now(),
      attended_at timestamptz, promoted_at timestamptz,
      venue_type_at_attended text, weather_tone_at_attended text,
      rsvp_status text, rsvp_eta_min integer, rsvp_at timestamptz,
      UNIQUE(session_id,user_id)
    );
    CREATE TABLE public.attendance_audit_log (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      participant_id uuid NOT NULL REFERENCES public.session_participants(id) ON DELETE CASCADE
    );
    CREATE TABLE public.attendance_qr_challenges (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      participant_id uuid NOT NULL REFERENCES public.session_participants(id) ON DELETE CASCADE
    );
    CREATE TABLE public.participant_payments (
      id uuid PRIMARY KEY, session_id uuid NOT NULL, user_id uuid NOT NULL,
      status text NOT NULL, amount_cents integer NOT NULL
    );
    CREATE TABLE public.payment_refund_events (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(), payment_id uuid NOT NULL REFERENCES public.participant_payments(id),
      amount_cents integer NOT NULL, action text NOT NULL, actor_id uuid NOT NULL, note text
    );
    CREATE TABLE public.profiles (id uuid PRIMARY KEY, gender text, phone text);
    CREATE TABLE public.session_access_requests (session_id uuid, user_id uuid, status text);
    CREATE FUNCTION public.is_session_host(uuid,uuid) RETURNS boolean LANGUAGE sql STABLE AS $$
      SELECT EXISTS(SELECT 1 FROM public.sessions WHERE id=$1 AND host_id=$2) $$;
    GRANT USAGE ON SCHEMA public,auth TO anon,authenticated,service_role;
  `);
  // Execute the real canonical helper, including its caller restrictions,
  // super_admin inheritance, and ACL. No permissive role-check substitute.
  await db.exec(roleMigration);
  await setClaims("service_role", null);
  const guard = readFileSync(
    "supabase/migrations/20260918140000_participant_enrichment_write_once.sql",
    "utf8",
  );
  await db.exec(functionSql(guard, "guard_session_participant_update"));
  await db.exec(`CREATE TRIGGER guard_session_participant_update BEFORE UPDATE ON public.session_participants
    FOR EACH ROW EXECUTE FUNCTION public.guard_session_participant_update()`);
  // This existing snapshot satisfies the predecessor's real guarded-join
  // preflight. These tests do not invoke join_session or stub its authority.
  await db.exec(readFileSync("src/test/fixtures/join_session.live-2026-10-20.sql", "utf8"));
  const promotion = readFileSync(
    "supabase/migrations/20261028130000_waitlist_promotion_prompt.sql",
    "utf8",
  );
  await db.exec(functionSql(promotion, "promote_waitlist"));
  await db.exec(functionSql(promotion, "promote_next_waitlist_player"));
  await db.exec(`CREATE TRIGGER session_participants_promote AFTER DELETE OR UPDATE OF status ON public.session_participants
    FOR EACH ROW EXECUTE FUNCTION public.promote_waitlist()`);
  await db.exec(predecessor);
  await db.exec(migration);
});

beforeEach(async () => {
  await db.exec("RESET ROLE");
  await setClaims("service_role", null);
  await db.exec(`
    SELECT set_config('ilwir.waitlist_promotion_rpc_session','',false);
    SELECT set_config('ilwir.include_host_rpc_session','',false);
    TRUNCATE public.attendance_audit_log,public.attendance_qr_challenges,
      public.session_participants,public.sessions,public.user_roles,
      public.payment_refund_events,public.participant_payments;
    INSERT INTO public.sessions(id,host_id,capacity,status,end_at)
    VALUES ('${SESSION}','${HOST}',3,'scheduled',now()+interval '1 day');
  `);
});
afterAll(async () => {
  await db?.close();
});

describe.sequential("service-only host/admin atomic release", () => {
  it.each(["admin", "super_admin"] as const)(
    "reproduces the predecessor refusal then admits the same real %s actor with one exact promotion",
    async (role) => {
      await assignRole(role);
      await seat(PLAYER, "joined", PLAYER_ROW);
      await seedWaiters();
      expect(await canonicalAdmin(ACTOR)).toBe(true);
      const before = await rows();
      await db.exec(functionSql(predecessor, "release_session_participant_and_promote_waitlist"));
      try {
        await expect(transition(PLAYER, ACTOR)).rejects.toMatchObject({
          code: "42501",
          message: "NOT_SESSION_HOST",
        });
        expect(await rows()).toEqual(before);
      } finally {
        await db.exec(migration);
      }
      // ACTOR is deliberately not HOST and is identical in both calls.
      expect(ACTOR).not.toBe(HOST);
      expect(await transition(PLAYER, ACTOR)).toEqual({
        updated: true,
        previous_status: "joined",
        status: "kicked",
        promoted_user_id: FIRST,
      });
      const after = await rows();
      expect(after.find((row) => row.user_id === PLAYER)).toMatchObject({
        id: PLAYER_ROW,
        status: "kicked",
      });
      expect(after.find((row) => row.user_id === FIRST)?.status).toBe("joined");
      expect(after.find((row) => row.user_id === FIRST)?.promoted_at).not.toBeNull();
      expect(after.find((row) => row.user_id === SECOND)).toMatchObject({
        status: "waitlist",
        promoted_at: null,
      });
      // Capacity is three with multiple spare seats: a duplicated trigger/RPC
      // promotion would incorrectly admit SECOND as well.
      expect(after.filter((row) => row.status === "joined")).toHaveLength(1);
    },
  );

  it.each([null, "user", "store_manager", "tournament_manager", "moderator"] as const)(
    "rejects a nonhost actor with role %s and leaves the roster untouched",
    async (role) => {
      if (role !== null) await assignRole(role);
      await seat(PLAYER, "joined", PLAYER_ROW);
      await seedWaiters();
      expect(await canonicalAdmin(ACTOR)).toBe(false);
      const before = await rows();
      await expect(transition(PLAYER, ACTOR)).rejects.toMatchObject({
        code: "42501",
        message: "NOT_SESSION_HOST",
      });
      expect(await rows()).toEqual(before);
    },
  );

  it("rechecks the actual role after a previously authorized actor loses admin", async () => {
    await assignRole("admin");
    await seat(PLAYER, "joined", PLAYER_ROW);
    expect(await canonicalAdmin(ACTOR)).toBe(true);
    await db.query("DELETE FROM public.user_roles WHERE user_id=$1", [ACTOR]);
    expect(await canonicalAdmin(ACTOR)).toBe(false);
    await expect(transition(PLAYER, ACTOR)).rejects.toMatchObject({ code: "42501" });
    expect((await rows())[0].status).toBe("joined");
  });

  it("retains host authority without granting the host an admin role", async () => {
    await seat(PLAYER, "joined", PLAYER_ROW);
    expect(await canonicalAdmin(HOST)).toBe(false);
    expect(await transition(PLAYER, HOST)).toEqual({
      updated: true,
      previous_status: "joined",
      status: "kicked",
      promoted_user_id: null,
    });
  });

  it("checks the actual session host and never crosses a different host's boundary", async () => {
    await db.query(
      "INSERT INTO public.sessions(id,host_id,capacity,status,end_at) VALUES ($1,$2,3,'scheduled',now()+interval '1 day')",
      [OTHER_SESSION, OTHER_HOST],
    );
    await seat(PLAYER, "joined", PLAYER_ROW, OTHER_SESSION);
    await expect(transition(PLAYER, HOST, "host_kick", OTHER_SESSION)).rejects.toMatchObject({
      code: "42501",
    });
    expect((await rows())[0]).toMatchObject({ session_id: OTHER_SESSION, status: "joined" });
  });

  it("keeps both the function ACL and the explicit service-role check", async () => {
    await assignRole("admin");
    await seat(PLAYER, "joined", PLAYER_ROW);
    for (const role of ["anon", "authenticated", "service_role"] as const) {
      const privileges = await db.query<{ allowed: boolean }>(
        "SELECT has_function_privilege($1,$2,'EXECUTE') AS allowed",
        [role, RELEASE_SIGNATURE],
      );
      expect(privileges.rows[0].allowed).toBe(role === "service_role");
    }
    for (const role of ["anon", "authenticated"] as const) {
      // Even a forged service claim/GUC cannot overcome the real SQL ACL.
      await expect(
        asCaller(
          role,
          ACTOR,
          () => db.query(CALL_RELEASE, [SESSION, PLAYER, RSVP_AT, ACTOR, "host_kick"]),
          "service_role",
        ),
      ).rejects.toMatchObject({ code: "42501" });
    }
    // The database owner can execute past ACLs, but the function body still
    // refuses an authenticated JWT role, even for an actual admin actor.
    await setClaims("authenticated", ACTOR);
    try {
      await expect(
        db.query(CALL_RELEASE, [SESSION, PLAYER, RSVP_AT, ACTOR, "host_kick"]),
      ).rejects.toMatchObject({ code: "42501", message: "SERVICE_ROLE_REQUIRED" });
    } finally {
      await setClaims("service_role", null);
    }
    expect((await rows())[0].status).toBe("joined");
  });

  it("retains the real role helper's anonymous and unrelated-caller restrictions", async () => {
    await assignRole("super_admin");
    const ask = () =>
      db.query<{ allowed: boolean }>(
        "SELECT public.has_role($1::uuid,'admin'::public.app_role) AS allowed",
        [ACTOR],
      );
    expect((await asCaller("anon", null, ask)).rows[0].allowed).toBe(false);
    expect((await asCaller("authenticated", PLAYER, ask)).rows[0].allowed).toBe(false);
    expect((await asCaller("authenticated", ACTOR, ask)).rows[0].allowed).toBe(true);
    expect(await canonicalAdmin(ACTOR)).toBe(true);
  });

  it("rejects a null actor before any participant transition", async () => {
    await seat(PLAYER, "joined", PLAYER_ROW);
    await expect(transition(PLAYER, null)).rejects.toMatchObject({
      code: "42501",
      message: "NOT_SESSION_HOST",
    });
    expect((await rows())[0].status).toBe("joined");
  });

  it.each(["host", "admin", "super_admin"] as const)(
    "refuses removal of the session host by %s",
    async (role) => {
      if (role !== "host") await assignRole(role);
      await seat(HOST, "joined", PLAYER_ROW);
      await expect(transition(HOST, role === "host" ? HOST : ACTOR)).rejects.toMatchObject({
        code: "42501",
        message: "NOT_SESSION_HOST",
      });
      expect((await rows())[0]).toMatchObject({ user_id: HOST, status: "joined" });
    },
  );

  it.each(["admin", "super_admin"] as const)(
    "preserves the existing nonhost %s target policy for that actor's own joined row",
    async (role) => {
      await assignRole(role);
      await seat(ACTOR, "joined", PLAYER_ROW);
      // The application forbids removing the session host. It has no separate
      // nonhost-admin self-target prohibition; retain that exact policy.
      expect(await transition(ACTOR, ACTOR)).toEqual({
        updated: true,
        previous_status: "joined",
        status: "kicked",
        promoted_user_id: null,
      });
      expect((await rows())[0]).toMatchObject({ user_id: ACTOR, status: "kicked" });
    },
  );

  it.each(["host", "admin", "super_admin"] as const)(
    "preserves QR-backed attendance when %s attempts removal",
    async (role) => {
      if (role !== "host") await assignRole(role);
      await seat(PLAYER, "attended", PLAYER_ROW);
      await db.query("INSERT INTO public.attendance_audit_log(participant_id) VALUES ($1)", [
        PLAYER_ROW,
      ]);
      await db.query("INSERT INTO public.attendance_qr_challenges(participant_id) VALUES ($1)", [
        PLAYER_ROW,
      ]);
      await expect(transition(PLAYER, role === "host" ? HOST : ACTOR)).rejects.toMatchObject({
        code: "P0001",
        message: "ATTENDED_PARTICIPANT_CANNOT_BE_REMOVED",
      });
      expect((await rows())[0]).toMatchObject({ id: PLAYER_ROW, status: "attended" });
      expect((await db.query("SELECT * FROM public.attendance_audit_log")).rows).toHaveLength(1);
      expect((await db.query("SELECT * FROM public.attendance_qr_challenges")).rows).toHaveLength(
        1,
      );
    },
  );

  it("does not promote when removing a waitlisted player", async () => {
    await assignRole("admin");
    await seat(PLAYER, "waitlist", PLAYER_ROW);
    await seedWaiters();
    expect(await transition(PLAYER, ACTOR)).toEqual({
      updated: true,
      previous_status: "waitlist",
      status: "kicked",
      promoted_user_id: null,
    });
    expect((await rows()).filter((row) => row.status === "joined")).toHaveLength(0);
  });

  it.each(["left", "kicked"] as const)(
    "returns a truthful unchanged %s receipt without promotion",
    async (status) => {
      await assignRole("admin");
      await seat(PLAYER, status, PLAYER_ROW);
      await seedWaiters();
      const before = await rows();
      expect(await transition(PLAYER, ACTOR)).toEqual({
        updated: false,
        status,
        promoted_user_id: null,
      });
      expect(await rows()).toEqual(before);
    },
  );

  it("returns a missing-target receipt without changing another session's row", async () => {
    await assignRole("admin");
    await db.query(
      "INSERT INTO public.sessions(id,host_id,capacity,status,end_at) VALUES ($1,$2,3,'scheduled',now()+interval '1 day')",
      [OTHER_SESSION, OTHER_HOST],
    );
    await seat(PLAYER, "joined", PLAYER_ROW, OTHER_SESSION);
    const before = await rows();
    expect(await transition(PLAYER, ACTOR)).toEqual({
      updated: false,
      status: null,
      promoted_user_id: null,
    });
    expect(await rows()).toEqual(before);
  });

  it("preserves participant identity and financial records during a paid-player removal", async () => {
    await assignRole("admin");
    await seat(PLAYER, "joined", PLAYER_ROW);
    await db.query("INSERT INTO public.attendance_audit_log(participant_id) VALUES ($1)", [
      PLAYER_ROW,
    ]);
    await db.query("INSERT INTO public.attendance_qr_challenges(participant_id) VALUES ($1)", [
      PLAYER_ROW,
    ]);
    await db.query("INSERT INTO public.participant_payments VALUES ($1,$2,$3,'approved',1200)", [
      PAYMENT,
      SESSION,
      PLAYER,
    ]);
    await db.query(
      "INSERT INTO public.payment_refund_events(payment_id,amount_cents,action,actor_id,note) VALUES ($1,200,'manual_host_refund',$2,'Existing obligation')",
      [PAYMENT, HOST],
    );
    const before = await db.query("SELECT * FROM public.participant_payments ORDER BY id");
    const refunds = await db.query("SELECT * FROM public.payment_refund_events ORDER BY id");
    expect((await transition(PLAYER, ACTOR)).updated).toBe(true);
    expect((await rows())[0]).toMatchObject({ id: PLAYER_ROW, status: "kicked" });
    expect((await db.query("SELECT * FROM public.attendance_audit_log")).rows).toHaveLength(1);
    expect((await db.query("SELECT * FROM public.attendance_qr_challenges")).rows).toHaveLength(1);
    expect((await db.query("SELECT * FROM public.participant_payments ORDER BY id")).rows).toEqual(
      before.rows,
    );
    expect((await db.query("SELECT * FROM public.payment_refund_events ORDER BY id")).rows).toEqual(
      refunds.rows,
    );
  });

  it("counts attended seats before admitting one waiter", async () => {
    await assignRole("admin");
    await db.query("UPDATE public.sessions SET capacity=2 WHERE id=$1", [SESSION]);
    await seat(PLAYER, "joined", PLAYER_ROW);
    await seat(HOST, "attended");
    await seedWaiters();
    expect((await transition(PLAYER, ACTOR)).promoted_user_id).toBe(FIRST);
    const occupied = (await rows()).filter(
      (row) => row.status === "joined" || row.status === "attended",
    );
    expect(occupied).toHaveLength(2);
    expect(occupied.find((row) => row.user_id === HOST)?.status).toBe("attended");
  });

  it.each(["cancelled", "completed", "expired", "missing_end"] as const)(
    "does not promote into a %s session",
    async (state) => {
      await assignRole("admin");
      if (state === "expired")
        await db.query("UPDATE public.sessions SET end_at=now()-interval '1 second' WHERE id=$1", [
          SESSION,
        ]);
      else if (state === "missing_end")
        await db.query("UPDATE public.sessions SET end_at=NULL WHERE id=$1", [SESSION]);
      else await db.query("UPDATE public.sessions SET status=$2 WHERE id=$1", [SESSION, state]);
      await seat(PLAYER, "joined", PLAYER_ROW);
      await seedWaiters();
      expect(await transition(PLAYER, ACTOR)).toEqual({
        updated: true,
        previous_status: "joined",
        status: "kicked",
        promoted_user_id: null,
      });
      expect((await rows()).filter((row) => row.status === "joined")).toHaveLength(0);
    },
  );

  it("rolls back removal when the real promotion update fails", async () => {
    await assignRole("admin");
    await seat(PLAYER, "joined", PLAYER_ROW);
    await seedWaiters();
    await db.exec(`ALTER TABLE public.session_participants ADD CONSTRAINT fixture_reject_promotion
      CHECK (user_id <> '${FIRST}'::uuid OR status = 'waitlist')`);
    const before = await rows();
    try {
      await expect(transition(PLAYER, ACTOR)).rejects.toMatchObject({ code: "23514" });
      expect(await rows()).toEqual(before);
    } finally {
      await db.exec(
        "ALTER TABLE public.session_participants DROP CONSTRAINT fixture_reject_promotion",
      );
    }
  });

  it("preserves self and service actor-binding rules", async () => {
    await assignRole("admin");
    await seat(PLAYER, "joined", PLAYER_ROW);
    await seedWaiters();
    for (const action of ["self_leave", "self_rsvp_out"]) {
      await expect(transition(PLAYER, ACTOR, action)).rejects.toMatchObject({
        code: "42501",
        message: "SESSION_PARTICIPANT_ACTOR_MISMATCH",
      });
    }
    await expect(transition(PLAYER, ACTOR, "system_rsvp_out")).rejects.toMatchObject({
      code: "42501",
      message: "SESSION_PARTICIPANT_ACTOR_INVALID",
    });
    expect(await transition(PLAYER, null, "system_rsvp_out")).toEqual({
      updated: true,
      previous_status: "joined",
      status: "left",
      promoted_user_id: FIRST,
    });
    expect((await rows()).find((row) => row.user_id === PLAYER)?.rsvp_status).toBe("out");
  });

  it("preserves an attended player's seat and attendance during self RSVP-out", async () => {
    await seat(PLAYER, "attended", PLAYER_ROW);
    await seedWaiters();
    expect(await transition(PLAYER, PLAYER, "self_rsvp_out")).toEqual({
      updated: true,
      previous_status: "attended",
      status: "attended",
      promoted_user_id: null,
    });
    expect((await rows()).find((row) => row.user_id === PLAYER)).toMatchObject({
      status: "attended",
      rsvp_status: "out",
    });
    expect((await rows()).filter((row) => row.status === "joined")).toHaveLength(0);
  });

  it("fails closed when canonical role evidence is unavailable", async () => {
    await assignRole("admin");
    await seat(PLAYER, "joined", PLAYER_ROW);
    const before = await rows();
    await db.exec("ALTER TABLE public.user_roles RENAME TO fixture_unavailable_roles");
    // Reissue the same canonical body so this outage check cannot reuse a
    // previously prepared relation plan after the fixture table rename.
    await db.exec(roleMigration);
    try {
      await expect(transition(PLAYER, ACTOR)).rejects.toMatchObject({ code: "42P01" });
      expect(await rows()).toEqual(before);
    } finally {
      await db.exec("ALTER TABLE public.fixture_unavailable_roles RENAME TO user_roles");
      await db.exec(roleMigration);
    }
  });

  it("replays the forward migration without changing data or weakening grants", async () => {
    await seat(PLAYER, "joined", PLAYER_ROW);
    const before = await rows();
    await db.exec(migration);
    await db.exec(migration);
    expect(await rows()).toEqual(before);
    const contract = await db.query<{ prosecdef: boolean; proconfig: string[]; allowed: boolean }>(
      "SELECT prosecdef,proconfig,has_function_privilege('authenticated',oid,'EXECUTE') AS allowed FROM pg_proc WHERE oid=$1::regprocedure",
      [RELEASE_SIGNATURE],
    );
    expect(contract.rows[0]).toMatchObject({ prosecdef: true, allowed: false });
    expect(contract.rows[0].proconfig).toContain('search_path=""');
  });
});
