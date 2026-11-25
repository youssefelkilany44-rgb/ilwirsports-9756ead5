// @vitest-environment node
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { webcrypto } from "node:crypto";
import { auth, defineMcp, type ToolContext } from "@lovable.dev/mcp-js";
import articleTool from "@/lib/mcp/tools/get-session-article";
import reviewTool from "@/lib/mcp/tools/get-session-review-link";
import {
  loadSessionArticleRow,
  loadSessionArticleRowOutcome,
} from "@/lib/session-article/lookup.server";
import {
  sessionArticleOutputSchema,
  sessionArticleResult,
  sessionReviewLinkOutputSchema,
  sessionReviewLinkResult,
} from "@/lib/mcp/session-read-contracts.server";
import { wrapTool } from "@/lib/mcp/_telemetry";
import { buildOmniRegistry } from "@/lib/mcp/domains/registry";
import { createOmniScopedTransport } from "@/lib/mcp/domains/scoped-transport.server";

type Row = Record<string, unknown>;
type Filter = { column: string; value: unknown; kind: "eq" | "in" };
interface Query extends PromiseLike<unknown> {
  select(columns: string, options?: { count?: string; head?: boolean }): Query;
  eq(column: string, value: unknown): Query;
  in(column: string, value: unknown[]): Query;
  maybeSingle(): Promise<unknown>;
  insert(value: unknown): Promise<unknown>;
}
const h = vi.hoisted(() => ({
  tables: {} as Record<string, Row[]>,
  overrides: new Map<string, unknown>(),
  roles: [] as string[],
  reads: [] as Array<{
    table: string;
    columns: string;
    filters: Filter[];
    head: boolean;
    exactCount: boolean;
  }>,
  createClient: vi.fn(),
  roleRead: vi.fn(),
  telemetry: vi.fn(),
}));
vi.mock("@supabase/supabase-js", () => ({
  createClient: (...args: unknown[]) => h.createClient(...args),
}));

const SESSION = "aaaaaaaa-1111-4111-8111-111111111111";
const OTHER = "22222222-2222-4222-8222-222222222222";
const HOST = "33333333-3333-4333-8333-333333333333";
const PLAYER = "44444444-4444-4444-8444-444444444444";
const ARTICLE = "55555555-5555-4555-8555-555555555555";
const STAFF = "66666666-6666-4666-8666-666666666666";
const PRIVATE = "PRIVATE_BACKEND_BODY Bearer synthetic-secret user@example.invalid";
const NOW = new Date("2026-11-25T06:00:00.000Z");
const RESOURCE = "https://ilwirsports.app/mcp";
const ISSUER = "https://session-read-test.supabase.co/auth/v1";
let key: webcrypto.CryptoKeyPair;

function query(table: string): Query {
  const filters: Filter[] = [];
  let columns = "",
    head = false,
    exactCount = false;
  const receipt = (single: boolean): unknown => {
    h.reads.push({ table, columns, filters: [...filters], head, exactCount });
    if (h.overrides.has(table)) {
      const override = h.overrides.get(table);
      if (override instanceof Error) throw override;
      return override;
    }
    const rows = (h.tables[table] ?? []).filter((row) =>
      filters.every((filter) => {
        if (filter.kind === "in") return (filter.value as unknown[]).includes(row[filter.column]);
        const actual = row[filter.column],
          expected = filter.value;
        return typeof actual === "string" &&
          typeof expected === "string" &&
          /^(id|session_id|user_id)$/.test(filter.column)
          ? actual.toLowerCase() === expected.toLowerCase()
          : actual === expected;
      }),
    );
    const project = (row: Row) =>
      Object.fromEntries(
        columns
          .split(",")
          .map((key) => key.trim())
          .filter((key) => Object.hasOwn(row, key))
          .map((key) => [key, row[key]]),
      );
    if (single && rows.length > 1)
      return { data: null, error: { code: "PGRST116", message: PRIVATE } };
    return {
      data: head ? null : single ? (rows[0] ? project(rows[0]) : null) : rows.map(project),
      error: null,
      count: exactCount ? rows.length : null,
    };
  };
  const builder: Query = {
    select: (value, options) => {
      columns = value;
      head = options?.head === true;
      exactCount = options?.count === "exact";
      return builder;
    },
    eq: (column, value) => {
      filters.push({ column, value, kind: "eq" });
      return builder;
    },
    in: (column, value) => {
      filters.push({ column, value, kind: "in" });
      return builder;
    },
    maybeSingle: async () => receipt(true),
    insert: async (value) => {
      if (table !== "mcp_tool_calls")
        throw new Error("A read-only adapter attempted a business write");
      h.telemetry(value);
      return { data: null, error: null };
    },
    then: (fulfilled, rejected) =>
      Promise.resolve()
        .then(() => receipt(false))
        .then(fulfilled, rejected),
  };
  return builder;
}
function client() {
  return {
    from: query,
    rpc: async (name: string, input: { _role: string; _user_id: string }) => {
      h.roleRead(name, input);
      return { data: name === "has_role" && h.roles.includes(input._role), error: null };
    },
  };
}
function context(
  user: unknown = HOST,
  token: unknown = "synthetic-session-token",
  authenticated: unknown = true,
): ToolContext {
  return {
    isAuthenticated: () => authenticated,
    getUserId: () => user,
    getToken: () => token,
  } as unknown as ToolContext;
}
function articleRow(extra: Row = {}): Row {
  return {
    id: ARTICLE,
    session_id: SESSION,
    slug: "session-story",
    title: "Our session",
    excerpt: "A short public recap.",
    status: "published",
    metadata: { indexable: true },
    ...extra,
  };
}
function record(value: unknown): Row {
  expect(value).not.toBeNull();
  expect(typeof value).toBe("object");
  expect(Array.isArray(value)).toBe(false);
  return value as Row;
}
function body(value: unknown) {
  return record(record(value).structuredContent);
}
function failure(value: unknown, code?: string) {
  expect(record(value).isError).toBe(true);
  const error = record(body(value).error);
  if (code) expect(error.code).toBe(code);
  expect(JSON.stringify(value)).not.toContain(PRIVATE);
  expect(JSON.stringify(value)).not.toContain("user@example.invalid");
  return error;
}
const handlers = [articleTool, reviewTool];
const wrapped = [wrapTool(articleTool), wrapTool(reviewTool)];
const server = defineMcp({
  name: "session-read-contract-test",
  title: "Session read contracts",
  version: "1.0.0",
  instructions: "Synthetic read contracts only.",
  metrics: false,
  auth: auth.oauth.issuer({
    issuer: ISSUER,
    resource: RESOURCE,
    acceptedAudiences: ["authenticated", RESOURCE],
    requireOAuthClientClaim: true,
    jwksUri: ISSUER + "/.well-known/jwks.json",
  }),
  tools: wrapped,
});
const route = createOmniScopedTransport(server, buildOmniRegistry(wrapped), {
  resolve: async (ctx) => ({
    authenticated: ctx.isAuthenticated(),
    staffRole: null,
    staffRoles: [],
    isHost: false,
  }),
  binding: { resource: RESOURCE, exclusiveClients: [] },
  options: { resourcePath: "/mcp", metadataPath: "/.well-known/oauth-protected-resource" },
});
async function token(user = HOST) {
  const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url");
  const content =
    encode({ alg: "ES256", kid: "session-read-test", typ: "JWT" }) +
    "." +
    encode({
      sub: user,
      iss: ISSUER,
      aud: "authenticated",
      client_id: "synthetic-session-client",
      resource: RESOURCE,
      iat: Math.floor(Date.now() / 1000),
      exp: Math.floor(Date.now() / 1000) + 1200,
    });
  const signature = await webcrypto.subtle.sign(
    { name: "ECDSA", hash: "SHA-256" },
    key.privateKey,
    Buffer.from(content),
  );
  return content + "." + Buffer.from(signature).toString("base64url");
}
async function rpc(access: string, method: string, params: unknown) {
  const response = await route.mcp({
    request: new Request(RESOURCE, {
      method: "POST",
      headers: {
        authorization: "Bearer " + access,
        "content-type": "application/json",
        accept: "application/json, text/event-stream",
      },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    }),
  });
  const raw = await response.text();
  const parsed: unknown = JSON.parse(
    raw.startsWith("event:") || raw.startsWith("data:")
      ? raw
          .split("\n")
          .find((line) => line.startsWith("data:"))!
          .slice(5)
          .trim()
      : raw,
  );
  return record(parsed);
}

beforeAll(async () => {
  const generated = await webcrypto.subtle.generateKey(
    { name: "ECDSA", namedCurve: "P-256" },
    true,
    ["sign", "verify"],
  );
  if (!("privateKey" in generated)) throw new Error("Expected key pair");
  key = generated;
  const jwk = {
    ...(await webcrypto.subtle.exportKey("jwk", key.publicKey)),
    alg: "ES256",
    use: "sig",
    kid: "session-read-test",
  };
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL) => {
      const url = input instanceof Request ? input.url : String(input);
      if (url === ISSUER + "/.well-known/jwks.json") return Response.json({ keys: [jwk] });
      throw new Error("No external network allowed");
    }),
  );
});
beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  vi.stubEnv("SUPABASE_URL", "https://synthetic.invalid");
  vi.stubEnv("SUPABASE_PUBLISHABLE_KEY", "synthetic-publishable-key");
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "synthetic-telemetry-key");
  h.createClient.mockReset().mockImplementation(client);
  h.overrides.clear();
  h.roles = [];
  h.reads = [];
  h.tables = {
    sessions: [
      {
        id: SESSION,
        host_id: HOST,
        title: "Community game",
        slug: "community-game",
        end_at: new Date(NOW.getTime() - 7200000).toISOString(),
        status: "completed",
      },
    ],
    session_participants: [],
    session_reviews: [],
    articles: [articleRow()],
  };
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});
afterAll(() => vi.unstubAllGlobals());

describe("canonical article strict outcome, with existing soft behavior preserved", () => {
  it("uses a complete session-bound projection without changing default lookup", async () => {
    const strict = await loadSessionArticleRowOutcome(client(), SESSION, { integrity: "mcp" });
    expect(strict.state).toBe("found");
    expect(h.reads[0].columns.split(", ")).toContain("session_id");
    expect(h.reads[0].filters).toContainEqual({ column: "session_id", value: SESSION, kind: "eq" });
    h.overrides.set("articles", { data: null, error: { message: PRIVATE } });
    expect(await loadSessionArticleRowOutcome(client(), SESSION, { integrity: "mcp" })).toEqual({
      state: "failed",
    });
    expect(await loadSessionArticleRow(client(), SESSION)).toBeNull();
  });
  it.each([undefined, false, "", 0, {}, []])(
    "rejects malformed success error evidence %j",
    async (error) => {
      h.overrides.set("articles", { data: articleRow(), error });
      expect(await loadSessionArticleRowOutcome(client(), SESSION, { integrity: "mcp" })).toEqual({
        state: "failed",
      });
    },
  );
  it.each([undefined, [], false, 0, "", { id: ARTICLE }])(
    "does not call malformed/partial data absence: %j",
    async (data) => {
      h.overrides.set("articles", { data, error: null });
      expect(await loadSessionArticleRowOutcome(client(), SESSION, { integrity: "mcp" })).toEqual({
        state: "failed",
      });
    },
  );
  it("accepts only an explicit successful null as absence", async () => {
    h.tables.articles = [];
    expect(await loadSessionArticleRowOutcome(client(), SESSION, { integrity: "mcp" })).toEqual({
      state: "absent",
    });
  });
  it.each([
    { id: OTHER, session_id: OTHER },
    { id: "not-an-id" },
    { session_id: undefined },
    { metadata: [] },
    { metadata: { indexable: "true" } },
    { metadata: { index_reason: { message: PRIVATE } } },
    { slug: 12 },
    { title: [] },
    { slug: null },
    { title: null },
    { status: "invented" },
    { slug: "." },
    { slug: " .. " },
  ])("rejects malformed identity or publication evidence %j", async (extra) => {
    h.overrides.set("articles", { data: articleRow(extra), error: null });
    expect(await loadSessionArticleRowOutcome(client(), SESSION, { integrity: "mcp" })).toEqual({
      state: "failed",
    });
  });
  it("rejects duplicate matches and thrown reads without exposing the source error", async () => {
    h.tables.articles.push(articleRow({ id: OTHER }));
    expect(await loadSessionArticleRowOutcome(client(), SESSION, { integrity: "mcp" })).toEqual({
      state: "failed",
    });
    h.overrides.set("articles", new Error(PRIVATE));
    expect(await loadSessionArticleRowOutcome(client(), SESSION, { integrity: "mcp" })).toEqual({
      state: "failed",
    });
  });
  it("projects strict publication metadata while leaving default UI metadata unchanged", async () => {
    h.tables.articles = [articleRow({ metadata: { indexable: true, private_contact: PRIVATE } })];
    const strict = await loadSessionArticleRowOutcome(client(), SESSION, { integrity: "mcp" });
    expect(strict).toMatchObject({ state: "found", row: { metadata: { indexable: true } } });
    expect(JSON.stringify(strict)).not.toContain(PRIVATE);
    expect(await loadSessionArticleRow(client(), SESSION)).toMatchObject({
      metadata: { private_contact: PRIVATE },
    });
  });
});

describe("real read adapters, canonical access and projection", () => {
  it.each(handlers)(
    "$name refuses missing/blank identity or token before client access",
    async (tool) => {
      for (const ctx of [
        context(null),
        context(""),
        context(" "),
        context(HOST, null),
        context(HOST, " "),
        context(HOST, "token", false),
      ]) {
        h.createClient.mockClear();
        failure(await tool.handler({ session_id: SESSION }, ctx), "unauthenticated");
        expect(h.createClient).not.toHaveBeenCalled();
      }
    },
  );
  it.each(handlers)("$name validates direct inputs and returned session identity", async (tool) => {
    failure(await tool.handler({ session_id: "bad" }, context()), "invalid_input");
    expect(h.createClient).not.toHaveBeenCalled();
    h.overrides.set("sessions", { data: { ...h.tables.sessions[0], id: OTHER }, error: null });
    failure(await tool.handler({ session_id: SESSION }, context()), "session_read_unavailable");
    expect(h.reads.some((read) => read.table === "articles")).toBe(false);
  });
  it.each(handlers)(
    "$name distinguishes absent session, failed read and malformed receipt",
    async (tool) => {
      h.tables.sessions = [];
      failure(await tool.handler({ session_id: SESSION }, context()), "session_not_found");
      for (const error of [undefined, false, "", { message: PRIVATE }]) {
        h.overrides.set("sessions", { data: null, error });
        failure(await tool.handler({ session_id: SESSION }, context()), "session_read_unavailable");
      }
    },
  );
  it.each(handlers)("$name rejects malformed required session ownership", async (tool) => {
    for (const host_id of [null, undefined, "", "not-a-uuid"]) {
      h.overrides.set("sessions", { data: { ...h.tables.sessions[0], host_id }, error: null });
      failure(await tool.handler({ session_id: SESSION }, context()), "session_read_unavailable");
    }
    expect(h.roleRead).not.toHaveBeenCalled();
    expect(h.reads.some((read) => read.table === "articles")).toBe(false);
  });
  it.each([
    { title: null },
    { status: null },
    { status: "canceled" },
    { status: "invented" },
    { slug: "." },
    { slug: " .. " },
  ])("rejects malformed canonical session review fields %j", async (extra) => {
    h.tables.sessions[0] = { ...h.tables.sessions[0], ...extra };
    failure(
      await reviewTool.handler({ session_id: SESSION }, context()),
      "session_read_unavailable",
    );
    expect(
      h.reads.some((read) => read.table === "articles" || read.table === "session_reviews"),
    ).toBe(false);
  });
  it.each(["joined", "attended", "waitlist"])(
    "retains the active-participant rule: %s",
    async (status) => {
      h.tables.session_participants = [{ session_id: SESSION, user_id: PLAYER, status }];
      for (const tool of handlers)
        expect(
          record(await tool.handler({ session_id: SESSION }, context(PLAYER))).isError,
        ).not.toBe(true);
      expect(h.roleRead).not.toHaveBeenCalled();
      expect(h.reads.find((read) => read.table === "session_participants")?.filters).toContainEqual(
        { column: "user_id", value: PLAYER, kind: "eq" },
      );
    },
  );
  it.each(["admin", "super_admin", "moderator"])(
    "retains real staff authorization: %s",
    async (role) => {
      h.roles = [role];
      for (const tool of handlers)
        expect(
          record(await tool.handler({ session_id: SESSION }, context(STAFF))).isError,
        ).not.toBe(true);
      expect(h.roleRead).toHaveBeenCalledWith(
        "has_role",
        expect.objectContaining({ _user_id: STAFF, _role: role }),
      );
    },
  );
  it.each(["admin", "super_admin", "moderator"])(
    "preserves independent staff proof when participant evidence is unavailable: %s",
    async (role) => {
      h.roles = [role];
      for (const response of [
        { data: null, error: { message: PRIVATE } },
        { data: null, error: undefined },
        { data: {}, error: null },
        new Error(PRIVATE),
      ]) {
        h.overrides.set("session_participants", response);
        for (const tool of handlers)
          expect(
            record(await tool.handler({ session_id: SESSION }, context(STAFF))).isError,
          ).not.toBe(true);
      }
      expect(h.roleRead).toHaveBeenCalledWith(
        "has_role",
        expect.objectContaining({ _user_id: STAFF, _role: role }),
      );
    },
  );
  it("denies strangers, inactive players and an unrelated staff role before article access", async () => {
    h.tables.session_participants = [{ session_id: SESSION, user_id: PLAYER, status: "removed" }];
    h.roles = ["store_manager"];
    failure(await articleTool.handler({ session_id: SESSION }, context(PLAYER)), "forbidden");
    failure(
      await reviewTool.handler({ session_id: SESSION }, context(PLAYER)),
      "session_not_found",
    );
    expect(
      h.reads.some((read) => read.table === "articles" || read.table === "session_reviews"),
    ).toBe(false);
  });
  it.each([
    { data: null, error: { message: PRIVATE } },
    { data: { session_id: OTHER, user_id: PLAYER, status: "attended" }, error: null },
    { data: { session_id: SESSION, user_id: HOST, status: "attended" }, error: null },
    { data: { session_id: SESSION, user_id: PLAYER, status: "removed" }, error: null },
  ])("fails closed on incomplete membership evidence %j", async (response) => {
    h.overrides.set("session_participants", response);
    failure(
      await articleTool.handler({ session_id: SESSION }, context(PLAYER)),
      "session_read_unavailable",
    );
  });
  it.each(handlers)("$name never converts a failed article read into none", async (tool) => {
    h.overrides.set("articles", { data: null, error: { code: "42703", message: PRIVATE } });
    failure(await tool.handler({ session_id: SESSION }, context()), "article_read_unavailable");
    expect(await loadSessionArticleRow(client(), SESSION)).toBeNull();
  });
  it.each([
    ["published", { indexable: true }, "live_indexed"],
    ["published", { indexable: false, index_reason: "too_thin" }, "live_noindex"],
    ["published", { ai_status: "pending" }, "pending"],
    ["draft", {}, "private_draft"],
    ["scheduled", {}, "none"],
    ["archived", {}, "none"],
  ])("preserves canonical article state %s/%j", async (status, metadata, expected) => {
    h.tables.articles = [articleRow({ status, metadata, private_contact: PRIVATE })];
    const result = await articleTool.handler({ session_id: SESSION }, context());
    const data = body(result);
    expect(sessionArticleOutputSchema.safeParse(data).success).toBe(true);
    expect(data.article_status).toBe(expected);
    expect(data.article_url).toBe(
      ["private_draft", "none"].includes(String(expected))
        ? null
        : "https://ilwirsports.app/blog/session-story",
    );
    expect(JSON.stringify(result)).not.toContain(PRIVATE);
  });
  it("preserves successful absence, nullable excerpt, empty text and safe encoded slug URLs", async () => {
    h.tables.articles = [];
    expect(body(await articleTool.handler({ session_id: SESSION }, context()))).toMatchObject({
      article_status: "none",
      article_url: null,
      title: null,
      slug: null,
      excerpt: null,
    });
    h.tables.articles = [
      articleRow({ slug: "my story/part?one", title: "", excerpt: null, metadata: null }),
    ];
    expect(
      body(await articleTool.handler({ session_id: SESSION.toUpperCase() }, context())),
    ).toMatchObject({
      article_url: "https://ilwirsports.app/blog/my%20story%2Fpart%3Fone",
      index_reason: "unknown",
    });
    h.tables.articles = [articleRow({ slug: " ", title: "", excerpt: "" })];
    expect(body(await articleTool.handler({ session_id: SESSION }, context()))).toMatchObject({
      article_status: "live_indexed",
      article_url: null,
      title: null,
      slug: null,
      excerpt: null,
    });
    h.tables.sessions[0].title = " ";
    expect(body(await reviewTool.handler({ session_id: SESSION }, context())).title).toBe(
      "this session",
    );
  });
  it.each([undefined, null, -1, 0.5, Number.MAX_SAFE_INTEGER + 1, "3"])(
    "does not fabricate zero reviews from invalid count %j",
    async (count) => {
      h.overrides.set("session_reviews", { data: null, error: null, count });
      failure(
        await reviewTool.handler({ session_id: SESSION }, context()),
        "review_status_unavailable",
      );
    },
  );
  it.each([
    { data: null, error: undefined, count: 3 },
    { data: null, error: false, count: 3 },
    { data: null, error: "", count: 3 },
    { data: null, error: { message: PRIVATE }, count: 3 },
    { data: [], error: null, count: 3 },
    { data: undefined, error: null, count: 3 },
  ])("requires an exact successful head-count receipt %j", async (response) => {
    h.overrides.set("session_reviews", response);
    failure(
      await reviewTool.handler({ session_id: SESSION }, context()),
      "review_status_unavailable",
    );
    expect(h.reads.some((read) => read.table === "articles")).toBe(false);
  });
  it("counts only visible, consented, attendance-verified reviews of this session", async () => {
    h.tables.session_reviews = [
      {
        id: "one",
        session_id: SESSION,
        status: "visible",
        consent_public: true,
        verified_attendance: true,
        reviewer_kind: "verified",
      },
      {
        id: "hidden",
        session_id: SESSION,
        status: "hidden",
        consent_public: true,
        verified_attendance: true,
        reviewer_kind: "verified",
      },
      {
        id: "private",
        session_id: SESSION,
        status: "visible",
        consent_public: false,
        verified_attendance: true,
        reviewer_kind: "verified",
      },
      {
        id: "other",
        session_id: OTHER,
        status: "visible",
        consent_public: true,
        verified_attendance: true,
        reviewer_kind: "verified",
      },
    ];
    const data = body(await reviewTool.handler({ session_id: SESSION }, context()));
    expect(data.article_status_reason).toBe("needs 3 public reviews, has 1");
    expect(data.session_article_status).toBe("live_indexed");
    expect(sessionReviewLinkOutputSchema.safeParse(data).success).toBe(true);
    expect(h.reads.find((read) => read.table === "session_reviews")).toMatchObject({
      head: true,
      exactCount: true,
    });
  });
  it("keeps the three-review readiness threshold separate from article publication", async () => {
    h.tables.session_reviews = [1, 2, 3].map((id) => ({
      id,
      session_id: SESSION,
      status: "visible",
      consent_public: true,
      verified_attendance: true,
      reviewer_kind: "verified",
    }));
    h.tables.articles = [articleRow({ status: "draft" })];
    expect(body(await reviewTool.handler({ session_id: SESSION }, context()))).toMatchObject({
      article_status: "ready_to_create",
      article_status_reason: null,
      session_article_status: "private_draft",
      article_url: null,
    });
  });
  it.each([
    ["future", 1000, "scheduled", "not_open"],
    ["exact end", 0, "completed", "open"],
    ["exact close", -14 * 86400000, "completed", "open"],
    ["past close", -14 * 86400000 - 1, "completed", "closed"],
    ["cancelled", -1000, "cancelled", "cancelled"],
  ])("preserves window boundary %s", async (_label, offset, status, expected) => {
    h.tables.sessions[0].end_at = new Date(NOW.getTime() + Number(offset)).toISOString();
    h.tables.sessions[0].status = status;
    const data = body(await reviewTool.handler({ session_id: SESSION }, context()));
    expect(data.review_status).toBe(expected);
    expect(data.review_url).toBe(
      expected === "open" ? "https://ilwirsports.app/session/community-game/review" : null,
    );
    expect(data.whatsapp_url === null).toBe(expected !== "open");
  });
  it("keeps the real null-end fallback, but rejects invalid timestamp evidence", async () => {
    h.tables.sessions[0].end_at = null;
    h.tables.sessions[0].slug = null;
    expect(body(await reviewTool.handler({ session_id: SESSION }, context()))).toMatchObject({
      review_status: "open",
      review_url: `https://ilwirsports.app/sessions/${SESSION}/review`,
      reviews_open_at: null,
    });
    h.tables.sessions[0].end_at = "invalid";
    failure(
      await reviewTool.handler({ session_id: SESSION }, context()),
      "session_read_unavailable",
    );
  });
  it("rejects invented success payloads and arbitrary/contradictory URLs", async () => {
    const article = body(await articleTool.handler({ session_id: SESSION }, context()));
    for (const patch of [
      { session_id: OTHER },
      { article_url: "https://attacker.invalid/blog/session-story" },
      { article_status: "private_draft" },
      { slug: "..", article_url: "https://ilwirsports.app/blog/.." },
      { private_error: PRIVATE },
    ])
      failure(sessionArticleResult({ ...article, ...patch }, SESSION), "read_incomplete");
    const review = body(await reviewTool.handler({ session_id: SESSION }, context()));
    for (const patch of [
      { review_url: "javascript:alert(1)" },
      { recap_url: "https://attacker.invalid/" },
      { whatsapp_url: "https://wa.me/?text=forged" },
      { review_status: "cancelled" },
      { article_url: "https://attacker.invalid/blog/story" },
      { article_url: "https://ilwirsports.app/blog/.." },
    ])
      failure(sessionReviewLinkResult({ ...review, ...patch }, SESSION), "read_incomplete");
  });
});

describe("actual wrapped tools through signed scoped SDK transport", () => {
  it("publishes required success contracts and returns a verified caller-scoped read", async () => {
    const access = await token();
    const listing = record((await rpc(access, "tools/list", {})).result);
    expect(Array.isArray(listing.tools)).toBe(true);
    expect((listing.tools as Row[]).map((item) => item.name).sort()).toEqual([
      "get_session_article",
      "get_session_review_link",
    ]);
    for (const item of listing.tools as Row[]) {
      const schema = record(item.outputSchema);
      expect(schema.required).toContain("session_id");
      expect(schema.required).toContain(
        item.name === "get_session_article" ? "article_status" : "review_status",
      );
    }
    const response = await rpc(access, "tools/call", {
      name: articleTool.name,
      arguments: { session_id: SESSION },
    });
    expect(response).not.toHaveProperty("error");
    expect(record(response.result).isError).not.toBe(true);
    expect(body(response.result).article_status).toBe("live_indexed");
    const review = await rpc(access, "tools/call", {
      name: reviewTool.name,
      arguments: { session_id: SESSION },
    });
    expect(review).not.toHaveProperty("error");
    expect(record(review.result).isError).not.toBe(true);
    expect(sessionReviewLinkOutputSchema.safeParse(body(review.result)).success).toBe(true);
    expect(body(review.result)).toMatchObject({
      session_id: SESSION,
      review_status: "open",
      review_url: "https://ilwirsports.app/session/community-game/review",
      recap_url: `https://ilwirsports.app/sessions/${SESSION}/recap`,
      article_status: "not_yet",
      session_article_status: "live_indexed",
      article_url: "https://ilwirsports.app/blog/session-story",
    });
    expect(
      h.createClient.mock.calls.some((call) => JSON.stringify(call).includes("Bearer " + access)),
    ).toBe(true);
    expect(h.telemetry).toHaveBeenCalledTimes(2);
  });
  it("serializes typed failure without requiring a success payload or exposing source text", async () => {
    h.overrides.set("articles", { data: null, error: { message: PRIVATE } });
    const response = await rpc(await token(), "tools/call", {
      name: articleTool.name,
      arguments: { session_id: SESSION },
    });
    failure(response.result, "article_read_unavailable");
    expect(body(response.result)).not.toHaveProperty("article_status");
    expect(response).not.toHaveProperty("error");
  });
  it("retains independent resource authorization after public tool discovery", async () => {
    const response = await rpc(await token(PLAYER), "tools/call", {
      name: reviewTool.name,
      arguments: { session_id: SESSION },
    });
    failure(response.result, "session_not_found");
    expect(
      h.reads.some((read) => read.table === "articles" || read.table === "session_reviews"),
    ).toBe(false);
  });
  it("validates bad input before the actual reader executes", async () => {
    const response = await rpc(await token(), "tools/call", {
      name: articleTool.name,
      arguments: { session_id: "bad" },
    });
    expect(JSON.stringify(response)).toMatch(/invalid_input|validation|invalid/i);
    expect(h.reads).toEqual([]);
  });
});
