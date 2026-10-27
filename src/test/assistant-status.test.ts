import { describe, expect, it } from "vitest";
import { describeAssistantStatus } from "@/lib/assistant-status";

const base = {
  connected: false,
  lastUsedAt: null,
  lastOkAt: null,
  lastErrorCode: null,
  calls30d: 0,
  unknown: false,
};

describe("describeAssistantStatus", () => {
  it("says 'checking' while the query is in flight", () => {
    expect(describeAssistantStatus(undefined, true).tone).toBe("loading");
  });

  it("never reports 'not connected' when it could not look", () => {
    // The service role is absent in preview. A missing key is not evidence
    // that the user's assistant is disconnected.
    for (const s of [undefined, { ...base, unknown: true }]) {
      const d = describeAssistantStatus(s, false);
      expect(d.tone).toBe("unknown");
      expect(d.tone).not.toBe("never");
      expect(d.label.toLowerCase()).not.toContain("not connected");
    }
  });

  it("reports never only on a real, complete answer", () => {
    const d = describeAssistantStatus({ ...base, unknown: false, connected: false }, false);
    expect(d.tone).toBe("never");
    expect(d.badge).toBe("Not connected");
  });

  it("counts actions and pluralises them", () => {
    expect(
      describeAssistantStatus({ ...base, connected: true, calls30d: 1 }, false).detail,
    ).toContain("1 action in");
    expect(
      describeAssistantStatus({ ...base, connected: true, calls30d: 4 }, false).detail,
    ).toContain("4 actions in");
  });

  it("omits the last-used clause rather than printing an invalid date", () => {
    const d = describeAssistantStatus(
      { ...base, connected: true, calls30d: 2, lastUsedAt: "not-a-date" },
      false,
    );
    expect(d.detail).not.toContain("last used");
    expect(d.detail).toContain("2 actions");
  });

  it("shows the last-used date when there is a real one", () => {
    const d = describeAssistantStatus(
      { ...base, connected: true, calls30d: 2, lastUsedAt: "2026-08-01T10:00:00.000Z" },
      false,
    );
    expect(d.detail).toContain("last used");
  });
});

describe("the assistant surfaces actually use the tested helper", () => {
  // Without this, describeAssistantStatus is decorative: the components could
  // keep their own copy of the rules and drift from what is asserted above.
  it.each([
    "src/routes/connect.tsx",
    "src/routes/settings.account.connections.tsx",
  ])("%s renders status through describeAssistantStatus", async (rel) => {
    const { readFileSync } = await import("node:fs");
    const path = await import("node:path");
    const src = readFileSync(path.resolve(__dirname, "..", "..", rel), "utf8");
    expect(src).toContain("describeAssistantStatus(");
  });
});

describe("/connect page contract", () => {
  const read = async (rel: string) => {
    const { readFileSync } = await import("node:fs");
    const path = await import("node:path");
    return readFileSync(path.resolve(__dirname, "..", "..", rel), "utf8");
  };

  it("has a way back out — it is reachable from the footer and from Settings", async () => {
    const src = await read("src/routes/connect.tsx");
    expect(src).toContain("<BackButton");
  });

  it("does not deep-link into another product's settings modal", async () => {
    // A fragment/modal route inside ChatGPT or Claude is not a stable URL and
    // is what refused to open for the owner. Link the product root instead and
    // describe the path in the steps.
    const src = await read("src/routes/connect.tsx");
    expect(src).not.toContain("#settings/Connectors");
    expect(src).not.toContain("modal=add-custom-connector");
    expect(src).toContain('href="https://chatgpt.com/"');
    expect(src).toContain('href="https://claude.ai/"');
  });

  it("opens third-party links safely", async () => {
    const src = await read("src/routes/connect.tsx");
    expect(src).not.toMatch(/rel="noreferrer"(?!\s*noopener)/);
    expect(src).toContain('rel="noopener noreferrer"');
  });

  it("does not call an authed server function for signed-out visitors", async () => {
    // /connect is public. An unguarded call 401s for every logged-out visitor
    // and blanked the whole page when it did.
    const src = await read("src/routes/connect.tsx");
    expect(src).toContain("enabled: !!userId");
  });
});
