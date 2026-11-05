/**
 * 027 US2 (T010): host-controlled bench capacity.
 *
 * Contract: `position_limits.SUB` is already the per-team substitute cap the
 * lineup RPC enforces. `bench_per_team` is an optional strict input that
 * overrides the derived `defaultLimits(...).subCap`; omitting it keeps the
 * derived value. 028 R028-49 makes the bench part of the booking capacity, so
 * the host editor saves (starters + bench) x teams with the lineup change.
 *
 * Seams:
 * - real `saveLineupSettings` against an in-memory Supabase surface;
 * - `lineupSavePayload` / `lineupSaveFields` for the wizard and edit sheet;
 * - `TeamsLineupStep` rendered for Football and Futsal.
 */
import { describe, it, expect, vi, beforeEach, afterEach, beforeAll } from "vitest";

const h = vi.hoisted(() => ({
  audits: [] as Array<Record<string, unknown>>,
  notified: [] as Array<{ userIds: string[]; category: string }>,
}));

vi.mock("@/lib/admin-audit.server", () => ({
  writeAdminAudit: async (entry: Record<string, unknown>) => {
    h.audits.push(entry);
  },
}));

vi.mock("@/lib/notify.server", () => ({
  notifyUsers: async (args: { userIds: string[]; category: string }) => {
    h.notified.push(args);
    return { ok: true };
  },
}));

vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: { rpc: async () => ({ data: null, error: null }) },
}));

vi.mock("@/lib/i18n", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/i18n")>();
  return {
    ...actual,
    useI18n: () => ({
      t: (key: string, values?: Record<string, string | number>) =>
        actual.translate("en", key, values),
      locale: "en",
      dir: "ltr",
    }),
  };
});

import React from "react";
import { render, screen, cleanup, fireEvent, within } from "@testing-library/react";
import {
  TeamsLineupStep,
  DEFAULT_TEAMS_LINEUP,
  lineupSaveFields,
  lineupSavePayload,
} from "@/components/lineup/TeamsLineupStep";
import { buildLineupShareText } from "@/components/lineup/SessionLineupBlock";
import { saveLineupSettings } from "@/lib/lineup/lineup.server";

const saveSpy = vi.fn(async (_args: unknown) => ({ ok: true }));
const toastMock = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn(), message: vi.fn() }));

vi.mock("@tanstack/react-start", () => {
  const chain: any = {
    middleware: () => chain,
    inputValidator: () => chain,
    client: () => chain,
    server: () => chain,
    handler: () => async () => undefined,
  };
  return {
    useServerFn: (fn: unknown) => fn,
    createMiddleware: () => chain,
    createServerFn: () => chain,
  };
});

vi.mock("@/lib/lineup/lineup.functions", () => ({
  saveSessionLineupSettings: (...args: unknown[]) => saveSpy(...(args as [unknown])),
  setSessionWhatsappLink: vi.fn(async () => ({ ok: true })),
}));

vi.mock("sonner", () => ({ toast: toastMock }));

const SESSION = "11111111-1111-4111-8111-111111111111";
const HOST = "22222222-2222-4222-8222-222222222222";
const OUTSIDER = "55555555-5555-4555-8555-555555555555";
const SPORT = "66666666-6666-4666-8666-666666666666";
const FUTSAL = "77777777-7777-4777-8777-777777777777";

type Row = Record<string, unknown>;
type RpcOutcome = { data: unknown; error: { message: string } | null };

function makeDb(opts: {
  tables: Record<string, Row[]>;
  user?: string | null;
  rpc?: (name: string, args: Record<string, unknown>) => RpcOutcome;
}) {
  const rpcCalls: Array<{ name: string; args: Record<string, unknown> }> = [];
  const client = {
    from(table: string) {
      const filters: Array<(r: Row) => boolean> = [];
      let single = false;
      const q: any = {
        select() {
          return q;
        },
        eq(col: string, val: unknown) {
          filters.push((r) => r[col] === val);
          return q;
        },
        in(col: string, vals: unknown[]) {
          filters.push((r) => vals.includes(r[col]));
          return q;
        },
        maybeSingle() {
          single = true;
          return q;
        },
        then(resolve: (v: unknown) => unknown, reject: (e: unknown) => unknown) {
          const rows = (opts.tables[table] ?? []).filter((r) => filters.every((f) => f(r)));
          const out = single ? { data: rows[0] ?? null, error: null } : { data: rows, error: null };
          return Promise.resolve(out).then(resolve, reject);
        },
      };
      return q;
    },
    async rpc(name: string, args: Record<string, unknown>) {
      rpcCalls.push({ name, args });
      if (name === "has_role") return { data: false, error: null };
      return opts.rpc ? opts.rpc(name, args) : { data: null, error: null };
    },
    auth: {
      getUser: async () => ({ data: { user: opts.user ? { id: opts.user } : null }, error: null }),
    },
  };
  return { client, rpcCalls };
}

function baseTables(
  over: { capacity?: number; sportId?: string; playFormat?: string } = {},
): Record<string, Row[]> {
  return {
    sessions: [
      {
        id: SESSION,
        host_id: HOST,
        visibility: "public",
        access: "open",
        fee_cents: 0,
        capacity: over.capacity ?? 30,
        play_format: over.playFormat ?? "11v11",
        sport_id: over.sportId ?? SPORT,
      },
    ],
    sports: [
      { id: SPORT, name: "Football" },
      { id: FUTSAL, name: "Futsal" },
    ],
    session_lineup_settings: [],
    session_lineup_spots: [],
    profiles: [],
    session_participants: [],
    participant_payments: [],
  };
}

const SETTINGS_INPUT = { sessionId: SESSION, teamCount: 2, formation: "4-3-3" };

beforeAll(() => {
  if (!window.matchMedia) {
    window.matchMedia = ((query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => false,
    })) as unknown as typeof window.matchMedia;
  }
});

beforeEach(() => {
  h.audits.length = 0;
  h.notified.length = 0;
  saveSpy.mockClear();
  toastMock.success.mockClear();
  toastMock.error.mockClear();
});

afterEach(cleanup);

describe("027 T010 bench payload", () => {
  it("sends bench_per_team only when the host chose one", () => {
    expect(lineupSavePayload("Football", "11v11", DEFAULT_TEAMS_LINEUP)).toEqual({
      team_count: 2,
      formation: "4-3-3",
    });
    expect(
      lineupSavePayload("Football", "11v11", { ...DEFAULT_TEAMS_LINEUP, benchPerTeam: 3 }),
    ).toEqual({ team_count: 2, formation: "4-3-3", bench_per_team: 3 });
  });

  it("keeps bench_per_team through the edit-sheet fields, including zero", () => {
    expect(lineupSaveFields("Futsal", "5v5", { ...DEFAULT_TEAMS_LINEUP, benchPerTeam: 0 })).toEqual(
      { team_count: 2, formation: "1-2-1", bench_per_team: 0 },
    );
    expect(lineupSaveFields("Badminton", null, DEFAULT_TEAMS_LINEUP)).toBeNull();
  });
});

describe("027 T010 bench server contract", () => {
  it("stores an explicit bench as position_limits.SUB and moves the join capacity with it", async () => {
    const { client, rpcCalls } = makeDb({
      tables: baseTables({ capacity: 30 }),
      user: HOST,
      rpc: (name) =>
        name === "host_set_lineup_settings_with_capacity"
          ? { data: { team_count: 2, formation: "4-3-3", moved: [] }, error: null }
          : { data: null, error: null },
    });

    const result = await saveLineupSettings(client, HOST, { ...SETTINGS_INPUT, benchPerTeam: 3 });

    expect(result).toMatchObject({ ok: true });
    const call = rpcCalls.find((c) => c.name === "host_set_lineup_settings_with_capacity");
    expect(call).toBeTruthy();
    expect((call!.args.p_position_limits as Record<string, number>).SUB).toBe(3);
    // (11 starters + 3 bench) × 2 teams — the bench is part of the join limit.
    expect(call!.args.p_capacity).toBe(28);
    expect(h.audits.at(-1)).toMatchObject({
      after: { position_limits: expect.objectContaining({ SUB: 3 }), capacity: 28 },
    });
  });

  it("keeps the capacity-derived SUB cap when bench_per_team is omitted", async () => {
    const { client, rpcCalls } = makeDb({
      tables: baseTables({ capacity: 30 }),
      user: HOST,
      rpc: (name) =>
        name === "host_set_lineup_settings"
          ? { data: { team_count: 2, formation: "4-3-3", moved: [] }, error: null }
          : { data: null, error: null },
    });

    await saveLineupSettings(client, HOST, SETTINGS_INPUT);

    const call = rpcCalls.find((c) => c.name === "host_set_lineup_settings");
    // 30 players / 2 teams = 15 per team - 11 starters = 4 substitutes.
    expect((call!.args.p_position_limits as Record<string, number>).SUB).toBe(4);
  });

  it("accepts zero bench players", async () => {
    const { client, rpcCalls } = makeDb({
      tables: baseTables(),
      user: HOST,
      rpc: (name) =>
        name === "host_set_lineup_settings_with_capacity"
          ? { data: { team_count: 2, formation: "4-3-3", moved: [] }, error: null }
          : { data: null, error: null },
    });

    const result = await saveLineupSettings(client, HOST, { ...SETTINGS_INPUT, benchPerTeam: 0 });
    expect(result).toMatchObject({ ok: true });
    const call = rpcCalls.find((c) => c.name === "host_set_lineup_settings_with_capacity");
    expect((call!.args.p_position_limits as Record<string, number>).SUB).toBe(0);
    // 11 starters × 2 teams, no bench.
    expect(call!.args.p_capacity).toBe(22);
  });

  it.each([-1, 100, 2.5])("refuses the out-of-range bench %s before any write", async (bench) => {
    const { client, rpcCalls } = makeDb({ tables: baseTables(), user: HOST });

    const result = await saveLineupSettings(client, HOST, {
      ...SETTINGS_INPUT,
      benchPerTeam: bench as number,
    });

    expect(result).toMatchObject({ ok: false, code: "INVALID_BENCH" });
    expect(rpcCalls.map((c) => c.name)).not.toContain("host_set_lineup_settings");
    expect(h.audits).toHaveLength(0);
  });

  it("refuses a non-host bench change before any write", async () => {
    const { client, rpcCalls } = makeDb({ tables: baseTables(), user: OUTSIDER });

    const result = await saveLineupSettings(client, OUTSIDER, {
      ...SETTINGS_INPUT,
      benchPerTeam: 5,
    });

    expect(result).toMatchObject({ ok: false, code: "NOT_HOST" });
    expect(rpcCalls.map((c) => c.name)).not.toContain("host_set_lineup_settings");
  });

  it("surfaces the RPC's unsafe-reduction refusal and writes no audit", async () => {
    const { client } = makeDb({
      tables: baseTables(),
      user: HOST,
      rpc: (name) =>
        name === "host_set_lineup_settings_with_capacity"
          ? { data: null, error: { message: "SUB_CAP_FULL" } }
          : { data: null, error: null },
    });

    const result = await saveLineupSettings(client, HOST, { ...SETTINGS_INPUT, benchPerTeam: 1 });

    expect(result).toMatchObject({ ok: false, code: "SUB_CAP_FULL" });
    expect(h.audits).toHaveLength(0);
  });
});

describe("027 T010 bench control", () => {
  it("shows the derived bench for Football and saves the host's choice", () => {
    const onChange = vi.fn();
    render(
      <TeamsLineupStep
        sportName="Football"
        playFormat="11v11"
        capacity={30}
        value={DEFAULT_TEAMS_LINEUP}
        onChange={onChange}
      />,
    );

    const group = screen.getByRole("group", { name: /bench players per team/i });
    expect(within(group).getByTestId("bench-value").textContent).toBe("4");
    expect(screen.getByText(/\(starters \+ bench\) × teams/i)).toBeTruthy();
    // 11 starters + the derived 4 bench, two teams = the 30 booked seats.
    expect(screen.getByTestId("bench-capacity-preview").textContent).toBe("Capacity: 30 → 30");

    // The stepper is 44px tall and 44px wide at the mobile size.
    const more = within(group).getByRole("button", { name: /more bench players/i });
    expect(more.className).toContain("min-h-11");
    expect(more.className).toContain("min-w-11");

    fireEvent.click(more);
    expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ benchPerTeam: 5 }));
  });

  it("clamps typed values to 0..99 instead of saving an impossible bench", () => {
    const onChange = vi.fn();
    render(
      <TeamsLineupStep
        sportName="Futsal"
        playFormat="5v5"
        capacity={16}
        value={DEFAULT_TEAMS_LINEUP}
        onChange={onChange}
      />,
    );

    const top = render(
      <TeamsLineupStep
        sportName="Futsal"
        playFormat="5v5"
        capacity={16}
        value={{ ...DEFAULT_TEAMS_LINEUP, benchPerTeam: 99 }}
        onChange={onChange}
      />,
    );
    const topGroup = within(top.container).getByRole("group", {
      name: /bench players per team/i,
    });
    const topMore = within(topGroup).getByRole("button", { name: /more bench players/i });
    expect(topMore).toHaveProperty("disabled", true);
    fireEvent.click(topMore);
    expect(onChange).not.toHaveBeenCalled();
    top.unmount();

    const bottom = render(
      <TeamsLineupStep
        sportName="Futsal"
        playFormat="5v5"
        capacity={16}
        value={{ ...DEFAULT_TEAMS_LINEUP, benchPerTeam: 0 }}
        onChange={onChange}
      />,
    );
    const bottomGroup = within(bottom.container).getByRole("group", {
      name: /bench players per team/i,
    });
    const bottomFewer = within(bottomGroup).getByRole("button", {
      name: /fewer bench players/i,
    });
    expect(bottomFewer).toHaveProperty("disabled", true);
    fireEvent.click(bottomFewer);
    expect(onChange).not.toHaveBeenCalled();
  });

  it("saves the bench through the same server fn in the edit sheet", async () => {
    render(
      <TeamsLineupStep
        sportName="Football"
        playFormat="11v11"
        capacity={30}
        saveSessionId={SESSION}
        savedDraft={DEFAULT_TEAMS_LINEUP}
      />,
    );

    const group = screen.getByRole("group", { name: /bench players per team/i });
    fireEvent.click(within(group).getByRole("button", { name: /more bench players/i }));
    // A bench change is a capacity change: the host reviews it, then confirms.
    fireEvent.click(await screen.findByRole("button", { name: "Save lineup changes" }));

    await vi.waitFor(() => expect(saveSpy).toHaveBeenCalledTimes(1));
    expect(saveSpy.mock.calls[0][0]).toMatchObject({
      data: {
        session_id: SESSION,
        team_count: 2,
        formation: "4-3-3",
        bench_per_team: 5,
        // The bench is part of the booking capacity, written in the same save.
        capacity: 32,
      },
    });
  });

  it("the WhatsApp list uses the same bench cap as the pitch", () => {
    const text = buildLineupShareText({
      view: {
        sessionId: SESSION,
        enabled: true,
        sport: "Futsal",
        format: "5v5",
        teamCount: 2,
        formation: "1-2-1",
        capacity: 10,
        teams: [
          { index: 0, name: "Team Green", color: "green" },
          { index: 1, name: "Team Gold", color: "gold" },
        ],
        positionLimits: { GK: 1, FIXO: 1, ALA: 1, ALA2: 1, PIVO: 1, SUB: 5 },
        spots: [],
        mySpot: null,
        canEdit: true,
      },
      title: "Futsal Night",
      startAt: null,
      joinPath: "/sessions/x",
    });

    // Five bench places per team, built from the same view the pitch reads.
    expect(text.match(/Sub \d/g)).toHaveLength(10);
  });
});
