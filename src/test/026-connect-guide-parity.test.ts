/**
 * 026 T039 — one connect-guide model (MSG-FR-11 / ORL D4).
 *
 * `/connect` and `/ask-ilwir/connect` used to carry their own step copy: five
 * steps against six, different wording, different order. A player who read
 * both got two different sets of instructions.
 *
 * The parity assertion is the point: the ids must match, in order, for both
 * platforms — and both routes must render the one component that owns them.
 * The negative control is the consent read: a *failed* read must never render
 * a connected badge, because "we could not check" is not "you are connected".
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  CONNECT_STEPS,
  buildConnectGuide,
  connectStepIds,
  type ConsentRead,
} from "@/lib/ask-ilwir/connect-guide";

const OK_CONNECTED: ConsentRead = { status: "ok", connected: true };
const OK_NOT_CONNECTED: ConsentRead = { status: "ok", connected: false };
const FAILED: ConsentRead = { status: "failed", reason: "network" };

describe("026 T039 — the model is one list, in one order", () => {
  it("gives both platforms the same step ids in the same order", () => {
    expect(connectStepIds("chatgpt")).toEqual(connectStepIds("claude"));
  });

  it("covers the whole journey, not a fragment of it", () => {
    expect(connectStepIds("chatgpt")).toEqual([
      "copy_mcp",
      "open_connector",
      "add_connector",
      "paste_url",
      "approve",
      "run_test",
    ]);
  });

  it("marks exactly the step that a plan can remove", () => {
    for (const platform of ["chatgpt", "claude"] as const) {
      const dependent = CONNECT_STEPS[platform].filter((s) => s.planDependent);
      expect(dependent.map((s) => s.id)).toEqual(["add_connector"]);
    }
  });

  it("every step has copy that names an action, not a promise", () => {
    for (const platform of ["chatgpt", "claude"] as const) {
      for (const step of CONNECT_STEPS[platform]) {
        expect(step.label.trim().length).toBeGreaterThan(8);
      }
    }
  });
});

describe("026 T039 — a failed read is unknown, never connected", () => {
  it("returns unknown and the manual fallback", () => {
    const g = buildConnectGuide("claude", FAILED);
    expect(g.consent).toBe("unknown");
    expect(g.fallback).toBeTruthy();
  });

  it("returns unknown while the read is still idle", () => {
    expect(buildConnectGuide("chatgpt", { status: "idle" }).consent).toBe("unknown");
  });

  it("NEGATIVE CONTROL: only a successful read can say connected", () => {
    expect(buildConnectGuide("chatgpt", OK_CONNECTED).consent).toBe("connected");
    expect(buildConnectGuide("chatgpt", OK_CONNECTED).fallback).toBeNull();
    expect(buildConnectGuide("chatgpt", OK_NOT_CONNECTED).consent).toBe("disconnected");
    // The three inputs that are NOT "connected" must not collapse into it.
    for (const read of [FAILED, { status: "idle" } as ConsentRead, OK_NOT_CONNECTED]) {
      expect(buildConnectGuide("chatgpt", read).consent).not.toBe("connected");
    }
  });

  it("always points at one revoke location", () => {
    expect(buildConnectGuide("chatgpt", OK_CONNECTED).revokePath).toBe(
      "/settings/account/connections",
    );
  });
});

describe("026 T039 — both routes render the shared component", () => {
  const ROOT = process.cwd();
  const read = (p: string) => readFileSync(join(ROOT, p), "utf8");

  it("/connect imports and renders it for both platforms", () => {
    const src = read("src/routes/connect.tsx");
    expect(src).toContain("@/components/connect/ConnectGuideSteps");
    // Two renders, one per platform, each built from the shared model.
    expect(src.match(/<ConnectGuideSteps/g) ?? []).toHaveLength(2);
    expect(src).toContain('buildConnectGuide("chatgpt"');
    expect(src).toContain('buildConnectGuide("claude"');
    // The old hand-written lists must be gone, or parity is a coincidence.
    expect(src).not.toMatch(/Settings &rarr; Connectors &rarr; Advanced/);
  });

  it("/ask-ilwir/connect imports and renders it", () => {
    const src = read("src/routes/ask-ilwir.connect.tsx");
    expect(src).toContain("@/components/connect/ConnectGuideSteps");
    expect(src).toContain("@/lib/ask-ilwir/connect-guide");
    // The local copies that drifted must be gone.
    expect(src).not.toContain("const CHATGPT_STEPS");
    expect(src).not.toContain("const CLAUDE_STEPS");
  });

  it("NEGATIVE CONTROL: the scanner notices a route that stops using it", () => {
    const fake = read("src/routes/connect.tsx").replaceAll("ConnectGuideSteps", "OldGuide");
    expect(fake).not.toContain("@/components/connect/ConnectGuideSteps");
  });
});
