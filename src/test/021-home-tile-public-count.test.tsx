// 021 T014 / FR-003, FR-004 — the Home sessions tile shows the PUBLIC count and
// reports honest failure states. Regression guard for a real defect: the tile
// previously received the viewer's personal joined count under a public label.
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { countStateFor } from "@/components/home/GlobalProofTiles";

const ROOT = join(__dirname, "..", "..");
const read = (file: string) => readFileSync(join(ROOT, file), "utf8");

describe("021 T014 count states including failure", () => {
  it("a failed public read is error, never a confident zero", () => {
    expect(countStateFor(null, "error")).toBe("error");
    expect(countStateFor(0, "error")).toBe("error");
  });

  it("a last-good value served past its TTL is stale, and keeps its number", () => {
    expect(countStateFor(9, "stale")).toBe("stale");
  });

  it("stale without a number falls back to unknown rather than inventing one", () => {
    expect(countStateFor(null, "stale")).toBe("unknown");
  });

  it("ordinary states are unchanged when no failure is reported", () => {
    expect(countStateFor(undefined)).toBe("loading");
    expect(countStateFor(null)).toBe("unknown");
    expect(countStateFor(0)).toBe("zero");
    expect(countStateFor(12)).toBe("ok");
  });

  it("the sessions state is only applied to the sessions tile", () => {
    const src = read("src/components/home/GlobalProofTiles.tsx");
    expect(src).toContain('s.label === translate("home.proof.sessions") ? sessionsState : null');
  });
});

describe("021 T014 Home tile reads the public count, not the personal one", () => {
  it("the route feeds the sessions tile from hostedSessions, an app-wide public count, never the personal one", () => {
    const src = read("src/routes/_tabs.index.tsx");
    expect(src).toContain("<GlobalProofTiles sessions={stats?.hostedSessions}");
    expect(src).not.toMatch(/<GlobalProofTiles sessions=\{stats\?\.sessions\}/);
  });

  it("the server keeps the personal joined count out of the public field", () => {
    const src = read("src/lib/home.functions.ts");
    expect(src).toContain("openSessions: openSessionsCount");
    // The personal joined count still exists under its own name.
    expect(src).toContain("stats: { sessions: myJoinsCount");
  });

  it("the server reads the snapshot mapper's shape, not the raw snapshot", () => {
    const src = read("src/lib/home.functions.ts");
    expect(src).toContain("openSessionsRead.count ?? null");
    expect(src).toContain("openSessionsRead.error == null");
    // Reading the raw field on the mapper result would silently yield null for every Home count.
    expect(src).not.toMatch(/openSessionsSnapshot\?\.openSessions/);
  });

  it("the server does not hard-code the snapshot to a wrong index", () => {
    const src = read("src/lib/home.functions.ts");
    expect(src).toMatch(/Promise\.allSettled\(\[[\s\S]*?getOpenSessionSnapshot/);
  });
});
