// 021 T034 / FR-019 — the global cursor is a total order. Paging a user with more than 1000 events
// per source must return every event exactly once: no gaps, no duplicates, across every page.
// The pure merge/cursor core is exercised directly, so this proves the algorithm, not a mock.
import { describe, expect, it } from "vitest";
import {
  compareJourney,
  decodeJourneyCursor,
  encodeJourneyCursor,
  isAfterCursor,
  mergeJourneyPages,
  type JourneyEvent,
  type JourneyCursor,
} from "@/lib/admin-user-journey.functions";

const ev = (
  source: JourneyEvent["source"],
  id: string,
  occurred_at: string | null,
): JourneyEvent => ({
  occurred_at,
  source,
  id,
  kind: "k",
  label: "l",
  ref_table: "t",
  ref_id: id,
  actor: { id: null, display_name: null },
});

describe("021 T034 cursor encoding", () => {
  it("round-trips a cursor and rejects a malformed one", () => {
    const c: JourneyCursor = { t: "2026-01-01T00:00:00.000Z", s: "order", id: "abc" };
    expect(decodeJourneyCursor(encodeJourneyCursor(c))).toEqual(c);
    expect(decodeJourneyCursor("not-base64-json")).toBeNull();
    expect(decodeJourneyCursor(null)).toBeNull();
    expect(decodeJourneyCursor(Buffer.from(JSON.stringify({ t: null, s: "nope", id: "1" })).toString("base64url"))).toBeNull();
  });

  it("keeps a null timestamp as null rather than inventing one", () => {
    const c: JourneyCursor = { t: null, s: "profile", id: "x" };
    expect(decodeJourneyCursor(encodeJourneyCursor(c))).toEqual(c);
  });
});

describe("021 T034 global ordering", () => {
  it("sorts newest first, nulls last, then by source and id", () => {
    const rows = [
      ev("order", "b", null),
      ev("order", "a", "2026-01-02T00:00:00.000Z"),
      ev("profile", "z", "2026-01-02T00:00:00.000Z"),
      ev("order", "c", "2026-01-03T00:00:00.000Z"),
    ].sort(compareJourney);
    expect(rows.map((r) => `${r.source}:${r.id}`)).toEqual(["order:c", "order:a", "profile:z", "order:b"]);
  });
});

describe("021 T034 paging is exhaustive", () => {
  const LIMIT = 50;

  /** 1200 events per source, with heavy timestamp ties and a null block at the end. */
  function corpus(): JourneyEvent[] {
    const out: JourneyEvent[] = [];
    const sources: JourneyEvent["source"][] = [
      "order",
      "session_participant",
      "analytics_page",
      "club_member",
    ];
    for (const source of sources) {
      for (let i = 0; i < 1200; i++) {
        // Only 7 distinct timestamps: ties are the common case, not the exception.
        const ts = i % 7 === 0 ? null : `2026-01-0${(i % 5) + 1}T00:00:00.000Z`;
        out.push(ev(source, `${source}-${i.toString().padStart(5, "0")}`, ts));
      }
    }
    return out;
  }

  it("walks 4800 events with ties and nulls, returning each exactly once", () => {
    const all = corpus();
    const bySource = new Map<string, JourneyEvent[]>();
    for (const e of all) {
      if (!bySource.has(e.source)) bySource.set(e.source, []);
      bySource.get(e.source)!.push(e);
    }
    for (const list of bySource.values()) list.sort(compareJourney);

    const seen: string[] = [];
    let cursor: JourneyCursor | null = null;
    for (let page = 0; page < 200; page++) {
      // Each adapter returns the rows strictly after the cursor, limit+1 of them.
      const pages = [...bySource.values()].map((list) =>
        list.filter((e) => (cursor ? isAfterCursor(e, cursor!) : true)).slice(0, LIMIT + 1),
      );
      const merged = mergeJourneyPages(pages, LIMIT);
      seen.push(...merged.events.map((e) => `${e.source}:${e.id}`));
      if (!merged.nextCursor) break;
      cursor = decodeJourneyCursor(merged.nextCursor);
      expect(cursor).not.toBeNull();
    }

    expect(seen).toHaveLength(all.length);
    expect(new Set(seen).size).toBe(all.length);
    expect(new Set(seen)).toEqual(new Set(all.map((e) => `${e.source}:${e.id}`)));
  });

  it("null timestamps sort last and are still paged without repeats", () => {
    const rows = [ev("order", "n1", null), ev("order", "n2", null), ev("order", "t1", "2026-01-01T00:00:00.000Z")].sort(
      compareJourney,
    );
    expect(rows[2].occurred_at).toBeNull();
    const first = mergeJourneyPages([rows.slice(0, 2)], 1);
    expect(first.events[0].id).toBe("t1");
    const cursor = decodeJourneyCursor(first.nextCursor)!;
    expect(cursor.t).toBe("2026-01-01T00:00:00.000Z");
    expect(isAfterCursor(rows[1], cursor)).toBe(true);
  });

  it("reports no next cursor when the last page is exactly full and nothing remains", () => {
    const rows = [ev("order", "a", "2026-01-02T00:00:00.000Z"), ev("order", "b", "2026-01-01T00:00:00.000Z")];
    const page = mergeJourneyPages([rows], 2);
    expect(page.events).toHaveLength(2);
    expect(page.nextCursor).toBeNull();
  });

  it("a limit is never exceeded even when every source returns limit+1", () => {
    const pages = [
      [ev("order", "a", "2026-01-01T00:00:00.000Z"), ev("order", "b", "2026-01-01T00:00:00.000Z")],
      [ev("profile", "c", "2026-01-01T00:00:00.000Z"), ev("profile", "d", "2026-01-01T00:00:00.000Z")],
    ];
    expect(mergeJourneyPages(pages, 3).events).toHaveLength(3);
  });
});
