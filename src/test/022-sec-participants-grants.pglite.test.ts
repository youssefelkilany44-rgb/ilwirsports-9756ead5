/**
 * 022 / lane SEC / T041 — `session_participants` column grants, executed against PGlite.
 *
 * What is REAL: the shipped `participants read relevant` policy body from
 * supabase/migrations/20260603053807_3f530cbf-…sql, the real column set read from
 * src/integrations/supabase/types.ts, the real table-level grant from
 * 20260709231105, and the whole of 20261022095000_session_participants_grants.sql.
 *
 * What is STUBBED: `auth.uid()` reads a session setting; `is_session_host`,
 * `can_view_session` and `has_role` are stand-ins that implement the documented
 * production semantics (host owns the session; a public non-cancelled session's
 * roster is visible to any authenticated caller — the D10-F5 premise; a role row
 * grants the role). PGlite is not Supabase, so the roles are created here.
 *
 * Evidence class: LOCAL_TESTED (PGlite). Not LIVE_DB_PROVEN.
 *
 * The threat model, from d10-security-rls.md D10-F5: the roster is public BY
 * DESIGN, so RLS legitimately hands an authenticated caller other players'
 * participant rows. Row visibility is not column secrecy — those rows also carry
 * `reference_id` (the player's booking reference), `last_payment_id`,
 * `moderation_reason` and `moderated_by`. `session_participants?select=*` is
 * enough to read them. Column grants are the only boundary left once the row is
 * legitimately visible, so this suite pins the ACL, not the RLS.
 */
import { beforeAll, describe, expect, it } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";

const root = join(__dirname, "..", "..");

const POLICY_MIGRATION =
  "supabase/migrations/20260603053807_3f530cbf-6b92-49ae-98d3-e955d6b4cd6d.sql";
const GRANTS_MIGRATION = "supabase/migrations/20261022095000_session_participants_grants.sql";

/** The four fields D10-F5 names: a booking reference, a payment id, and two moderation fields. */
const PRIVATE = [
  "reference_id",
  "last_payment_id",
  "moderation_reason",
  "moderated_by",
] as const;

/** Every other live column — what a participant list is allowed to expose. */
const PUBLIC_COLUMNS = [
  "id",
  "session_id",
  "user_id",
  "status",
  "joined_at",
  "attended_at",
  "confirmed_at",
  "reconfirmed_at",
  "rsvp_at",
  "rsvp_eta_min",
  "rsvp_status",
  "position",
  "moderated_at",
  "moderation_status",
  "venue_type_at_attended",
  "weather_tone_at_attended",
] as const;

const HOST = "11111111-1111-4111-8111-111111111111";
const OTHER = "22222222-2222-4222-8222-222222222222";
const STRANGER = "33333333-3333-4333-8333-333333333333";
const SESSION = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const PARTICIPANT_ROW = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

let db: PGlite;

/** Extract one statement (terminated by `;`) from a migration, by leading text. */
function extractStatement(source: string, startsWith: string): string {
  const at = source.indexOf(startsWith);
  if (at < 0) throw new Error(`statement not found: ${startsWith}`);
  const end = source.indexOf(";", at);
  if (end < 0) throw new Error(`statement not terminated: ${startsWith}`);
  return source.slice(at, end + 1);
}

async function asRole(role: string, uid: string | null, sql: string) {
  await db.exec(`SELECT set_config('test.uid', '${uid ?? ""}', false);`);
  await db.exec(`SET ROLE ${role};`);
  try {
    return await db.query(sql);
  } finally {
    await db.exec(`RESET ROLE;`);
  }
}

/** A select is "refused" when Postgres rejects it for privileges, not for shape. */
async function refused(role: string, uid: string | null, sql: string): Promise<string | null> {
  try {
    await asRole(role, uid, sql);
    return null;
  } catch (e) {
    return e instanceof Error ? e.message : String(e);
  }
}

beforeAll(async () => {
  const policySource = readFileSync(join(root, POLICY_MIGRATION), "utf8");
  const grantsSource = readFileSync(join(root, GRANTS_MIGRATION), "utf8");

  db = new PGlite();
  await db.exec(`
    CREATE ROLE anon;
    CREATE ROLE authenticated;
    CREATE ROLE service_role;
    -- Supabase's service_role carries BYPASSRLS; PGlite does not know that, so
    -- the admin/staff reader would otherwise see an empty roster under RLS.
    ALTER ROLE service_role BYPASSRLS;
    CREATE SCHEMA auth;
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
      SELECT nullif(current_setting('test.uid', true), '')::uuid $$;

    CREATE TYPE public.app_role AS ENUM ('admin','moderator','user','super_admin','store_manager');
    CREATE TYPE public.participant_status AS ENUM ('joined','attended','left','kicked','waitlist');
    CREATE TYPE public.session_visibility AS ENUM ('public','private','club');
    CREATE TYPE public.session_status AS ENUM ('scheduled','live','completed','cancelled','ended');

    CREATE TABLE public.user_roles (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id uuid NOT NULL,
      role public.app_role NOT NULL
    );

    CREATE TABLE public.sessions (
      id uuid PRIMARY KEY,
      host_id uuid NOT NULL,
      visibility public.session_visibility NOT NULL DEFAULT 'public',
      status public.session_status NOT NULL DEFAULT 'scheduled'
    );

    -- The full live column set, in types.ts order.
    CREATE TABLE public.session_participants (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      session_id uuid NOT NULL REFERENCES public.sessions(id),
      user_id uuid NOT NULL,
      status public.participant_status NOT NULL DEFAULT 'joined',
      joined_at timestamptz NOT NULL DEFAULT now(),
      attended_at timestamptz,
      confirmed_at timestamptz,
      reconfirmed_at timestamptz,
      rsvp_at timestamptz,
      rsvp_eta_min integer,
      rsvp_status text NOT NULL DEFAULT 'none',
      position text,
      moderated_at timestamptz,
      moderation_status text NOT NULL DEFAULT 'active',
      last_payment_id text,
      moderated_by uuid,
      moderation_reason text,
      reference_id text,
      venue_type_at_attended text,
      weather_tone_at_attended text
    );

    -- Stand-ins for the three production predicates the shipped policy calls.
    -- All three are SECURITY DEFINER SET search_path = public in production
    -- (20260511220249, 20260603053807, 20260510100008) and must be here too, or
    -- the caller's own lack of a sessions/user_roles grant would fail the read
    -- before the policy predicate is ever evaluated.
    CREATE FUNCTION public.is_session_host(_session_id uuid, _user_id uuid)
    RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
      SELECT EXISTS (SELECT 1 FROM public.sessions s
                     WHERE s.id = _session_id AND s.host_id = _user_id) $$;

    -- D10-F5's premise: the roster of a public, non-cancelled session is visible
    -- to any authenticated caller. That is what makes a column ACL necessary.
    CREATE FUNCTION public.can_view_session(_session_id uuid, _user_id uuid)
    RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
      SELECT EXISTS (SELECT 1 FROM public.sessions s
                     WHERE s.id = _session_id
                       AND s.visibility = 'public'::public.session_visibility
                       AND s.status <> 'cancelled'::public.session_status) $$;

    CREATE FUNCTION public.has_role(_user_id uuid, _role public.app_role)
    RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
      SELECT EXISTS (SELECT 1 FROM public.user_roles r
                     WHERE r.user_id = _user_id AND r.role = _role) $$;
  `);

  // The shipped policy, verbatim — not a paraphrase.
  await db.exec(extractStatement(policySource, 'CREATE POLICY "participants read relevant"'));
  await db.exec(`ALTER TABLE public.session_participants ENABLE ROW LEVEL SECURITY;`);

  // The pre-state T041 inherits: 20260709231105 granted the whole table.
  await db.exec(`
    GRANT SELECT, INSERT, UPDATE, DELETE ON public.session_participants TO authenticated;
    GRANT ALL ON public.session_participants TO service_role;
  `);

  await db.exec(`
    INSERT INTO public.sessions(id, host_id) VALUES ('${SESSION}', '${HOST}');
    INSERT INTO public.session_participants(
      id, session_id, user_id, status, joined_at, reference_id, last_payment_id,
      moderation_status, moderation_reason, moderated_by)
    VALUES ('${PARTICIPANT_ROW}', '${SESSION}', '${OTHER}', 'joined', now(),
            'BOOK-REF-7714', 'pay_01HZX9K2', 'blocked', 'Repeated no-shows', '${HOST}');
  `);

  await db.exec(grantsSource);
});

describe("T041 session_participants column grants — PGlite", () => {
  it("refuses authenticated a direct read of every one of the four private fields", async () => {
    for (const col of PRIVATE) {
      const err = await refused("authenticated", STRANGER, `SELECT ${col} FROM public.session_participants`);
      expect(err, `${col} must be unreadable to authenticated`).toMatch(
        /permission denied/i,
      );
    }
  });

  it("refuses the D10-F5 repro: session_participants?select=*", async () => {
    const err = await refused(
      "authenticated",
      STRANGER,
      "SELECT * FROM public.session_participants",
    );
    expect(err, "select=* must be refused, not silently widened").toMatch(/permission denied/i);
  });

  it("still lets authenticated read the roster columns the participant list needs", async () => {
    // A stranger who can merely VIEW the session — the D10-F5 caller. The row is
    // legitimately visible; only the four fields must be gone.
    const { rows } = await asRole(
      "authenticated",
      STRANGER,
      `SELECT ${PUBLIC_COLUMNS.join(", ")} FROM public.session_participants`,
    );
    expect(rows).toHaveLength(1);
    const row = rows[0] as Record<string, unknown>;
    expect(row.user_id).toBe(OTHER);
    expect(row.status).toBe("joined");
    // moderation_status stays readable on purpose: it drives the participant's
    // own realtime "your access was revoked" toast and is not one of the four.
    expect(row.moderation_status).toBe("blocked");
    for (const col of PRIVATE) {
      expect(row, `${col} must not be in the granted projection`).not.toHaveProperty(col);
    }
  });

  it("leaves no table-wide SELECT behind for anon or authenticated", async () => {
    for (const role of ["anon", "authenticated"]) {
      const { rows } = await db.query<{ has: boolean }>(
        `SELECT has_table_privilege($1, 'public.session_participants', 'SELECT') AS has`,
        [role],
      );
      expect(rows[0].has, `${role} must not hold a table-wide SELECT`).toBe(false);
    }
  });

  it("refuses anon entirely — anon never held a grant on this table", async () => {
    const err = await refused("anon", null, "SELECT id FROM public.session_participants");
    expect(err).toMatch(/permission denied/i);
  });

  it("keeps every column readable to service_role, so the admin paths are untouched", async () => {
    const { rows } = await asRole(
      "service_role",
      null,
      `SELECT ${PRIVATE.join(", ")} FROM public.session_participants`,
    );
    expect(rows).toHaveLength(1);
    const row = rows[0] as Record<string, unknown>;
    expect(row.reference_id).toBe("BOOK-REF-7714");
    expect(row.last_payment_id).toBe("pay_01HZX9K2");
    expect(row.moderation_reason).toBe("Repeated no-shows");
    expect(row.moderated_by).toBe(HOST);
  });

  it("leaves UPDATE and DELETE exactly as 20260709231105 left them", async () => {
    // T041 is a column-ACL change. A blanket REVOKE that also took the write
    // grants would break host-ops; assert they survive.
    const { rows } = await db.query<{ p: string; has: boolean }>(
      `SELECT privilege AS p, has_table_privilege('authenticated', 'public.session_participants', privilege) AS has
       FROM unnest(ARRAY['UPDATE','DELETE']) AS privilege`,
    );
    for (const r of rows) {
      expect(r.has, `authenticated must still hold ${r.p}`).toBe(true);
    }
  });
});

describe("T041 migration re-run safety", () => {
  const grantsSource = readFileSync(join(root, GRANTS_MIGRATION), "utf8");

  it("re-applies cleanly once the narrowing is already in place, and keeps the private fields refused", async () => {
    await expect(db.exec(grantsSource)).resolves.toBeDefined();
    const refusal = await refused("authenticated", OTHER, `SELECT moderation_reason FROM public.session_participants`);
    expect(refusal).toMatch(/permission denied/i);
  });

  it("fails closed when a private column is readable but the table-wide narrowing is already gone", async () => {
    await db.exec(`GRANT SELECT (reference_id) ON public.session_participants TO authenticated;`);
    try {
      await expect(db.exec(grantsSource)).rejects.toThrow(/private participant column is still readable/);
    } finally {
      await db.exec("ROLLBACK;").catch(() => undefined);
      await db.exec(`REVOKE SELECT (reference_id) ON public.session_participants FROM authenticated;`);
    }
    expect(await refused("authenticated", OTHER, `SELECT reference_id FROM public.session_participants`)).toMatch(
      /permission denied/i,
    );
  });

  it("carries the REALTIME CHECK REQUIRED marker for Phase D", () => {
    expect(grantsSource).toMatch(/REALTIME CHECK REQUIRED in Phase D/);
  });
});

describe("T041 session_participants_host view — the host-scoped door", () => {
  it("gives the host the four private fields for their own session", async () => {
    const { rows } = await asRole(
      "authenticated",
      HOST,
      "SELECT reference_id, last_payment_id, moderation_reason, moderated_by FROM public.session_participants_host",
    );
    expect(rows).toHaveLength(1);
    const row = rows[0] as Record<string, unknown>;
    expect(row.reference_id).toBe("BOOK-REF-7714");
    expect(row.moderated_by).toBe(HOST);
  });

  it("gives a mere viewer of the session nothing at all", async () => {
    const { rows } = await asRole(
      "authenticated",
      STRANGER,
      "SELECT reference_id FROM public.session_participants_host",
    );
    expect(rows).toHaveLength(0);
  });

  it("gives a participant of the session nothing — the roster is not the host view", async () => {
    const { rows } = await asRole(
      "authenticated",
      OTHER,
      "SELECT reference_id FROM public.session_participants_host",
    );
    expect(rows).toHaveLength(0);
  });

  it("is not readable by anon", async () => {
    const err = await refused("anon", null, "SELECT id FROM public.session_participants_host");
    expect(err).toMatch(/permission denied/i);
  });

  it("exposes exactly the base table's live columns — sp.* expands at creation time", async () => {
    // `SELECT sp.*` in the view body freezes the column list at creation. A
    // column added later would be invisible to the host until the migration is
    // re-run, so pin the two sets equal rather than trusting it.
    const base = await db.query<{ attname: string }>(
      `SELECT a.attname FROM pg_attribute a
       WHERE a.attrelid = 'public.session_participants'::regclass
         AND a.attnum > 0 AND NOT a.attisdropped ORDER BY a.attnum`,
    );
    const view = await db.query<{ attname: string }>(
      `SELECT a.attname FROM pg_attribute a
       WHERE a.attrelid = 'public.session_participants_host'::regclass
         AND a.attnum > 0 AND NOT a.attisdropped ORDER BY a.attnum`,
    );
    expect(view.rows.map((r) => r.attname)).toEqual(base.rows.map((r) => r.attname));
    expect(view.rows).toHaveLength(20);
  });
});

// ---------------------------------------------------------------------------
// The other half of the job: a column REVOKE is only safe if no authenticated
// client still asks for the column. Selecting an ungranted column makes Postgres
// reject the WHOLE query ("permission denied for table session_participants"),
// which silently breaks every feature on that code path — the same trap the
// `profiles` allowlist documented after the AI-recommendations `country` bug
// (37 errors in 3 hours for real signed-in users).
//
// Service-role clients hold ALL columns and are intentionally excluded.
// ---------------------------------------------------------------------------

/** Matches: `<client>.from("session_participants").select(...) — supporting multiline literals. */

function walk(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir)) {
    if (entry === "node_modules" || entry === "test" || entry === "__tests__") continue;
    const p = join(dir, entry);
    const s = statSync(p);
    if (s.isDirectory()) walk(p, out);
    else if (/\.(ts|tsx)$/.test(p)) out.push(p);
  }
  return out;
}

/** `<client>.from("session_participants").select("<cols>")` — multiline literals included. */
const SELECT_RE =
  /(\w+)\s*\.from\(["']session_participants["']\)\s*\.select\(\s*["'`]([\s\S]*?)["'`]/g;

describe("T041 client selects — no authenticated read asks for a revoked column", () => {
  it("no non-service client selects reference_id, last_payment_id, moderation_reason or moderated_by", () => {
    const rootDir = join(__dirname, "..", "..");
    const offenders: { file: string; line: number; client: string; column: string }[] = [];

    for (const file of walk(join(rootDir, "src"))) {
      const src = readFileSync(file, "utf8");
      for (const m of src.matchAll(SELECT_RE)) {
        const client = m[1];
        // Service-role clients legitimately read every column.
        if (/admin$/i.test(client) || /service/i.test(client) || /supabaseAdmin/i.test(client)) continue;
        const rawCols = m[2].replace(/\s+/g, " ").trim();
        for (const col of rawCols.split(",").map((c) => c.trim()).filter(Boolean)) {
          const bare = col.replace(/\s+.*$/, "").replace(/:.*$/, ""); // drop aliases / joins
          if (bare === "*") {
            offenders.push({
              file: file.slice(rootDir.length + 1).replace(/\\/g, "/"),
              line: src.slice(0, m.index).split("\n").length,
              client,
              column: "*",
            });
          } else if ((PRIVATE as readonly string[]).includes(bare)) {
            offenders.push({
              file: file.slice(rootDir.length + 1).replace(/\\/g, "/"),
              line: src.slice(0, m.index).split("\n").length,
              client,
              column: bare,
            });
          }
        }
      }
    }

    // No caller may read a revoked column. There was one — the SE-owned
    // payments console at src/lib/payments-flow.functions.ts:851 — pinned here
    // as a documented exception while lane SE still owned the file. Lane SE has
    // moved it to session_participants_host, so the list must now be EMPTY and
    // the exception is gone. A second offender fails here instead of shipping.
    const unexpected = offenders;
    expect(
      unexpected,
      unexpected.map((o) => `${o.file}:${o.line} (${o.client}) reads ${o.column}`).join("\n"),
    ).toEqual([]);
  });

  it("flags a dynamic .select() on the table rather than skipping it silently", () => {
    // The regex above only sees literal selects. A computed column list would
    // slip past it, so assert there is none.
    const rootDir = join(__dirname, "..", "..");
    const dynamic: string[] = [];
    for (const file of walk(join(rootDir, "src"))) {
      const src = readFileSync(file, "utf8");
      const re = /\.from\(["']session_participants["']\)\s*\.select\(/g;
      for (const m of src.matchAll(re)) {
        const after = src.slice(m.index + m[0].length);
        if (!/^\s*["'`]/.test(after)) {
          dynamic.push(`${file.slice(rootDir.length + 1).replace(/\\/g, "/")} (computed select)`);
        }
      }
    }
    expect(dynamic, dynamic.join("\n")).toEqual([]);
  });
});

