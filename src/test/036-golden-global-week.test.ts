import { describe, expect, it } from "vitest";
import { goldenRegionKey } from "@/lib/golden-session-region";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";

const migration = readFileSync(join(process.cwd(),
  "supabase/migrations/20261112225500_spec036_golden_review_eligibility.sql"),"utf8");

describe("Spec 036 Golden Week — global eligibility", () => {
  it("groups venues in the same declared country/city regardless of whitespace or case", () => {
    expect(goldenRegionKey({ city: " Kuala  Lumpur ", country_code: "MY", lat: 3.19, lng: 101.7 }))
      .toBe(goldenRegionKey({ city: "kuala lumpur", country_code: "my", lat: 3.11, lng: 101.8 }));
  });
  it("does not collide when two countries have identically named cities", () => {
    expect(goldenRegionKey({ city: "Springfield", country_code: "US" }))
      .not.toBe(goldenRegionKey({ city: "Springfield", country_code: "AU" }));
  });
  it("uses valid GPS cells when legacy session city and country are missing", () => {
    const key = goldenRegionKey({city:null,country_code:null,lat:3.1952156,lng:101.729});
    expect(key).toMatch(/^geo:/);
    expect(key).toBe(goldenRegionKey({lat:3.18,lng:101.73}));
  });
  it("uses venue city as fallback and never invents a location from name/address text", () => {
    expect(goldenRegionKey({venue_city:"George Town",venue_country:"Malaysia"}))
      .toBe("city:malaysia:george town");
    expect(goldenRegionKey({ city: "Springfield" })).toBeNull();
    expect(goldenRegionKey({lat:0,lng:0})).toBeNull();
  });
  it("the picker uses paginated global discovery; the awarder uses the service-only joint QR/review SQL", () => {
    const picker = readFileSync(join(process.cwd(),
      "src/routes/api/public/hooks/golden-session-pick.ts"),"utf8");
    const award = readFileSync(join(process.cwd(),
      "src/routes/api/public/hooks/golden-session-award.ts"),"utf8");
    expect(picker).toContain("goldenRegionKey");
    expect(picker).toContain(".range(page * PAGE_SIZE");
    expect(picker).toContain("region_coverage_incomplete");
    expect(award).toContain('rpc("golden_session_eligible_attendees"');
    expect(award).toContain('bonusesFailed');
    expect(award).toContain('.range(page * PAGE_SIZE');
    expect(award).toContain('golden_award_coverage_incomplete');
    const teaser = readFileSync(join(process.cwd(),
      "src/components/sessions/GoldenWeekTeaser.tsx"), "utf8");
    expect(teaser).toContain("mounted && !reduced");
    expect(teaser).toContain("linear-gradient");
    expect(teaser).toContain("golden.length === 0");
    expect(migration).toContain("REVOKE ALL ON FUNCTION public.golden_session_eligible_attendees");
    expect(migration).toContain("r.reviewer_kind='member'");
    expect(migration).toContain("p.user_id<>s.host_id");
  });

  it("isolated PostgreSQL only awards unique joined non-host QR/review attendees", async () => {
    const db = new PGlite();
    try {
      await db.exec(`
        CREATE ROLE service_role;
        CREATE ROLE anon;
        CREATE ROLE authenticated;
        CREATE TABLE public.sessions(
          id uuid primary key, host_id uuid NOT NULL, status text NOT NULL,
          is_golden boolean NOT NULL, start_at timestamptz NOT NULL,
          end_at timestamptz
        );
        CREATE TABLE public.session_participants(
          session_id uuid NOT NULL,user_id uuid NOT NULL,status text NOT NULL,
          attended_at timestamptz
        );
        CREATE TABLE public.session_attendance_claims(
          session_id uuid NOT NULL,user_id uuid NOT NULL,review_id uuid NOT NULL,
          source text NOT NULL
        );
        CREATE TABLE public.session_reviews(
          id uuid PRIMARY KEY,session_id uuid NOT NULL,reviewer_id uuid,
          reviewer_kind text,status text,deleted_at timestamptz
        );
        INSERT INTO public.sessions VALUES(
          '11111111-1111-4111-8111-111111111111',
          'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
          'scheduled',true,now()-interval '5 days',now()-interval '3 days'
        );
        INSERT INTO public.session_participants VALUES
          ('11111111-1111-4111-8111-111111111111','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','attended',now()),
          ('11111111-1111-4111-8111-111111111111','bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb','joined',null),
          ('11111111-1111-4111-8111-111111111111','cccccccc-cccc-4ccc-8ccc-cccccccccccc','attended',now()),
          ('11111111-1111-4111-8111-111111111111','dddddddd-dddd-4ddd-8ddd-dddddddddddd','joined',null),
          ('11111111-1111-4111-8111-111111111111','eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee','joined',null);
        INSERT INTO public.session_reviews VALUES
          ('22222222-2222-4222-8222-222222222222',
           '11111111-1111-4111-8111-111111111111',
           'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb','member','pending',null),
          ('33333333-3333-4333-8333-333333333333',
           '11111111-1111-4111-8111-111111111111',
           'dddddddd-dddd-4ddd-8ddd-dddddddddddd','guest','visible',null),
          ('44444444-4444-4444-8444-444444444444',
           '11111111-1111-4111-8111-111111111111',
           'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee','member','hidden',null);
        INSERT INTO public.session_attendance_claims VALUES
          ('11111111-1111-4111-8111-111111111111','bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb','22222222-2222-4222-8222-222222222222','review'),
          ('11111111-1111-4111-8111-111111111111','dddddddd-dddd-4ddd-8ddd-dddddddddddd','33333333-3333-4333-8333-333333333333','review'),
          ('11111111-1111-4111-8111-111111111111','eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee','44444444-4444-4444-8444-444444444444','review');
      `);
      await db.exec(migration);
      const {rows}=await db.query<{user_id:string;attendance_source:string}>(`
        SELECT user_id::text,attendance_source
        FROM public.golden_session_eligible_attendees(
          ARRAY['11111111-1111-4111-8111-111111111111'::uuid])
        ORDER BY user_id
      `);
      expect(rows).toEqual([
        {user_id:"bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",attendance_source:"review"},
        {user_id:"cccccccc-cccc-4ccc-8ccc-cccccccccccc",attendance_source:"qr"},
      ]);
      await db.exec("UPDATE public.session_reviews SET status='hidden' WHERE reviewer_id='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';");
      const after = await db.query<{user_id:string}>(`
        SELECT user_id::text FROM public.golden_session_eligible_attendees(
          ARRAY['11111111-1111-4111-8111-111111111111'::uuid])
      `);
      expect(after.rows).toEqual([{user_id:"cccccccc-cccc-4ccc-8ccc-cccccccccccc"}]);
      await db.exec("UPDATE public.sessions SET is_golden=false;");
      const noGold=await db.query(`
        SELECT * FROM public.golden_session_eligible_attendees(
          ARRAY['11111111-1111-4111-8111-111111111111'::uuid])
      `);
      expect(noGold.rows).toHaveLength(0);
    } finally {
      await db.close();
    }
  }, 20000);
});
