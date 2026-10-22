const DEFAULT_PROTOCOL_VERSION = "2025-03-26";

function parseMessages(body) {
  try {
    return [JSON.parse(body)];
  } catch {
    const messages = [];
    for (const event of body.split(/\r?\n\r?\n/)) {
      const data = event
        .split(/\r?\n/)
        .filter((line) => line.startsWith("data:"))
        .map((line) => line.slice(5).trimStart())
        .join("\n");
      if (!data || data === "[DONE]") continue;
      try {
        messages.push(JSON.parse(data));
      } catch {
        // Ignore SSE comments and non-JSON event data; the matching JSON-RPC
        // response is required below before the call can be reported as run.
      }
    }
    return messages;
  }
}

function safeEndpoint(raw, name) {
  if (!raw) throw new Error(`${name} is required when --run is used.`);
  let url;
  try {
    url = new URL(raw);
  } catch {
    throw new Error(`${name} must be an absolute MCP URL.`);
  }
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  if (url.protocol !== "https:" && !(local && url.protocol === "http:")) {
    throw new Error(`${name} must use HTTPS (HTTP is allowed only on loopback).`);
  }
  if (url.username || url.password || url.search || url.hash) {
    throw new Error(`${name} must not include credentials, a query, or a fragment.`);
  }
  if (url.pathname.replace(/\/+$/, "") !== "/mcp") {
    throw new Error(`${name} must point to the app's /mcp route.`);
  }
  const host = url.hostname.toLowerCase();
  if ((host === "ilwirsports.app" || host.endsWith(".ilwirsports.app")) && process.env.PHASE_D_ALLOW_PRODUCTION !== "1") {
    throw new Error("Production ILWIR target refused; set PHASE_D_ALLOW_PRODUCTION=1 only for an explicitly approved Phase D run.");
  }
  return url;
}

async function readResponse(response, expectedId, method) {
  const body = await response.text();
  if (!response.ok) throw new Error(`${method} failed with HTTP ${response.status}; response details are redacted.`);
  if (!body.trim()) return null;
  const message = parseMessages(body).find((entry) => entry?.id === expectedId);
  if (!message) throw new Error(`${method} returned no matching JSON-RPC response.`);
  if (message.error) {
    const code = Number.isInteger(message.error.code) ? ` (${message.error.code})` : "";
    throw new Error(`${method} failed${code}; response details are redacted.`);
  }
  return message.result;
}

export function getRunMode(argv) {
  if (argv.length === 0 || (argv.length === 1 && argv[0] === "--dry-run")) return "dry-run";
  if (argv.length === 1 && argv[0] === "--run") return "run";
  throw new Error("Use no arguments or --dry-run for a no-network plan, or --run for Phase D.");
}

export async function createMcpClient({ endpointEnv, tokenEnv, timeoutMs = 30_000 }) {
  if (process.env.PHASE_D !== "1") throw new Error("--run requires PHASE_D=1; Phase B only prints the plan.");
  const endpoint = safeEndpoint(process.env[endpointEnv], endpointEnv);
  const token = process.env[tokenEnv];
  if (!token?.trim()) throw new Error(`${tokenEnv} is required when --run is used.`);
  if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) throw new Error("MCP request timeout must be a positive finite number.");

  let nextId = 0;
  let protocolVersion = DEFAULT_PROTOCOL_VERSION;
  async function post(payload, expectedId, method) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetch(endpoint, {
        method: "POST",
        headers: {
          accept: "application/json, text/event-stream",
          authorization: `Bearer ${token}`,
          "content-type": "application/json",
          "mcp-protocol-version": protocolVersion,
        },
        body: JSON.stringify(payload),
        signal: controller.signal,
      });
      if (expectedId !== undefined) return await readResponse(response, expectedId, method);
      if (!response.ok) throw new Error(`${method} failed with HTTP ${response.status}.`);
      return response;
    } catch (error) {
      if (controller.signal.aborted) throw new Error(`${method} timed out; response details are redacted.`);
      throw error;
    } finally {
      clearTimeout(timeout);
    }
  }

  const initializeId = ++nextId;
  const initialized = await post({
    jsonrpc: "2.0",
    id: initializeId,
    method: "initialize",
    params: {
      protocolVersion: DEFAULT_PROTOCOL_VERSION,
      capabilities: {},
      clientInfo: { name: "ilwir-spec022-phase-d", version: "1.0.0" },
    },
  }, initializeId, "MCP initialize");
  if (typeof initialized?.protocolVersion === "string") protocolVersion = initialized.protocolVersion;

  await post({ jsonrpc: "2.0", method: "notifications/initialized" }, undefined, "MCP initialized notification");

  return {
    async call(name, args) {
      const id = ++nextId;
      const result = await post({
        jsonrpc: "2.0",
        id,
        method: "tools/call",
        params: { name, arguments: args },
      }, id, `MCP tool ${name}`);
      if (result?.isError) {
        const code = result.structuredContent?.error?.code;
        throw new Error(`MCP tool ${name} returned isError${typeof code === "string" ? ` [${code}]` : ""}; details are redacted.`);
      }
      if (!result || typeof result !== "object") throw new Error(`MCP tool ${name} returned no result.`);
      if (result.structuredContent && typeof result.structuredContent === "object") return result.structuredContent;
      for (const block of result.content ?? []) {
        if (block?.type !== "text" || typeof block.text !== "string") continue;
        try {
          const parsed = JSON.parse(block.text);
          if (parsed && typeof parsed === "object") return parsed;
        } catch {
          // Non-JSON text results are not a structured assertion surface.
        }
      }
      throw new Error(`MCP tool ${name} returned no structured result.`);
    },
  };
}

export function assert(condition, message) {
  if (!condition) throw new Error(message);
}

export function shortId() {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}
