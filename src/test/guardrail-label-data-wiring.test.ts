/**
 * A90 — label/data integrity: public "attendance-verified worldwide" means
 * actual non-host QR or joined-player-review validation, NOT hosted, open,
 * personal joined or guest-review totals. Preserve the old negative controls.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const read = (p: string) => readFileSync(resolve(process.cwd(), p), "utf8");
const TILES = "src/components/home/GlobalProofTiles.tsx";
const HOME_ROUTE = "src/routes/_tabs.index.tsx";
const HOME_FN = "src/lib/home.functions.ts";
const PLAY_FN = "src/lib/play-page.functions.ts";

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

describe("proof-tile number matches its copy", () => {
  const tiles = read(TILES);
  it.each(GUIDE_TO_PROP)("%s reads its own %s prop", (guideKey, prop) => {
    expect(tileRawFor(tiles, guideKey)).toBe(prop);
  });
});

describe("A90 shared attendance-validated sessions", () => {
  const route = read(HOME_ROUTE);
  const home = read(HOME_FN);
  const play = read(PLAY_FN);

  it("Home passes the validated, not hosted/open/personal value and paired failure state", () => {
    expect(route).toMatch(/<GlobalProofTiles[^>]*\bsessions=\{stats\?\.validatedSessions\}/);
    expect(route).toMatch(/sessionsState=\{stats\?\.validatedSessionsState/);
    expect(route).not.toMatch(/<GlobalProofTiles[^>]*\bsessions=\{stats\?\.(hostedSessions|openSessions|sessions)\}/);
  });

  it("Home and /play use the exact same server-side validated snapshot function", () => {
    expect(home).toContain("getValidatedSessionSnapshot({ asOf:");
    expect(home).toMatch(/validatedSessions:\s*validatedSessionsCount/);
    expect(play).toContain("getValidatedSessionSnapshot()");
    const playRoute = read("src/routes/play.tsx");
    expect(playRoute).toContain("${stats.data.validatedCount} Verified sessions");
    expect(playRoute).toContain("${stats.data.sessionCount} Open sessions");
  });

  it("does not mistake a hosted row, a personal join, or an open session for validation", () => {
    const bad = '<GlobalProofTiles sessions={stats?.openSessions} sessionsState={stats?.openSessionsState} />';
    expect(bad).toMatch(/sessions=\{stats\?\.openSessions\}/);
    expect(bad).not.toMatch(/sessions=\{stats\?\.validatedSessions\}/);
    expect(tileRawFor('{ raw: openSessions, guide: translate("home.proof.sessionsGuide"), }',
      "home.proof.sessionsGuide")).toBe("openSessions");
  });
});
