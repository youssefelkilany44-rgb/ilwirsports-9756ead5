import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { promotedPendingIds } from "@/lib/session-reminder-targets";
import { promotedWaitlistCopy } from "@/lib/reminder-copy";

/**
 * 022 T296 = 007 T039 — the promoted player's arrival prompt.
 *
 * The T-24h RSVP ask only reaches players already holding a seat, so a
 * waitlisted player promoted after that window never answered it; the T-60
 * re-confirm targets confirmed players, so it skipped them too. Migration
 * 20261028130000 stamps `promoted_at` on both promotion paths, and the cron
 * asks that cohort once at T-60 to confirm or give an ETA.
 *
 * What is REAL here: the shipped `promote_waitlist` trigger body, the shipped
 * trigger DDL, and the whole of 20261028130000 — executed on PGlite. What is
 * STUBBED: nothing in the SQL path; the app side is exercised through the pure
 * targeting/copy helpers the route calls.
 *
 * Evidence class: LOCAL_TESTED (PGlite). Not LIVE_DB_PROVEN.
 */

const MIGRATIONS = resolve(process.cwd(), "supabase/migrations");
const NEW_MIGRATION = "20261028130000_waitlist_promotion_prompt.sql";
const TRIGGER_SOURCE = "20260510144357_361b5a44-37c2-42f3-b4ad-7d60bd966e32.sql";
const OLD_TRIGGER_BODY = "20260703171630_fbc0ae47-5223-4b57-ba4a-d8c3dfae94f1.sql";

const SID = "77777777-7777-4777-8777-777777777777";
const SEAT = "88888888-8888-4888-8888-888888888881";
const W1 = "88888888-8888-4888-8888-888888888882";
const PLAIN = "88888888-8888-4888-8888-888888888883";

function read(file: string): string {
  return readFileSync(resolve(MIGRATIONS, file), "utf8");
}

function extract(source: string, pattern: RegExp, label: string): string {
  const match = source.match(pattern);
  if (!match) throw new Error(`${label} not found`);
  return match[0];
}

const TRIGGER_DDL = extract(
  read(TRIGGER_SOURCE),
  /DROP TRIGGER IF EXISTS session_participants_promote[\s\S]*?FOR EACH ROW EXECUTE FUNCTION public\.promote_waitlist\(\);/,
  "promotion trigger DDL",
);
const OLD_TRIGGER_BODY_SQL = extract(
  read(OLD_TRIGGER_BODY),
  /CREATE OR REPLACE FUNCTION public\.promote_waitlist\(\)[\s\S]*?END \$\$;/,
  "promote_waitlist body",
);
const NEW_MIGRATION_SQL = read(NEW_MIGRATION);

let db: PGlite;

async function seatStatus(userId: string) {
  const { rows } = await db.query<{ status: string; promoted_at: string | null }>(
    `SELECT status::text AS status, promoted_at
       FROM public.session_participants
      WHERE session_id = $1 AND user_id = $2`,
    [SID, userId],
  );
  return rows[0] ?? null;
}

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
    CREATE ROLE anon;
    CREATE ROLE authenticated;
    CREATE ROLE service_role;
    CREATE TYPE public.participant_status AS ENUM ('joined','waitlist','left','kicked','attended');
    CREATE TYPE public.session_status AS ENUM ('scheduled','live','completed','cancelled','ended');
    CREATE TABLE public.sessions (
      id uuid PRIMARY KEY,
      capacity integer NOT NULL,
      status public.session_status NOT NULL DEFAULT 'scheduled',
      end_at timestamptz
    );
    CREATE TABLE public.session_participants (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      session_id uuid NOT NULL REFERENCES public.sessions(id),
      user_id uuid NOT NULL,
      status public.participant_status NOT NULL DEFAULT 'joined',
      joined_at timestamptz NOT NULL DEFAULT now(),
      UNIQUE (session_id, user_id)
    );
  `);
  // The pre-existing trigger function, then the shipped trigger that calls it.
  await db.exec(OLD_TRIGGER_BODY_SQL);
  await db.exec(TRIGGER_DDL);
  // The migration under test replaces that body and adds the column.
  await db.exec(NEW_MIGRATION_SQL);
}, 60_000);

beforeEach(async () => {
  await db.exec(`
    TRUNCATE public.session_participants, public.sessions;
    INSERT INTO public.sessions (id, capacity, status, end_at)
      VALUES ('${SID}', 1, 'scheduled', now() + interval '2 hours');
    INSERT INTO public.session_participants (session_id, user_id, status, joined_at) VALUES
      ('${SID}', '${SEAT}', 'joined',   now() - interval '3 hours'),
      ('${SID}', '${W1}',   'waitlist', now() - interval '2 hours');
  `);
});

afterAll(async () => {
  await db?.close();
});

describe("20261028130000 — both promotion paths stamp promoted_at", () => {
  it("the seat-release trigger stamps the promoted player", async () => {
    await db.query("UPDATE public.session_participants SET status = 'left' WHERE user_id = $1", [
      SEAT,
    ]);
    const row = await seatStatus(W1);
    expect(row?.status).toBe("joined");
    expect(row?.promoted_at).not.toBeNull();
  });

  it("the explicit RPC stamps the promoted player", async () => {
    await db.exec(`UPDATE public.sessions SET capacity = 2 WHERE id = '${SID}'`);
    const { rows } = await db.query<{ p: string | null }>(
      "SELECT public.promote_next_waitlist_player($1::uuid) AS p",
      [SID],
    );
    expect(rows[0].p).toBe(W1);
    const row = await seatStatus(W1);
    expect(row?.status).toBe("joined");
    expect(row?.promoted_at).not.toBeNull();
  });

  it("an ordinary join is not stamped — only a waitlist promotion is", async () => {
    await db.exec(
      `INSERT INTO public.session_participants (session_id, user_id, status)
       VALUES ('${SID}', '${PLAIN}', 'waitlist')`,
    );
    const row = await seatStatus(PLAIN);
    expect(row?.status).toBe("waitlist");
    expect(row?.promoted_at).toBeNull();
  });

  it("re-applies cleanly, keeping the column and the stamp behaviour", async () => {
    await expect(db.exec(NEW_MIGRATION_SQL)).resolves.toBeDefined();
    await db.query("UPDATE public.session_participants SET status = 'left' WHERE user_id = $1", [
      SEAT,
    ]);
    expect((await seatStatus(W1))?.promoted_at).not.toBeNull();
  });
});

describe("T-60 targeting — who receives the promoted prompt", () => {
  const row = (userId: string, rsvpStatus: string | null, promotedAt: string | null) => ({
    userId,
    rsvpStatus,
    promotedAt,
  });

  it("includes a promoted player who has not answered the RSVP", () => {
    expect(promotedPendingIds([row("a", "pending", "2026-10-28T09:00:00Z")])).toEqual(["a"]);
  });

  it("treats a null rsvp_status as pending, matching the column default", () => {
    expect(promotedPendingIds([row("a", null, "2026-10-28T09:00:00Z")])).toEqual(["a"]);
  });

  it("excludes a player who already answered in, late or out", () => {
    const ids = promotedPendingIds([
      row("in", "in", "2026-10-28T09:00:00Z"),
      row("late", "late", "2026-10-28T09:00:00Z"),
      row("out", "out", "2026-10-28T09:00:00Z"),
    ]);
    expect(ids).toEqual([]);
  });

  it("excludes a pending player who was never on the waitlist — they keep the T-45 ask", () => {
    expect(promotedPendingIds([row("plain", "pending", null)])).toEqual([]);
  });

  it("returns an empty list for an empty roster", () => {
    expect(promotedPendingIds([])).toEqual([]);
  });
});

describe("T-60 copy — one confirm-or-ETA ask, per tone", () => {
  it.each(["competitive", "social", "calm", "deen"] as const)(
    "%s copy names the session and offers the ETA path",
    (tone) => {
      const copy = promotedWaitlistCopy(tone, "Saturday Run");
      expect(copy.title).toContain("Saturday Run");
      expect(copy.title).toMatch(/you're in/i);
      expect(copy.body).toMatch(/confirm/i);
      expect(copy.body).toMatch(/ETA/i);
    },
  );

  it("the four tones are not the same string", () => {
    const bodies = new Set(
      (["competitive", "social", "calm", "deen"] as const).map(
        (tone) => promotedWaitlistCopy(tone, "Session").body,
      ),
    );
    expect(bodies.size).toBe(4);
  });
});

describe("wiring — the cron uses the helper and a one-tap confirm link", () => {
  const route = readFileSync(
    resolve(process.cwd(), "src/routes/api/public/hooks/session-reminders.ts"),
    "utf8",
  );

  it("reads promoted_at and routes the cohort through the helper", () => {
    expect(route).toContain("promoted_at");
    expect(route).toContain("promotedPendingIds(");
  });

  it("adds the cohort to the T-60 target list only", () => {
    expect(route).toContain("targetIds = [...confirmedNotReconfirmedIds, ...promotedPending];");
    // The other windows must keep their existing targeting untouched.
    expect(route).toContain("targetIds = joined.map((p) => p.user_id);");
    expect(route).toContain("targetIds = pendingIds;");
    expect(route).toContain('type: promotedAsk ? "reminder_60m_promoted"');
  });

  it("sends the promoted player to the confirm action, not the dead-end enroute link", () => {
    expect(route).toContain("promotedAsk ? `/sessions/${s.id}?rsvp=in` : link");
  });
});
