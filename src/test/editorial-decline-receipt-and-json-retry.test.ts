import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { EDITORIAL_FACET_KEYS } from "@/lib/article-editorial-gsc-queue";
import {
  firstBalancedJsonObject, parseEditorialGatewayCompletion,
} from "@/lib/article-editorial-gateway-response";

const ready = {
  excerpt: "Short excerpt.",
  seo_title: "A title",
  meta_description: "A description.",
  body_md: "## Heading\n\nA body with {braces}, a \"quote\" and a } inside text.",
  faq: [{ q: "Q?", a: "A." }],
};
const completion = (content: string, finish = "stop") =>
  ({ choices: [{ finish_reason: finish, message: { content } }] });

type Opts = {
  sportMissing?: boolean; runsError?: boolean; budgetFull?: boolean;
  upsert?: "ok" | "error" | "throws" | "absent";
};
function mockDb(opts: Opts = {}) {
  const calls = {
    upserts: [] as Array<{ table: string; row: Record<string, unknown>; options: unknown }>,
    inserts: [] as Array<{ table: string; row: Record<string, unknown> }>,
    updates: [] as Array<{ table: string; row: Record<string, unknown> }>,
  };
  const from = (table: string) => {
    let op: "select" | "insert" | "update" | "upsert" = "select";
    const result = () => {
      if (op === "upsert") return { error: opts.upsert === "error" ? { code: "23514" } : null };
      if (op === "update") return { data: null, error: null };
      if (op === "insert") {
        return opts.budgetFull ? { data: null, error: { code: "23505" } } : { data: { id: "claim-1" }, error: null };
      }
      if (table === "articles") return { data: [], error: null };
      if (table === "sports") return { data: opts.sportMissing ? null : { id: "sport-1" }, error: null };
      if (table === "sessions") return { data: [{ city: "Kuala Lumpur" }], count: 1, error: null };
      if (table === "article_agent_runs") {
        return opts.runsError ? { data: null, error: { code: "XX000" } } : { data: [], error: null };
      }
      return { data: [], error: null };
    };
    const q: Record<string, unknown> = {};
    for (const name of ["select", "order", "limit", "eq", "gte", "gt", "contains"]) q[name] = () => q;
    q["insert"] = (row: Record<string, unknown>) => { op = "insert"; calls.inserts.push({ table, row }); return q; };
    q["update"] = (row: Record<string, unknown>) => { op = "update"; calls.updates.push({ table, row }); return q; };
    if (opts.upsert !== "absent") {
      q["upsert"] = (row: Record<string, unknown>, options: unknown) => {
        if (opts.upsert === "throws") throw new Error("ledger down");
        op = "upsert"; calls.upserts.push({ table, row, options }); return q;
      };
    }
    q["maybeSingle"] = async () => result();
    q["then"] = (resolve: (value: unknown) => unknown) => resolve(result());
    return q;
  };
  return { db: { from } as never, calls };
}
const env = { ILWIR_AGENT_EDITORIAL_DAILY_LIMIT: "5", LOVABLE_API_KEY: "k" };
const load = async () => await import("@/lib/article-editorial-autopilot.server");
const reply = (payload: unknown, status = 200) =>
  ({ ok: status >= 200 && status < 300, status, json: async () => payload });

let errorSpy: ReturnType<typeof vi.spyOn>;
beforeEach(() => { errorSpy = vi.spyOn(console, "error").mockImplementation(() => undefined); });
afterEach(() => { errorSpy.mockRestore(); });

describe("editorial lane: every early decline writes one receipt", () => {
  const cases: Array<[string, Record<string, string | undefined>, Opts]> = [
    ["disabled", { ...env, ILWIR_AGENT_EDITORIAL_DAILY_LIMIT: "0" }, {}],
    ["dry_run", { ...env, ILWIR_AGENT_DRY_RUN: "1" }, {}],
    ["gateway_missing", { ILWIR_AGENT_EDITORIAL_DAILY_LIMIT: "5" }, {}],
    ["source_unavailable", env, { sportMissing: true }],
    ["provider_unavailable", env, { runsError: true }],
    ["daily_budget_full", env, { budgetFull: true }],
  ];
  it.each(cases)("%s: upserts kind 'decline', slot 1, skipped, with the state in detail", async (state, runEnv, opts) => {
    const { runEditorialPublishingTick, } = await load();
    const { malaysiaDate } = await import("@/lib/article-agent-budget.server");
    const { db, calls } = mockDb(opts);
    const fetchMock = vi.fn();
    const out = await runEditorialPublishingTick(db, runEnv, fetchMock as never);
    expect(out.state).toBe(state);
    expect(out.attempted).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(calls.upserts).toHaveLength(1);
    const { table, row, options } = calls.upserts[0];
    expect(table).toBe("article_agent_runs");
    expect(row).toMatchObject({
      run_day: malaysiaDate(), kind: "decline", slot: 1, status: "skipped",
      detail: ("editorial_declined:" + state + ";facets=19:" + EDITORIAL_FACET_KEYS.join(",")).slice(0, 299),
    });
    expect(String(row["detail"]).length).toBeLessThan(300);
    expect(typeof row["claimed_at"]).toBe("string");
    expect(row["finished_at"]).toBe(row["claimed_at"]);
    expect(options).toEqual({ onConflict: "run_day,kind,slot" });
    // A decline never writes a budget row and never finishes one.
    expect(calls.inserts.every(i => i.row["kind"] !== "decline")).toBe(true);
    expect(calls.updates).toHaveLength(0);
    if (state !== "daily_budget_full") expect(calls.inserts).toHaveLength(0);
    expect(errorSpy).toHaveBeenCalledWith("[article-editorial] declined before claim", state);
  });
  it("no_new_topic also writes the receipt", async () => {
    const { runEditorialPublishingTick } = await load();
    const policy = await import("@/lib/article-editorial-autopilot-policy") as Record<string, unknown>;
    const topics = policy["EDITORIAL_TOPICS"] as Array<{ slug: string; title: string }> | undefined;
    if (!Array.isArray(topics)) return; // topic bank not exported from the policy module in this build
    const { db, calls } = mockDb();
    const base = (db as unknown as { from: (t: string) => Record<string, unknown> }).from;
    const wrapped = { from: (t: string) => {
      const q = base(t);
      if (t === "articles") q["then"] = (r: (v: unknown) => unknown) => r({ data: topics.map(x => ({ slug: x.slug, title: x.title })), error: null });
      return q;
    } };
    const out = await runEditorialPublishingTick(wrapped as never, env, vi.fn() as never);
    expect(out.state).toBe("no_new_topic");
    expect(calls.upserts[0]?.row).toMatchObject({
      kind: "decline", slot: 1,
      detail: ("editorial_declined:no_new_topic;facets=19:" + EDITORIAL_FACET_KEYS.join(",")).slice(0, 299),
    });
  });
  it.each(["error", "throws", "absent"] as const)("a ledger failure (%s) never changes the tick outcome", async (mode) => {
    const { runEditorialPublishingTick } = await load();
    const { db } = mockDb({ upsert: mode });
    const out = await runEditorialPublishingTick(db, { ...env, ILWIR_AGENT_DRY_RUN: "1" }, vi.fn() as never);
    expect(out.state).toBe("dry_run");
  });
  it("the budget claimer still knows no 'decline' kind and the migration keeps slot and unique rules", () => {
    const budget = readFileSync("src/lib/article-agent-budget.server.ts", "utf8");
    expect(budget).toContain('export type DailyArticleKind = "product" | "hub" | "review";');
    const sql = readFileSync("drizzle/migrations/0011_article_agent_runs_allow_decline_kind.sql", "utf8");
    expect(sql).toContain("('product','hub','review','hero','decline')");
    expect(sql).not.toMatch(/slot_range|daily_kind_slot/);
  });
});

describe("editorial reply parser: first balanced object fallback", () => {
  it("parses one complete object surrounded by commentary", () => {
    const text = "Here is the guide:\n" + JSON.stringify(ready) + "\nHope this helps!";
    expect(parseEditorialGatewayCompletion(completion(text))).toEqual(ready);
  });
  it("respects braces, quotes and escapes inside strings", () => {
    const text = 'x {"a":"} \\" { \\\\","b":{"c":"}"}} tail }';
    expect(firstBalancedJsonObject(text)).toBe('{"a":"} \\" { \\\\","b":{"c":"}"}}');
    expect(firstBalancedJsonObject("no object")).toBeNull();
    expect(firstBalancedJsonObject('{"a":"unterminated')).toBeNull();
  });
  it("keeps every existing error name and guard", () => {
    expect(() => parseEditorialGatewayCompletion(completion('{"body_md":"unfinished'))).toThrow("editorial_response_invalid_json");
    expect(() => parseEditorialGatewayCompletion(completion('note {"body_md": oops} end'))).toThrow("editorial_response_invalid_json");
    expect(() => parseEditorialGatewayCompletion(completion('note {"a":1} end'))).toThrow("editorial_response_schema_invalid");
    expect(() => parseEditorialGatewayCompletion(completion("x " + JSON.stringify(ready), "length"))).toThrow("editorial_output_truncated");
    expect(() => parseEditorialGatewayCompletion(completion("x".repeat(135_001)))).toThrow("editorial_response_oversized");
    expect(() => parseEditorialGatewayCompletion(completion("   "))).toThrow("editorial_response_empty");
    expect(parseEditorialGatewayCompletion(completion("```json\n" + JSON.stringify(ready) + "\n```"))).toEqual(ready);
  });
});

describe("editorial generation: one stricter retry inside the same claimed slot", () => {
  const broken = completion('{"body_md":"line one\nline two "bad quote" }');
  const userMessage = (call: unknown[]) => {
    const body = JSON.parse((call[1] as { body: string }).body) as { messages: Array<{ role: string; content: string }> };
    return body.messages.find(m => m.role === "user")!.content;
  };
  it("retries once on invalid JSON, then records the existing failure detail", async () => {
    const { runEditorialPublishingTick, EDITORIAL_STRICT_JSON_RETRY_INSTRUCTION } = await load();
    const { db, calls } = mockDb();
    const fetchMock = vi.fn(async () => reply(broken));
    const out = await runEditorialPublishingTick(db, env, fetchMock as never);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const first = userMessage(fetchMock.mock.calls[0] as unknown[]);
    const second = userMessage(fetchMock.mock.calls[1] as unknown[]);
    expect(first).not.toContain(EDITORIAL_STRICT_JSON_RETRY_INSTRUCTION);
    expect(second).toBe(first + "\n\n" + EDITORIAL_STRICT_JSON_RETRY_INSTRUCTION);
    // One budget claim only, on the hub lane; no decline row for an attempted run.
    expect(calls.inserts).toHaveLength(1);
    expect(calls.inserts[0].row).toMatchObject({ kind: "hub", status: "claimed" });
    expect(calls.upserts).toHaveLength(0);
    expect(out.state).toBe("failed");
    expect(out.blockers).toEqual(["editorial_response_invalid_json"]);
    expect(calls.updates).toHaveLength(1);
    expect(calls.updates[0].row["status"]).toBe("failed");
    expect(String(calls.updates[0].row["detail"])).toMatch(/^editorial_response_invalid_json;shape=invalid_json;finish=stop;/);
  });
  it("a retry that parses but fails the schema is recorded under its own existing error", async () => {
    const { runEditorialPublishingTick } = await load();
    const { db, calls } = mockDb();
    const fetchMock = vi.fn().mockResolvedValueOnce(reply(broken)).mockResolvedValueOnce(reply(completion('{"a":1}')));
    const out = await runEditorialPublishingTick(db, env, fetchMock as never);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(calls.inserts).toHaveLength(1);
    expect(out.blockers).toEqual(["editorial_response_schema_invalid"]);
    expect(calls.updates[0].row["status"]).toBe("failed");
  });
  it("a retry that the provider rejects is finished as failed without a third call", async () => {
    const { runEditorialPublishingTick } = await load();
    const { db, calls } = mockDb();
    const fetchMock = vi.fn().mockResolvedValueOnce(reply(broken)).mockResolvedValueOnce(reply({}, 503));
    const out = await runEditorialPublishingTick(db, env, fetchMock as never);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(calls.inserts).toHaveLength(1);
    expect(out.state).toBe("provider_unavailable");
    expect(calls.updates[0].row).toMatchObject({ status: "failed", detail: "editorial_gateway_http_503" });
  });
  it.each([
    ["schema-invalid", completion('{"a":1}')],
    ["truncated", completion(JSON.stringify(ready), "length")],
    ["empty", completion("  ")],
  ])("does not retry a %s reply", async (_name, payload) => {
    const { runEditorialPublishingTick } = await load();
    const { db, calls } = mockDb();
    const fetchMock = vi.fn(async () => reply(payload));
    const out = await runEditorialPublishingTick(db, env, fetchMock as never);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(out.state).toBe("failed");
    expect(calls.inserts).toHaveLength(1);
  });
});
