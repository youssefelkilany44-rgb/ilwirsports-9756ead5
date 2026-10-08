/**
 * Production lockout for the order-status simulator.
 *
 * The simulator writes `orders.status` directly, with no HitPay verification at
 * all. That is acceptable on a preview box with sandbox money and catastrophic
 * on production: an admin (or anything that can reach an admin session) could
 * mark a real, unpaid order as paid and trigger fulfilment. Payment status is
 * authoritative ONLY from a verified webhook.
 *
 * This gate is pure and server-evaluated. It fails closed: anything that looks
 * like production, any environment where HitPay is in live mode, any request
 * whose Host is not a known dev/preview host, and any caller without the admin
 * role all deny the simulator.
 *
 * WHY A HOST CHECK: the original gate keyed off `NODE_ENV` and
 * `PUBLIC_APP_ORIGIN`, and both are unreliable in the deployed runtime. On
 * Lovable production `PUBLIC_APP_ORIGIN` is not set at all, and the Cloudflare
 * Workers runtime does not populate `process.env.NODE_ENV` the way a Node
 * server does — so every env-only check passed and the simulator was reachable
 * on ilwirsports.app. The one thing a request cannot lie about (on Workers) is
 * its own `Host` header, so the gate now derives the environment from the
 * request host the handler passes in.
 */
export type SimulatorEnvironment = "production" | "non-production";

export interface SimulatorGateEnv {
  NODE_ENV?: string;
  HITPAY_MODE?: string;
  PUBLIC_APP_ORIGIN?: string;
  ALLOW_ORDER_SIMULATOR?: string;
}

export interface SimulatorGateVerdict {
  allowed: boolean;
  environment: SimulatorEnvironment;
  reason?: string;
}

/** Hosts that serve the real, customer-facing store. The simulator never runs here. */
const PRODUCTION_HOSTS = new Set([
  "ilwirsports.app",
  "www.ilwirsports.app",
  "ilwirsports.lovable.app",
]);

function originHost(raw: string | undefined): string {
  const value = (raw ?? "").trim();
  if (!value) return "";
  try {
    return new URL(value).host.toLowerCase();
  } catch {
    return value.replace(/^https?:\/\//i, "").split("/")[0]!.toLowerCase();
  }
}

/** Drop a `:port` suffix, keeping IPv6 literals like `[::1]:5173` intact. */
function stripPort(host: string): string {
  if (host.startsWith("[")) {
    const end = host.indexOf("]");
    return end >= 0 ? host.slice(0, end + 1) : host;
  }
  const colon = host.indexOf(":");
  return colon >= 0 ? host.slice(0, colon) : host;
}

/**
 * Normalise a raw `Host` / `x-forwarded-host` / URL value into a bare,
 * lower-case, port-less host. Returns "" when nothing usable is present — the
 * caller treats that as "unknown" and denies.
 */
export function normalizeRequestHost(raw: string | null | undefined): string {
  const value = (raw ?? "").trim().toLowerCase();
  if (!value) return "";
  // `x-forwarded-host` can carry a comma-separated chain; the first is the client host.
  const first = value.split(",")[0]!.trim();
  if (!first) return "";
  if (first.includes("://")) {
    try {
      return stripPort(new URL(first).host.toLowerCase());
    } catch {
      /* fall through to bare-host handling */
    }
  }
  return stripPort(first);
}

/** True when the host serves the production store. */
export function isProductionHost(raw: string | null | undefined): boolean {
  const host = normalizeRequestHost(raw);
  return host !== "" && PRODUCTION_HOSTS.has(host);
}

/**
 * Hosts the simulator MAY run on: local dev and Lovable previews. Anything else
 * — including an unknown or spoofed host — is denied. The published Lovable
 * app (`ilwirsports.lovable.app`) is in PRODUCTION_HOSTS, so preview aliases
 * like `id-preview--<id>.lovable.app` and `<project>--<branch>.lovable.app`
 * pass while the published one does not.
 */
function isAllowedSimulatorHost(host: string): boolean {
  if (!host) return false;
  if (host === "localhost" || host === "127.0.0.1" || host === "::1" || host === "[::1]") return true;
  if (host.endsWith(".localhost")) return true;
  if (host.endsWith(".local")) return true;
  if (host.endsWith(".lovable.app")) return !PRODUCTION_HOSTS.has(host);
  if (host.endsWith(".lovableproject.com")) return true;
  return false;
}

export function resolveSimulatorEnvironment(
  env: SimulatorGateEnv = process.env as SimulatorGateEnv,
): SimulatorEnvironment {
  if ((env.NODE_ENV ?? "").trim().toLowerCase() === "production") return "production";
  if ((env.HITPAY_MODE ?? "").trim().toLowerCase() === "live") return "production";
  if (PRODUCTION_HOSTS.has(originHost(env.PUBLIC_APP_ORIGIN))) return "production";
  return "non-production";
}

/** Environment-only verdict (no request context). Kept for pure unit tests. */
export function checkSimulatorAllowed(
  env: SimulatorGateEnv = process.env as SimulatorGateEnv,
): SimulatorGateVerdict {
  const environment = resolveSimulatorEnvironment(env);
  if (environment === "production") {
    return {
      allowed: false,
      environment,
      // Deliberately not overridable. An escape hatch here is the same hole.
      reason:
        "SIMULATOR_DISABLED_IN_PRODUCTION: order status can only be moved by a verified HitPay webhook.",
    };
  }
  if ((env.ALLOW_ORDER_SIMULATOR ?? "").trim().toLowerCase() === "false") {
    return {
      allowed: false,
      environment,
      reason: "SIMULATOR_DISABLED: ALLOW_ORDER_SIMULATOR is set to false.",
    };
  }
  return { allowed: true, environment };
}

export function assertSimulatorAllowed(
  env: SimulatorGateEnv = process.env as SimulatorGateEnv,
): void {
  const verdict = checkSimulatorAllowed(env);
  if (!verdict.allowed) throw new Error(verdict.reason);
}

export interface SimulatorAccessInput {
  /** Server-resolved admin role for the caller. */
  isAdmin: boolean;
  /** The actual request Host (server-derived), or null when it cannot be read. */
  requestHost: string | null | undefined;
  env?: SimulatorGateEnv;
}

/**
 * The complete, request-aware decision the simulator handler must pass.
 *
 * Order matters: production/live is refused before role is even considered, so
 * an admin session is never a licence to fake a payment, and the host check is
 * authoritative even when the env vars are missing (which is exactly the
 * Lovable-production case this closes).
 */
export function evaluateSimulatorAccess({
  isAdmin,
  requestHost,
  env = process.env as SimulatorGateEnv,
}: SimulatorAccessInput): SimulatorGateVerdict {
  const environment = resolveSimulatorEnvironment(env);
  if (environment === "production") {
    return {
      allowed: false,
      environment,
      reason:
        "SIMULATOR_DISABLED_IN_PRODUCTION: order status can only be moved by a verified HitPay webhook.",
    };
  }
  if ((env.ALLOW_ORDER_SIMULATOR ?? "").trim().toLowerCase() === "false") {
    return {
      allowed: false,
      environment,
      reason: "SIMULATOR_DISABLED: ALLOW_ORDER_SIMULATOR is set to false.",
    };
  }

  const host = normalizeRequestHost(requestHost);
  if (!host) {
    return {
      allowed: false,
      environment,
      reason: "SIMULATOR_HOST_UNKNOWN: the request host could not be determined; refusing to run.",
    };
  }
  if (PRODUCTION_HOSTS.has(host)) {
    return {
      allowed: false,
      environment: "production",
      reason:
        "SIMULATOR_DISABLED_IN_PRODUCTION: order status can only be moved by a verified HitPay webhook.",
    };
  }
  if (!isAllowedSimulatorHost(host)) {
    return {
      allowed: false,
      environment,
      reason: `SIMULATOR_HOST_NOT_ALLOWED: ${host} is not a dev or preview host.`,
    };
  }

  if (!isAdmin) {
    return {
      allowed: false,
      environment,
      reason: "SIMULATOR_FORBIDDEN: the admin role is required.",
    };
  }

  return { allowed: true, environment };
}

/** Statuses the simulator is permitted to move an order to. `paid` is NOT one. */
export const SIMULATOR_ALLOWED_STATUSES = ["shipped"] as const;

/**
 * The simulator must never fabricate a payment.
 *
 * `orders.status = 'paid'` is the signal every fulfilment path trusts, and the
 * simulator has no captured payment to back it. Writing a fake `payments` row
 * cannot fix that: a `succeeded` row would satisfy `resolvePaidOrder`'s
 * paid-evidence check and ship real goods for money that was never taken, and
 * any other status would be a lie. So the paid transition is refused outright.
 * Only `shipped` — which carries no payment evidence — remains available for
 * notification-flow testing.
 */
export function checkSimulatorTransition(status: string): { allowed: boolean; reason?: string } {
  if (status === "paid") {
    return {
      allowed: false,
      reason:
        "SIMULATOR_PAID_FORBIDDEN: the simulator cannot mark an order paid — payment status is authoritative only from a verified HitPay webhook.",
    };
  }
  if (!(SIMULATOR_ALLOWED_STATUSES as readonly string[]).includes(status)) {
    return {
      allowed: false,
      reason: `SIMULATOR_STATUS_NOT_ALLOWED: ${status} is not a simulated status.`,
    };
  }
  return { allowed: true };
}
