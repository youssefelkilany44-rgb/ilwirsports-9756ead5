import { beforeEach, describe, expect, it, vi } from "vitest";

const LEAGUE = "11111111-1111-4111-8111-111111111111";
const SEASON = "22222222-2222-4222-8222-222222222222";

const h = vi.hoisted(() => ({
  guardOk: true,
  leagues: new Map<string, Record<string, unknown>>(),
  seasons: new Map<string, Record<string, unknown>>(),
  counts: {} as Record<string, number>,
  rpcResult: null as Record<string, unknown> | null,
  readError: false,
  rpcCalls: [] as Array<{ name: string; args: Record<string, unknown> }>,
  leagueCreates: [] as Array<Record<string, unknown>>,
  seasonCreates: [] as Array<Record<string, unknown>>,
  tokens: new Map<string, { target: string; fingerprint: string }>(),
  seq: 0,
}));

vi.mock("@/lib/mcp/tools/_staff", () => ({
  COMPETITION_ROLES: ["admin", "super_admin", "tournament_manager"],
  requireStaff: async () => h.guardOk
    ? { ok: true, userId: "staff-1", role: "tournament_manager" }
    : { ok: false, code: "forbidden", error: "Competition staff required." },
  guardStaffError: () => ({ isError: true, content: [{ type: "text", text: "[forbidden] Competition staff required." }] }),
}));

vi.mock("@/lib/mcp/tools/_admin", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  supabaseServiceRole: () => ({
    from(table: string) {
      const filters: Record<string, unknown> = {};
      let selected = "*";
      const query: any = {
        select: (columns = "*") => { selected = columns; return query; },
        eq: (key: string, value: unknown) => { filters[key] = value; return query; },
        maybeSingle: async () => {
          const raw = table === "leagues"
            ? (h.leagues.get(String(filters.id)) ?? null)
            : table === "league_seasons"
              ? (h.seasons.get(String(filters.id)) ?? null)
              : null;
          return {
            data: raw && selected !== "*"
              ? Object.fromEntries(selected.split(",").map((column) => [column, raw[column.trim()]]))
              : raw,
            error: h.readError ? { message: "raw database/provider details" } : null,
          };
        },
        insert: async () => ({ error: null }),
      };
      return query;
    },
    async rpc(name: string, args: Record<string, unknown>) {
      h.rpcCalls.push({ name, args });
      if (name === "league_delete_counts") return { data: h.counts, error: null };
      if (name === "season_delete_counts") return { data: h.counts, error: null };
      if (name === "manage_league_lifecycle") return { data: h.rpcResult ?? { ok: true, action: args.p_action }, error: null };
      if (name === "delete_league_if_unused") return { data: h.rpcResult ?? { ok: true, deleted: true }, error: null };
      if (name === "delete_season_if_unused") return { data: h.rpcResult ?? { ok: true, deleted: true }, error: null };
      throw new Error(`unexpected RPC ${name}`);
    },
  }),
}));

vi.mock("@/lib/mcp/tools/_confirm-token", () => ({
  fingerprintConfirmState: (state: unknown) => JSON.stringify(state),
  issueConfirmToken: ({ target, fingerprint }: { target: string; fingerprint: string }) => {
    h.seq += 1;
    const token = `life-${h.seq}`;
    h.tokens.set(token, { target, fingerprint });
    return token;
  },
  redeemConfirmTokens: async (_sb: unknown, input: { entries: Array<{ token: string; target: string; fingerprint: string }> }) => {
    const entry = input.entries[0];
    const known = h.tokens.get(entry.token);
    if (!known || known.target !== entry.target) return { ok: false, code: "confirm_token_invalid" };
    if (known.fingerprint !== entry.fingerprint) return { ok: false, code: "confirm_token_stale" };
    h.tokens.delete(entry.token);
    return { ok: true };
  },
}));

vi.mock("@/lib/leagues/lifecycle-create.server", () => ({
  // The shared gate every create path must pass (FR-029/FR-030). Staff hold a competition role, so the tool
  // receives an approved grant; the flag and the pending step are exercised in league-create-gate-every-path.
  assertMayCreateLeague: async (_supabase: unknown, userId: string) => ({
    kind: "league-create-grant",
    actorId: userId,
    isStaff: true,
    reviewStatus: "approved",
  }),
  createLeagueWithLifecycleAudit: async (input: Record<string, unknown>) => {
    h.leagueCreates.push(input);
    return { id: "33333333-3333-4333-8333-333333333333", name: input.name, format: input.format };
  },
  createSeasonWithLifecycleAudit: async (input: Record<string, unknown>) => {
    h.seasonCreates.push(input);
    return { id: "44444444-4444-4444-8444-444444444444", name: input.name };
  },
  defaultTeamLeaguePlayFormat: () => "11v11",
  defaultTeamLeagueSportConfig: () => ({ scoring: "goals" }),
  LifecycleAuditFailure: class LifecycleAuditFailure extends Error {
    readonly trace_id: string;
    constructor(traceId: string) { super("Could not record the audit. Nothing changed."); this.trace_id = traceId; }
  },
}));

import tool from "@/lib/mcp/tools/staff-manage-league-lifecycle";

const run = (input: Record<string, unknown>) =>
  (tool as unknown as { handler: (i: unknown, c: unknown) => Promise<any> }).handler(input, {});
const payload = (result: any) => JSON.parse(result.content[0].text);

beforeEach(() => {
  h.guardOk = true;
  h.leagues.clear();
  h.seasons.clear();
  h.counts = {
    season_count: 0, paid_entry_count: 0, pending_entry_count: 0,
    active_team_entry_count: 0, active_flex_entry_count: 0,
    played_fixture_count: 0, scheduled_fixture_count: 0,
    played_flex_match_count: 0, open_flex_match_count: 0,
  };
  h.rpcResult = null;
  h.readError = false;
  h.rpcCalls.length = 0;
  h.leagueCreates.length = 0;
  h.seasonCreates.length = 0;
  h.tokens.clear();
  h.seq = 0;
});

describe("staff_manage_league_lifecycle: guard, preview, and create paths", () => {
  it("refuses nonstaff before reading or writing", async () => {
    h.guardOk = false;
    const result = await run({ action: "league.create", confirm: true, create: { name: "Local League", slug: "local-league", sport: "tennis", format: "team" } });
    expect(result.isError).toBe(true);
    expect(h.leagueCreates).toHaveLength(0);
    expect(h.rpcCalls).toHaveLength(0);
  });

  it("previews and confirms league creation through the shared create engine", async () => {
    const create = { name: "Local League", slug: "local-league", sport: "tennis", format: "team" };
    const preview = payload(await run({ action: "league.create", confirm: true, create }));
    expect(preview).toMatchObject({ mode: "preview", action: "league.create", proposed: create });
    expect(preview.confirm_token).toMatch(/^life-/);
    expect(h.leagueCreates).toHaveLength(0);
    const confirmed = payload(await run({ action: "league.create", confirm: true, create, confirm_token: preview.confirm_token }));
    expect(confirmed).toMatchObject({ ok: true, mode: "confirmed", action: "league.create" });
    expect(h.leagueCreates).toHaveLength(1);
    expect(h.leagueCreates[0]).toMatchObject({ actorId: "staff-1", format: "team", sportConfig: { scoring: "goals" } });
  });

  it("previews and confirms season creation after checking the league remains current", async () => {
    h.leagues.set(LEAGUE, { id: LEAGUE, status: "open", is_hidden: false, review_status: "approved", slug: "parent", format: "team" });
    const create = { league_id: LEAGUE, name: "Autumn", status: "open", entry_fee_cents: 2500, currency: "MYR", max_teams: 16 };
    const preview = payload(await run({ action: "season.create", confirm: true, create }));
    expect(preview).toMatchObject({ mode: "preview", action: "season.create", target_type: "season" });
    expect(h.seasonCreates).toHaveLength(0);
    const confirmed = payload(await run({ action: "season.create", confirm: true, create, confirm_token: preview.confirm_token }));
    expect(confirmed).toMatchObject({ ok: true, mode: "confirmed", action: "season.create" });
    expect(h.seasonCreates[0]).toMatchObject({ leagueId: LEAGUE, actorId: "staff-1", entryFeeCents: 2500, maxTeams: 16 });
  });

  it("refuses a season create confirm if the parent changed after preview", async () => {
    h.leagues.set(LEAGUE, { id: LEAGUE, status: "open", is_hidden: false, review_status: "approved", slug: "parent", format: "team" });
    const create = { league_id: LEAGUE, name: "Autumn", status: "open", entry_fee_cents: 0, currency: "MYR", max_teams: 8 };
    const preview = payload(await run({ action: "season.create", confirm: true, create }));
    h.leagues.set(LEAGUE, { ...h.leagues.get(LEAGUE), slug: "changed-parent" });
    const result = await run({ action: "season.create", confirm: true, create, confirm_token: preview.confirm_token });
    expect(result.isError).toBe(true);
    expect(result.structuredContent.error.code).toBe("confirm_token_stale");
    expect(h.seasonCreates).toHaveLength(0);
  });
});

describe("staff_manage_league_lifecycle: bound lifecycle confirm and safe deletion", () => {
  it("confirms registration closure through the lifecycle RPC with bound action and target", async () => {
    h.seasons.set(SEASON, { id: SEASON, league_id: LEAGUE, name: "Autumn", status: "open", is_hidden: false, registration_open: true, starts_at: null, ends_at: null, max_teams: 8 });
    h.leagues.set(LEAGUE, { id: LEAGUE, status: "open", is_hidden: false, review_status: "approved" });
    const preview = payload(await run({ action: "season.registration.close", target_id: SEASON, confirm: true }));
    const out = payload(await run({ action: "season.registration.close", target_id: SEASON, confirm: true, confirm_token: preview.confirm_token }));
    expect(out).toMatchObject({ ok: true, action: "season.registration.close" });
    expect(h.rpcCalls.at(-1)).toMatchObject({ name: "manage_league_lifecycle", args: { p_action: "season.registration.close", p_target_type: "season", p_target_id: SEASON, p_actor_id: "staff-1" } });
  });

  it("requires an 8 character reason for reopening before preview", async () => {
    const result = await run({ action: "season.reopen", target_id: SEASON, confirm: true, reason: "short" });
    expect(result.isError).toBe(true);
    expect(result.structuredContent.error.code).toBe("invalid_input");
    expect(h.rpcCalls).toHaveLength(0);
  });

  it("keeps raw database errors out of staff-facing MCP responses", async () => {
    h.leagues.set(LEAGUE, { id: LEAGUE, name: "Local", status: "open", is_hidden: false, review_status: "approved", slug: "local", sport: "tennis", format: "team", city: null, region: null });
    h.readError = true;
    const result = await run({ action: "league.hide", target_id: LEAGUE, confirm: true });
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain("Could not preview this lifecycle action. Try again.");
    expect(result.content[0].text).not.toContain("raw database/provider details");
  });

  it("binds all editable league and season fields into the database-confirmed snapshot", async () => {
    h.leagues.set(LEAGUE, {
      id: LEAGUE, name: "Local", status: "open", is_hidden: false, review_status: "approved", slug: "local",
      sport: "tennis", format: "team", city: null, region: null, description: "League notes", logo_url: "https://example.test/logo.png",
    });
    const leagueInput = { action: "league.update", target_id: LEAGUE, confirm: true, patch: { name: "Local Cup" } };
    const leaguePreview = payload(await run(leagueInput));
    expect(leaguePreview.record).toMatchObject({ description: "League notes", logo_url: "https://example.test/logo.png" });
    const leagueResult = payload(await run({ ...leagueInput, confirm_token: leaguePreview.confirm_token }));
    expect(leagueResult).toMatchObject({ ok: true, action: "league.update" });
    expect(h.rpcCalls.at(-1)?.args.p_expected_state).toMatchObject({
      row: { description: "League notes", logo_url: "https://example.test/logo.png" }, parent: null,
    });

    h.seasons.set(SEASON, {
      id: SEASON, league_id: LEAGUE, name: "Autumn", status: "open", is_hidden: false,
      registration_open: true, starts_at: null, ends_at: null, max_teams: 8, code_of_conduct_md: "Respect all players",
    });
    h.leagues.set(LEAGUE, { ...h.leagues.get(LEAGUE), status: "open", is_hidden: false, review_status: "approved", slug: "local", format: "team" });
    const seasonInput = { action: "season.update", target_id: SEASON, confirm: true, patch: { name: "Autumn 2" } };
    const seasonPreview = payload(await run(seasonInput));
    expect(seasonPreview.record.code_of_conduct_md).toBe("Respect all players");
    const seasonResult = payload(await run({ ...seasonInput, confirm_token: seasonPreview.confirm_token }));
    expect(seasonResult).toMatchObject({ ok: true, action: "season.update" });
    expect(h.rpcCalls.at(-1)?.args.p_expected_state).toMatchObject({
      row: { code_of_conduct_md: "Respect all players" },
      parent: { review_status: "approved", slug: "local", format: "team" },
    });
  });

  it.each([
    ["league description", "league", "description", "changed description"],
    ["league logo", "league", "logo_url", "https://example.test/changed.png"],
    ["season code of conduct", "season", "code_of_conduct_md", "changed code"],
  ])("refuses a stale %s confirmation before the mutation RPC", async (_label, targetType, field, changedValue) => {
    h.leagues.set(LEAGUE, {
      id: LEAGUE, name: "Local", status: "open", is_hidden: false, review_status: "approved", slug: "local",
      sport: "tennis", format: "team", city: null, region: null, description: "Original notes", logo_url: "https://example.test/logo.png",
    });
    h.seasons.set(SEASON, {
      id: SEASON, league_id: LEAGUE, name: "Autumn", status: "open", is_hidden: false,
      registration_open: true, starts_at: null, ends_at: null, max_teams: 8, code_of_conduct_md: "Original code",
    });
    const action = targetType === "league" ? "league.update" : "season.update";
    const input = { action, target_id: targetType === "league" ? LEAGUE : SEASON, confirm: true, patch: { name: "Changed" } };
    const preview = payload(await run(input));
    const rows = targetType === "league" ? h.leagues : h.seasons;
    rows.set(String(input.target_id), { ...rows.get(String(input.target_id)), [field]: changedValue });
    const result = await run({ ...input, confirm_token: preview.confirm_token });
    expect(result.isError).toBe(true);
    expect(result.structuredContent.error.code).toBe("confirm_token_stale");
    expect(h.rpcCalls).toHaveLength(0);
  });

  it("surfaces a failed audit as a structured failure with its trace id", async () => {
    h.seasons.set(SEASON, { id: SEASON, league_id: LEAGUE, name: "Autumn", status: "open", is_hidden: false, registration_open: true, starts_at: null, ends_at: null, max_teams: 8 });
    h.leagues.set(LEAGUE, { id: LEAGUE, status: "open", is_hidden: false, review_status: "approved" });
    const input = { action: "season.registration.close", target_id: SEASON, confirm: true };
    const preview = payload(await run(input));
    h.rpcResult = { ok: false, audit_failed: true, trace_id: "trace-022", message: "Could not record the audit. Nothing changed." };
    const out = payload(await run({ ...input, confirm_token: preview.confirm_token }));
    expect(out).toMatchObject({ ok: false, audit_failed: true, trace_id: "trace-022", message: "Could not record the audit. Nothing changed." });
  });

  it("reports every delete blocker and offers archive without issuing a token", async () => {
    h.leagues.set(LEAGUE, { id: LEAGUE, name: "Busy", status: "open", is_hidden: false, review_status: "approved", slug: "busy", sport: "tennis", format: "team", city: null, region: null });
    h.counts = { ...h.counts, paid_entry_count: 1, pending_entry_count: 1, active_team_entry_count: 2, active_flex_entry_count: 3, scheduled_fixture_count: 4, open_flex_match_count: 5 };
    const out = payload(await run({ action: "league.delete", target_id: LEAGUE, confirm: true }));
    expect(out.mode).toBe("preview");
    expect(out.counts).toMatchObject({ active_team_entry_count: 2, active_flex_entry_count: 3, scheduled_fixture_count: 4, open_flex_match_count: 5 });
    expect(out.reason).toMatch(/paid entry/);
    expect(out.reason).toMatch(/pending checkout/);
    expect(out.reason).toMatch(/confirmed team entries/);
    expect(out.reason).toMatch(/active Flex entries/);
    expect(out.reason).toMatch(/scheduled fixtures/);
    expect(out.reason).toMatch(/open Flex matches/);
    expect(out.next_action).toMatch(/Archive/);
    expect(out.confirm_token).toBeUndefined();
  });

  it("previews season-delete blockers with Archive offered and no confirm token", async () => {
    h.seasons.set(SEASON, {
      id: SEASON, league_id: LEAGUE, name: "Autumn", status: "open", is_hidden: false,
      registration_open: true, starts_at: null, ends_at: null, max_teams: 8, code_of_conduct_md: null,
    });
    h.leagues.set(LEAGUE, { id: LEAGUE, status: "open", is_hidden: false, review_status: "approved", slug: "local", format: "team" });
    h.counts = { ...h.counts, paid_entry_count: 1, active_team_entry_count: 1, scheduled_fixture_count: 1 };
    const result = payload(await run({ action: "season.delete", target_id: SEASON, confirm: true }));
    expect(h.rpcCalls[0]).toMatchObject({ name: "season_delete_counts", args: { p_season_id: SEASON } });
    expect(result).toMatchObject({ mode: "preview", action: "season.delete", would_delete: false });
    expect(result.reason).toMatch(/paid entry/);
    expect(result.next_action).toMatch(/Archive this season/);
    expect(result.confirm_token).toBeUndefined();
  });

  it("confirms an unused season deletion with the bound state", async () => {
    h.seasons.set(SEASON, {
      id: SEASON, league_id: LEAGUE, name: "Autumn", status: "draft", is_hidden: false,
      registration_open: false, starts_at: null, ends_at: null, max_teams: 8, code_of_conduct_md: null,
    });
    h.leagues.set(LEAGUE, { id: LEAGUE, status: "open", is_hidden: false, review_status: "approved", slug: "local", format: "team" });
    const input = { action: "season.delete", target_id: SEASON, confirm: true };
    const preview = payload(await run(input));
    expect(preview.confirm_token).toBeDefined();
    const out = payload(await run({ ...input, confirm_token: preview.confirm_token }));
    expect(out).toMatchObject({ ok: true, action: "season.delete" });
    expect(h.rpcCalls.at(-1)).toMatchObject({
      name: "delete_season_if_unused",
      args: { p_season_id: SEASON, p_actor_id: "staff-1", p_expected_state: { row: { code_of_conduct_md: null } } },
    });
  });

  it("blocks a season delete preview that has club honour or history records, with no token", async () => {
    h.seasons.set(SEASON, {
      id: SEASON, league_id: LEAGUE, name: "Autumn", status: "completed", is_hidden: false,
      registration_open: false, starts_at: null, ends_at: null, max_teams: 8, code_of_conduct_md: null,
    });
    h.leagues.set(LEAGUE, { id: LEAGUE, status: "open", is_hidden: false, review_status: "approved", slug: "local", format: "team" });
    h.counts = { ...h.counts, honour_record_count: 1, history_record_count: 2 };
    const result = payload(await run({ action: "season.delete", target_id: SEASON, confirm: true }));
    expect(result).toMatchObject({ mode: "preview", action: "season.delete", would_delete: false });
    expect(result.reason).toMatch(/1 club honour record/);
    expect(result.reason).toMatch(/2 history records/);
    expect(result.next_action).toMatch(/Archive this season/);
    expect(result.confirm_token).toBeUndefined();
  });

  it("refuses a season reopen preview when the league is hidden, with no confirm token", async () => {
    h.seasons.set(SEASON, {
      id: SEASON, league_id: LEAGUE, name: "Autumn", status: "completed", is_hidden: false,
      registration_open: false, starts_at: null, ends_at: null, max_teams: 8, code_of_conduct_md: null,
    });
    h.leagues.set(LEAGUE, { id: LEAGUE, status: "open", is_hidden: true, review_status: "approved", slug: "local", format: "team" });
    const result = payload(await run({ action: "season.reopen", target_id: SEASON, confirm: true, reason: "Organiser asked to reopen" }));
    expect(result).toMatchObject({ mode: "preview", action: "season.reopen", would_reopen: false });
    expect(result.reason).toMatch(/hidden/);
    expect(result.confirm_token).toBeUndefined();
    expect(h.rpcCalls).toHaveLength(0);
  });

  it("refuses a reopen confirm for a draft league before the token is redeemed or the RPC runs", async () => {
    h.seasons.set(SEASON, {
      id: SEASON, league_id: LEAGUE, name: "Autumn", status: "completed", is_hidden: false,
      registration_open: false, starts_at: null, ends_at: null, max_teams: 8, code_of_conduct_md: null,
    });
    h.leagues.set(LEAGUE, { id: LEAGUE, status: "draft", is_hidden: false, review_status: "approved", slug: "local", format: "team" });
    const result = await run({ action: "season.reopen", target_id: SEASON, confirm: true, reason: "Organiser asked to reopen", confirm_token: "life-unused" });
    expect(result.isError).toBe(true);
    expect(result.structuredContent.error.code).toBe("reopen_blocked");
    expect(h.rpcCalls).toHaveLength(0);
  });

  it("issues a token for a completed visible season and confirms the reopen through the lifecycle RPC", async () => {
    h.seasons.set(SEASON, {
      id: SEASON, league_id: LEAGUE, name: "Autumn", status: "completed", is_hidden: false,
      registration_open: false, starts_at: null, ends_at: null, max_teams: 8, code_of_conduct_md: null,
    });
    h.leagues.set(LEAGUE, { id: LEAGUE, status: "open", is_hidden: false, review_status: "approved", slug: "local", format: "team" });
    const input = { action: "season.reopen", target_id: SEASON, confirm: true, reason: "Organiser asked to reopen" };
    const preview = payload(await run(input));
    expect(preview.confirm_token).toBeDefined();
    const out = payload(await run({ ...input, confirm_token: preview.confirm_token }));
    expect(out).toMatchObject({ ok: true, action: "season.reopen" });
    expect(h.rpcCalls.at(-1)).toMatchObject({
      name: "manage_league_lifecycle",
      args: { p_action: "season.reopen", p_target_id: SEASON, p_reason: "Organiser asked to reopen" },
    });
  });

  it("previews and confirms a season entry price change bound to the stored price", async () => {
    h.seasons.set(SEASON, {
      id: SEASON, league_id: LEAGUE, name: "Autumn", status: "open", is_hidden: false,
      registration_open: true, starts_at: null, ends_at: null, max_teams: 8, code_of_conduct_md: null, entry_fee_cents: 3000,
    });
    h.leagues.set(LEAGUE, { id: LEAGUE, status: "open", is_hidden: false, review_status: "approved", slug: "local", format: "team" });
    const input = { action: "season.price.update", target_id: SEASON, confirm: true, patch: { entry_fee_cents: 5000 } };
    const preview = payload(await run(input));
    expect(preview.record).toMatchObject({ entry_fee_cents: 3000 });
    expect(preview.price_note).toMatch(/Paid and pending entries keep the price/);
    expect(preview.confirm_token).toBeDefined();
    const out = payload(await run({ ...input, confirm_token: preview.confirm_token }));
    expect(out).toMatchObject({ ok: true, action: "season.price.update" });
    expect(h.rpcCalls.at(-1)).toMatchObject({
      name: "manage_league_lifecycle",
      args: { p_action: "season.price.update", p_patch: { entry_fee_cents: 5000 }, p_expected_state: { row: { entry_fee_cents: 3000 } } },
    });
  });

  it("refuses a price confirm when the stored price changed after the preview", async () => {
    h.seasons.set(SEASON, {
      id: SEASON, league_id: LEAGUE, name: "Autumn", status: "open", is_hidden: false,
      registration_open: true, starts_at: null, ends_at: null, max_teams: 8, code_of_conduct_md: null, entry_fee_cents: 3000,
    });
    h.leagues.set(LEAGUE, { id: LEAGUE, status: "open", is_hidden: false, review_status: "approved", slug: "local", format: "team" });
    const input = { action: "season.price.update", target_id: SEASON, confirm: true, patch: { entry_fee_cents: 5000 } };
    const preview = payload(await run(input));
    h.seasons.set(SEASON, { ...h.seasons.get(SEASON), entry_fee_cents: 4000 });
    const result = await run({ ...input, confirm_token: preview.confirm_token });
    expect(result.isError).toBe(true);
    expect(result.structuredContent.error.code).toBe("confirm_token_stale");
    expect(h.rpcCalls).toHaveLength(0);
  });
});
