/** Native guidance on the same verified, request-scoped SDK server. */
import type { ToolContext } from "@lovable.dev/mcp-js";
import type { createTanStackMcpHandler } from "@lovable.dev/mcp-js/stacks/tanstack";
import { hasMerchantGuidanceAccess } from "./merchant-guidance";
import {
  verifyClientBinding,
  type ClientBindingPolicy,
  type OmniVerifiedPrincipal,
} from "./principal.server";

type RuntimeOptions = NonNullable<Parameters<typeof createTanStackMcpHandler>[1]>;
export type NativeServerConfigurator = NonNullable<RuntimeOptions["configureServer"]>;

export interface NativeRequestIdentity {
  readonly userId: string;
  readonly clientId: string;
  readonly issuer: string;
}

/** Capture only identifiers from the SDK-verified private probe context. */
export function nativeRequestIdentity(ctx: ToolContext): NativeRequestIdentity {
  const userId = ctx.getUserId();
  const clientId = ctx.getClientId();
  const issuer = ctx.getIssuer();
  if (
    ctx.isAuthenticated() !== true ||
    typeof userId !== "string" ||
    !userId.trim() ||
    typeof clientId !== "string" ||
    !clientId.trim() ||
    typeof issuer !== "string" ||
    !issuer.trim()
  ) {
    throw new Error("native_identity_unavailable");
  }
  return { userId, clientId, issuer };
}

export const MERCHANT_NATIVE_GUIDANCE_URI = "ilwir://merchant/guidance";
export const MERCHANT_NATIVE_GUIDANCE_PROMPT = "ilwir_merchant_guidance";
const MAX_GUIDANCE_BYTES = 64 * 1024;

interface NativeRequestScope {
  /** A fresh full role snapshot from this request's verified private probe. */
  readonly principal: OmniVerifiedPrincipal;
  readonly identity: NativeRequestIdentity;
  readonly binding: ClientBindingPolicy;
  /** Shared guidance body, without the existing HTTP-only transport footer. */
  readonly guidanceBody: string;
}

function requireBoundIdentity(ctx: ToolContext, scope: NativeRequestScope): void {
  const actual = nativeRequestIdentity(ctx);
  if (
    verifyClientBinding(ctx, scope.binding) === "denied" ||
    actual.userId !== scope.identity.userId ||
    actual.clientId !== scope.identity.clientId ||
    actual.issuer !== scope.identity.issuer
  ) {
    throw new Error("native_access_unavailable");
  }
}

/** Native callbacks bypass Lovable's tool-result sanitizer. */
async function safeNativeResult<T>(work: () => T | Promise<T>): Promise<T> {
  try {
    return await work();
  } catch {
    // Do not retain a cause or log the original exception. The MCP SDK may
    // include an exception message in its JSON-RPC result.
    throw new Error("native_operation_unavailable");
  }
}

export function createMerchantNativeConfigurator(
  scope: NativeRequestScope,
): NativeServerConfigurator {
  return (server, ctx) => {
    try {
      requireBoundIdentity(ctx, scope);
      if (!hasMerchantGuidanceAccess(scope.principal)) return;
      const guidanceBody = scope.guidanceBody;
      if (
        typeof guidanceBody !== "string" ||
        !guidanceBody.trim() ||
        new TextEncoder().encode(guidanceBody).byteLength > MAX_GUIDANCE_BYTES
      ) {
        throw new Error("native_guidance_unavailable");
      }

      const requireReadAccess = () => {
        requireBoundIdentity(ctx, scope);
        if (!hasMerchantGuidanceAccess(scope.principal)) {
          throw new Error("native_access_unavailable");
        }
      };

      server.registerResource(
        "ilwir_merchant_guidance",
        MERCHANT_NATIVE_GUIDANCE_URI,
        {
          title: "ILWIR SPORTS merchant guidance",
          description:
            "Authorized merchant workflow guidance. Each operation retains its own permission, ownership, and confirmation checks.",
          mimeType: "text/markdown",
        },
        (uri) =>
          safeNativeResult(() => {
            requireReadAccess();
            if (uri.href !== MERCHANT_NATIVE_GUIDANCE_URI) {
              throw new Error("native_resource_unavailable");
            }
            return {
              contents: [
                {
                  uri: MERCHANT_NATIVE_GUIDANCE_URI,
                  mimeType: "text/markdown",
                  text: guidanceBody,
                },
              ],
            };
          }),
      );

      server.registerPrompt(
        MERCHANT_NATIVE_GUIDANCE_PROMPT,
        {
          title: "Follow the authorized merchant workflow",
          description:
            "Load the merchant workflow guidance before choosing a permitted operation. This prompt does not execute an operation or grant approval.",
        },
        () =>
          safeNativeResult(() => {
            requireReadAccess();
            return {
              description: "ILWIR SPORTS authorized merchant workflow",
              messages: [
                {
                  role: "user" as const,
                  content: {
                    type: "text" as const,
                    text: guidanceBody,
                  },
                },
              ],
            };
          }),
      );

      // These static request-local surfaces implement no subscriptions or
      // notification stream. The public SDK merge overrides its default true
      // listChanged flags before the transport connects.
      server.server.registerCapabilities({
        resources: { subscribe: false, listChanged: false },
        prompts: { listChanged: false },
      });
    } catch {
      // Lovable's transport error logger includes Error.message. Replace any
      // registration/backend exception before that logger can receive it.
      throw new Error("native_registration_unavailable");
    }
  };
}
