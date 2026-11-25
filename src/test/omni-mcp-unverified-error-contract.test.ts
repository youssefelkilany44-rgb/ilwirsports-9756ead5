// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { defineTool, type ToolContext } from "@lovable.dev/mcp-js";
import { normalizeIsErrorResult, wrapTool } from "@/lib/mcp/_telemetry";

const telemetry = vi.hoisted(() => ({ rows: [] as Array<Record<string, unknown>> }));
vi.mock("@supabase/supabase-js", () => ({
  createClient: () => ({
    from: () => ({
      insert: async (row: Record<string, unknown>) => {
        telemetry.rows.push(row);
        return { error: null };
      },
    }),
  }),
}));
beforeEach(() => {
  telemetry.rows.length = 0;
  vi.stubEnv("SUPABASE_URL", "https://synthetic.invalid");
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "synthetic-wrapper-test-key");
});
afterEach(() => vi.unstubAllEnvs());

const TRACE = "AAAAAAAA-AAAA-4AAA-8AAA-AAAAAAAAAAA1";
const PRIVATE = "Bearer PRIVATE_TOKEN https://private.invalid/provider?secret=PRIVATE";
const input = (error: Record<string, unknown>) => ({
  isError: true,
  content: [{ type: "text", text: PRIVATE }],
  structuredContent: { error, provider_body: PRIVATE },
  _meta: { private_debug: PRIVATE },
  private_result: PRIVATE,
});

describe("shared unverified mutation error contract", () => {
  it("projects only a bounded code, literal outcome, UUID and fixed reconciliation advice", () => {
    const result = normalizeIsErrorResult(
      input({
        code: "payment_action_unverified",
        outcome: "unverified",
        trace_id: TRACE,
        message: PRIVATE,
        hint: "Retry once immediately",
        provider_body: PRIVATE,
      }),
      "admin_payments_action",
    );
    expect(Object.keys(result).sort()).toEqual(["content", "isError", "structuredContent"]);
    expect(result.structuredContent).toEqual({
      error: {
        code: "payment_action_unverified",
        outcome: "unverified",
        trace_id: TRACE.toLowerCase(),
        message: "The operation may already have taken effect. Its outcome could not be verified.",
        hint: "Verify the current state and authoritative receipt before any retry. Do not repeat the mutation while its outcome is unknown.",
      },
    });
    const serialized = JSON.stringify(result);
    expect(serialized).not.toMatch(/PRIVATE|Bearer|Retry once|private_debug|provider_body/);
    expect(serialized).toContain("before any retry");
  });

  it.each([
    null,
    undefined,
    "",
    "a".repeat(500),
    "person@example.invalid",
    PRIVATE,
    " " + TRACE,
    {},
    [TRACE],
    123,
  ])("drops a non-UUID trace instead of forwarding it: %j", (trace) => {
    const result = normalizeIsErrorResult(
      input({ code: "payment_action_unverified", outcome: "unverified", trace_id: trace }),
      "test_tool",
    );
    expect(result.structuredContent.error).toMatchObject({ outcome: "unverified", trace_id: null });
    expect(JSON.stringify(result)).not.toContain(PRIVATE);
  });

  it.each([
    undefined,
    null,
    false,
    true,
    1,
    "Unverified",
    "unknown",
    "not_attempted",
    ["unverified"],
    {},
  ])("does not trust a malformed or different outcome marker: %j", (outcome) => {
    const result = normalizeIsErrorResult(
      {
        isError: true,
        content: [{ type: "text", text: PRIVATE }],
        structuredContent: {
          error: { code: "read_failed", outcome, trace_id: TRACE, hint: PRIVATE, extra: PRIVATE },
        },
      },
      "read_tool",
    );
    expect(Object.keys(result.structuredContent.error).sort()).toEqual(["code", "hint", "message"]);
    expect(result.structuredContent.error).toMatchObject({
      code: "read_failed",
      hint: "Check the current state before retrying. Contact support if the problem persists.",
    });
    expect(JSON.stringify(result)).not.toMatch(/PRIVATE|AAAA/);
  });

  it("does not use an unsafe error code as a disclosure channel", () => {
    const result = normalizeIsErrorResult(
      input({ code: PRIVATE, outcome: "unverified", trace_id: null }),
      "test_tool",
    );
    expect(result.structuredContent.error).toMatchObject({
      code: "tool_error",
      outcome: "unverified",
    });
    expect(JSON.stringify(result)).not.toContain(PRIVATE);
  });

  it.each([
    ["42501", "not_permitted"],
    ["PGRST202", "backend_unavailable"],
  ])("keeps the existing database code policy for %s", (sourceCode, code) => {
    const result = normalizeIsErrorResult(
      input({ code: sourceCode, outcome: "unverified" }),
      "test_tool",
    );
    expect(result.structuredContent.error).toMatchObject({ code, outcome: "unverified" });
    expect(JSON.stringify(result)).not.toContain(sourceCode);
  });

  it("keeps ordinary domain errors on their existing safe normalization path", () => {
    const result = normalizeIsErrorResult(
      {
        isError: true,
        content: [{ type: "text", text: "[not_found] Article not found." }],
        structuredContent: {
          error: {
            code: "not_found",
            message: "Article not found.",
            hint: PRIVATE,
            trace_id: TRACE,
          },
        },
      },
      "read_article",
    );
    expect(result.structuredContent).toEqual({
      error: {
        code: "not_found",
        message: "Article not found.",
        hint: "Use a list or find tool to locate the record; do not guess ids.",
      },
    });
    expect(result.content[0].text).toBe(
      "[not_found] read_article: Article not found. — Use a list or find tool to locate the record; do not guess ids.",
    );
  });

  it("does not reinterpret successful results", () => {
    const result = {
      isError: false,
      content: [{ type: "text", text: "Done" }],
      structuredContent: { result: { ok: true } },
    };
    expect(normalizeIsErrorResult(result, "test_tool")).toBe(result);
  });

  it.each(["throw", "empty"])(
    "does not advise blind retry after a mutation records an effect then returns %s",
    async (mode) => {
      const effects: string[] = [];
      const original = {
        name: "record_then_" + mode,
        title: "Synthetic mutation",
        description: "Tests uncertain mutation failures.",
        annotations: { readOnlyHint: false },
        handler: async () => {
          effects.push("recorded");
          if (mode === "throw") throw new Error(PRIVATE);
          return undefined;
        },
      };
      // Deliberately model the invalid empty handler boundary as well as a throw.
      const wrapped = wrapTool(original as unknown as ReturnType<typeof defineTool>);
      const ctx = { isAuthenticated: () => false, getUserId: () => null } as unknown as ToolContext;
      const result = await wrapped.handler({}, ctx);
      expect(effects).toEqual(["recorded"]);
      expect(result.isError).toBe(true);
      expect(JSON.stringify(result)).toContain("Check the current state before retrying");
      expect(JSON.stringify(result)).not.toMatch(/Retry once|PRIVATE|rolled back|not attempted/);
      expect(telemetry.rows).toHaveLength(1);
      expect(telemetry.rows[0]).toMatchObject({
        ok: false,
        error_code: mode === "throw" ? "uncaught" : "empty_result",
      });
    },
  );
});
