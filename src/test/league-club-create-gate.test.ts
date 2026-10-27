/**
 * Spec 024 T046 (US7, FR-028..FR-030, SC-007): "Clubs may create leagues".
 *
 * Cases: no flag row means OFF; OFF refuses a non-staff create with no write; ON saves the league as
 * pending_review; a rollback runs when the pending write fails; a pending league is absent from the public read
 * (PGlite, with the leagues public read policy copied from the live migration).
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import {
  CLUB_CREATE_REFUSED_MESSAGE,
  createClubLeagueForCaller,
  decideClubLeagueCreate,
  getClubCreatePolicy,
  readClubCreateFlag,
  type ClubCreateDeps,
} from "@/lib/leagues/club-league-create";

const INPUT = { name: "Pasir Panjang Futsal", sport: "futsal", city: "Singapore", description: null, clubId: null };

/** A flag reader whose single query resolves to the given result (the shape supabaseAdmin returns). */
function flagClient(result: { data: unknown; error: unknown } | "throw") {
  return {
    from: () => ({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => {
            if (result === "throw") throw new Error("network");
            return result;
          },
        }),
      }),
    }),
  };
}

const CLUB_GRANT = {
  kind: "league-create-grant",
  actorId: "club-1",
  isStaff: false,
  reviewStatus: "pending_review",
} as const;

function deps(overrides: Partial<ClubCreateDeps> = {}): ClubCreateDeps & {
  authorize: ReturnType<typeof vi.fn>;
  createLeague: ReturnType<typeof vi.fn>;
} {
  return {
    isStaff: vi.fn(async () => false),
    flagOn: vi.fn(async () => true),
    mayOrganize: vi.fn(async () => undefined),
    authorize: vi.fn(async () => CLUB_GRANT),
    createLeague: vi.fn(async () => ({ id: "league-1", reviewStatus: "pending_review" })),
    ...overrides,
  } as ClubCreateDeps & {
    authorize: ReturnType<typeof vi.fn>;
    createLeague: ReturnType<typeof vi.fn>;
  };
}

describe("no flag row means OFF (fail closed, FR-028)", () => {
  it("a missing row reads as OFF", async () => {
    expect(await readClubCreateFlag(flagClient({ data: null, error: null }))).toBe(false);
  });

  it("a read error reads as OFF", async () => {
    expect(await readClubCreateFlag(flagClient({ data: null, error: { message: "boom" } }))).toBe(false);
  });

  it("a thrown read reads as OFF", async () => {
    expect(await readClubCreateFlag(flagClient("throw"))).toBe(false);
  });

  it("only an explicit enabled=true reads as ON", async () => {
    expect(await readClubCreateFlag(flagClient({ data: { enabled: true }, error: null }))).toBe(true);
    expect(await readClubCreateFlag(flagClient({ data: { enabled: false }, error: null }))).toBe(false);
    expect(await readClubCreateFlag(flagClient({ data: { enabled: "true" }, error: null }))).toBe(false);
  });
});

describe("decideClubLeagueCreate (FR-029, FR-030)", () => {
  it("staff create approved leagues whether or not the switch is on", () => {
    expect(decideClubLeagueCreate({ isStaff: true, flagOn: false })).toEqual({
      allowed: true,
      reviewStatus: "approved",
      via: "staff",
    });
    expect(decideClubLeagueCreate({ isStaff: true, flagOn: true })).toMatchObject({ allowed: true, reviewStatus: "approved" });
  });

  it("with the switch OFF, a non-staff caller is refused", () => {
    expect(decideClubLeagueCreate({ isStaff: false, flagOn: false })).toEqual({
      allowed: false,
      reason: "clubs_may_not_create",
    });
  });

  it("with the switch ON, a non-staff caller creates a pending_review league", () => {
    expect(decideClubLeagueCreate({ isStaff: false, flagOn: true })).toEqual({
      allowed: true,
      reviewStatus: "pending_review",
      via: "club",
    });
  });
});

describe("createClubLeagueForCaller: OFF refuses with no write (FR-029, SC-007)", () => {
  it("refuses with the ILWIR message and writes nothing", async () => {
    const d = deps({
      authorize: vi.fn(async () => {
        throw new Error(CLUB_CREATE_REFUSED_MESSAGE);
      }),
    });
    await expect(createClubLeagueForCaller(d, INPUT)).rejects.toThrow(CLUB_CREATE_REFUSED_MESSAGE);
    expect(d.createLeague).not.toHaveBeenCalled();
  });

  it("the refusal message is the one the page shows", () => {
    expect(CLUB_CREATE_REFUSED_MESSAGE).toBe("Leagues are created by ILWIR");
  });
});

describe("createClubLeagueForCaller: ON saves pending_review (FR-030)", () => {
  it("creates through the shared engine with the pending grant and returns that status", async () => {
    const d = deps();
    await expect(createClubLeagueForCaller(d, INPUT)).resolves.toEqual({
      id: "league-1",
      reviewStatus: "pending_review",
    });
    expect(d.authorize).toHaveBeenCalledTimes(1);
    expect(d.createLeague).toHaveBeenCalledTimes(1);
    expect(d.createLeague).toHaveBeenCalledWith(INPUT, CLUB_GRANT);
  });

  it("a non-eligible caller is refused before any write, even with the switch ON", async () => {
    const d = deps({
      authorize: vi.fn(async () => {
        throw new Error("Forbidden: organizer only");
      }),
    });
    await expect(createClubLeagueForCaller(d, INPUT)).rejects.toThrow(/Forbidden/);
    expect(d.createLeague).not.toHaveBeenCalled();
  });

  it("when the pending step fails the caller is told nothing was saved", async () => {
    const d = deps({
      createLeague: vi.fn(async () => {
        throw new Error("Could not send the league for review. Nothing was saved.");
      }),
    });
    await expect(createClubLeagueForCaller(d, INPUT)).rejects.toThrow(/Nothing was saved/);
  });

  it("staff with the switch OFF create approved leagues and skip the pending step", async () => {
    const staffGrant = { kind: "league-create-grant", actorId: "staff-1", isStaff: true, reviewStatus: "approved" } as const;
    const d = deps({
      isStaff: vi.fn(async () => true),
      flagOn: vi.fn(async () => false),
      authorize: vi.fn(async () => staffGrant),
      createLeague: vi.fn(async () => ({ id: "league-1", reviewStatus: "approved" as const })),
    });
    await expect(createClubLeagueForCaller(d, INPUT)).resolves.toEqual({ id: "league-1", reviewStatus: "approved" });
    expect(d.createLeague).toHaveBeenCalledWith(INPUT, staffGrant);
  });
});

describe("getClubCreatePolicy: what the page shows (FR-029, FR-030)", () => {
  it("staff may always create", async () => {
    expect(await getClubCreatePolicy(deps({ isStaff: vi.fn(async () => true), flagOn: vi.fn(async () => false) }))).toEqual({
      canCreate: true,
      reason: null,
    });
  });

  it("a switch that is OFF says so", async () => {
    expect(await getClubCreatePolicy(deps({ flagOn: vi.fn(async () => false) }))).toEqual({
      canCreate: false,
      reason: "flag_off",
    });
  });

  it("a switch that is ON but an ineligible caller says not_eligible", async () => {
    expect(
      await getClubCreatePolicy(deps({ mayOrganize: vi.fn(async () => { throw new Error("no"); }) })),
    ).toEqual({ canCreate: false, reason: "not_eligible" });
  });

  it("a switch that is ON and an eligible caller may create", async () => {
    expect(await getClubCreatePolicy(deps())).toEqual({ canCreate: true, reason: null });
  });
});

// The public read on leagues is `review_status = 'approved' AND status <> 'draft'` (live migration
// 20260620224824, lines 30-37). A club create that stops at pending_review must not appear in it.
describe("a pending league is absent from the public read (PGlite, FR-030, R6)", () => {
  let db: PGlite;
  const PENDING = "1a1a1a1a-1a1a-41a1-81a1-1a1a1a1a1a1a";
  const APPROVED = "2b2b2b2b-2b2b-42b2-82b2-2b2b2b2b2b2b";
  const DRAFT = "3c3c3c3c-3c3c-43c3-83c3-3c3c3c3c3c3c";

  beforeAll(async () => {
    db = new PGlite();
    await db.exec(`
      DO $$ BEGIN CREATE ROLE anon NOLOGIN; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
      DO $$ BEGIN CREATE ROLE authenticated NOLOGIN; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
      CREATE TYPE public.league_status AS ENUM ('draft','open','active','completed');
      CREATE TYPE public.competition_review_status AS ENUM ('pending_review','approved','rejected');
      CREATE TABLE public.leagues (
        id uuid PRIMARY KEY, name text NOT NULL,
        status public.league_status NOT NULL DEFAULT 'draft',
        review_status public.competition_review_status NOT NULL DEFAULT 'approved'
      );
      ALTER TABLE public.leagues ENABLE ROW LEVEL SECURITY;
      CREATE POLICY "leagues public read approved" ON public.leagues FOR SELECT
        USING (review_status = 'approved' AND status <> 'draft'::public.league_status);
      GRANT USAGE ON SCHEMA public TO anon, authenticated;
      GRANT SELECT ON public.leagues TO anon, authenticated;
    `);
    await db.query(
      `INSERT INTO public.leagues (id, name, status, review_status) VALUES
         ($1, 'Pending club league', 'open', 'pending_review'),
         ($2, 'Approved open league', 'open', 'approved'),
         ($3, 'Approved draft league', 'draft', 'approved')`,
      [PENDING, APPROVED, DRAFT],
    );
  });

  afterAll(async () => {
    await db?.close();
  });

  it("anon sees the approved open league and not the pending one", async () => {
    await db.exec("SET ROLE anon");
    try {
      const rows = await db.query<{ id: string }>("SELECT id FROM public.leagues");
      const ids = rows.rows.map((r) => r.id);
      expect(ids).toContain(APPROVED);
      expect(ids).not.toContain(PENDING);
      expect(ids).not.toContain(DRAFT);
    } finally {
      await db.exec("RESET ROLE");
    }
  });

  it("a league created without the explicit review step would be approved by default, so the gate must set pending_review", async () => {
    await db.query("INSERT INTO public.leagues (id, name, status) VALUES ('4d4d4d4d-4d4d-44d4-84d4-4d4d4d4d4d4d', 'No review set', 'open')");
    const r = await db.query<{ review_status: string }>(
      "SELECT review_status FROM public.leagues WHERE id = '4d4d4d4d-4d4d-44d4-84d4-4d4d4d4d4d4d'",
    );
    expect(r.rows[0].review_status).toBe("approved");
  });
});
