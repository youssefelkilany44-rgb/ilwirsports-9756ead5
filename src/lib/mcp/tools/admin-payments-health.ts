import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { checkHitpayBootStatus, saltCandidateReport } from "@/lib/hitpay-mode";
import { resolveHitpayCurrentMode, resolveHitpayRuntime } from "@/lib/hitpay-runtime.server";
import { guardError, errorResult, jsonResult, requireAdmin } from "./_admin";

const mode=z.enum(["sandbox","live"]);
const presence=z.object({apiKey:z.boolean(),salt:z.boolean(),webhookSalt:z.boolean()});
const runtimeProbe=z.discriminatedUnion("state",[
  z.object({state:z.literal("resolved"),ready:z.literal(true),credential_source:z.enum(["env","vault"])}),
  z.object({state:z.literal("unavailable"),ready:z.literal(false),credential_source:z.null()}),
]);
const saltMetadata=z.object({
  name:z.string().regex(/^HITPAY_(?:(?:LIVE|SANDBOX)_(?:STANDBY_|WEBHOOK_)?|WEBHOOK_)?SALT(?:#\d+)?$/),
  fingerprint:z.string().regex(/^[a-f0-9]{6}$/),
  length:z.number().int().positive(),
});
const paymentHealth=z.object({
  ok:z.literal(true),mode:mode.nullable(),ready:z.boolean(),
  environment_mode:mode,environment_ready:z.boolean(),
  credential_presence_scope:z.literal("environment_only"),
  ready_meaning:z.literal("credentials_configured_not_payment_verified"),
  has_api_key:z.boolean(),has_salt:z.boolean(),live_credentials_present:z.boolean(),sandbox_credentials_present:z.boolean(),shared_vars_present:z.boolean(),
  secret_names:z.object({
    sandbox:z.object({HITPAY_SANDBOX_API_KEY:z.boolean(),HITPAY_SANDBOX_SALT:z.boolean(),HITPAY_SANDBOX_WEBHOOK_SALT:z.boolean()}),
    live:z.object({HITPAY_LIVE_API_KEY:z.boolean(),HITPAY_LIVE_SALT:z.boolean(),HITPAY_LIVE_WEBHOOK_SALT:z.boolean()}),
  }),
  environments:z.object({sandbox:presence,live:presence}),
  runtime:z.discriminatedUnion("available",[
    z.object({available:z.literal(true),mode,mode_source:z.enum(["settings","env","record"]),sandbox:runtimeProbe,live:runtimeProbe}),
    z.object({available:z.literal(false),mode:z.null(),mode_source:z.null(),sandbox:z.null(),live:z.null()}),
  ]),
  salt_fingerprints:z.object({event:z.array(saltMetadata),api:z.array(saltMetadata)}),
  salt_fingerprint_scope:z.literal("environment_only"),
  reason_recorded_in_request:z.literal(true),
});


/**
 * The ONE resolver's view (C2-05): the mode in force and where each environment's credentials come from.
 * Names, sources and booleans only. Never a key, a salt or a fragment of either.
 */
async function resolverTruth() {
  try {
    const { mode, modeSource } = await resolveHitpayCurrentMode();
    const probe = async (target: "sandbox" | "live") => {
      try {
        const runtime = await resolveHitpayRuntime({ mode: target });
        return { state:"resolved" as const,ready:true,credential_source:runtime.credentialSource };
      } catch {
        return { state:"unavailable" as const,ready:false,credential_source:null };
      }
    };
    return { available: true, mode, mode_source: modeSource, sandbox: await probe("sandbox"), live: await probe("live") };
  } catch {
    // The settings row could not be read. Report that state; never guess a mode from the env here.
    return { available: false, mode: null, mode_source: null, sandbox: null, live: null };
  }
}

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
  outputSchema:paymentHealth.shape,
  annotations: {
    readOnlyHint: true,
    destructiveHint: false,
    idempotentHint: true,
    openWorldHint: false,
  },
  handler: async (_input, ctx) => {
    const guard = await requireAdmin(ctx);
    if (!guard.ok) return guardError(guard);

    // Environment boot checks are diagnostics, not the effective checkout
    // mode: the owner's settings row overrides HITPAY_MODE. Never show a
    // green sandbox summary when real checkout resolves to live Vault keys.
    const exactEnvPresent=(name:string)=>Boolean(process.env[name]?.trim());
    const runtime = await resolverTruth();
    const effectiveMode = runtime.available ? runtime.mode : null;
    const effectiveReady = effectiveMode !== null &&
      runtime[effectiveMode]?.ready === true;
    const status = checkHitpayBootStatus();
    const sandboxEnv = status.environments.sandbox;
    const liveEnv = status.environments.live;

    /**
     * T250 S-Z22 — presence is not match. A wrong salt fails exactly the way a
     * missing one does: every delivery 401s and every order stays pending. The
     * owner can now compare a fingerprint against the salt shown on the HitPay
     * endpoint without the salt leaving the server.
     */
    const [eventSalts, apiSalts] = await Promise.all([
      saltCandidateReport("event"),
      saltCandidateReport("api"),
    ]);

    const liveCredentialsPresent = Boolean(
      liveEnv.apiKey && liveEnv.salt && liveEnv.webhookSalt,
    );
    const sandboxCredentialsPresent = Boolean(
      sandboxEnv.apiKey && sandboxEnv.salt && sandboxEnv.webhookSalt,
    );

    const payload=paymentHealth.safeParse({
      ok: true,
      mode: effectiveMode,
      ready: effectiveReady,
      // These boot fields represent process.env only; never treat them as
      // proof of which merchant endpoint would receive a checkout.
      environment_mode: status.mode,
      environment_ready: Boolean(status.ready),
      credential_presence_scope: "environment_only",
      ready_meaning: "credentials_configured_not_payment_verified",
      has_api_key: Boolean(status.hasApiKey),
      has_salt: Boolean(status.hasSalt),
      live_credentials_present: liveCredentialsPresent,
      sandbox_credentials_present: sandboxCredentialsPresent,
      shared_vars_present: Boolean(status.sharedVarsPresent),
      secret_names: {
        sandbox: {
          HITPAY_SANDBOX_API_KEY: exactEnvPresent("HITPAY_SANDBOX_API_KEY"),
          HITPAY_SANDBOX_SALT: exactEnvPresent("HITPAY_SANDBOX_SALT"),
          HITPAY_SANDBOX_WEBHOOK_SALT: exactEnvPresent("HITPAY_SANDBOX_WEBHOOK_SALT"),
        },
        live: {
          HITPAY_LIVE_API_KEY: exactEnvPresent("HITPAY_LIVE_API_KEY"),
          HITPAY_LIVE_SALT: exactEnvPresent("HITPAY_LIVE_SALT"),
          HITPAY_LIVE_WEBHOOK_SALT: exactEnvPresent("HITPAY_LIVE_WEBHOOK_SALT"),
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
      runtime,
      /**
       * Names, 6-hex SHA-256 prefixes and lengths only — never a salt, never a
       * fragment of one. Compare a fingerprint against
       * `sha256(<salt shown on the HitPay endpoint>)[0..6]` to prove the
       * environment holds the endpoint's salt.
       */
      salt_fingerprints: {
        event: eventSalts,
        api: apiSalts,
      },
      salt_fingerprint_scope:"environment_only",
      reason_recorded_in_request:true,
    });
    if(!payload.success)return errorResult("Could not validate payment configuration diagnostic.","backend_unavailable");
    return jsonResult(payload.data);
  },
});
