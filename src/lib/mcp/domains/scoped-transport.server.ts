/**
 * Role-scoped SDK transport. The private probe runs through the same Lovable
 * SDK OAuth authorizer and is never part of the public server definition.
 * Each request gets a fresh filtered definition, so knowing a hidden tool
 * name cannot reach its handler. Per-tool ownership checks remain authoritative.
 */
import { defineMcp, defineTool, type ToolContext } from "@lovable.dev/mcp-js";
import {
  createTanStackMcpHandler,
  createTanStackInvokeToolHandler,
  createTanStackListToolsHandler,
} from "@lovable.dev/mcp-js/stacks/tanstack";
import { getVisibleOmniTools, type OmniRuntimeTool } from "./registry";
import {
  privateMerchantResponse as privateResponse,
  merchantFailure as failure,
  reportMerchantFailure,
} from "../merchant-response";
import {
  configuredBindingPolicy,
  resolveVerifiedPrincipal,
  verifyClientBinding,
  type ClientBindingPolicy,
  type OmniVerifiedPrincipal,
} from "./principal.server";

import {
  hasMerchantGuidanceAccess,
  MERCHANT_GUIDANCE,
  MERCHANT_GUIDANCE_BODY,
} from "./merchant-guidance";
import {
  createMerchantNativeConfigurator,
  nativeRequestIdentity,
  type NativeRequestIdentity,
} from "./native-surfaces.server";

type Mcp = ReturnType<typeof defineMcp>;
type Options = Omit<NonNullable<Parameters<typeof createTanStackMcpHandler>[1]>, "configureServer">;
type RequestCtx = { request: Request };
type InvokeCtx = RequestCtx & { params: { tool: string } };
const PROBE_NAME = "omni_internal_verified_principal";
const HINT_BYTES = 64 * 1024;
const DEFAULT_METADATA_PATH = "/.well-known/oauth-protected-resource";
const defaultOptions: Options = {
  resourcePath: "/mcp",
  metadataPath: DEFAULT_METADATA_PATH,
  trustForwardedHost: true,
};
type Dependencies = {
  resolve?: (ctx: ToolContext, full: boolean) => Promise<OmniVerifiedPrincipal>;
  binding?: ClientBindingPolicy;
  options?: Options;
};
const scopedInstructions =
  "ILWIR SPORTS. Use the actual role-scoped tools/list and inspect schemas. All operations act as the verified account; ownership, RLS, confirmation and canonical service rules still apply. Never invent money, stock, IDs or receipts. Discover supported workflows and errors using the OmniCommerce guidance tools.";
function isLightweight(name: string | undefined, catalog: readonly OmniRuntimeTool[]) {
  const policy = catalog.find((t) => t.name === name);
  return !!policy?.audience?.some((a) => a === "anonymous" || a === "customer");
}
/** Bearer quoted-string encoding for trusted, SDK-validated configuration only. */
function quoteChallengeParam(value: string): string {
  const printable = Array.from(value)
    .filter((character) => {
      const code = character.charCodeAt(0);
      return code > 31 && code !== 127;
    })
    .join("");
  return `"${printable.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
}
/** Read at most 64 KiB of a cloned request for an optimization hint only.
 * Unknown/large/batch requests always use the full role snapshot; the SDK
 * parses and validates the untouched original request, not this hint.
 */
async function requiresFullScope(
  request: Request,
  catalog: readonly OmniRuntimeTool[],
): Promise<boolean> {
  if (request.method !== "POST") return true;
  const length = Number(request.headers.get("content-length") ?? 0);
  if (length > HINT_BYTES) return true;
  let reader: ReadableStreamDefaultReader<Uint8Array> | undefined;
  try {
    reader = request.clone().body?.getReader();
    if (!reader) return true;
    const decoder = new TextDecoder();
    let count = 0,
      raw = "";
    for (;;) {
      const part = await reader.read();
      if (part.done) {
        raw += decoder.decode();
        break;
      }
      count += part.value.byteLength;
      if (count > HINT_BYTES) return true;
      raw += decoder.decode(part.value, { stream: true });
    }
    const body = JSON.parse(raw);
    if (!body || typeof body !== "object" || Array.isArray(body)) return true;
    // Initialize needs the full principal because native registrations depend on role.
    if (["ping", "notifications/initialized"].includes(body.method)) return false;
    return !(
      body.method === "tools/call" &&
      typeof body.params?.name === "string" &&
      isLightweight(body.params.name, catalog)
    );
  } catch {
    return true;
  } finally {
    if (reader) void reader.cancel().catch(() => {});
  }
}
export function createOmniScopedTransport(
  mcp: Mcp,
  catalog: readonly OmniRuntimeTool[],
  deps: Dependencies = {},
) {
  if (!mcp.auth || !mcp.auth.resource)
    throw new Error("Scoped merchant transport requires canonical SDK OAuth");
  const configuredOptions = deps.options ?? defaultOptions;
  // Never carry a caller-supplied native hook into the empty or probe handlers.
  const options: Options = {
    resourcePath: configuredOptions.resourcePath,
    metadataPath: configuredOptions.metadataPath,
    trustForwardedHost: configuredOptions.trustForwardedHost,
  };
  const resolve = deps.resolve ?? resolveVerifiedPrincipal;
  const binding = deps.binding ?? configuredBindingPolicy(mcp.auth.resource);
  if (binding.resource !== mcp.auth.resource) throw new Error("Resource binding policy mismatch");
  const registered = new Set(mcp.tools.map((t) => t.name));
  if (
    catalog.length !== registered.size ||
    new Set(catalog.map((t) => t.name)).size !== catalog.length ||
    catalog.some((t) => !registered.has(t.name) || t.name === PROBE_NAME)
  )
    throw new Error("MCP runtime/catalog mismatch");
  // Preflight and unsupported methods never see a definition containing
  // any merchant tools, including SDK GET/HEAD behavior.
  const empty = defineMcp({ ...mcp, tools: [], instructions: "", metrics: false });
  const originalMcp = createTanStackMcpHandler(empty, options);
  const originalList = createTanStackListToolsHandler(empty, options);
  const originalInvoke = createTanStackInvokeToolHandler(empty, options);
  // The SDK constructors above validate metadata option conflicts. Derive the
  // challenge from the same trusted configuration, never request/forwarded hosts.
  const metadataUrl =
    mcp.auth.protectedResourceMetadataUrl ??
    new URL(options.metadataPath ?? DEFAULT_METADATA_PATH, mcp.auth.resource).toString();
  const challengeParts = [
    `realm=${quoteChallengeParam("mcp")}`,
    `resource_metadata=${quoteChallengeParam(metadataUrl)}`,
  ];
  if (mcp.auth.requiredScopes?.length) {
    challengeParts.push(`scope=${quoteChallengeParam(mcp.auth.requiredScopes.join(" "))}`);
  }
  challengeParts.push('error="invalid_token"');
  const invalidResourceChallenge = `Bearer ${challengeParts.join(", ")}`;
  async function scope(
    request: Request,
    full: boolean | (() => Promise<boolean>),
  ): Promise<
    | {
        ok: true;
        definition: Mcp;
        principal: OmniVerifiedPrincipal;
        identity: NativeRequestIdentity;
      }
    | { ok: false; response: Response }
  > {
    let principal: OmniVerifiedPrincipal | undefined;
    let identity: NativeRequestIdentity | undefined;
    let bindingDenied = false;
    // Closure state belongs to this request only. Probe response is never sent
    // to the client; an SDK 401 challenge is propagated unchanged.
    const probe = defineTool({
      name: PROBE_NAME,
      title: "Internal verified principal",
      description: "Internal authorization resolution; not registered on the public endpoint.",
      annotations: { readOnlyHint: true },
      handler: async (_args, ctx) => {
        if (verifyClientBinding(ctx, binding) === "denied") {
          bindingDenied = true;
          return { content: [{ type: "text", text: "denied" }], isError: true };
        }
        identity = nativeRequestIdentity(ctx);
        // Authenticate first; untrusted request bodies must not be read for
        // scope hints until the SDK has verified the bearer.
        principal = await resolve(ctx, typeof full === "function" ? await full() : full);
        return { content: [{ type: "text", text: "resolved" }] };
      },
    });
    const probeServer = defineMcp({ ...mcp, metrics: false, instructions: "", tools: [probe] });
    const invoke = createTanStackInvokeToolHandler(probeServer, options);
    const headers = new Headers(request.headers);
    for (const h of ["content-length", "content-encoding", "transfer-encoding"]) headers.delete(h);
    headers.set("content-type", "application/json");
    const response = await invoke({
      request: new Request(request.url, { method: "POST", headers, body: "{}" }),
      params: { tool: PROBE_NAME },
    });
    if (response.status === 401 || response.status === 403) return { ok: false, response };
    if (bindingDenied) {
      const denied = failure(401, "resource_binding_required");
      denied.headers.set("WWW-Authenticate", invalidResourceChallenge);
      return { ok: false, response: denied };
    }
    if (!response.ok || !principal || principal.authenticated !== true || !identity)
      return { ok: false, response: failure(503, "principal_unavailable") };
    const verified = principal as OmniVerifiedPrincipal;
    const allowed = new Set(getVisibleOmniTools(catalog, verified).map((t) => t.name));
    const tools = mcp.tools.filter((t) => allowed.has(t.name));
    return {
      ok: true,
      principal: verified,
      identity,
      definition: defineMcp({
        ...mcp,
        tools,
        instructions:
          verified.staffRoles.includes("admin") || verified.staffRoles.includes("super_admin")
            ? mcp.instructions
            : scopedInstructions,
      }),
    };
  }
  const handlers = {
    async mcp(ctx: RequestCtx) {
      if (ctx.request.method === "OPTIONS") return privateResponse(await originalMcp(ctx));
      const scoped = await scope(
        ctx.request,
        ctx.request.method === "POST" ? () => requiresFullScope(ctx.request, catalog) : false,
      );
      if (!scoped.ok) return privateResponse(scoped.response);
      if (ctx.request.method !== "POST") return privateResponse(await originalMcp(ctx));
      const configureServer = createMerchantNativeConfigurator({
        principal: scoped.principal,
        identity: scoped.identity,
        binding,
        guidanceBody: MERCHANT_GUIDANCE_BODY,
      });
      return privateResponse(
        await createTanStackMcpHandler(scoped.definition, { ...options, configureServer })(ctx),
      );
    },
    async list(ctx: RequestCtx) {
      if (ctx.request.method === "OPTIONS") return privateResponse(await originalList(ctx));
      const scoped = await scope(ctx.request, true);
      if (!scoped.ok) return privateResponse(scoped.response);
      if (!["GET", "HEAD"].includes(ctx.request.method))
        return privateResponse(await originalList(ctx));
      return privateResponse(await createTanStackListToolsHandler(scoped.definition, options)(ctx));
    },
    async guidance(ctx: RequestCtx) {
      if (ctx.request.method === "OPTIONS") return privateResponse(await originalList(ctx));
      const scoped = await scope(ctx.request, true);
      if (!scoped.ok) return privateResponse(scoped.response);
      if (!hasMerchantGuidanceAccess(scoped.principal))
        return privateResponse(failure(403, "forbidden"));
      if (!["GET", "HEAD"].includes(ctx.request.method))
        return privateResponse(
          new Response(null, { status: 405, headers: { Allow: "GET, HEAD, OPTIONS" } }),
        );
      return privateResponse(
        new Response(ctx.request.method === "HEAD" ? null : MERCHANT_GUIDANCE, {
          headers: {
            "Content-Type": "text/markdown; charset=utf-8",
            "X-Content-Type-Options": "nosniff",
          },
        }),
      );
    },
    async invoke(ctx: InvokeCtx) {
      if (ctx.request.method === "OPTIONS") return privateResponse(await originalInvoke(ctx));
      const scoped = await scope(ctx.request, !isLightweight(ctx.params.tool, catalog));
      if (!scoped.ok) return privateResponse(scoped.response);
      if (ctx.request.method !== "POST") return privateResponse(await originalInvoke(ctx));
      return privateResponse(
        await createTanStackInvokeToolHandler(scoped.definition, options)(ctx),
      );
    },
  };
  async function safely(run: () => Promise<Response>) {
    let response: Response;
    try {
      response = await run();
    } catch {
      response = failure(503, "merchant_transport_unavailable");
    }
    reportMerchantFailure(response);
    return response;
  }
  return {
    mcp: (ctx: RequestCtx) => safely(() => handlers.mcp(ctx)),
    list: (ctx: RequestCtx) => safely(() => handlers.list(ctx)),
    guidance: (ctx: RequestCtx) => safely(() => handlers.guidance(ctx)),
    invoke: (ctx: InvokeCtx) => safely(() => handlers.invoke(ctx)),
  };
}
