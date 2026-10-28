/**
 * 022 T290 / spec 007 T025 (FR-010, contract C1) — the host is not a roster
 * participant.
 *
 * The roster the host page renders comes from `getHostOpsDashboard`, which
 * splits participants with `splitHostFromRoster`. These cases pin the rule at
 * that seam: the host appears exactly once, in the host slot.
 *
 * Control (mandatory): a host who is also playing appears once, not twice.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { splitHostFromRoster } from "@/lib/session-roster";

const HOST = "11111111-1111-4111-8111-111111111111";
const PLAYER_A = "22222222-2222-4222-8222-222222222222";
const PLAYER_B = "33333333-3333-4333-8333-333333333333";

describe("splitHostFromRoster", () => {
  it("keeps every row a player when the host has no participant row", () => {
    const rows = [
      { id: "p1", user_id: PLAYER_A, status: "joined" },
      { id: "p2", user_id: PLAYER_B, status: "joined" },
    ];

    const { host, players } = splitHostFromRoster(rows, HOST);

    expect(host).toBeNull();
    expect(players).toHaveLength(2);
    expect(players.map((p) => p.user_id)).toEqual([PLAYER_A, PLAYER_B]);
  });

  it("removes the host row from the player roster", () => {
    const rows = [
      { id: "p1", user_id: PLAYER_A, status: "joined" },
      { id: "host-row", user_id: HOST, status: "joined" },
    ];

    const { host, players } = splitHostFromRoster(rows, HOST);

    expect(host?.id).toBe("host-row");
    expect(players.map((p) => p.user_id)).toEqual([PLAYER_A]);
  });

  it("control: a host who is also playing appears once, not twice", () => {
    const rows = [
      { id: "host-row", user_id: HOST, status: "joined" },
      { id: "p1", user_id: PLAYER_A, status: "joined" },
    ];

    const { host, players } = splitHostFromRoster(rows, HOST);
    const appearances = players.filter((p) => p.user_id === HOST).length + (host ? 1 : 0);

    expect(appearances).toBe(1);
    expect(host?.status).toBe("joined");
  });

  it("collapses duplicate host rows into a single host entry", () => {
    const rows = [
      { id: "host-row-1", user_id: HOST, status: "joined" },
      { id: "host-row-2", user_id: HOST, status: "attended" },
      { id: "p1", user_id: PLAYER_A, status: "joined" },
    ];

    const { host, players } = splitHostFromRoster(rows, HOST);

    expect(host?.id).toBe("host-row-1");
    expect(players).toHaveLength(1);
    expect(players[0].user_id).toBe(PLAYER_A);
  });

  it("preserves player order", () => {
    const rows = [
      { id: "p2", user_id: PLAYER_B, status: "joined" },
      { id: "p1", user_id: PLAYER_A, status: "joined" },
    ];

    const { players } = splitHostFromRoster(rows, HOST);

    expect(players.map((p) => p.id)).toEqual(["p2", "p1"]);
  });

  it("cannot match a host when hostId is missing, so nobody is hidden", () => {
    const rows = [{ id: "p1", user_id: PLAYER_A, status: "joined" }];

    expect(splitHostFromRoster(rows, null)).toEqual({ host: null, players: rows });
    expect(splitHostFromRoster(rows, undefined).players).toHaveLength(1);
    expect(splitHostFromRoster(null, HOST)).toEqual({ host: null, players: [] });
  });
});

describe("host dashboard uses the split", () => {
  const source = readFileSync(join(process.cwd(), "src/lib/host-ops.functions.ts"), "utf8");

  it("routes participants through splitHostFromRoster", () => {
    expect(source).toContain("splitHostFromRoster(");
  });

  it("no longer filters the host inline", () => {
    expect(source).not.toMatch(
      /rawParticipants\.filter\(\s*\(p: any\)\s*=>\s*p\.user_id !== session\.host_id/,
    );
  });
});
