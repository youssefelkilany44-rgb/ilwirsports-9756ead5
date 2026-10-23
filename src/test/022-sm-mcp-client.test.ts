import { afterEach, describe, expect, it, vi } from "vitest";

const MCP_CLIENT_MODULE = "../../scripts/qa/dsm-mcp-client.mjs";
const { createMcpClient } = (await import(MCP_CLIENT_MODULE)) as {
  createMcpClient: (options: {
    endpointEnv: string;
    tokenEnv: string;
    timeoutMs?: number;
  }) => Promise<unknown>;
};

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("022 T164 MCP client request deadline", () => {
  it("keeps its abort deadline active while reading a stalled MCP response body", async () => {
    vi.stubEnv("PHASE_D", "1");
    vi.stubEnv("TEST_MCP_URL", "https://mcp.example.test/mcp");
    vi.stubEnv("TEST_MCP_TOKEN", "test-token");

    let bodyRead = false;
    let requestSignal: AbortSignal | null | undefined;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
        requestSignal = init?.signal;
        return {
          ok: true,
          status: 200,
          text: () => {
            bodyRead = true;
            return new Promise<string>((_resolve, reject) => {
              const abort = () => {
                const error = new Error("aborted by test deadline");
                error.name = "AbortError";
                reject(error);
              };
              requestSignal?.addEventListener("abort", abort, { once: true });
              if (requestSignal?.aborted) abort();
            });
          },
        };
      }),
    );

    const client = createMcpClient({
      endpointEnv: "TEST_MCP_URL",
      tokenEnv: "TEST_MCP_TOKEN",
      timeoutMs: 10,
    });
    const outcome = await Promise.race([
      client.then(
        () => ({ kind: "resolved" as const }),
        (error: unknown) => ({ kind: "rejected" as const, error }),
      ),
      new Promise<{ kind: "timeout" }>((resolve) => setTimeout(() => resolve({ kind: "timeout" }), 100)),
    ]);

    expect(bodyRead).toBe(true);
    expect(requestSignal?.aborted).toBe(true);
    expect(outcome.kind).toBe("rejected");
    if (outcome.kind === "rejected") {
      expect((outcome.error as Error).message).toBe("MCP initialize timed out; response details are redacted.");
      expect((outcome.error as Error).message).not.toContain("test-token");
    }
  });
});
