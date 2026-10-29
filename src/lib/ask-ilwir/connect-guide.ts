/**
 * 026 T039 — one connect-guide model (MSG-FR-11 / ORL D4).
 *
 * `/connect` and `/ask-ilwir/connect` were two surfaces with their own step
 * copy: five steps on one, six on the other, different wording, different
 * ordering, and one of them silently promised a menu path that does not exist
 * on every plan. A player who read both got two different instructions.
 *
 * This module is the only definition. Both routes render `CONNECT_STEPS`
 * through `ConnectGuideSteps`, so parity is structural rather than something
 * a test has to keep noticing.
 *
 * Two honesties are built in:
 *  - **plan dependence.** Custom connectors and developer mode are gated by
 *    plan, region and rollout. The step that needs them carries
 *    `planDependent: true`, and the UI says so instead of implying everyone
 *    has the menu.
 *  - **a failed read is not a state.** If the consent read fails we say
 *    `unknown` and show the manual fallback. We never guess "connected".
 */

export type ConnectPlatform = "chatgpt" | "claude";

export type ConnectStepId =
  | "copy_mcp"
  | "open_connector"
  | "add_connector"
  | "paste_url"
  | "approve"
  | "run_test";

export type ConnectStep = {
  id: ConnectStepId;
  /** Canonical English copy. Both routes render this, not their own. */
  label: string;
  /** True when the step may not exist on every plan, region or rollout. */
  planDependent: boolean;
};

/** Shown whenever a plan-dependent step is on screen. */
export const PLAN_DISCLAIMER =
  "Menus move between releases, and custom connectors are not on every plan. If a step is missing, your plan or region does not include it yet — the rest still works.";

/** Where a player revokes access. One value, so both surfaces point at the same place. */
export const REVOKE_PATH = "/settings/account/connections";

export const CONNECT_STEPS: Record<ConnectPlatform, readonly ConnectStep[]> = {
  chatgpt: [
    { id: "copy_mcp", label: "Copy the ILWIR server URL", planDependent: false },
    { id: "open_connector", label: "Open ChatGPT → Settings → Connectors", planDependent: false },
    {
      id: "add_connector",
      label: "Enable Developer mode, then add a custom connector",
      planDependent: true,
    },
    { id: "paste_url", label: "Name it ILWIR and paste the URL", planDependent: false },
    { id: "approve", label: "Sign in to ILWIR and approve access", planDependent: false },
    { id: "run_test", label: "Ask ChatGPT to use ILWIR", planDependent: false },
  ],
  claude: [
    { id: "copy_mcp", label: "Copy the ILWIR server URL", planDependent: false },
    { id: "open_connector", label: "Open Claude → Settings → Connectors", planDependent: false },
    { id: "add_connector", label: "Add a custom MCP connector", planDependent: true },
    { id: "paste_url", label: "Name it ILWIR and paste the URL", planDependent: false },
    { id: "approve", label: "Sign in to ILWIR and approve access", planDependent: false },
    { id: "run_test", label: "Ask Claude to use ILWIR", planDependent: false },
  ],
};

/**
 * What the caller knows about consent. `failed` is a first-class value: a
 * status read that errored is not the same as "not connected", and neither is
 * the same as "we have not asked yet".
 */
export type ConsentRead =
  | { status: "idle" }
  | { status: "ok"; connected: boolean; consents?: number }
  | { status: "failed"; reason: string };

export type ConnectConsent = "connected" | "disconnected" | "unknown";

export type ConnectGuide = {
  platform: ConnectPlatform;
  steps: readonly ConnectStep[];
  /** True when any step needs a plan that may not exist. */
  planDependent: boolean;
  consent: ConnectConsent;
  /** Manual fallback copy, non-null only when the read failed. */
  fallback: string | null;
  revokePath: string;
};

export const FALLBACK_COPY =
  "We couldn't read your connection status just now. The steps below still work — and you can revoke access at any time from Settings → Connections.";

export function buildConnectGuide(platform: ConnectPlatform, read: ConsentRead): ConnectGuide {
  const steps = CONNECT_STEPS[platform] ?? CONNECT_STEPS.chatgpt;
  // A failed or absent read is `unknown`. The only path to "connected" is a
  // read that succeeded and said so.
  const consent: ConnectConsent =
    read.status === "ok" ? (read.connected ? "connected" : "disconnected") : "unknown";
  return {
    platform,
    steps,
    planDependent: steps.some((s) => s.planDependent),
    consent,
    fallback: read.status === "failed" ? FALLBACK_COPY : null,
    revokePath: REVOKE_PATH,
  };
}

/** The ordered ids, for parity tests and for anything that keys off a step. */
export function connectStepIds(platform: ConnectPlatform): ConnectStepId[] {
  return CONNECT_STEPS[platform].map((s) => s.id);
}
