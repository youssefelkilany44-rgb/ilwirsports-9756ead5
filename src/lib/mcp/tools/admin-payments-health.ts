import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { checkHitpayBootStatus } from "@/lib/hitpay-mode";
import { guardError, jsonResult, requireAdmin } from "./_admin";

export default defineTool({
  name: "admin_payments_health",
  title: "ILWIR Admin: HitPay payment rail health (names & booleans only)",
  description:
    "Admin-only read-only pre-flight health check for HitPay payment credentials and mode. Reports current mode (sandbox | live), readiness, and boolean credential presence by secret variable name. Never exposes secret values.",
  inputSchema: {
    reason: z
      .string()
      .trim()
      .min(8)
      .max(500)
      .describe("Audit reason (8-500 chars) recorded in MCP call telemetry."),
  },
  annotations: {
    readOnlyHint: true,
    destructiveHint: false,
    idempotentHint: true,
    openWorldHint: false,
  },
  handler: async (input, ctx) => {
    const guard = await requireAdmin(ctx);
    if (!guard.ok) return guardError(guard);

    const status = checkHitpayBootStatus();
    const sandboxEnv = status.environments.sandbox;
    const liveEnv = status.environments.live;
    const liveCredentialsPresent = Boolean(
      liveEnv.apiKey && liveEnv.salt && liveEnv.webhookSalt,
    );
    const sandboxCredentialsPresent = Boolean(
      sandboxEnv.apiKey && sandboxEnv.salt && sandboxEnv.webhookSalt,
    );

    return jsonResult({
      ok: true,
      mode: status.mode,
      ready: Boolean(status.ready),
      has_api_key: Boolean(status.hasApiKey),
      has_salt: Boolean(status.hasSalt),
      live_credentials_present: liveCredentialsPresent,
      sandbox_credentials_present: sandboxCredentialsPresent,
      shared_vars_present: Boolean(status.sharedVarsPresent),
      secret_names: {
        sandbox: {
          HITPAY_SANDBOX_API_KEY: Boolean(sandboxEnv.apiKey),
          HITPAY_SANDBOX_SALT: Boolean(sandboxEnv.salt),
          HITPAY_SANDBOX_WEBHOOK_SALT: Boolean(sandboxEnv.webhookSalt),
        },
        live: {
          HITPAY_LIVE_API_KEY: Boolean(liveEnv.apiKey),
          HITPAY_LIVE_SALT: Boolean(liveEnv.salt),
          HITPAY_LIVE_WEBHOOK_SALT: Boolean(liveEnv.webhookSalt),
        },
      },
      environments: {
        sandbox: {
          apiKey: Boolean(sandboxEnv.apiKey),
          salt: Boolean(sandboxEnv.salt),
          webhookSalt: Boolean(sandboxEnv.webhookSalt),
        },
        live: {
          apiKey: Boolean(liveEnv.apiKey),
          salt: Boolean(liveEnv.salt),
          webhookSalt: Boolean(liveEnv.webhookSalt),
        },
      },
      reason: input.reason,
    });
  },
});
