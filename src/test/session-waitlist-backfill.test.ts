import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * SB-15 (022 T297 = 007 T040): two concurrent "Out" events must not fill one
 * free seat twice. This needs a disposable multi-connection Postgres, so the
 * suite is gated on SESSION_TEST_PG_URL. Without it the suite is SKIPPED and
 * must be reported as BLOCKED, never PASS (owner decision Q17 pending).
 *
 * Acceptance when the env var is set: two simultaneous
 * promote_next_waitlist_player calls on one free seat promote exactly one
 * waitlister; the other waitlist row stays 'waitlist'.
 */

const PG_URL = process.env.SESSION_TEST_PG_URL;
const MIGRATION = "supabase/migrations/20260823190500_atomic_waitlist_promotion.sql";

describe.skipIf(!PG_URL)("SB-15 concurrent promotion on a disposable Postgres", () => {
  it("two concurrent promotions for one free seat promote exactly one waitlister", async () => {
    // Non-literal specifier: the driver is only resolved when the env var is set
    // (postgres is declared in package.json but not installed in every worktree).
    const driver = "postgres";
    const { default: postgres } = await import(/* @vite-ignore */ driver);
    const sqlA = postgres(PG_URL as string, { max: 1 });
    const sqlB = postgres(PG_URL as string, { max: 1 });
    const fn = readFileSync(resolve(process.cwd(), MIGRATION), "utf8");
    const sid = "44444444-4444-4444-8444-444444444444";
    const w1 = "55555555-5555-4555-8555-555555555551";
    const w2 = "55555555-5555-4555-8555-555555555552";
    const seat = "55555555-5555-4555-8555-555555555553";
    try {
      await sqlA.unsafe(`
        CREATE TABLE IF NOT EXISTS public.sessions (id uuid PRIMARY KEY, capacity integer NOT NULL);
        CREATE TABLE IF NOT EXISTS public.session_participants (
          id uuid PRIMARY KEY DEFAULT gen_random_uuid(), session_id uuid NOT NULL,
          user_id uuid NOT NULL, status text NOT NULL, joined_at timestamptz NOT NULL DEFAULT now());
        TRUNCATE public.session_participants; TRUNCATE public.sessions;
      `);
      await sqlA.unsafe(fn);
      await sqlA`INSERT INTO public.sessions (id, capacity) VALUES (${sid}, 1)`;
      await sqlA`INSERT INTO public.session_participants (session_id, user_id, status, joined_at) VALUES
        (${sid}, ${seat}, 'joined', now() - interval '3 hours'),
        (${sid}, ${w1}, 'waitlist', now() - interval '2 hours'),
        (${sid}, ${w2}, 'waitlist', now() - interval '1 hour')`;
      // Capacity 1 is held by `seat`: free the seat first, then race two promotions.
      await sqlA`UPDATE public.session_participants SET status = 'left' WHERE user_id = ${seat}`;

      const [r1, r2] = await Promise.all([
        sqlA`SELECT public.promote_next_waitlist_player(${sid}::uuid) AS p`,
        sqlB`SELECT public.promote_next_waitlist_player(${sid}::uuid) AS p`,
      ]);
      const promoted = [r1[0].p, r2[0].p].filter((v) => v !== null);
      expect(promoted).toHaveLength(1);
      const joined =
        await sqlA`SELECT user_id FROM public.session_participants WHERE session_id = ${sid} AND status = 'joined'`;
      expect(joined.map((r: { user_id: string }) => r.user_id)).toEqual([promoted[0]]);
      const waiting =
        await sqlA`SELECT count(*)::int AS n FROM public.session_participants WHERE session_id = ${sid} AND status = 'waitlist'`;
      expect(waiting[0].n).toBe(1);
    } finally {
      await sqlA.end();
      await sqlB.end();
    }
  });
});
