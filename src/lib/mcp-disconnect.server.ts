import { getRequest } from "@tanstack/react-start/server";
import type { McpDisconnectInput, McpDisconnectResult } from "./mcp-disconnect";

const MAX_GRANTS = 100;
const MAX_LIST_BYTES = 64 * 1024;
const REQUEST_TIMEOUT_MS = 4_000;
const REVOKE_BUDGET_MS = 15_000;
const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const RFC3339 =
  /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d{1,9})?(?:Z|[+-](\d{2}):(\d{2}))$/;

type VerifiedCaller = { userId: string; claims: unknown };
type Provider = { url: URL; authorization: string; publishableKey: string };
type ClientReceipt = McpDisconnectResult["clients"][number];

function notApplied(reason: McpDisconnectResult["reason"]): McpDisconnectResult {
  return {
    outcome: "not_applied",
    scope: "current_user_active_grants",
    selected: null,
    revoked: 0,
    remaining: null,
    observation: "unavailable",
    clients: [],
    reason,
    access_tokens: "may_remain_valid_until_expiry",
  };
}

function record(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function validTimestamp(value: unknown): value is string {
  if (typeof value !== "string" || value.length > 64) return false;
  const match = RFC3339.exec(value);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  return (
    year > 0 &&
    month >= 1 &&
    month <= 12 &&
    day >= 1 &&
    day <= days[month - 1] &&
    Number(match[4]) < 24 &&
    Number(match[5]) < 60 &&
    Number(match[6]) < 60 &&
    (match[7] === undefined || (Number(match[7]) < 24 && Number(match[8]) < 60)) &&
    Number.isFinite(Date.parse(value))
  );
}

/** Fixed, server-configured provider; caller input cannot choose an origin or client. */
function providerForRequest(): Provider | null {
  const configured = process.env.SUPABASE_URL;
  const publishableKey = process.env.SUPABASE_PUBLISHABLE_KEY;
  if (!configured || !publishableKey) return null;
  const base = new URL(configured);
  if (
    base.protocol !== "https:" ||
    base.username ||
    base.password ||
    base.search ||
    base.hash ||
    (base.pathname !== "/" && base.pathname !== "")
  )
    return null;
  const authorization = getRequest()?.headers.get("authorization");
  // requireSupabaseAuth has already verified this exact request's bearer. Do not
  // decode/re-sign it, fabricate an SDK session, or replace it with a service key.
  if (!authorization || !/^Bearer [^\s]+$/.test(authorization) || authorization.length > 16_384) {
    return null;
  }
  return {
    url: new URL("/auth/v1/user/oauth/grants", base.origin),
    authorization,
    publishableKey,
  };
}

async function withDeadline<T>(
  operation: (signal: AbortSignal) => Promise<T>,
  budget?: AbortSignal,
): Promise<T> {
  const controller = new AbortController();
  const abort = () => controller.abort();
  const timer = setTimeout(abort, REQUEST_TIMEOUT_MS);
  budget?.addEventListener("abort", abort, { once: true });
  if (budget?.aborted) abort();
  try {
    return await operation(controller.signal);
  } finally {
    clearTimeout(timer);
    budget?.removeEventListener("abort", abort);
  }
}

function requestOptions(provider: Provider, signal: AbortSignal): RequestInit {
  return {
    headers: {
      Authorization: provider.authorization,
      apikey: provider.publishableKey,
      Accept: "application/json",
    },
    redirect: "error",
    cache: "no-store",
    signal,
  };
}

async function boundedJson(response: Response): Promise<unknown> {
  const length = response.headers.get("content-length");
  if (length !== null && (!/^\d+$/.test(length) || Number(length) > MAX_LIST_BYTES)) {
    void response.body?.cancel().catch(() => undefined);
    throw new Error("grant_list_unavailable");
  }
  if (!response.body) throw new Error("grant_list_unavailable");
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const part = await reader.read();
      if (part.done) break;
      size += part.value.byteLength;
      if (size > MAX_LIST_BYTES) throw new Error("grant_list_unavailable");
      chunks.push(part.value);
    }
  } finally {
    void reader.cancel().catch(() => undefined);
    reader.releaseLock();
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes)) as unknown;
}

function grantClientIds(value: unknown): string[] {
  // The installed provider API returns one unpaginated array. A page/envelope,
  // duplicate, overflow, or malformed entry is unavailable, never an empty list.
  if (!Array.isArray(value) || value.length > MAX_GRANTS) throw new Error("grant_list_unavailable");
  const ids = new Set<string>();
  for (const entry of value) {
    const grant = record(entry);
    const client = record(grant?.client);
    if (
      !grant ||
      !client ||
      typeof client.id !== "string" ||
      !UUID.test(client.id) ||
      // The Go API omits these optional strings, even though auth-js 2.106.2's
      // declaration describes them as required. They are never used as identity.
      (client.name !== undefined && typeof client.name !== "string") ||
      (client.uri !== undefined && typeof client.uri !== "string") ||
      (client.logo_uri !== undefined && typeof client.logo_uri !== "string") ||
      !Array.isArray(grant.scopes) ||
      grant.scopes.length > 64 ||
      !grant.scopes.every(
        (scope: unknown) => typeof scope === "string" && scope.length > 0 && scope.length <= 256,
      ) ||
      !validTimestamp(grant.granted_at)
    )
      throw new Error("grant_list_unavailable");
    const id = client.id.toLowerCase();
    if (ids.has(id)) throw new Error("grant_list_unavailable");
    ids.add(id);
  }
  return [...ids].sort();
}

async function listGrants(provider: Provider): Promise<string[]> {
  return withDeadline(async (signal) => {
    const response = await fetch(provider.url, {
      ...requestOptions(provider, signal),
      method: "GET",
    });
    if (
      response.status !== 200 ||
      response.redirected ||
      response.headers.has("content-range") ||
      response.headers.has("link")
    ) {
      void response.body?.cancel().catch(() => undefined);
      throw new Error("grant_list_unavailable");
    }
    const mediaType = response.headers.get("content-type")?.split(";", 1)[0]?.trim().toLowerCase();
    if (mediaType !== "application/json") {
      void response.body?.cancel().catch(() => undefined);
      throw new Error("grant_list_unavailable");
    }
    return grantClientIds(await boundedJson(response));
  });
}

/**
 * Called only after requireSupabaseAuth. The expected actor is an intent fence;
 * the middleware and provider independently establish the actual user.
 */
export async function revokeCurrentUserMcpGrants(
  caller: VerifiedCaller,
  input: McpDisconnectInput,
): Promise<McpDisconnectResult> {
  const claims = record(caller.claims);
  if (
    !UUID.test(caller.userId) ||
    claims?.sub !== caller.userId ||
    input.expectedUserId !== caller.userId
  ) {
    return notApplied("invalid_context");
  }
  let provider: Provider | null;
  try {
    provider = providerForRequest();
  } catch {
    return notApplied("configuration_unavailable");
  }
  if (!provider) return notApplied("configuration_unavailable");

  let selected: string[];
  try {
    selected = await listGrants(provider);
  } catch {
    return notApplied("grant_list_unavailable");
  }
  if (selected.length === 0) {
    return {
      ...notApplied(null),
      outcome: "no_active_grants",
      selected: 0,
      remaining: 0,
      observation: "initial",
    };
  }

  const clients: ClientReceipt[] = selected.map((client_id) => ({
    client_id,
    receipt: "not_attempted",
    active_after: null,
  }));
  const budget = new AbortController();
  const timer = setTimeout(() => budget.abort(), REVOKE_BUDGET_MS);
  try {
    for (const client of clients) {
      if (budget.signal.aborted) break;
      // Set uncertainty before dispatch: a lost response can follow a commit.
      client.receipt = "unverified";
      try {
        client.receipt = await withDeadline<ClientReceipt["receipt"]>(async (signal) => {
          const url = new URL(provider.url);
          url.searchParams.set("client_id", client.client_id);
          const response = await fetch(url, {
            ...requestOptions(provider, signal),
            method: "DELETE",
          });
          void response.body?.cancel().catch(() => undefined);
          if (response.redirected) return "unverified";
          if (response.status === 204) return "acknowledged";
          // The provider returns 404 if no active consent exists. It does not
          // prove this call deleted sessions or invalidated refresh tokens.
          return response.status === 404 ? "not_found" : "unverified";
        }, budget.signal);
      } catch {
        // Do not expose provider response bodies, tokens, URLs, or exception text.
      }
    }
  } finally {
    clearTimeout(timer);
  }

  const revoked = clients.filter((client) => client.receipt === "acknowledged").length;
  let remaining: string[];
  try {
    // A fresh bounded observation, not a transaction or a future-state promise.
    // Newly granted clients are reported, never silently added to this mutation.
    remaining = await listGrants(provider);
  } catch {
    return {
      ...notApplied("readback_unavailable"),
      outcome: "unverified",
      selected: selected.length,
      revoked,
      clients,
    };
  }
  const active = new Set(remaining);
  for (const client of clients) client.active_after = active.has(client.client_id);
  return {
    outcome:
      remaining.length > 0 ? "incomplete" : revoked === selected.length ? "revoked" : "unverified",
    scope: "current_user_active_grants",
    selected: selected.length,
    revoked,
    remaining: remaining.length,
    observation: "after_attempt",
    clients,
    reason:
      remaining.length > 0
        ? "grants_remaining"
        : revoked === selected.length
          ? null
          : "provider_not_acknowledged",
    access_tokens: "may_remain_valid_until_expiry",
  };
}
