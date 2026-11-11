/**
 * 022 / lane SE / T020 — `/sessions` INP p98 1 232 ms (PD D11-F1b).
 *
 * The lane file recorded this as blocked on "a browser measurement on a
 * published SHA" before anyone had looked at the route. The route is
 * `src/routes/_tabs.sessions.tsx` (there is no `sessions.index.tsx`), and
 * reading it says the memoisation half was ALREADY done — `list`,
 * `mineList` and `mapMarkers` were all `useMemo`'d. What was not done:
 *
 *   1. The derivation lived INLINE inside the component, so it could not
 *      be tested as a pure function and could not be reused or reasoned
 *      about. "Pure and memoised" is only provable if the pure part is
 *      exported.
 *   2. `subTab` sat in the dependency arrays, so a tab click invalidated
 *      every derived list and re-derived them synchronously inside the
 *      click's render — the tab's own visible switch and the list's
 *      expensive re-derivation shared one render.
 *   3. `useVenueBadgeFallbackHint` was fed `(pages ?? []).flatMap(...)`,
 *      a NEW array identity on every render, into an effect keyed on
 *      that array — so the effect re-ran on every single render.
 *   4. `mineCounts` rebuilt two `Set`s on every render and produced a new
 *      object, so nothing downstream could memoise on it.
 *
 * The task names the wrong fix explicitly: "a debounce that delays the
 * visible tab switch". So the contract this file pins is:
 *
 *   - the filter/sort derivation is a PURE exported function (no clock, no
 *     input mutation, deterministic) — provable without a browser;
 *   - the route calls it inside a `useMemo` with an explicit dependency
 *     array;
 *   - the tab's VISIBLE state reads the raw `subTab`, while the list
 *     derivation reads a DEFERRED copy — so the switch paints immediately
 *     and the re-derivation is interruptible. A debounce would do the
 *     opposite, which is why `setTimeout` is banned from that path.
 *
 * The browser number itself (`scripts/qa/d11-inp.mjs`) is a Phase D gate
 * on a published SHA and is NOT claimed here.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

import {
  deriveMapMarkers,
  deriveMineList,
  deriveNearbyList,
} from "@/lib/sessions-list-derive";

const ROUTE = "src/routes/_tabs.sessions.tsx";
const routeSrc = readFileSync(ROUTE, "utf8");

/** A session row shaped like what `listNearbySessions` returns. */
function row(over: Record<string, unknown> = {}): Record<string, any> {
  return {
    id: "s1",
    title: "Session",
    start_at: "2026-11-01T18:00:00.000Z",
    end_at: null,
    joined_count: 4,
    capacity: 10,
    lat: 1.5,
    lng: 2.5,
    distance_km: 3,
    visibility: "public",
    gender: "any",
    min_skill: null,
    prayer_break: false,
    status: "upcoming",
    ...over,
  };
}

const FILTERS = {
  skill: "any",
  gender: "any",
  visibility: "any",
  barakah: false,
  liveOnly: false,
  sortMode: "soonest",
} as const;

// ---------------------------------------------------------------------------
// 1. The derivation is pure.
// ---------------------------------------------------------------------------

describe("T020 the nearby filter/sort derivation is a pure function", () => {
  it("returns the same result for the same input", () => {
    const items = [row({ id: "a", joined_count: 9 }), row({ id: "b", joined_count: 2 })];
    const first = deriveNearbyList(items, FILTERS, {
      sortMode: "soonest",
      subTab: "nearby",
      isMineTab: false,
    });
    const second = deriveNearbyList(items, FILTERS, {
      sortMode: "soonest",
      subTab: "nearby",
      isMineTab: false,
    });
    expect(second).toEqual(first);
  });

  it("does not mutate the array it is given", () => {
    const items = [
      row({ id: "a", joined_count: 9 }),
      row({ id: "b", joined_count: 2 }),
      row({ id: "c", joined_count: 5, min_skill: "pro" }),
    ];
    const before = JSON.stringify(items);
    deriveNearbyList(items, { ...FILTERS, skill: "any" }, {
      sortMode: "soonest",
      subTab: "trending",
      isMineTab: false,
    });
    expect(JSON.stringify(items)).toBe(before);
    // ...and it must not hand back the same reference either.
    const out = deriveNearbyList(items, FILTERS, {
      sortMode: "soonest",
      subTab: "nearby",
      isMineTab: false,
    });
    expect(out).not.toBe(items);
  });

  it("reads no clock — `now` is injected", () => {
    // The hosting sub-tab floats live sessions to the top using the current
    // time. If the derivation called Date.now() itself it would be
    // untestable AND would flip between the SSR render and hydration.
    const grouped = {
      hosting: [
        // Ended before the probe time.
        row({ id: "past", start_at: "2026-10-01T18:00:00.000Z", end_at: "2026-10-01T18:15:00.000Z" }),
        // Still running at the probe time.
        row({ id: "live", start_at: "2026-10-01T18:00:00.000Z", end_at: "2026-10-01T23:00:00.000Z" }),
      ],
    };
    const at1830 = deriveMineList(grouped, { subTab: "hosting", now: Date.parse("2026-10-01T18:30:00Z") });
    expect(at1830.map((s: any) => s.id)).toEqual(["live", "past"]);

    // After both have ended there is no live row to float, so the order
    // falls back to soonest-start-first — which is the input order here.
    const atMidnight = deriveMineList(grouped, { subTab: "hosting", now: Date.parse("2026-10-02T00:00:00Z") });
    expect(atMidnight.map((s: any) => s.id)).toEqual(["past", "live"]);

    // `now: null` is the SSR-stable first pass: no live-first partition at
    // all, so server and first client render agree.
    const ssr = deriveMineList(grouped, { subTab: "hosting", now: null });
    expect(ssr.map((s: any) => s.id)).toEqual(["past", "live"]);
  });

  it("the derive module contains no Date.now / new Date call", () => {
    // Comments are stripped first: a doc comment that NAMES Date.now while
    // explaining why it is not called is documentation, not a call.
    const src = readFileSync("src/lib/sessions-list-derive.ts", "utf8")
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/(^|[^:])\/\/[^\n]*/g, "$1");
    expect(src).not.toMatch(/Date\.now\s*\(/);
    expect(src).not.toMatch(/new\s+Date\s*\(\s*\)/);
  });
});

// ---------------------------------------------------------------------------
// 2. The derivation still behaves the way the route needs.
// ---------------------------------------------------------------------------

describe("T020 the derivation preserves the /sessions filter semantics", () => {
  const items = [
    row({ id: "keep", joined_count: 4, min_skill: null }),
    row({ id: "skill", joined_count: 8, min_skill: "pro" }),
    row({ id: "female", joined_count: 1, gender: "female" }),
    row({ id: "club", joined_count: 2, visibility: "club" }),
    row({ id: "barakah", joined_count: 3, prayer_break: true }),
    row({ id: "full", joined_count: 10, capacity: 10 }),
  ];

  it("drops rows the advanced filters exclude", () => {
    const out = deriveNearbyList(items, { ...FILTERS, skill: "beginner" }, {
      sortMode: "soonest",
      subTab: "nearby",
      isMineTab: false,
    });
    expect(out.map((s: any) => s.id)).not.toContain("skill");
    expect(out.map((s: any) => s.id)).toContain("keep");
  });

  it("keeps a row whose filter field is unset (null means 'not specified')", () => {
    const out = deriveNearbyList(items, { ...FILTERS, gender: "female" }, {
      sortMode: "soonest",
      subTab: "nearby",
      isMineTab: false,
    });
    // `keep` has gender "any" and must survive a female-only filter.
    expect(out.map((s: any) => s.id)).toContain("keep");
    expect(out.map((s: any) => s.id)).toContain("female");
  });

  it("honours liveOnly by comparing joined_count against capacity", () => {
    const out = deriveNearbyList(items, { ...FILTERS, liveOnly: true }, {
      sortMode: "soonest",
      subTab: "nearby",
      isMineTab: false,
    });
    expect(out.map((s: any) => s.id)).not.toContain("full");
    // A row with no joined_count at all cannot be proven to have space.
    const withNull = deriveNearbyList([row({ id: "null", joined_count: null })], { ...FILTERS, liveOnly: true }, {
      sortMode: "soonest",
      subTab: "nearby",
      isMineTab: false,
    });
    expect(withNull).toEqual([]);
  });

  it("sorts by distance for `nearest`, treating a missing distance as farthest", () => {
    const rows = [
      row({ id: "far", distance_km: 40 }),
      row({ id: "near", distance_km: 1 }),
      row({ id: "unknown", distance_km: null }),
    ];
    const out = deriveNearbyList(rows, { ...FILTERS, sortMode: "nearest" }, {
      sortMode: "nearest",
      subTab: "nearby",
      isMineTab: false,
    });
    expect(out.map((s: any) => s.id)).toEqual(["near", "far", "unknown"]);
  });

  it("sorts the trending sub-tab by joined_count desc, nulls last", () => {
    const rows = [
      row({ id: "mid", joined_count: 5 }),
      row({ id: "top", joined_count: 9 }),
      row({ id: "none", joined_count: null }),
    ];
    const out = deriveNearbyList(rows, FILTERS, {
      sortMode: "soonest",
      subTab: "trending",
      isMineTab: false,
    });
    expect(out.map((s: any) => s.id)).toEqual(["top", "mid", "none"]);
  });

  it("does NOT re-sort by trending on the Mine tab", () => {
    const rows = [row({ id: "mid", joined_count: 5 }), row({ id: "top", joined_count: 9 })];
    const out = deriveNearbyList(rows, FILTERS, {
      sortMode: "soonest",
      subTab: "trending",
      isMineTab: true,
    });
    expect(out.map((s: any) => s.id)).toEqual(["mid", "top"]);
  });

  it("shows History newest-to-oldest across cancelled, completed and archived sessions", () => {
    const grouped = {
      completed: [
        row({ id: "oct", status: "completed", end_at: "2026-10-20T19:00:00.000Z" }),
        row({ id: "july-cancelled", status: "cancelled", end_at: "2026-07-08T19:00:00.000Z" }),
      ],
      archived: [
        row({ id: "nov", status: "completed", end_at: "2026-11-10T19:00:00.000Z" }),
        row({ id: "july-cancelled", status: "cancelled", end_at: "2026-07-08T19:00:00.000Z" }),
      ],
    };
    const out = deriveMineList(grouped, { subTab: "history", now: null });
    expect(out.map((s: any) => s.id)).toEqual(["nov", "oct", "july-cancelled"]);
  });

  it("sorts History from start date when end date is invalid and leaves undated rows last", () => {
    const grouped = {
      completed: [
        row({ id: "undated", start_at: null, end_at: null }),
        row({ id: "fallback", start_at: "2026-11-11T14:00:00Z", end_at: "invalid" }),
        row({ id: "old", start_at: "2026-09-15T14:00:00Z", end_at: null }),
      ],
      archived: [],
    };
    expect(deriveMineList(grouped, { subTab: "history", now: null }).map((s: any) => s.id))
      .toEqual(["fallback", "old", "undated"]);
  });

  it("dedupes the active sub-tab across active/upcoming/invited", () => {
    const shared = row({ id: "dup" });
    const grouped = { active: [shared], upcoming: [shared], invited: [row({ id: "inv" })] };
    const out = deriveMineList(grouped, { subTab: "active", now: null });
    expect(out.map((s: any) => s.id)).toEqual(["dup", "inv"]);
  });

  it("returns [] for a Mine sub-tab with no data", () => {
    expect(deriveMineList(null, { subTab: "hosting", now: 1 })).toEqual([]);
    expect(deriveMineList(undefined, { subTab: "active", now: 1 })).toEqual([]);
    expect(deriveMineList({}, { subTab: "history", now: 1 })).toEqual([]);
  });

  it("maps only rows that carry coordinates", () => {
    const list = [row({ id: "a", lat: 1, lng: 2 }), row({ id: "b", lat: null, lng: null })];
    const markers = deriveMapMarkers(list);
    expect(markers).toEqual([{ id: "a", lat: 1, lng: 2, title: "Session", visibility: "public" }]);
  });
});

// ---------------------------------------------------------------------------
// 3. The route memoises the derivation with an explicit dependency array.
// ---------------------------------------------------------------------------

describe("T020 the /sessions route memoises the derivation", () => {
  it("calls the pure derive functions from inside useMemo blocks", () => {
    // The list derivations belong to /sessions; map pins belong to /sessions/map
    // (T050 wired the previously-unused deriveMapMarkers into its real owner).
    for (const fn of ["deriveNearbyList", "deriveMineList"]) {
      expect(routeSrc, `${fn} must be used by the route`).toContain(fn);
    }
    const mapSrc = readFileSync("src/routes/sessions.map.tsx", "utf8");
    expect(mapSrc, "deriveMapMarkers must be used by the map route").toContain(
      "deriveMapMarkers",
    );
  });

  it("keeps an explicit dependency array on every useMemo", () => {
    // Every useMemo in the route must be called with TWO arguments — the
    // factory and a real dependency array. `useMemo(fn)` re-runs on every
    // render, and `useMemo(fn, [])` would freeze the derivation forever.
    // Paren-balance each call so a nested `]` cannot fool the check.
    const offenders: string[] = [];
    const re = /useMemo(?:<[^>]*>)?\(/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(routeSrc)) !== null) {
      const open = m.index + m[0].length - 1;
      let depth = 0;
      let close = -1;
      for (let i = open; i < routeSrc.length; i++) {
        if (routeSrc[i] === "(") depth++;
        else if (routeSrc[i] === ")") {
          depth--;
          if (depth === 0) {
            close = i;
            break;
          }
        }
      }
      expect(close, "unbalanced useMemo call").toBeGreaterThan(-1);
      const body = routeSrc.slice(open + 1, close);
      // The second argument starts at the first top-level comma.
      let d = 0;
      let split = -1;
      for (let i = 0; i < body.length; i++) {
        const c = body[i];
        if (c === "(" || c === "[" || c === "{") d++;
        else if (c === ")" || c === "]" || c === "}") d--;
        else if (c === "," && d === 0) {
          split = i;
          break;
        }
      }
      const deps = split === -1 ? "" : body.slice(split + 1).trim();
      if (!deps.startsWith("[")) {
        offenders.push(`useMemo(${body.slice(0, 60).replace(/\s+/g, " ")}…)`);
      }
    }
    expect(offenders, offenders.join("\n")).toEqual([]);
  });

  it("feeds useVenueBadgeFallbackHint a stable array, not a fresh flatMap", () => {
    // The hook's effect is keyed on the array identity. Passing
    // `(pages ?? []).flatMap(...)` inline re-ran that effect on EVERY
    // render of a 1 680-line route.
    const call = routeSrc.match(/useVenueBadgeFallbackHint\(([^;]*)\);/);
    expect(call, "useVenueBadgeFallbackHint must be called with a single argument").not.toBeNull();
    expect(call![1]).not.toMatch(/flatMap|\.map\(/);
  });

  it("memoises mineCounts instead of rebuilding two Sets every render", () => {
    expect(routeSrc).toMatch(/const mineCounts\s*=\s*useMemo/);
  });
});

// ---------------------------------------------------------------------------
// 4. The tab switch paints immediately; only the list work is deferred.
// ---------------------------------------------------------------------------

describe("T020 the tab switch is instant and the list work is deferred", () => {
  it("setSubTab navigates synchronously — no debounce, no setTimeout", () => {
    const body = routeSrc.slice(
      routeSrc.indexOf("const setSubTab ="),
      routeSrc.indexOf("};", routeSrc.indexOf("const setSubTab =")),
    );
    expect(body).toContain("navigate(");
    expect(body).not.toMatch(/setTimeout|setInterval|useDebounce|debounce/);
  });

  it("the visible tab state reads the raw subTab, not a deferred copy", () => {
    // The pill's aria-selected is the accessibility contract for which tab
    // is showing. If it read the deferred value the tab would appear to
    // lag behind the click — the exact failure the task calls "Wrong".
    const selected = routeSrc.match(/aria-selected=\{[^}]*subTab[^}]*\}/g) ?? [];
    expect(selected.length).toBeGreaterThan(0);
    for (const s of selected) {
      expect(s).not.toMatch(/deferred|Deferred/);
    }
  });

  it("the list derivation reads a deferred subTab", () => {
    expect(routeSrc).toMatch(/useDeferredValue/);
    // The deferred copy must actually reach the derivation. Anchor on the
    // CALL SITE — the first occurrence of the name is the import statement.
    const call = routeSrc.indexOf("deriveNearbyList(nearbyItems");
    expect(call, "the route must call deriveNearbyList with the flattened items").toBeGreaterThan(-1);
    const memoBlock = routeSrc.slice(call, routeSrc.indexOf("];", call));
    expect(memoBlock).toMatch(/deferred/i);
  });

  it("defers the list subtree's identity so a tab click does not remount it in the same render", () => {
    // `key={`${primaryTab}:${subTab}`}` put the whole list's unmount and
    // remount — every PremiumSessionCard, the virtualizer and the realtime
    // subscriptions — INSIDE the click's own render, so the paint waited
    // for all of it. The key now follows the DEFERRED mode: the pill
    // paints first and the remount happens in the follow-up render.
    //
    // The remount is deliberately kept. It is what resets the virtualizer,
    // so switching tabs still shows the top of the new list instead of
    // landing the player mid-way down a differently-sorted one.
    expect(routeSrc).not.toMatch(/key=\{`\$\{primaryTab\}:\$\{subTab\}`\}/);
    expect(routeSrc).not.toMatch(/key=\{"\$\{primaryTab\}:\$\{subTab\}"\}/);
    expect(routeSrc).toMatch(/key=\{deferredListMode\}/);
  });

  it("derives the deferred mode from a single primitive, so Object.is can settle it", () => {
    // Deferring an object literal would hand useDeferredValue a new
    // reference on every render, so it would never settle and the list
    // would re-derive forever. A template literal or a string literal is
    // fine; `{ ... }` / `[ ... ]` is not.
    const decl = routeSrc.match(/const listMode\s*=\s*([\s\S]*?);/);
    expect(decl, "listMode must be declared").not.toBeNull();
    const value = decl![1].trim();
    expect(value, `listMode must be a primitive, got: ${value}`).toMatch(/^(`[^`]*`|'[^']*'|"[^"]*")$/);
    expect(routeSrc).toMatch(/useDeferredValue\(listMode\)/);
  });
});
