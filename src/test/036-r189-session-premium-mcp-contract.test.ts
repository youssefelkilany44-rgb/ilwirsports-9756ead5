import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const fromRoot = (path: string) =>
  readFileSync(resolve(process.cwd(), "src", path), "utf8");

describe("Spec036 R189 session identity / MCP parity guard", () => {
  it("never truncates the host-authored premium title to one line", () => {
    const src = fromRoot("components/cards/PremiumSessionCard.tsx");
    expect(src).toContain('className="min-w-0 flex-1 whitespace-normal break-words [overflow-wrap:anywhere]"');
    expect(src).toContain('title={s.title}');
    expect(src).not.toContain('<span className="min-w-0 flex-1 truncate">{s.title}</span>');
  });

  it("exposes the wizard recurrence values in MCP without claiming an unlimited series", () => {
    const options = fromRoot("lib/mcp/session-options-contracts.server.ts");
    const creator = fromRoot("lib/mcp/tools/host-create-session.ts");
    for (const rule of ["FREQ=DAILY", "FREQ=WEEKLY", "FREQ=WEEKLY;INTERVAL=2", "FREQ=MONTHLY"]) {
      expect(options).toContain(rule);
      expect(creator).toContain(rule);
    }
    expect(creator).toContain("recurrence_rule: input.recurrence_rule ?? null");
    expect(creator).toContain("recurrence: payload.recurrence_rule");
    expect(creator).toContain('status: hostPosition.status === "failed"');
    expect(creator).toContain('created_series_needs_review');
    expect(creator).toContain("row?.series_status");
    expect(creator).toContain("Do not recreate it");
  });

  it("never mistakes only a stored recurrence flag for confirmed child sessions", () => {
    const createCore = fromRoot("lib/sessions.functions.ts");
    expect(createCore).toContain('row.series_status = cleaned.recurrence_rule ? "unknown" : "not_requested"');
    expect(createCore).toContain('row.series_status = "created"');
    expect(createCore).toContain('"create_session_series"');
    const mcpCreate = fromRoot("lib/mcp/tools/host-create-session.ts");
    expect(mcpCreate).toContain('row?.series_status === "created"');
    expect(mcpCreate).toContain('Number(row?.series_created) > 0');
  });
});
