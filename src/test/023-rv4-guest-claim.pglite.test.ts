/* eslint-disable @typescript-eslint/no-explicit-any -- PGlite is loaded from whichever node_modules copy exists, so its type is not importable here */
/**
 * RV4 — guest review claim, executed against PGlite.
 *
 * Owner decision D2/D12: a guest who posted a review with an email that belongs to an account which
 * JOINED the session can prove control of that address and turn the guest review into a member
 * review. The claim is gated on the hashed email (never a raw address), on an unguessable claim token
 * tied to the browser that posted the review, on the session being public, and on the account holding
 * a `joined` participant row.
 *
 * Proves:
 * - a guest review stores no attendance and no XP (the row is `guest`, `reviewer_id IS NULL`);
 * - the eligible account converts it to `member`, clears every guest identity column, keeps `pending`;
 * - a second claim by the same account is a no-op (one row, one claim, no extra XP);
 * - a different account, a wrong email hash, a wrong claim token, a waitlisted player, the host, a
 *   non-public session and an already-reviewed account are all refused with the SAME code, so a
 *   caller cannot tell an unknown email from a known-but-ineligible one;
 * - the claim never sets verified_attendance and never writes session_participants;
 * - anon and authenticated cannot execute the claim function (service_role only).
 */
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const root = join(__dirname, "..", "..");
const REVIEWS_MIGRATION = "supabase/migrations/20261022097000_session_reviews.sql";
const CLAIMS_MIGRATION = "supabase/migrations/20261026160000_session_attendance_claims.sql";
const CLAIM_MIGRATION = "supabase/migrations/20261026170000_guest_review_claim.sql";
const ATTENDED_CLAIM_MIGRATION = "supabase/migrations/20261102020500_guest_review_attended_eligibility.sql";
const XP_MIGRATION = "supabase/migrations/20260512084657_2b18b425-64d1-4dba-bef0-23168a40d0a9.sql";
const ROLE_MIGRATION = "supabase/migrations/20261022092000_rpc_exposure_d10.sql";

const reviewsSql = readFileSync(join(root, REVIEWS_MIGRATION), "utf8");
const claimsSql = readFileSync(join(root, CLAIMS_MIGRATION), "utf8");
const claimSql = readFileSync(join(root, CLAIM_MIGRATION), "utf8");
const attendedClaimSql = readFileSync(join(root, ATTENDED_CLAIM_MIGRATION), "utf8");
const xpSql = readFileSync(join(root, XP_MIGRATION), "utf8");
const roleSql = readFileSync(join(root, ROLE_MIGRATION), "utf8");

function extractFunction(source: string, name: string): string {
  const match = source.match(
    new RegExp(`CREATE OR REPLACE FUNCTION public\\.${name}\\b[\\s\\S]*?\\$\\$;`),
  );
  if (!match) throw new Error(`function ${name} not found`);
  return match[0];
}

/**
 * PGlite is not installed in every worktree (it lives in the coordinator's node_modules copies).
 * A computed specifier keeps Vite from resolving it at transform time, so the suite can find the
 * package wherever this repo's node_modules actually is.
 */
async function loadPGlite(): Promise<any> {
  const roots = [
    join(root, "node_modules"),
    join(root, "..", "node_modules"),
    join(root, "..", "phase-c-release", "node_modules"),
    join(root, "..", "pc-coordinate-1027", "node_modules"),
  ];
  for (const dir of roots) {
    const entry = join(dir, "@electric-sql", "pglite", "dist", "index.js");
    try {
      const mod = await import(pathToFileURL(entry).href);
      if (mod?.PGlite) return mod.PGlite;
    } catch {
      // try the next root
    }
  }
  throw new Error("pglite_not_available");
}

const HOST = "11111111-1111-4111-8111-111111111111";
const MEMBER = "22222222-2222-4222-8222-222222222222";
const WAITLISTED = "33333333-3333-4333-8333-333333333333";
const OTHER = "44444444-4444-4444-8444-444444444444";
const SESSION_PUBLIC = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const SESSION_PRIVATE = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const SESSION_WAIT = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const SESSION_DUP = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
const SESSION_UNLISTED = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee";

/** The labels deployed on public.session_visibility (docs/db-dump, src/integrations/supabase/types.ts). */
const DEPLOYED_VISIBILITY_LABELS = ["public", "private", "club", "unlisted"];

const GUEST_EMAIL = "Guest.Player@Example.com";
const CLAIM_TOKEN = "claim-token-0123456789abcdef0123456789abcdef";

let db: any;

function sha256(value: string): string {
  return createHash("sha256").update(value.trim().toLowerCase(), "utf8").digest("hex");
}

async function asActor(userId: string | null, role = "authenticated") {
  await db.exec("RESET ROLE;");
  await db.query("SELECT set_config('test.uid', $1, false)", [userId ?? ""]);
  await db.exec(`SET ROLE ${role};`);
}

async function createGuestReview(
  sessionId: string,
  { email = GUEST_EMAIL, token = CLAIM_TOKEN, ip = "203.0.113.10" } = {},
): Promise<{ id: string; emailHash: string; tokenHash: string }> {
  await asActor(null, "service_role");
  const emailHash = sha256(email);
  const tokenHash = sha256(token);
  const { rows } = await db.query(
    `SELECT public.submit_guest_session_review(
       $1::uuid, 4, ARRAY['friendly']::text[], 'Good game, well run.', true, 'Tariq', $2::text, $3::text, $4::text
     ) AS id`,
    [sessionId, emailHash, sha256(ip), tokenHash],
  );
  return { id: rows[0].id, emailHash, tokenHash };
}

async function claim(
  reviewId: string,
  userId: string,
  emailHash: string,
  tokenHash: string,
): Promise<void> {
  await asActor(null, "service_role");
  await db.query(
    `SELECT public.claim_guest_session_review($1::uuid, $2::uuid, $3::text, $4::text)`,
    [reviewId, userId, emailHash, tokenHash],
  );
}

async function readReview(id: string) {
  await db.exec("RESET ROLE;");
  const { rows } = await db.query(
    `SELECT reviewer_id, reviewer_kind, status, verified_attendance,
            guest_name, guest_email_hash, ip_hash, claim_token_hash
       FROM public.session_reviews WHERE id = $1::uuid`,
    [id],
  );
  return rows[0];
}

async function countRows(sql: string, params: unknown[] = []): Promise<number> {
  await db.exec("RESET ROLE;");
  const { rows } = await db.query(sql, params);
  return rows[0].count;
}

beforeAll(async () => {
  const PGlite = await loadPGlite();
  db = new PGlite();
  await db.exec(`
    CREATE ROLE anon;
    CREATE ROLE authenticated;
    CREATE ROLE service_role;
    CREATE SCHEMA auth;
    CREATE OR REPLACE FUNCTION auth.uid() RETURNS uuid
      LANGUAGE sql STABLE AS $$ SELECT NULLIF(current_setting('test.uid', true), '')::uuid $$;
    CREATE TABLE auth.users (id uuid PRIMARY KEY);
    CREATE TYPE public.app_role AS ENUM ('admin','super_admin','moderator','store_manager','tournament_manager','user');
    CREATE TYPE public.session_visibility AS ENUM ('public','private','club','unlisted');
    CREATE TYPE public.xp_reason AS ENUM (
      'session_joined','session_attended','session_hosted','mvp','prayer','streak_bonus','manual',
      'review_submitted','review_attendance','boost_bonus'
    );
    CREATE TABLE public.user_roles (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL, role public.app_role NOT NULL);
    CREATE TABLE public.sessions (
      id uuid PRIMARY KEY,
      host_id uuid NOT NULL,
      end_at timestamptz NOT NULL,
      visibility public.session_visibility NOT NULL DEFAULT 'public',
      fee_cents integer NOT NULL DEFAULT 0
    );
    CREATE TABLE public.session_participants (
      session_id uuid NOT NULL, user_id uuid NOT NULL, status text NOT NULL,
      attended_at timestamptz, PRIMARY KEY (session_id, user_id)
    );
    CREATE TABLE public.xp_events (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL, amount integer NOT NULL CHECK (amount <> 0),
      reason public.xp_reason NOT NULL, ref_type text, ref_id uuid, metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
      created_at timestamptz NOT NULL DEFAULT now()
    );
    CREATE UNIQUE INDEX xp_events_dedupe_idx ON public.xp_events (user_id, reason, ref_type, ref_id) WHERE ref_id IS NOT NULL;
    CREATE TABLE public.reward_points_ledger (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL, delta integer NOT NULL,
      source text NOT NULL, ref_type text, ref_id uuid,
      metadata jsonb NOT NULL DEFAULT '{}'::jsonb, created_at timestamptz NOT NULL DEFAULT now()
    );
    CREATE TABLE public.participant_payments (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(), session_id uuid NOT NULL, user_id uuid NOT NULL, status text NOT NULL
    );
    CREATE TABLE public.admin_audit_log (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(), actor_id uuid NOT NULL, action text NOT NULL,
      resource_type text NOT NULL, resource_id text NOT NULL, metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
      created_at timestamptz NOT NULL DEFAULT now()
    );
    CREATE OR REPLACE FUNCTION public.is_session_host(_session_id uuid, _user_id uuid)
      RETURNS boolean LANGUAGE sql STABLE AS $$
        SELECT EXISTS (SELECT 1 FROM public.sessions AS s WHERE s.id = _session_id AND s.host_id = _user_id)
      $$;
  `);
  await db.exec(extractFunction(roleSql, "has_role"));
  await db.exec(extractFunction(xpSql, "award_xp"));
  await db.exec(reviewsSql);
  // The real review-attendance entry point, so "no attendance, no XP" is proved against the shipped rule.
  await db.exec(claimsSql);
  await db.exec(claimSql);
  await db.exec(attendedClaimSql);
});

beforeEach(async () => {
  await db.exec("RESET ROLE;");
  await db.exec(`
    DELETE FROM public.xp_events;
    DELETE FROM public.reward_points_ledger;
    DELETE FROM public.participant_payments;
    DELETE FROM public.admin_audit_log;
    DELETE FROM public.session_review_reports;
    DELETE FROM public.session_attendance_claims;
    DELETE FROM public.session_reviews;
    DELETE FROM public.session_participants;
    DELETE FROM public.sessions;
    DELETE FROM public.user_roles;
    DELETE FROM auth.users;
    INSERT INTO auth.users (id) VALUES ('${HOST}'), ('${MEMBER}'), ('${WAITLISTED}'), ('${OTHER}');
    INSERT INTO public.user_roles (user_id, role) VALUES
      ('${HOST}', 'user'), ('${MEMBER}', 'user'), ('${WAITLISTED}', 'user'), ('${OTHER}', 'user');
    INSERT INTO public.sessions (id, host_id, end_at, visibility) VALUES
      ('${SESSION_PUBLIC}', '${HOST}', now() - interval '1 day', 'public'),
      ('${SESSION_PRIVATE}', '${HOST}', now() - interval '1 day', 'private'),
      ('${SESSION_WAIT}', '${HOST}', now() - interval '1 day', 'public'),
      ('${SESSION_DUP}', '${HOST}', now() - interval '1 day', 'public');
    INSERT INTO public.session_participants (session_id, user_id, status, attended_at) VALUES
      ('${SESSION_PUBLIC}', '${MEMBER}', 'joined', NULL),
      ('${SESSION_WAIT}', '${WAITLISTED}', 'waitlist', NULL),
      ('${SESSION_DUP}', '${OTHER}', 'joined', NULL);
  `);
});

describe("RV4 fixture schema", () => {
  it("models sessions.visibility with the deployed public enum", async () => {
    const { rows } = await db.query(`
      SELECT n.nspname, t.typname, t.typtype
        FROM pg_catalog.pg_attribute AS a
        JOIN pg_catalog.pg_type AS t ON t.oid = a.atttypid
        JOIN pg_catalog.pg_namespace AS n ON n.oid = t.typnamespace
       WHERE a.attrelid = 'public.sessions'::regclass
         AND a.attname = 'visibility'
         AND NOT a.attisdropped
    `);
    expect(rows).toEqual([
      { nspname: "public", typname: "session_visibility", typtype: "e" },
    ]);
  });

  it("executes the real claim visibility guard against the enum-backed column", async () => {
    const { id, emailHash, tokenHash } = await createGuestReview(SESSION_PUBLIC);

    await expect(claim(id, MEMBER, emailHash, tokenHash)).resolves.toBeUndefined();
  });
});

describe("RV4 — a guest review is a guest record: no attendance, no XP", () => {
  it("stores the guest review as guest with no reviewer, and creates no claim and no XP", async () => {
    const { id } = await createGuestReview(SESSION_PUBLIC);

    expect(await readReview(id)).toMatchObject({
      reviewer_id: null,
      reviewer_kind: "guest",
      verified_attendance: false,
      status: "pending",
    });
    expect(
      await countRows(`SELECT count(*)::integer AS count FROM public.session_attendance_claims`),
    ).toBe(0);
    expect(await countRows(`SELECT count(*)::integer AS count FROM public.xp_events`)).toBe(0);
    expect(
      await countRows(
        `SELECT count(*)::integer AS count FROM public.session_participants
          WHERE session_id = $1::uuid AND status = 'attended'`,
        [SESSION_PUBLIC],
      ),
    ).toBe(0);
  });

  it("stores the claim token only as a SHA-256 hash, and the plain address never reaches the row", async () => {
    const { id, tokenHash } = await createGuestReview(SESSION_PUBLIC);
    const row = await readReview(id);
    expect(row.claim_token_hash).toBe(tokenHash);
    expect(JSON.stringify(row)).not.toContain("@");
    expect(JSON.stringify(row)).not.toContain(CLAIM_TOKEN);
  });
});

describe("RV4 — an eligible invited guest claims their review exactly once", () => {
  it("allows an already attended player to claim without changing attendance or granting XP", async () => {
    await db.exec("RESET ROLE;");
    await db.query(
      `UPDATE public.session_participants SET status = 'attended', attended_at = '2026-01-01T00:00:00Z'
        WHERE session_id = $1::uuid AND user_id = $2::uuid`,
      [SESSION_PUBLIC, MEMBER],
    );
    const { id, emailHash, tokenHash } = await createGuestReview(SESSION_PUBLIC);

    await claim(id, MEMBER, emailHash, tokenHash);

    expect(await readReview(id)).toMatchObject({ reviewer_id: MEMBER, reviewer_kind: "member", status: "pending", verified_attendance: false });
    expect(await countRows(
      `SELECT count(*)::integer AS count FROM public.session_participants
        WHERE session_id = $1::uuid AND user_id = $2::uuid AND status = 'attended'
          AND attended_at = '2026-01-01T00:00:00Z'::timestamptz`,
      [SESSION_PUBLIC, MEMBER],
    )).toBe(1);
    expect(await countRows(`SELECT count(*)::integer AS count FROM public.xp_events`)).toBe(0);

    await db.exec("RESET ROLE;");
    await db.query(`UPDATE public.session_reviews SET status = 'visible' WHERE id = $1::uuid`, [id]);
    expect(await countRows(
      `SELECT count(*)::integer AS count FROM public.xp_events WHERE reason = 'review_attendance'`,
    )).toBe(0);
  });

  it("still refuses an attended player who presents the wrong claim token", async () => {
    await db.exec("RESET ROLE;");
    await db.query(
      `UPDATE public.session_participants SET status = 'attended', attended_at = now()
        WHERE session_id = $1::uuid AND user_id = $2::uuid`,
      [SESSION_PUBLIC, MEMBER],
    );
    const { id, emailHash } = await createGuestReview(SESSION_PUBLIC);

    await expect(claim(id, MEMBER, emailHash, sha256("a-different-browser-token"))).rejects.toThrow(/claim_refused/);
    expect(await readReview(id)).toMatchObject({ reviewer_id: null, reviewer_kind: "guest" });
  });

  it("refuses an attended status without a recorded check-in timestamp", async () => {
    await db.exec("RESET ROLE;");
    await db.query(
      `UPDATE public.session_participants SET status = 'attended', attended_at = NULL
        WHERE session_id = $1::uuid AND user_id = $2::uuid`,
      [SESSION_PUBLIC, MEMBER],
    );
    const { id, emailHash, tokenHash } = await createGuestReview(SESSION_PUBLIC);
    await expect(claim(id, MEMBER, emailHash, tokenHash)).rejects.toThrow(/claim_refused/);
    expect(await readReview(id)).toMatchObject({ reviewer_id: null, reviewer_kind: "guest" });
  });

  it("converts the guest row into a member review for the verified joined account and clears guest identity", async () => {
    const { id, emailHash, tokenHash } = await createGuestReview(SESSION_PUBLIC);

    await claim(id, MEMBER, emailHash, tokenHash);

    const row = await readReview(id);
    expect(row).toMatchObject({
      reviewer_id: MEMBER,
      reviewer_kind: "member",
      status: "pending",
      verified_attendance: false,
      guest_name: null,
      guest_email_hash: null,
      ip_hash: null,
      claim_token_hash: null,
    });
  });

  it("never grants XP and never writes session_participants while the claimed review is still pending", async () => {
    const { id, emailHash, tokenHash } = await createGuestReview(SESSION_PUBLIC);
    await claim(id, MEMBER, emailHash, tokenHash);

    expect(await countRows(`SELECT count(*)::integer AS count FROM public.xp_events`)).toBe(0);
    expect(
      await countRows(
        `SELECT count(*)::integer AS count FROM public.session_participants
          WHERE session_id = $1::uuid AND (status <> 'joined' OR attended_at IS NOT NULL)`,
        [SESSION_PUBLIC],
      ),
    ).toBe(0);
  });

  it("is idempotent: the same account claiming twice keeps one review and one claim", async () => {
    const { id, emailHash, tokenHash } = await createGuestReview(SESSION_PUBLIC);
    await claim(id, MEMBER, emailHash, tokenHash);
    await claim(id, MEMBER, emailHash, tokenHash);

    expect(
      await countRows(
        `SELECT count(*)::integer AS count FROM public.session_reviews WHERE session_id = $1::uuid`,
        [SESSION_PUBLIC],
      ),
    ).toBe(1);
    expect(
      await countRows(`SELECT count(*)::integer AS count FROM public.session_attendance_claims`),
    ).toBe(1);
    expect(await readReview(id)).toMatchObject({ reviewer_id: MEMBER, reviewer_kind: "member" });
  });
});

describe("RV4 — every refusal is the same code (no user enumeration)", () => {
  const REFUSED = /claim_refused/;

  it("refuses a second account claiming an already-claimed review", async () => {
    const { id, emailHash, tokenHash } = await createGuestReview(SESSION_PUBLIC);
    await claim(id, MEMBER, emailHash, tokenHash);
    await expect(claim(id, OTHER, emailHash, tokenHash)).rejects.toThrow(REFUSED);
    expect(await readReview(id)).toMatchObject({ reviewer_id: MEMBER });
  });

  it("refuses a wrong email hash", async () => {
    const { id, tokenHash } = await createGuestReview(SESSION_PUBLIC);
    await expect(claim(id, MEMBER, sha256("someone.else@example.com"), tokenHash)).rejects.toThrow(
      REFUSED,
    );
    expect(await readReview(id)).toMatchObject({ reviewer_id: null, reviewer_kind: "guest" });
  });

  it("refuses a wrong claim token", async () => {
    const { id, emailHash } = await createGuestReview(SESSION_PUBLIC);
    await expect(claim(id, MEMBER, emailHash, sha256("a-different-browser-token"))).rejects.toThrow(
      REFUSED,
    );
    expect(await readReview(id)).toMatchObject({ reviewer_id: null, reviewer_kind: "guest" });
  });

  it("refuses a waitlisted player", async () => {
    const { id, emailHash, tokenHash } = await createGuestReview(SESSION_WAIT);
    await expect(claim(id, WAITLISTED, emailHash, tokenHash)).rejects.toThrow(REFUSED);
    expect(await readReview(id)).toMatchObject({ reviewer_id: null, reviewer_kind: "guest" });
  });

  it("refuses the host", async () => {
    const { id, emailHash, tokenHash } = await createGuestReview(SESSION_PUBLIC);
    await expect(claim(id, HOST, emailHash, tokenHash)).rejects.toThrow(REFUSED);
    expect(await readReview(id)).toMatchObject({ reviewer_id: null, reviewer_kind: "guest" });
  });

  it("refuses a review whose session is not public", async () => {
    const { id, emailHash, tokenHash } = await createGuestReview(SESSION_PRIVATE);
    await expect(claim(id, MEMBER, emailHash, tokenHash)).rejects.toThrow(REFUSED);
    expect(await readReview(id)).toMatchObject({ reviewer_id: null, reviewer_kind: "guest" });
  });

  it("refuses an account that already reviewed the session under its own id", async () => {
    await asActor(OTHER);
    await db.query(
      `SELECT public.submit_member_session_review($1::uuid, 3, ARRAY[]::text[], 'Already reviewed.', true)`,
      [SESSION_DUP],
    );
    const { id, emailHash, tokenHash } = await createGuestReview(SESSION_DUP);
    await expect(claim(id, OTHER, emailHash, tokenHash)).rejects.toThrow(REFUSED);
    expect(await readReview(id)).toMatchObject({ reviewer_id: null, reviewer_kind: "guest" });
  });

  it("refuses a review id that does not exist with the same code", async () => {
    await expect(
      claim(
        "99999999-9999-4999-8999-999999999999",
        MEMBER,
        sha256(GUEST_EMAIL),
        sha256(CLAIM_TOKEN),
      ),
    ).rejects.toThrow(REFUSED);
  });
});

describe("RV4 — least privilege", () => {
  it("refuses anon and authenticated any direct call to the claim function", async () => {
    const { id, emailHash, tokenHash } = await createGuestReview(SESSION_PUBLIC);
    for (const role of ["anon", "authenticated"]) {
      await asActor(MEMBER, role);
      await expect(
        db.query(
          `SELECT public.claim_guest_session_review($1::uuid, $2::uuid, $3::text, $4::text)`,
          [id, MEMBER, emailHash, tokenHash],
        ),
      ).rejects.toThrow(/permission denied for function/i);
    }
    await db.exec("RESET ROLE;");
    expect(await readReview(id)).toMatchObject({ reviewer_id: null, reviewer_kind: "guest" });
  });

  it("keeps the claim token hash out of the authenticated column allowlist", async () => {
    await asActor(MEMBER);
    await expect(
      db.query(`SELECT claim_token_hash FROM public.session_reviews LIMIT 1`),
    ).rejects.toThrow(/permission denied/i);
  });
});
