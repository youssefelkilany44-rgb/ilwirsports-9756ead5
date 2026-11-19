// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: {} }));
import { readEditorialPublicSessionEvidence } from "@/lib/article-editorial-snapshot.server";
import {
  EDITORIAL_TOPICS, pickEditorialTopic, editorialTitleOverlap,
} from "@/lib/article-editorial-autopilot-policy";

const now = new Date("2026-11-19T11:30:00.000Z");
function makeDb(opts: {
  rows?: Array<{ city: string | null }>;
  count?: number | null;
  listError?: boolean;
  sportError?: boolean;
  sportMissing?: boolean;
} = {}) {
  const filters: Array<[string, unknown, unknown?]> = [];
  const records = opts.rows ?? [];
  const sessions = {
    eq(field: string, value: unknown) { filters.push(["eq", field, value]); return sessions; },
    gt(field: string, value: unknown) { filters.push(["gt", field, value]); return sessions; },
    async limit(n: number) {
      filters.push(["limit", n]);
      return {
        data: opts.listError ? null : records,
        count: opts.count === undefined ? records.length : opts.count,
        error: opts.listError ? { code: "PGRST" } : null,
      };
    },
  };
  const db = {
    from(table: string) {
      if (table === "sports") return {
        select: (column: string) => {
          filters.push(["sport_select", column]);
          return { eq: (key: string, value: unknown) => {
            filters.push(["sport_eq", key, value]);
            return { maybeSingle: async () => ({
              data: opts.sportMissing ? null : { id: "sport-123" },
              error: opts.sportError ? { code: "PGRST" } : null,
            }) };
          } };
        },
      };
      if (table === "sessions") return {
        select: (column: string, params: unknown) => {
          filters.push(["session_select", column, params]);
          return sessions;
        },
      };
      throw new Error("Unexpected table: " + table);
    },
  };
  return { db: db as unknown as Parameters<typeof readEditorialPublicSessionEvidence>[0], filters };
}

describe("Spec036 R217 live source snapshot preflight", () => {
  it("reads only scheduled, public, future sport sessions and counts by city", async () => {
    const {db, filters} = makeDb({rows: [
      {city: "Wangsa Maju"}, {city: "Wangsa Maju"}, {city: "Petaling Jaya"},
    ]});
    const evidence = await readEditorialPublicSessionEvidence(db, "futsal", now);
    expect(evidence).toEqual({
      sport: "futsal", observedAt: now.toISOString(), publicUpcoming: 3,
      cities: [{city:"Wangsa Maju",count:2},{city:"Petaling Jaya",count:1}],
    });
    expect(filters).toContainEqual(["sport_eq", "slug", "futsal"]);
    expect(filters).toContainEqual(["eq", "sport_id", "sport-123"]);
    expect(filters).toContainEqual(["eq", "visibility", "public"]);
    expect(filters).toContainEqual(["eq", "status", "scheduled"]);
    expect(filters).toContainEqual(["gt", "start_at", now.toISOString()]);
    expect(filters).toContainEqual(["limit", 500]);
    expect(filters).toContainEqual(["session_select", "city", {count:"exact"}]);
  });
  it("returns an honest zero count for no upcoming public sessions", async () => {
    const {db} = makeDb();
    expect(await readEditorialPublicSessionEvidence(db, "padel", now))
      .toMatchObject({sport:"padel",publicUpcoming:0,cities:[]});
  });
  it("fails closed on unknown sport, database outages or incomplete pagination", async () => {
    for (const opts of [
      {sportError:true},{sportMissing:true},{listError:true},
      {rows:[{city:"KL"}],count:2},{rows:[],count:null},
    ]) {
      const {db} = makeDb(opts);
      expect(await readEditorialPublicSessionEvidence(db,"football",now)).toBeNull();
    }
  });
  it("keeps a small genuinely distinct topic inventory without topic clones", () => {
    expect(EDITORIAL_TOPICS.length).toBe(28);
    expect(new Set(EDITORIAL_TOPICS.map(t => t.slug)).size).toBe(28);
    const oldTopics = EDITORIAL_TOPICS.slice(0, 18).map(({slug,title}) => ({slug,title}));
    expect(pickEditorialTopic(oldTopics)?.slug).toBe(EDITORIAL_TOPICS[18].slug);
    for(let a=0;a<EDITORIAL_TOPICS.length;a++){
      for(let b=a+1;b<EDITORIAL_TOPICS.length;b++){
        expect(editorialTitleOverlap(EDITORIAL_TOPICS[a].title,EDITORIAL_TOPICS[b].title))
          .toBeLessThan(0.83);
      }
    }
  });
});
