/**
 * Production lockout for the order-status simulator.
 *
 * The simulator writes `orders.status = 'paid'` directly, with no HitPay
 * verification at all. That is acceptable on a preview box with sandbox money
 * and catastrophic on production: an admin (or anything that can reach an
 * admin session) could mark a real, unpaid order as paid and trigger
 * fulfilment. Payment status is authoritative ONLY from a verified webhook.
 *
 * This gate is pure and server-evaluated. It fails closed: anything that looks
 * like production, or any environment where HitPay is in live mode, denies the
 * simulator regardless of role.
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

const PRODUCTION_ORIGINS = [
  "ilwirsports.app",
  "www.ilwirsports.app",
  "ilwirsports.lovable.app",
];

function originHost(raw: string | undefined): string {
  const value = (raw ?? "").trim();
  if (!value) return "";
  try {
    return new URL(value).host.toLowerCase();
  } catch {
    return value.replace(/^https?:\/\//i, "").split("/")[0]!.toLowerCase();
  }
}

export function resolveSimulatorEnvironment(
  env: SimulatorGateEnv = process.env as SimulatorGateEnv,
): SimulatorEnvironment {
  if ((env.NODE_ENV ?? "").trim().toLowerCase() === "production") return "production";
  if ((env.HITPAY_MODE ?? "").trim().toLowerCase() === "live") return "production";
  if (PRODUCTION_ORIGINS.includes(originHost(env.PUBLIC_APP_ORIGIN))) return "production";
  return "non-production";
}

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
