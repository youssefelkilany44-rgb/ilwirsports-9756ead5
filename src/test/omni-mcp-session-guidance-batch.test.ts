// @vitest-environment node
import { webcrypto } from "node:crypto";
import { readFileSync } from "node:fs";
import Ajv from "ajv";
import { auth, defineMcp } from "@lovable.dev/mcp-js";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import checklist from "@/lib/mcp/tools/get-match-day-checklist";
import brief from "@/lib/mcp/tools/get-session-brief";
import detail from "@/lib/mcp/tools/get-my-session-detail";
import { wrapTools } from "@/lib/mcp/_telemetry";
import { buildOmniRegistry } from "@/lib/mcp/domains/registry";
import { createOmniScopedTransport } from "@/lib/mcp/domains/scoped-transport.server";
const h = vi.hoisted(() => ({ createClient: vi.fn(), mosque: vi.fn() }));
vi.mock("@supabase/supabase-js", async (original) => ({
  ...(await original<typeof import("@supabase/supabase-js")>()),
  createClient: h.createClient,
}));
vi.mock("@/lib/nearest-mosque.functions", () => ({ getNearestMosque: h.mosque }));
const R = "https://ilwirsports.app/mcp",
  P = "https://session-batch.invalid",
  I = P + "/auth/v1",
  J = I + "/.well-known/jwks.json",
  C = "session-batch-client";
const A = "11111111-1111-4111-8111-111111111111",
  B = "22222222-2222-4222-8222-222222222222",
  H = "33333333-3333-4333-8333-333333333333",
  SID = "44444444-4444-4444-8444-444444444444",
  OTHER = "55555555-5555-4555-8555-555555555555",
  PRIVATE = "SESSION_BATCH_PRIVATE_SENTINEL";
const names = ["get_match_day_checklist", "get_session_brief", "get_my_session_detail"] as const;
const tools = [checklist, brief, detail],
  tokens = new Map<string, string>();
type Row = Record<string, unknown>;
let parent: Row | null, parts: Row[], privateReads: number;
let key: Parameters<typeof webcrypto.subtle.sign>[1];
const reads: Array<{
  table: string;
  columns: string;
  exact: boolean;
  filters: Row;
  single: boolean;
  limit: number | null;
}> = [];
const faults = new Map<string, unknown>();
const occupancyCalls: string[][] = [];
const stamp = "2026-11-25T08:30:00.123456Z";
const part = (user_id: string, status: string, attended_at: string | null = null) => ({
  session_id: SID,
  user_id,
  status,
  attended_at,
  private_note: PRIVATE,
});
function client(url: unknown, k: unknown, opts: unknown) {
  expect(url).toBe(P);
  if (k === "service-fixture")
    return {
      from(table: string) {
        if (table !== "mcp_tool_calls") {
          privateReads++;
          throw Error(PRIVATE);
        }
        return {
          async insert() {
            return { error: null };
          },
        };
      },
    };
  expect(k).toBe("public-fixture");
  const bearer = z
    .object({ global: z.object({ headers: z.object({ Authorization: z.string() }) }) })
    .parse(opts).global.headers.Authorization;
  const actor = tokens.get(bearer.slice(7));
  if (!actor) throw Error("Unknown fixture token");
  return {
    rpc(name: string, args: Row) {
      if (name === "get_session_occupancy") {
        expect(args._session_ids).toEqual([SID]);
        occupancyCalls.push([SID]);
        if (faults.has(name)) return Promise.resolve(faults.get(name));
        return Promise.resolve({
          data: [
            {
              session_id: SID,
              joined_count: parts.filter(
                (p) => p.session_id === SID && (p.status === "joined" || p.status === "attended"),
              ).length,
            },
          ],
          error: null,
        });
      }
      expect(name).toBe("has_role");
      expect(args._user_id).toBe(actor);
      const x = Promise.resolve({ data: false, error: null });
      return Object.assign(x, { abortSignal: () => x });
    },
    from(table: string) {
      if (!["sessions", "session_participants"].includes(table)) throw Error(PRIVATE);
      let columns = "",
        exact = false,
        head = false,
        limit: number | null = null;
      const filters: Row = {};
      let greater: string | null = null;
      function execute(single: boolean) {
        reads.push({ table, columns, exact, filters: { ...filters }, single, limit });
        const f = table + ":" + (head ? "head" : greater === null ? String(single) : "tail");
        if (faults.has(f)) return faults.get(f);
        const rows = (table === "sessions" ? (parent ? [parent] : []) : parts).filter(
          (row) =>
            Object.entries(filters).every(([k, v]) => row[k] === v) &&
            (greater === null || String(row.user_id) > greater),
        );
        if (head) return { data: null, error: null, count: rows.length };
        const projected = rows.slice(0, limit ?? rows.length).map((row) =>
          Object.fromEntries(
            columns
              .split(",")
              .map((x) => x.trim().split("(")[0])
              .filter((x) => Object.hasOwn(row, x))
              .map((x) => [x, row[x]]),
          ),
        );
        return {
          data: single ? (projected[0] ?? null) : projected,
          error: null,
          ...(exact ? { count: rows.length } : {}),
        };
      }
      const q = {
        select(v: string, o?: { count?: string; head?: boolean }) {
          columns = v;
          exact = o?.count === "exact";
          head = o?.head === true;
          return q;
        },
        eq(k: string, v: unknown) {
          filters[k] = v;
          return q;
        },
        gt(k: string, v: string) {
          expect(k).toBe("user_id");
          greater = v;
          return q;
        },
        order() {
          return q;
        },
        limit(v: number) {
          limit = v;
          return q;
        },
        abortSignal() {
          expect(columns).toBe("id, host_id");
          expect(filters.host_id).toBe(actor);
          return Promise.resolve({ data: [], error: null });
        },
        async maybeSingle() {
          return execute(true);
        },
        then(resolve: (v: unknown) => unknown, reject: (e: unknown) => unknown) {
          return Promise.resolve()
            .then(() => execute(false))
            .then(resolve, reject);
        },
      };
      return q;
    },
  };
}
const definition = defineMcp({
  name: "session-batch-test",
  title: "Session batch test",
  version: "1.0.0",
  instructions: "Isolated signed caller read tests.",
  metrics: false,
  tools: wrapTools(tools),
  auth: auth.oauth.issuer({
    issuer: I,
    resource: R,
    acceptedAudiences: ["authenticated", R],
    requireOAuthClientClaim: true,
    jwksUri: J,
  }),
});
const transport = createOmniScopedTransport(definition, buildOmniRegistry(tools), {
  binding: { resource: R, exclusiveClients: [C] },
  options: { resourcePath: "/mcp", metadataPath: "/.well-known/oauth-protected-resource" },
});
beforeAll(async () => {
  vi.stubEnv("SUPABASE_URL", P);
  vi.stubEnv("SUPABASE_PUBLISHABLE_KEY", "public-fixture");
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "service-fixture");
  vi.stubEnv("LOVABLE_API_KEY", "");
  vi.stubGlobal("crypto", webcrypto);
  const keys = await webcrypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, [
    "sign",
    "verify",
  ]);
  if (!("privateKey" in keys)) throw Error("Missing fixture keys");
  key = keys.privateKey;
  const jwk = {
    ...(await webcrypto.subtle.exportKey("jwk", keys.publicKey)),
    kid: "session-batch",
    alg: "ES256",
    use: "sig",
  };
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL) => {
      if ((input instanceof Request ? input.url : String(input)) === J)
        return Response.json({ keys: [jwk] });
      throw Error("Unexpected network");
    }),
  );
});
beforeEach(() => {
  tokens.clear();
  reads.length = 0;
  faults.clear();
  occupancyCalls.length = 0;
  privateReads = 0;
  h.createClient.mockImplementation(client);
  h.mosque.mockReset().mockResolvedValue({ found: false, reason: "unavailable" });
  parent = {
    id: SID,
    title: "Futsal",
    start_at: new Date(Date.now() + 86400000).toISOString(),
    end_at: new Date(Date.now() + 93600000).toISOString(),
    venue_name: "Court",
    venue_address: "Address",
    city: "KL",
    status: "scheduled",
    sport_id: null,
    host_id: H,
    capacity: 5,
    description: null,
    visibility: "public",
    fee_cents: 500,
    currency: "MYR",
    lat: null,
    lng: null,
    min_skill: null,
    access: "public",
    sports: { name: "Futsal" },
    joins_locked: false,
    private_note: PRIVATE,
  };
  parts = [
    part(A, "joined"),
    part(B, "waitlist"),
    part(H, "attended", stamp),
    part(OTHER, "left", stamp),
  ];
});
afterAll(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});
async function token(extra: Row = {}) {
  const enc = (v: unknown) => Buffer.from(JSON.stringify(v)).toString("base64url"),
    s =
      enc({ alg: "ES256", typ: "JWT", kid: "session-batch" }) +
      "." +
      enc({
        sub: A,
        iss: I,
        aud: "authenticated",
        client_id: C,
        iat: Math.floor(Date.now() / 1000),
        exp: Math.floor(Date.now() / 1000) + 1200,
        ...extra,
      }),
    sig = await webcrypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, Buffer.from(s)),
    out = s + "." + Buffer.from(sig).toString("base64url");
  tokens.set(out, A);
  return out;
}
const rpc = (access: string | undefined, method: string, params: unknown = {}) =>
  transport.mcp({
    request: new Request(R, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        accept: "application/json, text/event-stream",
        "mcp-protocol-version": "2025-06-18",
        ...(access ? { authorization: "Bearer " + access } : {}),
      },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    }),
  });
async function payload(res: Response) {
  const raw = await res.text(),
    line = raw.split(/\r?\n/).find((x) => x.startsWith("data:"));
  return JSON.parse(line ? line.slice(5).trim() : raw) as unknown;
}
const call = (access: string | undefined, name: string) =>
  rpc(access, "tools/call", { name, arguments: { session_id: SID } });
async function result(name: string) {
  const res = await call(await token(), name);
  expect(res.status).toBe(200);
  const v = z
    .object({
      result: z.object({ isError: z.boolean().optional(), structuredContent: z.unknown() }),
    })
    .parse(await payload(res)).result;
  expect(JSON.stringify(v)).not.toContain(PRIVATE);
  expect(privateReads).toBe(0);
  return v;
}
async function ok(name: string) {
  const v = await result(name);
  expect(v.isError).not.toBe(true);
  return v.structuredContent;
}
async function fail(name: string, code: string) {
  const v = await result(name);
  expect(v.isError).toBe(true);
  expect(v.structuredContent).toMatchObject({ error: { code } });
}
describe("signed session guidance domain batch", () => {
  it.each(names)("advertises a concrete output and validates the real wire: %s", async (name) => {
    const access = await token(),
      list = await rpc(access, "tools/list"),
      data = z
        .object({
          result: z.object({
            tools: z.array(
              z.object({ name: z.string(), outputSchema: z.record(z.unknown()).optional() }),
            ),
          }),
        })
        .parse(await payload(list)).result.tools;
    expect(data.map((x) => x.name).sort()).toEqual([...names].sort());
    const schema = data.find((x) => x.name === name)?.outputSchema;
    expect(schema).toBeDefined();
    if (!schema) throw Error("Missing output schema");
    const value = await ok(name),
      validate = new Ajv({ strict: true, allowUnionTypes: true, validateFormats: false }).compile(
        schema,
      );
    expect(validate(value)).toBe(true);
    expect(validate({})).toBe(false);
    const manifest = z
      .object({
        mcp: z.object({
          tools: z.array(
            z.object({
              name: z.string(),
              outputSchema: z.record(z.unknown()).nullable().optional(),
            }),
          ),
        }),
      })
      .parse(JSON.parse(readFileSync(".lovable/mcp/manifest.json", "utf8")));
    const declared = manifest.mcp.tools.find((x) => x.name === name)?.outputSchema;
    expect(declared).toEqual(schema);
    if (!declared) throw Error("Missing generated manifest output");
    expect(
      new Ajv({ strict: true, allowUnionTypes: true, validateFormats: false }).compile(declared)(
        value,
      ),
    ).toBe(true);
  });
  it.each(names)("rejects database errors instead of reporting not found: %s", async (name) => {
    faults.set("sessions:true", { data: null, error: { message: PRIVATE } });
    await fail(name, "session_read_failed");
    expect(reads).toHaveLength(1);
  });
  it.each(names)("rejects missing receipt and wrong parent ID: %s", async (name) => {
    faults.set("sessions:true", { data: null });
    await fail(name, "read_incomplete");
    faults.clear();
    if (parent) parent.id = OTHER;
    faults.set("sessions:true", { data: parent, error: null });
    await fail(name, "read_incomplete");
  });
  it.each(names)("missing parent stops all child queries: %s", async (name) => {
    parent = null;
    await fail(name, "not_found");
    expect(reads.map((x) => x.table)).toEqual(["sessions"]);
  });
  it.each(names)("missing or cross-recipient bearer is denied before reads: %s", async (name) => {
    for (const a of [undefined, await token({ resource: "https://wrong.invalid/mcp" })])
      expect((await call(a, name)).status).toBe(401);
    expect(reads).toEqual([]);
  });
  it.each(["get_match_day_checklist", "get_session_brief"])(
    "rejects caller membership errors and cross-actor receipt: %s",
    async (name) => {
      faults.set("session_participants:true", { data: null, error: { message: PRIVATE } });
      await fail(name, "read_failed");
      faults.set("session_participants:true", {
        data: { session_id: SID, user_id: B, status: "joined", attended_at: null },
        error: null,
      });
      await fail(name, "read_incomplete");
    },
  );
  it.each(["get_my_session_detail"])("rejects truncated or duplicated roster: %s", async (name) => {
    faults.set("session_participants:false", {
      data: [{ session_id: SID, user_id: A, status: "joined" }],
      error: null,
      count: 2,
    });
    await fail(name, "read_incomplete");
    faults.set("session_participants:false", {
      data: [
        { session_id: SID, user_id: A, status: "joined" },
        { session_id: SID, user_id: A, status: "joined" },
      ],
      error: null,
      count: 2,
    });
    await fail(name, "read_incomplete");
  });
  it("counts only occupied seats, not waitlist or departed history", async () => {
    const value = await ok(names[1]);
    expect(value).toMatchObject({
      spots_left: 3,
      joined: true,
      qr_check_in: { status: "pending", checked_in: false, membership_status: "joined" },
    });
    expect(JSON.stringify(value)).not.toContain(B);
    expect(occupancyCalls).toEqual([[SID]]);
    expect(reads.find((x) => x.table === "session_participants" && !x.single)).toBeUndefined();
  });
  it.each(["waitlist", "left", "kicked"])(
    "does not treat %s or its historical stamp as verified attendance",
    async (status) => {
      parts[0] = part(A, status, stamp);
      const c = await ok(names[0]),
        b = await ok(names[1]);
      expect(b).toMatchObject({
        joined: false,
        qr_check_in: {
          checked_in: false,
          membership_status: status,
          attendance_provenance: "not_attended",
        },
      });
      expect(JSON.stringify(c)).not.toContain("QR-backed record at");
    },
  );
  it("distinguishes host-attested and QR-backed evidence", async () => {
    parts[0] = part(A, "attended");
    expect(await ok(names[1])).toMatchObject({
      qr_check_in: { checked_in: false, attendance_provenance: "host_attested" },
    });
    expect(JSON.stringify(await ok(names[0]))).toContain("Host-attested");
    parts[0] = part(A, "attended", stamp);
    expect(await ok(names[1])).toMatchObject({
      qr_check_in: { checked_in: true, checked_in_at: stamp, attendance_provenance: "verified" },
    });
  });
  it.each(["completed", "cancelled", "elapsed"])(
    "closed session guidance does not promise a check-in: %s",
    async (status) => {
      if (!parent) throw Error("Fixture missing");
      if (status === "elapsed") parent.end_at = new Date(Date.now() - 3600000).toISOString();
      else parent.status = status;
      const b = await ok(names[1]),
        c = await ok(names[0]);
      expect(JSON.stringify(b)).not.toContain("arrive 15 min early");
      expect(JSON.stringify(c)).not.toContain("aim to arrive 15 min early");
      expect(JSON.stringify(c)).toMatch(/closed|ended|cancelled/i);
    },
  );
  it("returns caller-visible roster fields only", async () => {
    const v = await ok(names[2]);
    expect(v).toMatchObject({
      detail: {
        participants: expect.arrayContaining([
          { user_id: A, status: "joined" },
          { user_id: B, status: "waitlist" },
        ]),
      },
    });
    expect(JSON.stringify(v)).not.toContain("attended_at");
  });
  it("supports zero latitude and honest mosque outage", async () => {
    if (!parent) throw Error("Fixture missing");
    parent.lat = 0;
    parent.lng = 101;
    const c = await ok(names[0]);
    expect(JSON.stringify(c)).toContain("mlat=0");
    expect(JSON.stringify(c)).toContain("No nearby mosque");
    expect(h.mosque).toHaveBeenCalledTimes(1);
  });
  it("rejects a clipped initial roster and clipped empty tail using the independent count-only receipt", async () => {
    faults.set("session_participants:false", {
      data: [{ session_id: SID, user_id: A, status: "joined" }],
      error: null,
      count: 1,
    });
    faults.set("session_participants:tail", { data: [], error: null, count: 0 });
    await fail(names[2], "read_incomplete");
    expect(reads.filter((x) => x.table === "session_participants" && !x.single)).toHaveLength(3);
  });
  it.each([
    { data: null, error: null, count: null },
    { data: [], error: null, count: 3 },
    { data: null, error: { message: PRIVATE }, count: 3 },
  ])("rejects malformed or failed count-only receipts %j", async (bad) => {
    faults.set("session_participants:head", bad);
    await fail(names[2], bad.error ? "read_failed" : "read_incomplete");
  });
  it("rejects a clipped roster even when the reported exact count matches its clipped prefix", async () => {
    faults.set("session_participants:false", {
      data: [{ session_id: SID, user_id: A, status: "joined" }],
      error: null,
      count: 1,
    });
    await fail(names[2], "read_incomplete");
    expect(reads.filter((x) => x.table === "session_participants" && !x.single)).toHaveLength(2);
  });
  it("preserves signed-in viewer roster access under the original RLS projection", async () => {
    parts = parts.filter((p) => p.user_id !== A);
    const v = await ok(names[2]);
    expect(v).toMatchObject({
      detail: {
        session: { id: SID },
        participants: expect.arrayContaining([{ user_id: B, status: "waitlist" }]),
      },
    });
    expect(Object.keys(v as object)).toEqual(["detail"]);
    expect(JSON.stringify(v)).not.toContain("attended_at");
  });
  it.each([
    { data: null, error: { message: PRIVATE } },
    { data: [], error: null },
    { data: [{ session_id: OTHER, joined_count: 1 }], error: null },
    { data: [{ session_id: SID, joined_count: -1 }], error: null },
    {
      data: [
        { session_id: SID, joined_count: 1 },
        { session_id: SID, joined_count: 1 },
      ],
      error: null,
    },
    { data: [{ session_id: SID, joined_count: 0 }], error: null },
  ])("rejects missing, invalid or inconsistent occupancy receipts: %j", async (bad) => {
    faults.set("get_session_occupancy", bad);
    await fail(names[1], bad.error ? "read_failed" : "read_incomplete");
  });
  it("supports genuine zero occupancy without adding a host seat", async () => {
    parts = [];
    expect(await ok(names[1])).toMatchObject({ joined: false, spots_left: 5 });
  });
  it.each(["get_match_day_checklist", "get_session_brief"])(
    "rejects out-of-range stored coordinates: %s",
    async (name) => {
      if (!parent) throw Error("Fixture missing");
      parent.lat = 91;
      parent.lng = 101;
      await fail(name, "read_incomplete");
      expect(h.mosque).not.toHaveBeenCalled();
    },
  );
  it("does not seek a mosque for the unset (0,0) coordinate pair", async () => {
    if (!parent) throw Error("Fixture missing");
    parent.lat = 0;
    parent.lng = 0;
    expect(await ok(names[1])).toMatchObject({
      prayer: { qibla: null, mosque: null, confidence: "unknown" },
    });
    expect(h.mosque).not.toHaveBeenCalled();
  });
  it("downgrades stale mosque data and rejects malformed mosque receipts", async () => {
    if (!parent) throw Error("Fixture missing");
    parent.lat = 3;
    parent.lng = 101;
    const mosque = {
      found: true,
      name: "Fixture Mosque",
      distance_m: 200,
      osm_url: "https://www.openstreetmap.org/node/123",
      lat: 3,
      lng: 101,
      address: null,
      stale_since: stamp,
      cache_source: "db",
    };
    h.mosque.mockResolvedValue(mosque);
    expect(await ok(names[1])).toMatchObject({
      prayer: { confidence: "low", mosque: { stale_since: stamp } },
    });
    h.mosque.mockResolvedValue({ ...mosque, osm_url: "https://wrong.invalid/node/123" });
    await fail(names[1], "read_incomplete");
  });
  it("does not describe locked joining as available", async () => {
    if (!parent) throw Error("Fixture missing");
    parent.joins_locked = true;
    parts = parts.filter((p) => p.user_id !== A);
    expect(await ok(names[1])).toMatchObject({
      joined: false,
      next_action: expect.stringContaining("locked"),
    });
  });
});
