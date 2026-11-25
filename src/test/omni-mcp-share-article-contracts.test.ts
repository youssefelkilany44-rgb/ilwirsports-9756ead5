// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { defineMcp, ToolContext, type ToolHandlerResult } from "@lovable.dev/mcp-js";
import { createTanStackMcpHandler } from "@lovable.dev/mcp-js/stacks/tanstack";
import Ajv from "ajv";
import { z } from "zod";
import tool from "@/lib/mcp/tools/share-article";
import { articleShareOutputSchema } from "@/lib/mcp/article-share-contracts.server";
import { wrapTool } from "@/lib/mcp/_telemetry";

const boundary = vi.hoisted(() => ({
  receipt: undefined as unknown,
  clientThrows: false,
  queryThrows: false,
  calls: [] as Array<[string, ...unknown[]]>,
}));
vi.mock("@/lib/mcp/tools/_admin", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/mcp/tools/_admin")>();
  return {
    ...real,
    supabaseForUser: () => {
      boundary.calls.push(["client"]);
      if (boundary.clientThrows) throw new Error("PRIVATE_BACKEND_DETAIL");
      return {
        from: (table: string) => {
          boundary.calls.push(["from", table]);
          const query = {
            select: (columns: string) => {
              boundary.calls.push(["select", columns]);
              return query;
            },
            eq: (column: string, value: unknown) => {
              boundary.calls.push(["eq", column, value]);
              return query;
            },
            lte: (column: string, value: unknown) => {
              boundary.calls.push(["lte", column, value]);
              return query;
            },
            maybeSingle: async () => {
              boundary.calls.push(["maybeSingle"]);
              if (boundary.queryThrows) throw new Error("PRIVATE_BACKEND_DETAIL");
              return boundary.receipt;
            },
          };
          return query;
        },
      };
    },
  };
});

const NOW = "2026-11-25T02:00:00.123Z";
const SLUG = "public-match-report";
const PRIVATE = "PRIVATE_BACKEND_DETAIL";
const ARTICLE_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1";
const source = () => ({
  id: ARTICLE_ID,
  slug: SLUG,
  title: "A public match report",
  excerpt: "A published recap.",
  status: "published",
  published_at: "2026-11-24T12:00:00.000001Z",
  hero_url: "/images/match.webp",
  internal_notes: PRIVATE,
  created_by: PRIVATE,
});
const ctx = new ToolContext(undefined);
const run = (input: unknown = { slug: SLUG }) =>
  tool.handler(input as Parameters<typeof tool.handler>[0], ctx);
const errorSchema = z.object({
  error: z.object({
    code: z.enum(["invalid_input", "article_read_failed", "not_found"]),
    message: z.string().min(1).max(1000),
  }),
});
function expectFailure(result: ToolHandlerResult, code = "article_read_failed") {
  expect(result.isError).toBe(true);
  expect(errorSchema.parse(result.structuredContent).error.code).toBe(code);
  expect(JSON.stringify(result)).not.toContain(PRIVATE);
  expect(JSON.stringify(result)).not.toContain(ARTICLE_ID);
}

// This public fixture exercises real SDK serialization and the real telemetry
// wrapper; production merchant OAuth acceptance is covered by its own suites.
const route = createTanStackMcpHandler(
  defineMcp({
    name: "article-share-contract-test",
    title: "Article share contract test",
    version: "1.0.0",
    instructions: "Exercise public share projection with a modeled database boundary.",
    metrics: false,
    tools: [wrapTool(tool)],
  }),
  { resourcePath: "/mcp" },
);
interface RpcReply {
  result?: ToolHandlerResult & { tools?: Array<{ name: string; outputSchema?: object }> };
  error?: unknown;
}
async function invoke(method: string, params: unknown): Promise<RpcReply> {
  const response = await route({
    request: new Request("https://ilwirsports.app/mcp", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        accept: "application/json, text/event-stream",
        "mcp-protocol-version": "2025-06-18",
      },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    }),
  });
  const raw = await response.text();
  expect(response.status, raw.slice(0, 300)).toBe(200);
  const payload =
    raw.startsWith("event:") || raw.startsWith("data:")
      ? raw
          .split("\n")
          .find((line) => line.startsWith("data:"))
          ?.slice(5)
          .trim()
      : raw;
  expect(payload).toBeTruthy();
  return JSON.parse(payload ?? "null");
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(NOW));
  vi.stubEnv("SUPABASE_URL", "");
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "");
  boundary.receipt = { data: source(), error: null };
  boundary.clientThrows = false;
  boundary.queryThrows = false;
  boundary.calls = [];
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  expect(JSON.stringify(vi.mocked(console.warn).mock.calls)).not.toContain(PRIVATE);
  expect(JSON.stringify(vi.mocked(console.error).mock.calls)).not.toContain(PRIVATE);
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("public article share receipt and projection", () => {
  it("uses the caller client and exact existing public predicates with one captured cutoff", async () => {
    const result = await run();
    expect(result.isError).not.toBe(true);
    const payload = articleShareOutputSchema.parse(result.structuredContent);
    expect(payload.article_url).toBe("https://ilwirsports.app/blog/" + SLUG);
    expect(payload.og_image).toBe("https://ilwirsports.app/images/match.webp");
    expect(payload.og_card.description).toBe("A published recap.");
    expect(JSON.stringify(result)).not.toContain(PRIVATE);
    expect(JSON.stringify(result)).not.toContain(ARTICLE_ID);
    expect(boundary.calls).toEqual([
      ["client"],
      ["from", "articles"],
      ["select", "id, slug, title, excerpt, status, published_at, hero_url"],
      ["eq", "slug", SLUG],
      ["eq", "status", "published"],
      ["lte", "published_at", NOW],
      ["maybeSingle"],
    ]);
  });

  it.each([null, ""])("preserves the default hero for %j", async (hero_url) => {
    boundary.receipt = { data: { ...source(), hero_url }, error: null };
    const payload = articleShareOutputSchema.parse((await run()).structuredContent);
    expect(payload.og_image).toBe("https://ilwirsports.app/og-default.jpg?v=3");
    expect(payload.og_card.image).toBe(payload.og_image);
  });

  it.each([
    ["/images/a.webp", "https://ilwirsports.app/images/a.webp"],
    ["images/a.webp", "https://ilwirsports.app/images/a.webp"],
    ["../images/a.webp", "https://ilwirsports.app/images/a.webp"],
    ["https://media.example.test/a.webp?width=700", "https://media.example.test/a.webp?width=700"],
  ])("preserves safe image resolution for %s", async (hero_url, expected) => {
    boundary.receipt = { data: { ...source(), hero_url }, error: null };
    expect(articleShareOutputSchema.parse((await run()).structuredContent).og_image).toBe(expected);
  });

  it("keeps empty excerpt text while using title only for null", async () => {
    boundary.receipt = { data: { ...source(), excerpt: "" }, error: null };
    expect(
      articleShareOutputSchema.parse((await run()).structuredContent).og_card.description,
    ).toBe("");
    boundary.receipt = { data: { ...source(), excerpt: null }, error: null };
    expect(
      articleShareOutputSchema.parse((await run()).structuredContent).og_card.description,
    ).toBe(source().title);
  });

  it("encodes Unicode, delimiters and query text without changing the canonical path", async () => {
    const slug = "laporan-مباراة?x=1&y=2";
    boundary.receipt = {
      data: { ...source(), slug, title: "Match & friends / مباراة" },
      error: null,
    };
    const payload = articleShareOutputSchema.parse((await run({ slug })).structuredContent);
    expect(new URL(payload.article_url).pathname).toBe("/blog/" + encodeURIComponent(slug));
    expect(new URL(payload.article_url).search).toBe("");
    expect(new URL(payload.links.x).searchParams.get("url")).toBe(payload.article_url);
    expect(new URL(payload.links.whatsapp).searchParams.get("text")).toBe(
      "Read Match & friends / مباراة from ILWIR SPORTS: " + payload.article_url,
    );
  });

  it("reports absence only for an explicit successful null row", async () => {
    boundary.receipt = { data: null, error: null };
    expectFailure(await run(), "not_found");
  });

  it.each([
    undefined,
    null,
    [],
    false,
    {},
    { data: null },
    { error: null },
    { data: undefined, error: null },
    { data: false, error: null },
    { data: [], error: null },
    { data: null, error: false },
    { data: null, error: 0 },
    { data: null, error: "" },
    { data: null, error: { message: PRIVATE } },
    Object.create({ data: null, error: null }),
  ])("rejects malformed or failed envelopes %#", async (receipt) => {
    boundary.receipt = receipt;
    expectFailure(await run());
  });

  it.each([undefined, false, 0, "", { message: PRIVATE }])(
    "never accepts a positive row with non-null error evidence %#",
    async (error) => {
      boundary.receipt = { data: source(), error };
      expectFailure(await run());
    },
  );

  it.each(["id", "slug", "title", "excerpt", "status", "published_at", "hero_url"])(
    "rejects a missing required source field: %s",
    async (field) => {
      const row: Record<string, unknown> = { ...source() };
      delete row[field];
      boundary.receipt = { data: row, error: null };
      expectFailure(await run());
    },
  );

  it.each([
    { id: "article-1" },
    { id: ARTICLE_ID + "\n" },
    { slug: "another-published-article" },
    { title: "" },
    { title: " " },
    { title: "\ud800" },
    { title: "t".repeat(1001) },
    { excerpt: 7 },
    { excerpt: "e".repeat(10001) },
    { status: "scheduled" },
    { status: "draft" },
    { published_at: null },
    { published_at: "2026-02-30T12:00:00Z" },
    { published_at: "not-a-time" },
    { published_at: "2026-11-25T02:00:00.123001Z" },
    { published_at: "2026-11-25T02:00:00.1230001Z" },
    { hero_url: 7 },
    { hero_url: "javascript:alert(1)" },
    { hero_url: "data:image/png;base64,AAAA" },
    { hero_url: "file:///private/image.png" },
    { hero_url: "http://media.example.test/a.png" },
    { hero_url: "https://user:password@media.example.test/a.png" },
    { hero_url: "https://[invalid-host/a.png" },
    { hero_url: " /images/a.png" },
    { hero_url: " " },
    { hero_url: "/images/\na.png" },
    { hero_url: "/images/\ud800.png" },
    { hero_url: "/".repeat(2049) },
  ])("rejects incomplete, mismatched or unsafe source evidence %#", async (change) => {
    boundary.receipt = { data: { ...source(), ...change }, error: null };
    expectFailure(await run());
  });

  it.each(["2026-11-25T02:00:00.123000Z", "2026-11-25T10:00:00.123000+08:00"])(
    "accepts the exact cutoff across timestamp representations: %s",
    async (published_at) => {
      boundary.receipt = { data: { ...source(), published_at }, error: null };
      expect((await run()).isError).not.toBe(true);
    },
  );

  it.each([
    undefined,
    null,
    [],
    {},
    { slug: "" },
    { slug: "." },
    { slug: ".." },
    { slug: " report" },
    { slug: "report " },
    { slug: "x\n" },
    { slug: "\ud800" },
    { slug: "s".repeat(201) },
    { slug: SLUG, unexpected: PRIVATE },
  ])("rejects invalid direct-handler input before any client access %#", async (input) => {
    // Explicit undefined must bypass run's ordinary default argument.
    const result = await tool.handler(input as Parameters<typeof tool.handler>[0], ctx);
    expectFailure(result, "invalid_input");
    expect(boundary.calls).toEqual([]);
  });

  it.each(["client", "query"])("normalizes thrown %s failures", async (stage) => {
    boundary.clientThrows = stage === "client";
    boundary.queryThrows = stage === "query";
    expectFailure(await run());
  });
});

describe("actual wrapped SDK article share contract", () => {
  it("declares and validates the real bounded success output through tools/list and tools/call", async () => {
    const listed = await invoke("tools/list", {});
    expect(listed.error).toBeUndefined();
    expect(listed.result?.tools).toHaveLength(1);
    const listedTool = listed.result?.tools?.[0];
    expect(listedTool?.name).toBe("share_article");
    expect(listedTool?.outputSchema).toBeDefined();
    const ajv = new Ajv({ strict: false, validateFormats: false });
    const validate = ajv.compile(listedTool?.outputSchema ?? {});
    const called = await invoke("tools/call", { name: "share_article", arguments: { slug: SLUG } });
    expect(called.error).toBeUndefined();
    expect(called.result?.isError).not.toBe(true);
    const actual = articleShareOutputSchema.parse(called.result?.structuredContent);
    expect(validate(actual), JSON.stringify(validate.errors)).toBe(true);
    expect(validate({ ...actual, og_card: { ...actual.og_card, private: PRIVATE } })).toBe(false);
    const missing: Record<string, unknown> = { ...actual };
    delete missing.article_url;
    expect(validate(missing)).toBe(false);
    expect(JSON.stringify(called)).not.toContain(PRIVATE);
    expect(JSON.stringify(called)).not.toContain(ARTICLE_ID);
  });

  it.each([
    { data: null, error: null },
    { data: null, error: { message: PRIVATE } },
    { data: source(), error: undefined },
    { data: { ...source(), hero_url: "javascript:" + PRIVATE }, error: null },
  ])("serializes safe real-handler error outcomes through the wrapper %#", async (receipt) => {
    boundary.receipt = receipt;
    const called = await invoke("tools/call", { name: "share_article", arguments: { slug: SLUG } });
    expect(called.error).toBeUndefined();
    expect(called.result).toBeDefined();
    expectFailure(
      called.result!,
      receipt.data === null && receipt.error === null ? "not_found" : "article_read_failed",
    );
  });

  it("rejects an invalid slug through the real SDK without a database request", async () => {
    const called = await invoke("tools/call", { name: "share_article", arguments: { slug: ".." } });
    expect(called.error !== undefined || called.result?.isError === true).toBe(true);
    expect(boundary.calls).toEqual([]);
  });
});
