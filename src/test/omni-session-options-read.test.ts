import { beforeEach, describe, expect, it } from "vitest";
import {
  FEE_CHOICES,
  GENDER_CHOICES,
  HOST_PLAYS_CHOICES,
  lineupChoices,
  SKILL_CHOICES,
  TEMPLATE_CHOICES,
  VENUE_TYPE_CHOICES,
  VISIBILITY_CHOICES,
} from "@/lib/session-create-guide";
import { PLAY_FORMATS_BY_SPORT } from "@/lib/play-format";
import {
  projectSessionOptions,
  SESSION_OPTIONS_OUTPUT_BYTES,
  SESSION_OPTIONS_SPORT_LIMIT,
  sessionOptionsFailure,
  sessionOptionsInputSchema,
  sessionOptionsResult,
  sessionOptionsSchema,
} from "@/lib/mcp/session-options-contracts.server";
import { readSessionOptions, SessionOptionsReadError } from "@/lib/mcp/session-options-read.server";
import {
  createOptionsBoundary,
  FOOTBALL_ID,
  OPTIONS_PRIVATE,
  optionSport,
  type OptionRow,
} from "@/test/support/session-options-boundary";

let boundary: ReturnType<typeof createOptionsBoundary>;
beforeEach(() => {
  boundary = createOptionsBoundary();
});
async function incomplete(response: unknown) {
  boundary.state.control = { response };
  await expect(readSessionOptions(boundary.client, {})).rejects.toMatchObject({
    name: "SessionOptionsReadError",
    code: "read_incomplete",
  });
  expect(boundary.writes).toEqual([]);
}
function selectedSport(overrides: OptionRow = {}): OptionRow {
  return { id: FOOTBALL_ID, name: "Football", slug: "football", ...overrides };
}

describe("caller-visible session option evidence", () => {
  it("uses one exact counted projected read and preserves all canonical wizard/lineup choices", async () => {
    const options = await readSessionOptions(boundary.client, {});
    expect(boundary.reads).toEqual([
      {
        columns: ["id", "name", "slug"],
        exact: true,
        limit: SESSION_OPTIONS_SPORT_LIMIT + 1,
        order: [
          { column: "name", ascending: true },
          { column: "id", ascending: true },
        ],
      },
    ]);
    expect(options.sports).toEqual([
      { name: "Badminton", formats: null },
      { name: "Football", formats: PLAY_FORMATS_BY_SPORT.Football },
      { name: "Futsal", formats: PLAY_FORMATS_BY_SPORT.Futsal },
    ]);
    expect(options.price).toEqual(FEE_CHOICES);
    expect(options.host_plays).toEqual(HOST_PLAYS_CHOICES);
    expect(options.who_can_join).toEqual(GENDER_CHOICES);
    expect(options.level).toEqual(SKILL_CHOICES);
    expect(options.venue_type).toEqual(VENUE_TYPE_CHOICES);
    expect(options.match_style).toEqual(TEMPLATE_CHOICES);
    expect(options.visibility).toEqual(VISIBILITY_CHOICES);
    expect(options.lineup).toEqual(lineupChoices());
    expect(options.lineup.team_counts.map((choice) => choice.value)).toEqual([2, 3, 4]);
    expect(options.lineup.default_team_count).toBe(2);
    expect(options.sports.find((sport) => sport.name === "Football")?.formats).toEqual([
      "5v5",
      "7v7",
      "9v9",
      "11v11",
    ]);
    expect(options.sports.find((sport) => sport.name === "Futsal")?.formats).toEqual([
      "4v4",
      "5v5",
      "6v6",
    ]);
    expect(
      options.lineup.by_format.find((row) => row.sport === "Futsal" && row.format === "5v5")
        ?.formations,
    ).toContain("1-2-1");
    expect(
      options.lineup.by_format.find((row) => row.sport === "Football" && row.format === "11v11")
        ?.formations,
    ).toEqual(["4-3-3", "4-4-2", "3-5-2"]);
    expect(options.recurrence.map((choice) => choice.value)).toEqual([
      null,
      "FREQ=DAILY",
      "FREQ=WEEKLY",
      "FREQ=WEEKLY;INTERVAL=2",
      "FREQ=MONTHLY",
    ]);
    expect(options.recurrence_note).toBe(
      "Repeating sessions are created as separate occurrences, subject to host-plan limits. A session is not recurring until series creation is confirmed.",
    );
    expect(options.evidence).toEqual({
      scope: "caller_visible_sports",
      complete: true,
      sports_count: 3,
      returned_count: 3,
      sport_filter: null,
    });
    expect(JSON.stringify(options)).not.toContain(OPTIONS_PRIVATE);
    expect(JSON.stringify(options)).not.toContain(FOOTBALL_ID);
    expect(
      options.sports.every((sport) => Object.keys(sport).sort().join(",") === "formats,name"),
    ).toBe(true);
    expect(boundary.writes).toEqual([]);
  });
  it.each([undefined, ""])("preserves unfiltered behavior for %j", async (sport) => {
    const options = await readSessionOptions(boundary.client, { sport });
    expect(options.sports).toHaveLength(3);
    expect(options.evidence.sport_filter).toBeNull();
  });
  it.each(["Futsal", "fUtSaL", "FUTSAL"])(
    "matches a nonempty exact name ignoring case: %s",
    async (sport) => {
      const options = await readSessionOptions(boundary.client, { sport });
      expect(options.sports).toEqual([{ name: "Futsal", formats: ["4v4", "5v5", "6v6"] }]);
      expect(options.evidence).toMatchObject({
        sports_count: 3,
        returned_count: 1,
        sport_filter: sport,
      });
    },
  );
  it.each([" Futsal ", "Futs", "missing"])(
    "does not trim, prefix-match or invent a sport for %j",
    async (sport) => {
      const options = await readSessionOptions(boundary.client, { sport });
      expect(options.sports).toEqual([]);
      expect(options.evidence).toMatchObject({
        sports_count: 3,
        returned_count: 0,
        sport_filter: sport,
      });
      expect(options.lineup).toEqual(lineupChoices());
    },
  );
  it("preserves unknown, differently cased and inherited-object names as explicit formats:null", async () => {
    boundary.state.rows = ["constructor", "toString", "__proto__", "Padel", "futsal"].map(
      (name, index) => optionSport(index + 1, name),
    );
    const options = await readSessionOptions(boundary.client, {});
    expect(options.sports).toHaveLength(5);
    expect(
      options.sports.every((sport) => Object.hasOwn(sport, "formats") && sport.formats === null),
    ).toBe(true);
  });
  it("returns a verified empty visible table only from an explicit successful zero count", async () => {
    boundary.state.rows = [];
    const options = await readSessionOptions(boundary.client, {});
    expect(options.sports).toEqual([]);
    expect(options.evidence).toEqual({
      scope: "caller_visible_sports",
      complete: true,
      sports_count: 0,
      returned_count: 0,
      sport_filter: null,
    });
    expect(options.price).toEqual(FEE_CHOICES);
  });
  it("preserves duplicate display names with distinct IDs instead of dropping readable rows", async () => {
    boundary.state.rows = [optionSport(2, "Futsal"), optionSport(1, "Futsal")];
    const options = await readSessionOptions(boundary.client, { sport: "futsal" });
    expect(options.sports).toHaveLength(2);
    expect(options.evidence).toMatchObject({ sports_count: 2, returned_count: 2 });
  });
  it.each([
    undefined,
    null,
    false,
    [],
    {},
    { data: [], count: 0 },
    { data: [], error: undefined, count: 0 },
    { data: [], error: false, count: 0 },
    { data: [], error: "", count: 0 },
    { data: [], error: 0, count: 0 },
    { error: null, count: 0 },
    { data: null, error: null, count: 0 },
    { data: {}, error: null, count: 0 },
    { data: [], error: null },
    { data: [], error: null, count: null },
    { data: [], error: null, count: "0" },
    { data: [], error: null, count: -1 },
    { data: [], error: null, count: 0.5 },
    { data: [], error: null, count: Number.NaN },
    { data: [], error: null, count: Infinity },
    { data: [], error: null, count: 1 },
    { data: [selectedSport()], error: null, count: 0 },
  ])("rejects malformed or unacknowledged receipt %j", async (response) => {
    await incomplete(response);
  });
  it.each(["error", "data", "count"])("does not accept an inherited %s receipt", async (key) => {
    const valid: Record<string, unknown> = { error: null, data: [], count: 0 };
    const inherited = Object.assign(
      Object.create({ [key]: valid[key] }) as Record<string, unknown>,
      valid,
    );
    delete inherited[key];
    await incomplete(inherited);
  });
  it("distinguishes a provider error or throw from an empty table without echoing backend details", async () => {
    for (const control of [
      { response: { data: [], error: { message: OPTIONS_PRIVATE }, count: 0 } },
      { throws: true },
    ]) {
      boundary.state.control = control;
      try {
        await readSessionOptions(boundary.client, {});
        throw new Error("Expected the read to fail");
      } catch (error) {
        expect(error).toBeInstanceOf(SessionOptionsReadError);
        expect(error).toMatchObject({ code: "read_failed", message: "read_failed" });
        expect(String(error)).not.toContain(OPTIONS_PRIVATE);
      }
    }
  });
  it("refuses provider truncation even when returned data otherwise looks valid", async () => {
    boundary.state.control = { cap: 1 };
    await expect(readSessionOptions(boundary.client, {})).rejects.toMatchObject({
      code: "read_incomplete",
    });
  });
  it("accepts the documented 1000-row bound and refuses overflow without partial options", async () => {
    boundary.state.rows = Array.from({ length: 1000 }, (_, index) =>
      optionSport(index + 1, "Sport " + index),
    );
    expect((await readSessionOptions(boundary.client, {})).sports).toHaveLength(1000);
    boundary.state.rows.push(optionSport(1001, "One more"));
    await expect(readSessionOptions(boundary.client, {})).rejects.toMatchObject({
      code: "read_incomplete",
    });
  });
  it("enforces the UTF-8 options-document limit independently from the valid row count", async () => {
    boundary.state.rows = Array.from({ length: 1000 }, (_, index) =>
      optionSport(index + 1, "🏸".repeat(100)),
    );
    const projection = projectSessionOptions(
      boundary.state.rows.map((row, index) => ({
        id: String(row.id),
        name: "🏸".repeat(100),
        slug: "sport-" + (index + 1),
      })),
      {},
    );
    expect(new TextEncoder().encode(JSON.stringify(projection)).byteLength).toBeGreaterThan(
      SESSION_OPTIONS_OUTPUT_BYTES,
    );
    await expect(readSessionOptions(boundary.client, {})).rejects.toMatchObject({
      code: "read_incomplete",
    });
  });
  it.each([
    { id: "not-an-id" },
    { id: FOOTBALL_ID + "\n" },
    { id: null },
    { name: null },
    { name: 7 },
    { name: "" },
    { name: " " },
    { name: "x".repeat(201) },
    { name: "Hidden\nname" },
    { name: "Hidden\u007fname" },
    { name: "\ud800" },
    { slug: null },
    { slug: false },
    { slug: "" },
    { slug: "x".repeat(201) },
    { slug: "bad\u0000slug" },
    { private_note: OPTIONS_PRIVATE },
  ])("refuses malformed selected scalars or unrequested fields %j", async (overrides) => {
    await incomplete({ data: [selectedSport(overrides)], error: null, count: 1 });
  });
  it.each(["id", "name", "slug"])("requires an own selected %s field", async (key) => {
    const row = selectedSport();
    const inherited = Object.assign(Object.create({ [key]: row[key] }) as OptionRow, row);
    delete inherited[key];
    await incomplete({ data: [inherited], error: null, count: 1 });
  });
  it("rejects duplicate IDs after UUID case normalization", async () => {
    const id = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
    await incomplete({
      data: [selectedSport({ id }), selectedSport({ id: id.toUpperCase() })],
      error: null,
      count: 2,
    });
  });
  it.each([
    null,
    { sport: null },
    { sport: 2 },
    { sport: "x".repeat(61) },
    { sport: "Futsal", extra: true },
  ])("validates input before any database operation for %j", async (input) => {
    expect(sessionOptionsInputSchema.safeParse(input).success).toBe(false);
    await expect(readSessionOptions(boundary.client, input)).rejects.toMatchObject({
      code: "read_incomplete",
    });
    expect(boundary.reads).toEqual([]);
  });
});

describe("concrete session options serialization", () => {
  it("binds validated output to its requested filter and emits the same options in text and structured data", async () => {
    const options = await readSessionOptions(boundary.client, { sport: "Futsal" });
    const result = sessionOptionsResult(options, { sport: "Futsal" });
    expect(result).not.toHaveProperty("isError");
    expect(result.structuredContent).toEqual({ session_options: options });
    expect(JSON.parse(result.content[0].text)).toEqual(options);
    expect(sessionOptionsResult(options, { sport: "Football" })).toMatchObject({
      isError: true,
      structuredContent: { error: { code: "read_incomplete" } },
    });
    expect(sessionOptionsResult(options, { sport: 7 })).toMatchObject({
      isError: true,
      structuredContent: { error: { code: "invalid_input" } },
    });
  });
  it("refuses invented choices, incomplete evidence and extra output fields", async () => {
    const options = await readSessionOptions(boundary.client, {});
    const malformed = [
      { ...options, extra: OPTIONS_PRIVATE },
      { ...options, sports: [{ name: "Football", formats: ["11v11"] }] },
      { ...options, lineup: { ...options.lineup, default_team_count: 3 } },
      { ...options, price: options.price.map((choice) => ({ ...choice, label: "Invented" })) },
      { ...options, recurrence_note: "A recurring session has already been created." },
      { ...options, evidence: { ...options.evidence, complete: false } },
      { ...options, evidence: { ...options.evidence, sports_count: 4 } },
      { ...options, evidence: { ...options.evidence, returned_count: 2 } },
    ];
    for (const value of malformed) {
      expect(sessionOptionsSchema.safeParse(value).success).toBe(false);
      const failed = sessionOptionsResult(value, {});
      expect(failed).toMatchObject({
        isError: true,
        structuredContent: { error: { code: "read_incomplete" } },
      });
      expect(JSON.stringify(failed)).not.toContain(OPTIONS_PRIVATE);
    }
  });
  it("uses only closed safe failure codes and does not echo unexpected exceptions", () => {
    const failure = sessionOptionsFailure(OPTIONS_PRIVATE);
    expect(failure).toMatchObject({
      isError: true,
      structuredContent: { error: { code: "read_failed" } },
    });
    expect(JSON.stringify(failure)).not.toContain(OPTIONS_PRIVATE);
  });
});
