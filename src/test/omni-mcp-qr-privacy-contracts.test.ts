// @vitest-environment node
import { webcrypto } from "node:crypto";
import Ajv from "ajv";
import { auth, defineMcp } from "@lovable.dev/mcp-js";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import qr from "@/lib/mcp/tools/get-my-qr-check-in-status";
import generic from "@/lib/mcp/tools/admin-select";
import { wrapTools } from "@/lib/mcp/_telemetry";
import { buildOmniRegistry } from "@/lib/mcp/domains/registry";
import { createOmniScopedTransport } from "@/lib/mcp/domains/scoped-transport.server";

const h = vi.hoisted(() => ({ createClient: vi.fn() }));
vi.mock("@supabase/supabase-js", async (original) => ({
  ...(await original<typeof import("@supabase/supabase-js")>()),
  createClient: h.createClient,
}));
const RESOURCE = "https://ilwirsports.app/mcp",
  PROJECT = "https://qr-contract.invalid";
const ISSUER = PROJECT + "/auth/v1",
  JWKS = ISSUER + "/.well-known/jwks.json",
  CLIENT = "qr-contract";
const A = "11111111-1111-4111-8111-111111111111",
  B = "22222222-2222-4222-8222-222222222222";
const ADMIN = "33333333-3333-4333-8333-333333333333",
  SID = "44444444-4444-4444-8444-444444444444";
const STAMP = "2026-11-25T08:30:00.123456Z",
  PRIVATE = "PRIVATE_QR_BACKEND_SENTINEL";
const NAME = "get_my_qr_check_in_status";
const tokens = new Map<string, string>();
const auditRows: unknown[] = [];
const reads: Array<{
  table: string;
  columns: string;
  filters: Record<string, unknown>;
  actor: string;
}> = [];
let signingKey: Parameters<typeof webcrypto.subtle.sign>[1];
let parent: unknown,
  participants: Map<string, unknown>,
  override: unknown,
  overridePresent: boolean,
  privileged: number;
const baseParent = {
  id: SID,
  title: "Futsal",
  start_at: "2026-11-25T09:00:00Z",
  venue_name: "Venue",
  city: "KL",
  status: "scheduled",
  lat: 3,
  lng: 101,
};
function row(actor: string, status: string, attended_at: string | null = null) {
  return {
    session_id: SID,
    user_id: actor,
    status,
    attended_at,
    joined_at: STAMP,
    private_note: PRIVATE,
  };
}
function client(url: unknown, key: unknown, options: unknown) {
  expect(url).toBe(PROJECT);
  if (key === "fixture-service-key") {
    return {
      from(table: string) {
        if (table !== "mcp_tool_calls") {
          privileged++;
          throw new Error(PRIVATE);
        }
        return {
          async insert(row: unknown) {
            auditRows.push(row);
            return { error: null };
          },
        };
      },
    };
  }
  expect(key).toBe("fixture-public-key");
  const bearer = z
    .object({ global: z.object({ headers: z.object({ Authorization: z.string() }) }) })
    .parse(options).global.headers.Authorization;
  const actor = tokens.get(bearer.slice(7));
  if (!actor) throw new Error("Unissued test token");
  return {
    rpc(name: string, args: Record<string, unknown>) {
      expect(name).toBe("has_role");
      expect(args._user_id).toBe(actor);
      const reply = Promise.resolve({
        data: actor === ADMIN && args._role === "admin",
        error: null,
      });
      return Object.assign(reply, { abortSignal: () => reply });
    },
    from(table: string) {
      if (table !== "sessions" && table !== "session_participants")
        throw new Error("Unexpected table");
      let columns = "";
      const filters: Record<string, unknown> = {};
      const query = {
        select(value: string) {
          columns = value;
          return query;
        },
        eq(k: string, v: unknown) {
          filters[k] = v;
          return query;
        },
        limit(n: number) {
          expect(n).toBe(1);
          return query;
        },
        abortSignal() {
          expect(columns).toBe("id, host_id");
          expect(filters.host_id).toBe(actor);
          return Promise.resolve({ data: [], error: null });
        },
        async maybeSingle() {
          reads.push({ table, columns, filters: { ...filters }, actor });
          if (table === "sessions") expect(filters.id).toBe(SID);
          else {
            expect(filters.session_id).toBe(SID);
            expect(filters.user_id).toBe(actor);
          }
          if (table === "session_participants" && overridePresent) return override;
          const raw = table === "sessions" ? parent : (participants.get(actor) ?? null);
          if (raw === null || typeof raw !== "object") return { data: raw, error: null };
          const source = z.record(z.unknown()).parse(raw);
          return {
            data: Object.fromEntries(
              columns
                .split(",")
                .map((x) => x.trim())
                .filter((x) => Object.hasOwn(source, x))
                .map((x) => [x, source[x]]),
            ),
            error: null,
          };
        },
      };
      return query;
    },
  };
}
const definition = defineMcp({
  name: "qr-privacy-test",
  title: "QR privacy test",
  version: "1.0.0",
  instructions: "Isolated synthetic test.",
  metrics: false,
  tools: wrapTools([qr, generic]),
  auth: auth.oauth.issuer({
    issuer: ISSUER,
    resource: RESOURCE,
    acceptedAudiences: ["authenticated", RESOURCE],
    requireOAuthClientClaim: true,
    jwksUri: JWKS,
  }),
});
const scoped = createOmniScopedTransport(definition, buildOmniRegistry([qr, generic]), {
  binding: { resource: RESOURCE, exclusiveClients: [CLIENT] },
  options: { resourcePath: "/mcp", metadataPath: "/.well-known/oauth-protected-resource" },
});
beforeAll(async () => {
  vi.stubEnv("SUPABASE_URL", PROJECT);
  vi.stubEnv("SUPABASE_PUBLISHABLE_KEY", "fixture-public-key");
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "fixture-service-key");
  vi.stubEnv("LOVABLE_API_KEY", "");
  vi.stubGlobal("crypto", webcrypto);
  const keys = await webcrypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, [
    "sign",
    "verify",
  ]);
  if (!("privateKey" in keys)) throw new Error("Expected test signing keys");
  signingKey = keys.privateKey;
  const jwk = {
    ...(await webcrypto.subtle.exportKey("jwk", keys.publicKey)),
    kid: "qr-key",
    alg: "ES256",
    use: "sig",
  };
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL) => {
      if ((input instanceof Request ? input.url : String(input)) === JWKS)
        return Response.json({ keys: [jwk] });
      throw new Error("Unexpected external request");
    }),
  );
});
beforeEach(() => {
  h.createClient.mockImplementation(client);
  tokens.clear();
  reads.length = 0;
  privileged = 0;
  auditRows.length = 0;
  parent = { ...baseParent };
  participants = new Map([
    [A, row(A, "joined")],
    [B, row(B, "waitlist")],
  ]);
  overridePresent = false;
  override = undefined;
});
afterAll(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});
async function token(actor = A, extra: Record<string, unknown> = {}) {
  const encode = (v: unknown) => Buffer.from(JSON.stringify(v)).toString("base64url");
  const payload =
    encode({ alg: "ES256", typ: "JWT", kid: "qr-key" }) +
    "." +
    encode({
      sub: actor,
      iss: ISSUER,
      aud: "authenticated",
      client_id: CLIENT,
      iat: Math.floor(Date.now() / 1000),
      exp: Math.floor(Date.now() / 1000) + 1200,
      ...extra,
    });
  const signature = await webcrypto.subtle.sign(
    { name: "ECDSA", hash: "SHA-256" },
    signingKey,
    Buffer.from(payload),
  );
  const access = payload + "." + Buffer.from(signature).toString("base64url");
  tokens.set(access, actor);
  return access;
}
async function rpc(access: string | undefined, method: string, params: unknown = {}) {
  return scoped.mcp({
    request: new Request(RESOURCE, {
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
}
async function payload(response: Response) {
  const raw = await response.text(),
    line = raw.split(/\r?\n/).find((x) => x.startsWith("data:"));
  return JSON.parse(line ? line.slice(5).trim() : raw) as unknown;
}
const call = (access: string | undefined, name = NAME, args: unknown = { session_id: SID }) =>
  rpc(access, "tools/call", { name, arguments: args });
const envelope = z.object({
  result: z.object({ isError: z.boolean().optional(), structuredContent: z.unknown() }),
});
async function result(response: Response) {
  expect(response.status).toBe(200);
  const body = envelope.parse(await payload(response)).result;
  expect(JSON.stringify(body)).not.toContain(PRIVATE);
  return body;
}
async function success(access: string) {
  const body = await result(await call(access));
  expect(body.isError).not.toBe(true);
  return body.structuredContent;
}
async function failure(access: string, code: string) {
  const body = await result(await call(access));
  expect(body.isError).toBe(true);
  expect(body.structuredContent).toMatchObject({ error: { code } });
  return body;
}
describe("caller-owned QR read through signed SDK", () => {
  it("advertises and executes a concrete output contract", async () => {
    const access = await token(),
      listing = await rpc(access, "tools/list");
    const tools = z
      .object({
        result: z.object({
          tools: z.array(
            z.object({ name: z.string(), outputSchema: z.record(z.unknown()).optional() }),
          ),
        }),
      })
      .parse(await payload(listing)).result.tools;
    const schema = tools.find((t) => t.name === NAME)?.outputSchema;
    expect(schema).toBeDefined();
    expect(tools.some((t) => t.name === "admin_select")).toBe(false);
    if (!schema) throw new Error("Missing declared output");
    const checked = await success(access);
    expect(checked).toMatchObject({
      joined: true,
      checked_in: false,
      status: "pending",
      membership_status: "joined",
      attendance_provenance: "not_attended",
    });
    expect(
      new Ajv({ strict: true, allowUnionTypes: true, validateFormats: false }).compile(schema)(
        checked,
      ),
    ).toBe(true);
    expect(reads.map((x) => x.columns)).toEqual([
      "id,title,start_at,venue_name,city,status",
      "session_id,user_id,status,attended_at",
    ]);
  });
  it.each(["waitlist", "left", "kicked"])(
    "does not claim a seat for %s even with a historical timestamp",
    async (status) => {
      participants.set(A, row(A, status, STAMP));
      expect(await success(await token())).toMatchObject({
        joined: false,
        checked_in: false,
        status: "not_joined",
        membership_status: status,
        attendance_provenance: "not_attended",
      });
    },
  );
  it("distinguishes host-attested and verified QR records", async () => {
    participants.set(A, row(A, "attended"));
    expect(await success(await token())).toMatchObject({
      joined: true,
      checked_in: false,
      attendance_provenance: "host_attested",
    });
    participants.set(A, row(A, "attended", STAMP));
    expect(await success(await token())).toMatchObject({
      joined: true,
      checked_in: true,
      status: "checked_in",
      checked_in_at: STAMP,
      attendance_provenance: "verified",
    });
    participants.set(A, row(A, "joined", STAMP));
    expect(await success(await token())).toMatchObject({
      checked_in: false,
      attendance_provenance: "not_attended",
    });
  });
  it("keeps concurrent actors separate and never returns participant IDs", async () => {
    const [a, b] = await Promise.all([token(A), token(B)]),
      [x, y] = await Promise.all([success(a), success(b)]);
    expect(x).toMatchObject({ joined: true, membership_status: "joined" });
    expect(y).toMatchObject({ joined: false, membership_status: "waitlist" });
    expect(JSON.stringify([x, y])).not.toContain(A);
    expect(JSON.stringify([x, y])).not.toContain(B);
    expect(
      reads
        .filter((v) => v.table === "session_participants")
        .map((v) => v.filters.user_id)
        .sort(),
    ).toEqual([A, B]);
  });
  it.each([
    undefined,
    { data: null },
    { data: null, error: undefined },
    { data: null, error: false },
    { data: [], error: null },
    { data: { session_id: SID, user_id: B, status: "joined", attended_at: null }, error: null },
  ])("refuses incomplete or cross-actor receipts", async (value) => {
    overridePresent = true;
    override = value;
    await failure(await token(), "read_incomplete");
  });
  it("distinguishes database failure from a verified absent membership", async () => {
    participants.delete(A);
    expect(await success(await token())).toMatchObject({ joined: false, membership_status: null });
    overridePresent = true;
    override = { data: null, error: { message: PRIVATE } };
    await failure(await token(), "read_failed");
  });
  it("does not inspect participants after a missing or mismatched parent", async () => {
    parent = null;
    await failure(await token(), "not_found");
    expect(reads.map((v) => v.table)).toEqual(["sessions"]);
    reads.length = 0;
    parent = { ...baseParent, id: B };
    await failure(await token(), "read_incomplete");
    expect(reads.map((v) => v.table)).toEqual(["sessions"]);
  });
  it("retains resource binding and unauthenticated denial", async () => {
    for (const access of [undefined, await token(A, { resource: "https://wrong.example/mcp" })]) {
      const response = await call(access);
      expect(response.status).toBe(401);
      expect(response.headers.get("www-authenticate")).toContain("Bearer");
    }
    expect(reads).toEqual([]);
  });
});
describe("private faith data is denied before a privileged read", () => {
  it.each([
    "weekly_plans",
    "weekly_momentum_private",
    "user_dhikr_logs",
    "adhkar_progress",
    "user_azkar_counts",
    "barakah_preferences",
  ])("refuses %s even for a signed administrator", async (table) => {
    const body = await result(await call(await token(ADMIN), "admin_select", { table }));
    expect(body.isError).toBe(true);
    expect(body.structuredContent).toMatchObject({ error: { code: "forbidden_table" } });
    expect(privileged).toBe(0);
    expect(auditRows).toEqual([
      expect.objectContaining({ tool: "admin_select", ok: false, error_code: "forbidden_table" }),
    ]);
  });
});
