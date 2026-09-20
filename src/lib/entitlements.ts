/**
 * Server-side entitlement abstraction (§7 native payment policy).
 *
 * App code asks "what entitlement does this user have?" — it must never care
 * which provider issued it. Sources today: HitPay (membership rail +
 * power-up orders), manual/admin grants, promo grants. Apple StoreKit and
 * Google Play Billing are provider seams behind flags: NO fake purchases are
 * implemented (native release is not ready), but the shape they will fill is
 * defined here so the cutover is data + provider wiring, not a rewrite.
 *
 * WEB/PWA: HitPay may serve permitted ILWIR commerce (sandbox until the
 * owner authorizes live; see docs/ai/HITPAY_PRODUCTION_CUTOVER.md).
 * NATIVE: physical goods / real-world services → external provider where
 * permitted; digital in-app memberships/features → StoreKit / Play Billing
 * where platform policy requires it. One global HITPAY_MODE must never
 * route a native digital purchase through HitPay — `issuableVia` enforces
 * the policy per entitlement kind and platform.
 */
export type EntitlementSource =
  | "hitpay"
  | "apple"
  | "google"
  | "manual"
  | "admin"
  | "promo";

export type EntitlementKind =
  | "membership"
  | "xp_boost"
  | "physical_goods"
  | "service";

export type AppPlatform = "web" | "ios" | "android";

export type Entitlement = {
  kind: EntitlementKind;
  /** Canonical tier/label, e.g. "pro", "xp_boost_2x_7d". */
  label: string;
  source: EntitlementSource;
  active: boolean;
  /** ISO timestamp or null for indefinite grants. */
  expiresAt: string | null;
};

/** Feature flags for native providers (default off — no fake purchases). */
export const NATIVE_BILLING_FLAGS = {
  appleEnabled: false,
  googleEnabled: false,
} as const;

/**
 * Policy: which sources may issue this entitlement kind on this platform.
 * Native digital (membership, xp_boost) on iOS/Android must go through the
 * platform store — never HitPay. Physical goods and real-world services may
 * use an external provider where permitted.
 */
export function issuableVia(kind: EntitlementKind, platform: AppPlatform): EntitlementSource[] {
  if (platform === "web") return ["hitpay", "manual", "admin", "promo"];
  // Native: digital entitlements are platform-billed only.
  if (kind === "membership" || kind === "xp_boost") {
    const out: EntitlementSource[] = ["manual", "admin", "promo"];
    if (NATIVE_BILLING_FLAGS.appleEnabled && platform === "ios") out.unshift("apple");
    if (NATIVE_BILLING_FLAGS.googleEnabled && platform === "android") out.unshift("google");
    return out;
  }
  return ["hitpay", "manual", "admin", "promo"];
}

/** Policy guard: refuse to issue via a source the platform forbids. */
export function assertIssuableVia(
  kind: EntitlementKind,
  platform: AppPlatform,
  source: EntitlementSource,
): void {
  if (!issuableVia(kind, platform).includes(source)) {
    throw new Error(
      `POLICY_FORBIDDEN_ISSUER: ${source} may not issue ${kind} on ${platform}`,
    );
  }
}

export type EntitlementClient = {
  rpc: (...args: any[]) => PromiseLike<{ data: unknown; error: unknown }>;
  from: (table: string) => any;
};

export type EntitlementInput = {
  client: EntitlementClient;
  userId: string;
};

/**
 * Resolve every active entitlement for a user from real sources only:
 * membership tier RPC (HitPay-backed) + xp_boosts rows + promo/admin grants
 * recorded on those rows. Apple/Google queries land here behind
 * NATIVE_BILLING_FLAGS when native billing ships.
 */
export async function resolveEntitlements(input: EntitlementInput): Promise<Entitlement[]> {
  const { client, userId } = input;
  const out: Entitlement[] = [];

  const { data: tierData, error: tierError } = await client.rpc("get_active_membership_tier", {
    _user_id: userId,
  });
  if (!tierError && typeof tierData === "string" && tierData !== "free" && tierData !== "") {
    out.push({
      kind: "membership",
      label: tierData,
      source: "hitpay",
      active: true,
      expiresAt: null,
    });
  }

  // XP boosts: active means expires_at is in the future (same rule as
  // getMyActiveBoost in store-boosts.functions.ts). Sources recorded in the
  // table are "store" | "membership" (+ admin/promo grants); anything else is
  // treated as HitPay-issued rather than guessed.
  const { data: boosts, error: boostError } = await client
    .from("xp_boosts")
    .select("id, multiplier, expires_at, source, order_id")
    .eq("user_id", userId)
    .gt("expires_at", new Date().toISOString());
  if (!boostError && Array.isArray(boosts)) {
    for (const b of boosts as Array<Record<string, unknown>>) {
      const rawSource = String(b.source ?? "store");
      const source: EntitlementSource =
        rawSource === "admin" || rawSource === "manual" || rawSource === "promo"
          ? rawSource
          : "hitpay";
      out.push({
        kind: "xp_boost",
        label: `xp_boost_x${Number(b.multiplier ?? 1)}`,
        source,
        active: true,
        expiresAt: b.expires_at ? String(b.expires_at) : null,
      });
    }
  }

  return out;
}
