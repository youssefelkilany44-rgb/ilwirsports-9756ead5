/**
 * Guardrail: a proof-tile label must read the number its copy promises (incident 2026-10-26).
 *
 * The Home tile whose copy says "hosted worldwide" (`home.proof.sessionsGuide`) showed
 * "0 sessions". The route passed `stats?.openSessions` (the upcoming open-session snapshot,
 * zero once every session had ended) into the tile. The tests pinned the wrong prop, so they
 * encoded the bug. Rules:
 *  1. In GlobalProofTiles, each guide label (`home.proof.*Guide`) sits in a tile whose `raw` is
 *     the prop that carries its own number: sessions -> sessions, clubs -> clubs, mvps -> mvps.
 *  2. The Home route feeds the sessions tile from `stats?.hostedSessions` (app-wide, public).
 *  3. getHomeFeed/home.functions produces `hostedSessions` from the hosted-worldwide count.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const read = (p: string) => readFileSync(resolve(process.cwd(), p), "utf8");
const TILES = "src/components/home/GlobalProofTiles.tsx";
const HOME_ROUTE = "src/routes/_tabs.index.tsx";
const HOME_FN = "src/lib/home.functions.ts";

/**
 * Pure: the `raw:` identifier of the tile object whose `guide:` uses `translate("<key>")`.
 * Each tile is a flat object literal with no nested braces, so the nearest enclosing `{}` is the tile.
 */
function tileRawFor(src: string, guideKey: string): string | null {
  const at = src.indexOf(`guide: translate("${guideKey}")`);
  if (at < 0) return null;
  const open = src.lastIndexOf("{", at);
  const close = src.indexOf("}", at);
  if (open < 0 || close < 0) return null;
  const block = src.slice(open, close);
  return /raw:\s*([\w$.?]+)/.exec(block)?.[1] ?? null;
}

const GUIDE_TO_PROP: Array<[guideKey: string, prop: string]> = [
  ["home.proof.sessionsGuide", "sessions"],
  ["home.proof.clubsGuide", "clubs"],
  ["home.proof.mvpsGuide", "mvps"],
];

describe("each proof-tile label reads its own number", () => {
  const tiles = read(TILES);

  it.each(GUIDE_TO_PROP)("%s is paired with the %s prop", (guideKey, prop) => {
    expect(tileRawFor(tiles, guideKey)).toBe(prop);
  });
});

describe("the Home route feeds the sessions tile from hostedSessions", () => {
  const route = read(HOME_ROUTE);

  it("passes stats?.hostedSessions (not openSessions) into GlobalProofTiles sessions", () => {
    expect(route).toMatch(/<GlobalProofTiles[^>]*\bsessions=\{stats\?\.hostedSessions\}/);
    expect(route).not.toMatch(/<GlobalProofTiles[^>]*\bsessions=\{stats\?\.openSessions\}/);
  });

  it("keeps the sessions state paired with hostedSessions", () => {
    expect(route).toMatch(/sessionsState=\{stats\?\.hostedSessionsState/);
  });
});

describe("the server feed produces hostedSessions from the hosted-worldwide count", () => {
  const fn = read(HOME_FN);

  it("returns hostedSessions in the stats object", () => {
    expect(fn).toMatch(/hostedSessions:\s*hostedSessionsCount/);
  });
});

describe("detector negative controls (the bug must fail the check)", () => {
  it("the 2026-10-26 tile pairing (sessions guide reading openSessions) is caught", () => {
    const bad =
      '{ label: translate("home.proof.sessions"),\n raw: openSessions,\n guide: translate("home.proof.sessionsGuide"), }';
    expect(tileRawFor(bad, "home.proof.sessionsGuide")).toBe("openSessions");
    expect(tileRawFor(bad, "home.proof.sessionsGuide")).not.toBe("sessions");
  });

  it("a guide key that is absent from the source reports null, not a silent match", () => {
    expect(tileRawFor("no tiles here", "home.proof.sessionsGuide")).toBeNull();
  });

  it("the route regex rejects the HEAD wiring", () => {
    const head =
      "<GlobalProofTiles sessions={stats?.openSessions} sessionsState={stats?.openSessionsState ?? null} />";
    expect(head).toMatch(/<GlobalProofTiles[^>]*\bsessions=\{stats\?\.openSessions\}/);
    expect(head).not.toMatch(/<GlobalProofTiles[^>]*\bsessions=\{stats\?\.hostedSessions\}/);
  });
});
