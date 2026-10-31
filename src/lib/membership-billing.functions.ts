/**
 * MEM-2 — Membership billing server functions.
 *
 * HitPay path now creates a TRUE RECURRING subscription via HitPay's
 * Recurring Billing API (POST /v1/recurring-billing). Previously this
 * called /v1/payment-requests, which only charges once and does NOT
 * auto-renew — that was a bug for a subscription product.
 *
 * If `membership_tiers.hitpay_plan_{monthly,yearly}_id` is set, we pass
 * `plan_id` and HitPay uses the plan's amount/cycle. If it's NULL we
 * create an ad-hoc recurring subscription by passing `cycle` + `amount`
 * + `currency` — plans are OPTIONAL.
 *
 * The webhook at `/api/public/webhooks/hitpay`:
 *  - matches the initial `reference` = `mem_<intentId>` to activate
 *  - matches subsequent renewal `charge` events by `recurring_billing_id`
 *    (stored on memberships) to extend `period_end` for another cycle
 *  - flips status to `cancelled` when HitPay sends `cancelled`/`canceled`
 *
 * Idempotency lives in the SECURITY DEFINER RPC `apply_membership_event`
 * (unique provider_ref/event_id).
 *
 * Manual DuitNow path is unchanged — admin approves via
 * `approveMembershipIntent`.
 */
import { createServerFn } from "@tanstack/react-start";
import { hitpayApiBase, requireStoredHitpayMode, type HitpayMode } from "@/lib/hitpay-mode";
import { resolveHitpayCurrentMode, resolveHitpayRuntime } from "@/lib/hitpay-runtime.server";
import { parseMajorUnitsToCents } from "@/lib/provider-amount-check";
import { getRequest } from "@tanstack/react-start/server";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { MembershipTier } from "@/lib/membership-perks";
import { ADMIN_AUTHORITY_ROLES } from "@/lib/admin-authority-roles";
import { dedupeAdminRecipients } from "@/lib/admin-recipients";
import { recurringRailFor } from "@/lib/membership-recurring-rail";

const CYCLE = z.enum(["monthly", "yearly"]);
const PAID_TIER = z.enum(["plus", "pro", "elite"]);

function hitpayHost(mode: HitpayMode): string {
  return hitpayApiBase(mode);
}

/**
 * Redact a HitPay request/response body before it is logged.
 *
 * FR-019-16: HITPAY_DEBUG must never print a full body. Secret-bearing keys
 * (api keys, salts, tokens, card fields, the customer email) are replaced
 * with `[redacted]`; every other string is clipped so a stray secret cannot
 * ride along inside a value the key name did not advertise.
 */
const LOG_SENSITIVE_KEY = /(key|salt|token|secret|authorization|card|cvv|pan|otp|signature|email|password)/i;
export function redactHitpayBody(value: unknown, depth = 0): unknown {
  if (depth > 6) return "[depth]";
  if (value === null || value === undefined) return value;
  if (typeof value === "string") return value.length > 64 ? `${value.slice(0, 64)}…[${value.length}]` : value;
  if (typeof value !== "object") return value;
  if (Array.isArray(value)) return value.slice(0, 20).map((v) => redactHitpayBody(v, depth + 1));
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    out[k] = LOG_SENSITIVE_KEY.test(k) ? "[redacted]" : redactHitpayBody(v, depth + 1);
  }
  return out;
}

const CANONICAL_APP_ORIGIN = "https://ilwirsports.app";

function isResolvableAppOrigin(origin: string | null | undefined): origin is string {
  if (!origin) return false;
  try {
    const host = new URL(origin).hostname;
    // The id-preview--*.lovable.app build URL is NOT user-resolvable
    // (returns "No Lovable project found"). Never redirect there.
    if (host.startsWith("id-preview--")) return false;
    if (host === "localhost" || host === "127.0.0.1") return false;
    return true;
  } catch {
    return false;
  }
}

function appOrigin(): string {
  const configured = process.env.PUBLIC_APP_ORIGIN;
  if (isResolvableAppOrigin(configured)) return configured!.replace(/\/$/, "");
  try {
    const url = getRequest()?.url;
    const requestOrigin = url ? new URL(url).origin : null;
    if (isResolvableAppOrigin(requestOrigin)) return requestOrigin!;
  } catch {
    /* ignore */
  }
  return CANONICAL_APP_ORIGIN;
}

function todayInSingaporeDateString(now = new Date()): string {
  const parts = new Intl.DateTimeFormat("en", {
    timeZone: "Asia/Singapore",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const part = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return `${part("year")}-${part("month")}-${part("day")}`;
}

async function fetchHitPayRecurringBilling(
  recurringBillingId: string,
  mode: HitpayMode,
): Promise<any> {
  // FR-019-13: a subscription is verified against the environment it was
  // created in, never the ambient one. hitpayHost() and the key must agree
  // with that same mode, or a live key is sent to a sandbox host (or worse).
  const { apiKey } = await resolveHitpayRuntime({ mode });
  const res = await fetch(`${hitpayHost(mode)}/v1/recurring-billing/${recurringBillingId}`, {
    method: "GET",
    headers: {
      Accept: "application/json",
      "X-BUSINESS-API-KEY": apiKey,
      "X-Requested-With": "XMLHttpRequest",
    },
  });
  const text = await res.text();
  let json: any = {};
  try {
    json = text ? JSON.parse(text) : {};
  } catch {
    json = { message: text };
  }
  if (!res.ok) throw new Error(json?.message || "Could not verify membership payment");
  return json;
}

/**
 * FR-019-13 / Phase B correction 6: the mode recorded on a row is the ONLY
 * mode its HitPay calls may use. A NULL is `mode_unknown`, never the ambient
 * HITPAY_MODE. Re-exported from hitpay-mode so callers/tests have one source.
 */
export const storedHitpayMode = requireStoredHitpayMode;

/**
 * Stamp the creating environment on a freshly claimed intent. Idempotent and
 * non-fatal: the intent already exists and checkout must not fail because a
 * label could not be written (the row then reads as mode_unknown, which is the
 * safe direction). Only fills a NULL — a mode already recorded is authoritative.
 */
async function stampIntentPaymentMode(supabaseAdmin: any, intentId: string): Promise<void> {
  const { mode } = await resolveHitpayCurrentMode();
  const { error } = await supabaseAdmin
    .from("membership_billing_intents")
    .update({ payment_mode: mode })
    .eq("id", intentId)
    .is("payment_mode", null);
  if (error) console.warn("[membership payment_mode] intent stamp failed", error.code ?? "", error.message ?? error);
}

/**
 * Carry the intent's recorded mode onto the membership row it activated.
 * Non-fatal. Fills a NULL, and OVERWRITES when the row is bound to this
 * intent's subscription: a membership re-bound to a new subscription after a
 * cutover must follow that subscription's environment, or a later cancel goes
 * to the wrong host.
 */
export async function stampMembershipPaymentMode(
  supabaseAdmin: any,
  userId: string,
  tier: string,
  mode: "sandbox" | "live",
  recurringBillingId?: string | null,
): Promise<string | null> {
  // Returns the failure message (or null). Never throws: on the return page the
  // membership is already active, so a stamp failure must not abort the receipt.
  // A NULL mode fails closed later (held, never settled in the wrong env), but
  // the caller must still be able to RECORD the miss, which a bare warn did not.
  let failure: string | null = null;
  const { error } = await supabaseAdmin
    .from("memberships")
    .update({ payment_mode: mode })
    .eq("user_id", userId)
    .eq("tier", tier)
    .is("payment_mode", null);
  if (error) {
    console.warn("[membership payment_mode] membership stamp failed", error.code ?? "", error.message ?? error);
    failure = `stamp: ${error.code ?? ""} ${error.message ?? String(error)}`.trim();
  }
  const boundId = String(recurringBillingId ?? "").trim();
  if (!boundId) return failure;
  const { error: bindError } = await supabaseAdmin
    .from("memberships")
    .update({ payment_mode: mode })
    .eq("user_id", userId)
    .eq("tier", tier)
    .eq("recurring_billing_id", boundId);
  if (bindError) {
    console.warn("[membership payment_mode] membership re-bind stamp failed", bindError.code ?? "", bindError.message ?? bindError);
    failure = `re-bind: ${bindError.code ?? ""} ${bindError.message ?? String(bindError)}`.trim();
  }
  return failure;
}

function isAllowedHitPayCheckoutHost(host: string, mode: HitpayMode): boolean {
  const normalizedHost = host.toLowerCase();
  const isHitPayDomain =
    normalizedHost === "hit-pay.com" || normalizedHost.endsWith(".hit-pay.com");
  if (isHitPayDomain) return true;
  return mode === "sandbox" && normalizedHost === "hitpay-billing-sandbox.fly.dev";
}

function resolveHitPayCheckoutUrl(response: any, mode: HitpayMode): string {
  const candidates = [response?.checkout_url, response?.payment_url, response?.url].filter(
    (value): value is string => typeof value === "string" && value.length > 0,
  );
  const checkoutUrl = candidates.find((value) => {
    try {
      const url = new URL(value);
      return url.protocol === "https:" && isAllowedHitPayCheckoutHost(url.hostname, mode);
    } catch {
      return false;
    }
  });
  if (!checkoutUrl) throw new Error("Checkout couldn't start — please try again");
  return checkoutUrl;
}

// ---------------------------------------------------------------------------
// Issue #5 / Wave 3.1 — provider-creation lease helpers.
//
// Only the holder of a create_provider lease token may POST HitPay, and the
// POST outcome is CAS-persisted against that token. Anything uncertain goes
// through reference recovery first: list provider subscriptions by the stable
// reference mem_<intentId> and adopt / retry / reconcile — never blind POST.
// ---------------------------------------------------------------------------

type ClaimState = {
  ok: boolean;
  reason?: string;
  state?: string;
  intent_id?: string;
  lease_token?: string | null;
  checkout_url?: string | null;
  sibling_tier?: string;
  sibling_recurring_id?: string;
  period_end?: string;
};

async function claimSlot(
  supabaseAdmin: any,
  args: {
    userId: string; tier: string; cycle: string;
    amountCents: number; currency: string; switchRetiredId?: string | null;
  },
): Promise<ClaimState> {
  const { data, error } = await supabaseAdmin.rpc("claim_membership_checkout_slot", {
    _user_id: args.userId,
    _tier: args.tier,
    _cycle: args.cycle,
    _amount_cents: args.amountCents,
    _currency: args.currency,
    _switch_retired_id: args.switchRetiredId ?? null,
  });
  if (error) throw new Error(error.message);
  return (data ?? { ok: false, reason: "empty_claim" }) as ClaimState;
}

async function resolveCreation(
  supabaseAdmin: any,
  args: {
    intentId: string; token: string; outcome: string;
    recurringId?: string | null; checkoutUrl?: string | null;
  },
): Promise<{ ok: boolean; reason?: string; state?: string; intent_id?: string; lease_token?: string }> {
  const { data, error } = await supabaseAdmin.rpc("resolve_provider_creation", {
    _intent_id: args.intentId,
    _lease_token: args.token,
    _outcome: args.outcome,
    _recurring_id: args.recurringId ?? null,
    _checkout_url: args.checkoutUrl ?? null,
  });
  if (error) throw new Error(error.message);
  return (data ?? { ok: false, reason: "empty_resolve" }) as any;
}

type ProviderSub = {
  id: string;
  reference?: string | null;
  status?: string | null;
  currency?: string | null;
  amount?: unknown;
  customer_email?: string | null;
  url?: string | null;
  checkout_url?: string | null;
};

/**
 * List provider recurring subscriptions by stable reference (P0-4 recovery).
 * FR-019-13: always in the intent's own environment — never the ambient mode.
 */
async function listHitPayRecurringByReference(
  reference: string,
  mode: HitpayMode,
): Promise<ProviderSub[]> {
  const { apiKey } = await resolveHitpayRuntime({ mode });
  const url = `${hitpayHost(mode)}/v1/recurring-billing?reference=${encodeURIComponent(reference)}`;
  const res = await fetch(url, {
    method: "GET",
    headers: {
      Accept: "application/json",
      "X-BUSINESS-API-KEY": apiKey,
      "X-Requested-With": "XMLHttpRequest",
    },
  });
  if (!res.ok) {
    throw new Error(`provider reference lookup failed (${res.status})`);
  }
  const json: any = await res.json().catch(() => ({}));
  const raw: any[] = Array.isArray(json)
    ? json
    : Array.isArray(json?.data)
      ? json.data
      : Array.isArray(json?.recurring_billings)
        ? json.recurring_billings
        : [];
  // If the provider ignores the filter, narrow client-side — never trust a
  // stranger's subscription.
  return raw
    .filter((r) => r && typeof r.id === "string")
    .map((r) => ({
      id: String(r.id),
      reference: r.reference ?? r.merchant_reference ?? null,
      status: r.status ?? null,
      currency: r.currency ?? null,
      amount: r.amount ?? r.plan_amount ?? null,
      customer_email: r.customer_email ?? r.email ?? null,
      url: r.checkout_url ?? r.payment_url ?? r.url ?? null,
      checkout_url: r.checkout_url ?? r.payment_url ?? r.url ?? null,
    }));
}

/**
 * Recovery by reference (P0-4). Called BEFORE any retrying POST and after any
 * uncertain POST outcome. Returns adopt (exactly 1 live match, validated) or
 * post (0 live matches — the winner may attempt creation) or throws
 * reconciliation (>1 matches, or validation failure).
 *
 * P1-4: the zero-match arm additionally records proven-absence provenance
 * (mark_intent_provider_absent, CAS-guarded to the lease token) so a LATER
 * claim may release the lane. Without the mark, an uncertain stale lease
 * holds its lane forever — fail closed, never double-POST. The mark call is
 * best-effort: if it fails (migration not yet applied / lease moved on),
 * recovery still returns post for THIS holder, but the lane-hold persists
 * for the next claimant until provenance lands.
 */
async function recoverByReference(
  supabaseAdmin: any,
  intent: { id: string; user_id: string; tier: string; amount_cents: number; currency: string },
  userEmail: string,
  leaseToken: string | null | undefined,
  mode: "sandbox" | "live",
): Promise<
  | { action: "post" }
  | { action: "adopted"; recurring_id: string; checkout_url: string | null }
> {
  const reference = `mem_${intent.id}`;
  const subs = await listHitPayRecurringByReference(reference, mode);
  const live = subs.filter((s) => {
    const st = String(s.status ?? "").toLowerCase();
    return st !== "cancelled" && st !== "canceled" && st !== "deleted";
  });
  if (live.length === 0) {
    // P1-4 provenance: zero live matches for the stable reference means the
    // uncertain POST provably created nothing. Record it so the lane can
    // release on the next claim; without this mark the lane holds.
    if (leaseToken) {
      try {
        await supabaseAdmin.rpc("mark_intent_provider_absent", {
          _intent_id: intent.id,
          _lease_token: leaseToken,
        });
      } catch {
        // Best-effort provenance: the current holder still proceeds below,
        // but the next claimant holds until provenance lands. Never fail a
        // legitimate checkout because the marker write hiccuped.
      }
    }
    return { action: "post" };
  }
  if (live.length > 1) {
    // DO NOT select randomly. The intent stays leased; every later claim
    // returns recover → recovery → this same refusal until support retires
    // the extras on the dashboard. All provider IDs are preserved below.
    const ids = live.map((s) => s.id).join(",");
    throw new Error(
      `Multiple provider subscriptions found for this checkout (reconciliation required; ids preserved: ${ids}). No new subscription was created.`,
    );
  }
  const sub = live[0];
  // Validate binding where evidence is available — never adopt a stranger.
  if (String(sub.reference ?? "") !== reference) {
    throw new Error(
      "Provider subscription reference mismatch (reconciliation required). No new subscription was created.",
    );
  }
  if (sub.currency && intent.currency &&
      String(sub.currency).toLowerCase() !== String(intent.currency).toLowerCase()) {
    throw new Error(
      "Provider subscription currency mismatch (reconciliation required). No new subscription was created.",
    );
  }
  if (sub.amount !== null && sub.amount !== undefined) {
    try {
      const { parseMajorUnitsToCents } = await import("@/lib/provider-amount-check");
      const subCents = parseMajorUnitsToCents(
        typeof sub.amount === "number" ? String(sub.amount) : (sub.amount as string),
      );
      if (subCents !== Number(intent.amount_cents)) {
        throw new Error(
          "Provider subscription amount mismatch (reconciliation required). No new subscription was created.",
        );
      }
    } catch (e: any) {
      if (String(e?.message ?? "").includes("reconciliation required")) throw e;
      // Unreadable amount: cannot validate, cannot adopt — reconcile.
      throw new Error(
        "Provider subscription amount unreadable (reconciliation required). No new subscription was created.",
      );
    }
  }
  if (sub.customer_email && userEmail &&
      String(sub.customer_email).toLowerCase() !== String(userEmail).toLowerCase()) {
    throw new Error(
      "Provider subscription email mismatch (reconciliation required). No new subscription was created.",
    );
  }
  return { action: "adopted", recurring_id: sub.id, checkout_url: sub.checkout_url ?? sub.url ?? null };
}

export const startMembershipCheckout = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { tier: "plus" | "pro" | "elite"; cycle: "monthly" | "yearly" }) =>
    z.object({ tier: PAID_TIER, cycle: CYCLE }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const { userId, claims } = context as any;
    const { assertCheckoutRailAllowed } = await import("@/lib/payment-rails.server");
    await assertCheckoutRailAllowed({ domain: "memberships", rail: "hitpay", items: [] });
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    // Load price + currency + (optional) HitPay plan id from tier catalog
    const { data: tierRow, error: tErr } = await supabaseAdmin
      .from("membership_tiers")
      .select(
        "price_monthly_cents, price_yearly_cents, currency, active, hitpay_plan_monthly_id, hitpay_plan_yearly_id",
      )
      .eq("tier", data.tier)
      .maybeSingle();
    if (tErr) throw new Error(tErr.message);
    if (!tierRow || !tierRow.active) throw new Error("Tier not available");

    const amountCents =
      data.cycle === "yearly" ? tierRow.price_yearly_cents : tierRow.price_monthly_cents;
    if (!amountCents || amountCents <= 0) throw new Error("Invalid tier price");

    const planId =
      data.cycle === "yearly"
        ? (tierRow as any).hitpay_plan_yearly_id
        : (tierRow as any).hitpay_plan_monthly_id;
    // 021 T051 / FR-032: checkout needs a recurring rail, either the HitPay plan or the ad-hoc amount.
    // A plan-less tier with a valid amount is still a rail; only "none" fails closed.
    if (recurringRailFor({ planId, amountCents }) === "none") {
      throw new Error("No recurring rail for this tier");
    }

    // Need an email to create a HitPay recurring subscription
    const email =
      (claims?.email as string | undefined) ??
      (await supabaseAdmin.auth.admin.getUserById(userId)).data.user?.email ??
      "";
    if (!email) throw new Error("Email required to start subscription");

    // Issue #5 / Wave 3.1 — provider-creation lease. The claim RPC (per-USER
    // advisory lock) is the ONLY path to a provider POST and returns exactly
    // one state: already_subscribed | switch_required | reconciliation |
    // ready | in_progress | create_provider(+token) | recover(+token).
    // Only create_provider (or a recovered-then-released lease) may POST.
    const claimArgs = {
      userId: userId as string,
      tier: data.tier as string,
      cycle: data.cycle as string,
      amountCents,
      currency: tierRow.currency ?? "MYR",
    };
    let claim = await claimSlot(supabaseAdmin, claimArgs);
    // Switch path: the claim refuses with ok:false + switch_required while
    // another ACTIVE provider subscription exists for this user. Retire it
    // provider-side FIRST, then re-claim with proof. A failed provider
    // cancel aborts everything (no new subscription, old access unchanged).
    // already_subscribed is terminal (never auto-cancel a live subscription).
    for (let round = 0; !claim.ok && claim.reason === "switch_required"; round++) {
      if (round > 1) throw new Error("Could not start membership checkout: switch did not converge");
      const sibId = String((claim as any).sibling_recurring_id ?? "");
      const sibTier = String((claim as any).sibling_tier ?? "membership");
      if (!sibId) throw new Error("Could not start membership checkout: switch_required without sibling");
      // FR-019-13: retire the sibling in the environment it was created in.
      const { data: sibMem } = await supabaseAdmin
        .from("memberships")
        .select("user_id, tier, payment_mode")
        .eq("user_id", userId)
        .eq("tier", sibTier as "plus" | "pro" | "elite")
        .maybeSingle();
      const retired = await hitpayCancelRecurring(sibId, (sibMem as any)?.payment_mode ?? null);
      if (!retired) {
        throw new Error(
          `Could not retire your existing ${sibTier} subscription at the provider (reconciliation required). No new subscription was created and your ${sibTier} access is unchanged.`,
        );
      }
      // Provider says gone: flip local state (perks run to period_end) and
      // retire the ledger row, then re-claim with proof of retirement.
      if (sibMem) {
        await supabaseAdmin
          .from("memberships")
          .update({ cancel_at_period_end: true })
          .eq("user_id", userId)
          .eq("tier", sibTier as "plus" | "pro" | "elite");
      }
      const { data: retireResult, error: retireError } = await supabaseAdmin.rpc(
        "retire_membership_provider_subscription",
        {
          _user_id: userId,
          _recurring_id: sibId,
          _note: `retired by tier switch to ${data.tier}`,
        },
      );
      if (retireError || !(retireResult as any)?.ok) {
        throw new Error(
          `Provider subscription was cancelled, but the local membership ledger could not be retired (reconciliation required). No new subscription was created.`,
        );
      }
      claim = await claimSlot(supabaseAdmin, { ...claimArgs, switchRetiredId: sibId });
    }
    if (!claim.ok) {
      const reason = String(claim.reason ?? "unknown");
      if (reason === "already_subscribed") {
        throw new Error(
          "You already have an active subscription for this tier. Manage or cancel it before starting a new one.",
        );
      }
      throw new Error(`Could not start membership checkout: ${reason}`);
    }

    const loadIntent = async (intentId: string) => {
      const { data: row, error } = await supabaseAdmin
        .from("membership_billing_intents")
        .select("id, user_id, tier, cycle, amount_cents, currency, provider_ref, recurring_billing_id, checkout_url, status, payment_mode")
        .eq("id", intentId)
        .maybeSingle();
      if (error || !row) throw new Error(error?.message ?? "Checkout slot claimed but intent missing");
      return row as any;
    };

    // FR-019-13: bind the claimed intent to the environment it was created in,
    // and never let an intent from the OTHER environment be reused. The stamp
    // only fills a NULL, so a re-claimed intent created before a cutover (or
    // backfilled 'sandbox') keeps its old mode — reusing it would return a
    // sandbox checkout URL in live mode, or POST a live subscription against a
    // sandbox-stamped intent. Such an intent is retired and a fresh one claimed.
    const settleClaimMode = async (c: ClaimState): Promise<ClaimState> => {
      for (let round = 0; ; round++) {
        if (!c.ok || !c.intent_id) return c;
        if (c.state !== "ready" && c.state !== "create_provider" && c.state !== "recover") return c;
        await stampIntentPaymentMode(supabaseAdmin, String(c.intent_id));
        const row = await loadIntent(String(c.intent_id));
        const intentMode = storedHitpayMode(row.payment_mode);
        const currentMode = (await resolveHitpayCurrentMode()).mode;
        if (intentMode === currentMode) return c;
        if (round >= 2) {
          throw new Error("Could not start membership checkout: payment environment did not converge (reconciliation required)");
        }
        await retireOtherModeIntent(row, intentMode, c);
        c = await claimSlot(supabaseAdmin, claimArgs);
      }
    };

    const retireOtherModeIntent = async (row: any, intentMode: "sandbox" | "live", c: ClaimState) => {
      const reference = `mem_${row.id}`;
      if (c.state !== "ready") {
        // A (re-)leased intent's earlier POST outcome may be unknown. Ask its OWN
        // environment; anything live there needs a human, never a guess.
        const subs = await listHitPayRecurringByReference(reference, intentMode);
        const live = subs.filter((s) => !["cancelled", "canceled", "deleted"].includes(String(s.status ?? "").toLowerCase()));
        if (live.length > 0) {
          throw new Error(
            `A ${intentMode} checkout for this plan is still open at the provider (reconciliation required; ids preserved: ${live.map((s) => s.id).join(",")}). No new subscription was created.`,
          );
        }
      }
      const recurringId = String(row.recurring_billing_id ?? row.provider_ref ?? "").trim();
      if (c.state === "ready" && recurringId) {
        // Retire the unpaid other-environment subscription in ITS environment
        // before abandoning the intent, or its ledger row stays 'active' and
        // the next claim mistakes it for a sibling to switch away from.
        const cancelled = await hitpayCancelRecurring(recurringId, intentMode);
        if (!cancelled) {
          throw new Error(
            `Could not retire the earlier ${intentMode} checkout at the provider (reconciliation required). No new subscription was created.`,
          );
        }
        const { error: retireError } = await supabaseAdmin.rpc("retire_membership_provider_subscription", {
          _user_id: row.user_id,
          _recurring_id: recurringId,
          _note: `retired: ${intentMode} checkout abandoned after switch to ${(await resolveHitpayCurrentMode()).mode}`,
        });
        if (retireError) {
          throw new Error(
            `The earlier ${intentMode} checkout was cancelled, but its ledger row could not be retired (reconciliation required). No new subscription was created.`,
          );
        }
      }
      const { data: abandoned, error: abandonError } = await supabaseAdmin
        .from("membership_billing_intents")
        .update({ status: "abandoned", provider_creation_state: "failed" })
        .eq("id", row.id)
        .neq("status", "completed")
        .select("id")
        .maybeSingle();
      if (abandonError || !abandoned) {
        throw new Error(
          `Could not retire the earlier ${intentMode} checkout intent (reconciliation required): ${abandonError?.message ?? "intent already completed"}`,
        );
      }
    };

    claim = await settleClaimMode(claim);
    if (!claim.ok) {
      throw new Error(`Could not start membership checkout: ${String(claim.reason ?? "unknown")}`);
    }

    /** The mode a held intent's HitPay calls must use — its own, and only if current. */
    const intentModeFor = async (intentRow: any): Promise<HitpayMode> => {
      const mode = storedHitpayMode(intentRow.payment_mode);
      const current = (await resolveHitpayCurrentMode()).mode;
      if (mode !== current) {
        throw new Error(
          `mode_mismatch: this checkout was started in ${mode} but payments are now ${current}. Please start checkout again.`,
        );
      }
      return mode;
    };

    // READY: a provider subscription + checkout URL already exist — followers
    // reuse them (scenario 6). Never POST again.
    if (claim.state === "ready") {
      const row = await loadIntent(claim.intent_id as string);
      await intentModeFor(row);
      if (!row.checkout_url) throw new Error("Checkout is ready but the payment page is missing (reconciliation required)");
      return {
        intent_id: row.id as string,
        url: row.checkout_url as string,
        provider_ref: (row.provider_ref ?? row.recurring_billing_id) as string,
        recurring_billing_id: (row.recurring_billing_id ?? row.provider_ref) as string,
      };
    }

    // IN_PROGRESS: another caller holds a fresh lease. Poll briefly (bounded),
    // then tell the client to retry — never POST from a follower.
    if (claim.state === "in_progress") {
      for (let i = 0; i < 4; i++) {
        await new Promise((r) => setTimeout(r, 2000));
        const again = await claimSlot(supabaseAdmin, claimArgs);
        if (again.ok && again.state === "ready") {
          const row = await loadIntent(again.intent_id as string);
          // An other-environment URL is never handed out; the client's retry
          // goes through settleClaimMode, which retires it.
          if ((row.payment_mode ?? null) !== (await resolveHitpayCurrentMode()).mode) break;
          if (row.checkout_url) {
            return {
              intent_id: row.id as string,
              url: row.checkout_url as string,
              provider_ref: (row.provider_ref ?? row.recurring_billing_id) as string,
              recurring_billing_id: (row.recurring_billing_id ?? row.provider_ref) as string,
            };
          }
        }
        if (!again.ok || (again.state !== "in_progress" && again.state !== "ready")) break;
      }
      return { intent_id: claim.intent_id as string, state: "in_progress", url: null as string | null };
    }

    // Shared POST + persist routine. Called ONLY with a held lease token.
    // Every uncertain outcome goes through reference recovery first.
    const postWithToken = async (intentRow: any, token: string, isRetry: boolean) => {
      // FR-019-13: the subscription is created in the intent's own recorded
      // environment (verified equal to the current one), never the ambient.
      const intentMode = await intentModeFor(intentRow);
      const { apiKey } = await resolveHitpayRuntime({ mode: intentMode });
      const origin = appOrigin();
      const reference = `mem_${intentRow.id}`;
      const startDate = todayInSingaporeDateString();
      const payload: Record<string, string | number | null | string[]> = {
        name: `ILWIR ${data.tier.toUpperCase()} (${data.cycle})`,
        customer_email: email.trim().toLowerCase(),
        currency: tierRow.currency ?? "MYR",
        reference,
        start_date: startDate,
        redirect_url: `${origin}/membership/success?intent=${intentRow.id}`,
        webhook: `${origin}/api/public/webhooks/hitpay`,
        payment_methods: ["card"],
        save_card: "false",
        save_payment_method: "false",
        send_email: "false",
      };
      if (planId) {
        payload.plan_id = String(planId);
      } else {
        payload.plan_id = null;
        payload.amount = Number((amountCents / 100).toFixed(2));
        payload.cycle = data.cycle === "yearly" ? "yearly" : "monthly";
      }
      if (process.env.HITPAY_DEBUG === "true") {
        console.info("[hitpay-membership-debug] request",
          JSON.stringify({ endpoint: `${hitpayHost(intentMode)}/v1/recurring-billing`, lease: isRetry ? "retry" : "first", body: redactHitpayBody(payload) }));
      }
      let json: any = {};
      let postOk = false;
      try {
        const res = await fetch(`${hitpayHost(intentMode)}/v1/recurring-billing`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-BUSINESS-API-KEY": apiKey,
            "X-Requested-With": "XMLHttpRequest",
          },
          body: JSON.stringify(payload),
        });
        const responseText = await res.text();
        if (process.env.HITPAY_DEBUG === "true") {
          let parsedBody: unknown = responseText;
          try { parsedBody = responseText ? JSON.parse(responseText) : {}; } catch { parsedBody = responseText; /* debug log only: a non-JSON body is logged raw; the real response is validated below */ }
          console.info("[hitpay-membership-debug] response",
            JSON.stringify({ status: res.status, ok: res.ok, body: redactHitpayBody(parsedBody) }));
        }
        try {
          json = responseText ? JSON.parse(responseText) : {};
        } catch {
          json = { message: responseText };
        }
        postOk = res.ok;
      } catch (e: any) {
        // Network throw / timeout: outcome UNKNOWN — recover by reference,
        // never blind POST, never mark failed (failure is unproven).
        return recoverAfterUncertain(intentRow, token);
      }
      if (!postOk) {
        // Deterministic provider refusal (4xx/5xx with a body): no
        // subscription was created. Mark failed so the next claim retries
        // the SAME intent with a fresh lease (no intent sprawl).
        await resolveCreation(supabaseAdmin, {
          intentId: intentRow.id, token, outcome: "failed",
        }).catch(() => undefined);
        throw new Error(json?.message || "Failed to start membership subscription");
      }
      let checkoutUrl: string | null = null;
      try {
        checkoutUrl = resolveHitPayCheckoutUrl(json, intentMode);
      } catch {
        checkoutUrl = null;
      }
      if (!json?.id || !checkoutUrl) {
        // Success-ish but unusable reference: recover by reference instead
        // of failing blind or POSTing again.
        return recoverAfterUncertain(intentRow, token);
      }
      // CAS-persist against the lease token. A mismatch means another caller
      // won — recover by reference, never treat this POST as canonical.
      const resolved = await resolveCreation(supabaseAdmin, {
        intentId: intentRow.id, token, outcome: "created",
        recurringId: json.id as string, checkoutUrl,
      });
      if (!resolved.ok) {
        return recoverAfterUncertain(intentRow, token);
      }
      return {
        intent_id: intentRow.id as string,
        url: checkoutUrl,
        provider_ref: json.id as string,
        recurring_billing_id: json.id as string,
      };
    };

    // Reference recovery shared by stale leases and uncertain POST outcomes.
    // 0 matches → the caller may POST iff it holds (or re-leases) the lease.
    // 1 match → validate + adopt via CAS (zero new POSTs).
    // >1 → reconciliation, zero new POSTs.
    const recoverAfterUncertain = async (intentRow: any, token: string | null): Promise<any> => {
      const rec = await recoverByReference(supabaseAdmin, {
        id: intentRow.id,
        user_id: intentRow.user_id,
        tier: intentRow.tier,
        amount_cents: Number(intentRow.amount_cents),
        currency: String(intentRow.currency ?? "MYR"),
      }, email, token, await intentModeFor(intentRow));
      if (rec.action === "post") {
        // Re-lease the stale lease (CAS: only a stale lease re-leases, and
        // only the stale holder's token matches). Fresh token, then POST.
        if (!token) throw new Error("Checkout recovery needs a fresh attempt — please try again");
        const re = await resolveCreation(supabaseAdmin, {
          intentId: intentRow.id, token, outcome: "re_lease",
        });
        if (!re.ok) {
          throw new Error("Checkout was claimed by another attempt — please try again");
        }
        return { __repostWithToken: (re as any).lease_token as string };
      }
      // Adopted: CAS-persist the recovered subscription. If the lease moved
      // on (another caller won), the resolve fails and we surface
      // reconciliation instead of double-adopting.
      if (token) {
        const adopted = await resolveCreation(supabaseAdmin, {
          intentId: intentRow.id, token, outcome: "recovered",
          recurringId: rec.recurring_id, checkoutUrl: rec.checkout_url,
        });
        if (!adopted.ok) {
          throw new Error("Checkout was claimed by another attempt (reconciliation required). No new subscription was created.");
        }
      }
      return {
        intent_id: intentRow.id as string,
        url: rec.checkout_url,
        provider_ref: rec.recurring_id,
        recurring_billing_id: rec.recurring_id,
        recovered: true,
      };
    };

    // RECOVER: stale lease. Reference recovery decides; blind POST forbidden.
    if (claim.state === "recover") {
      const intentRow = await loadIntent(claim.intent_id as string);
      const out: any = await recoverAfterUncertain(intentRow, (claim as any).lease_token ?? null);
      if (out && out.__repostWithToken) {
        return postWithToken(intentRow, out.__repostWithToken, true);
      }
      if (!out.url) throw new Error("Recovered subscription has no payment page (reconciliation required)");
      return out;
    }

    // CREATE_PROVIDER: only this caller may POST.
    if (claim.state === "create_provider") {
      const intentRow = await loadIntent(claim.intent_id as string);
      const out: any = await postWithToken(intentRow, String((claim as any).lease_token ?? ""), false);
      if (out && out.__repostWithToken) {
        return postWithToken(intentRow, out.__repostWithToken, true);
      }
      return out;
    }

    throw new Error(`Could not start membership checkout: unexpected claim state ${(claim as any).state}`);
  });

export const submitMembershipDuitnowReceipt = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { tier: "plus" | "pro" | "elite"; cycle: "yearly"; receipt_ref?: string }) =>
    z
      .object({
        tier: PAID_TIER,
        cycle: z.literal("yearly"),
        receipt_ref: z.string().max(200).optional(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { userId } = context as any;
    // Spec 028 A1/A2 (D8, D9, FR-028-109): memberships are locked to HitPay only.
    // Existing pre-M4 intents remain reviewable via approveMembershipIntent, but no new manual membership receipts are permitted.
    const { assertCheckoutRailAllowed } = await import("@/lib/payment-rails.server");
    await assertCheckoutRailAllowed({ domain: "memberships", rail: "duitnow", items: [] });
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { data: tierRow } = await supabaseAdmin
      .from("membership_tiers")
      .select("price_yearly_cents, currency, active")
      .eq("tier", data.tier)
      .maybeSingle();
    if (!tierRow?.active) throw new Error("Tier not available");

    const { data: intent, error } = await supabaseAdmin
      .from("membership_billing_intents")
      .insert({
        user_id: userId,
        tier: data.tier,
        cycle: "yearly",
        provider: "manual",
        amount_cents: tierRow.price_yearly_cents,
        currency: tierRow.currency ?? "MYR",
        status: "pending",
        provider_ref: data.receipt_ref ?? null,
      })
      .select("id")
      .single();
    if (error) throw new Error(error.message);

    // Notify admins (best effort)
    try {
      const { data: admins } = await supabaseAdmin
        .from("user_roles")
        .select("user_id, role")
        .in("role", ADMIN_AUTHORITY_ROLES);
      for (const userId of dedupeAdminRecipients((admins ?? []) as Array<{ user_id: string; role: string }>)) {
        await supabaseAdmin.rpc("create_notification", {
          _user_id: userId,
          _type: "payment_to_review",
          _title: "DuitNow membership receipt to review",
          _body: `User submitted a ${data.tier} yearly receipt.`,
          _link: "/admin/memberships",
        });
      }
    } catch {}

    return { intent_id: intent.id as string };
  });

export const approveMembershipIntent = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { intent_id: string }) => z.object({ intent_id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as any;
    const { data: isAdmin } = await supabase.rpc("has_role", {
      _user_id: userId,
      _role: "admin",
    });
    if (!isAdmin) throw new Error("Forbidden");

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: intent, error } = await supabaseAdmin
      .from("membership_billing_intents")
      .select("*")
      .eq("id", data.intent_id)
      .maybeSingle();
    if (error || !intent) throw new Error("Intent not found");
    if (intent.status === "completed") return { ok: true, duplicate: true };
    // This action is the manual DuitNow approval rail. A HitPay intent must
    // only become active after the signed provider webhook verifies the money;
    // approving it here would bypass amount verification and create a second,
    // differently-keyed membership event for the same purchase.
    if (intent.provider !== "manual") {
      throw new Error("Only manual DuitNow membership intents can be approved here.");
    }

    const eventId = `manual:${intent.id}`;
    const { data: rpcResult, error: rErr } = await supabaseAdmin.rpc("apply_membership_event", {
      _event_id: eventId,
      _event_type: "manual_approve",
      _user_id: intent.user_id,
      _tier: intent.tier as MembershipTier,
      _cycle: intent.cycle,
      _status: "active",
      _provider: intent.provider,
      _provider_ref: intent.provider_ref ?? eventId,
      _payload: { source: "admin", approver: userId },
    });
    if (rErr || !rpcResult || (rpcResult as any).ok !== true) {
      throw new Error(`membership event RPC failed: ${rErr?.message ?? "no successful result"}`);
    }

    const { data: intentUpdate, error: intentUpdateError } = await supabaseAdmin
      .from("membership_billing_intents")
      .update({ status: "completed" })
      .eq("id", intent.id)
      .select("id")
      .maybeSingle();
    if (intentUpdateError || !intentUpdate) {
      throw new Error(`membership intent completion update failed: ${intentUpdateError?.message ?? "no intent row"}`);
    }

    try {
      const { sendMembershipReceipt } = await import("@/lib/membership-emails.server");
      await sendMembershipReceipt({
        userId: intent.user_id,
        tier: intent.tier as string,
        eventId,
        isRenewal: false,
      });
    } catch (e) {
      console.warn("[mem-receipt] manual send failed", (e as Error)?.message);
    }

    return { ok: true };
  });

export type MembershipReturnAmountVerdict =
  | { state: "match"; amountCents: number; currency: string }
  | { state: "absent"; detail: string }
  | { state: "mismatch"; detail: string };

function parseMembershipProviderAmount(raw: unknown): number | null {
  if (typeof raw === "string") return parseMajorUnitsToCents(raw);
  if (typeof raw !== "number" || !Number.isFinite(raw) || raw < 0) return null;

  // HitPay's recurring-billing API documents amount/price as major-unit JSON
  // numbers. Accept at most two decimal places without trusting a float that
  // would round a malformed value such as 29.005 into a different price.
  const scaled = raw * 100;
  const rounded = Math.round(scaled);
  if (Math.abs(scaled - rounded) > 1e-8 || !Number.isSafeInteger(rounded)) return null;
  return rounded;
}

/**
 * Fail-closed amount check for the membership checkout RETURN path.
 *
 * The return endpoint already verifies (server-side, via HitPay GET) that the
 * subscription is active AND bound to this intent's reference. This adds the
 * missing money comparison: when the provider response carries a readable
 * amount/currency and the intent carries an expected amount, they must agree;
 * a positive mismatch refuses activation. Some valid recurring-billing
 * responses omit amount/currency, so absence is retained in the audit payload
 * but does not override an active, intent-bound provider subscription.
 *
 * A MISMATCH is payment evidence that contradicts the intent and must fail
 * closed. ABSENT means the provider supplied no comparable field; the caller
 * may proceed only after its independent provider-status/reference checks.
 *
 * Pure: same (billing, intent) → same verdict, no I/O.
 */
export function verifyMembershipReturnAmount(
  billing: Record<string, unknown> | null | undefined,
  intent: { amount_cents?: number | null; currency?: string | null },
): MembershipReturnAmountVerdict {
  const expectedCents = intent?.amount_cents ?? null;
  const expectedCurrency = (intent?.currency ?? "").trim().toUpperCase();
  if (!Number.isSafeInteger(expectedCents) || (expectedCents as number) <= 0 || !expectedCurrency) {
    return { state: "absent", detail: "intent carries no comparable total" };
  }
  const b = (billing ?? {}) as Record<string, unknown>;
  // `total_charge` is cumulative subscription history (and can be zero on a
  // newly-created billing), not the configured per-cycle price. Compare the
  // documented recurring amount first, with price as the provider's legacy
  // alias. Keep total_charge only as a legacy fallback for older response
  // shapes that omit both per-cycle fields.
  const rawAmount =
    b.amount ??
    b.price ??
    (typeof b.total_charge === "string" ? b.total_charge : null) ??
    (typeof b.charged_amount === "string" ? b.charged_amount : null);
  const rawCurrency = b.currency ?? b.plan_currency ?? null;
  const reportedCents = parseMembershipProviderAmount(rawAmount);
  const reportedCurrency =
    typeof rawCurrency === "string" ? rawCurrency.trim().toUpperCase() : "";
  if (reportedCents === null || !reportedCurrency) {
    return { state: "absent", detail: "provider response carried no comparable amount" };
  }
  if (reportedCurrency !== expectedCurrency || reportedCents !== expectedCents) {
    return {
      state: "mismatch",
      detail: `provider reported ${reportedCurrency} ${(reportedCents / 100).toFixed(2)} but the intent total is ${expectedCurrency} ${((expectedCents as number) / 100).toFixed(2)}`,
    };
  }
  return { state: "match", amountCents: reportedCents, currency: expectedCurrency };
}

export const confirmMembershipCheckoutReturn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { intent_id: string; status?: string; reference?: string }) =>
    z
      .object({
        intent_id: z.string().uuid(),
        status: z.string().max(40).optional(),
        reference: z.string().max(255).optional(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { userId } = context as any;
    const normalizedStatus = (data.status ?? "").toLowerCase();
    if (normalizedStatus !== "active" && normalizedStatus !== "completed") {
      throw new Error("Membership checkout was not completed");
    }

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: intent, error } = await supabaseAdmin
      .from("membership_billing_intents")
      .select("*")
      .eq("id", data.intent_id)
      .eq("user_id", userId)
      .maybeSingle();
    if (error || !intent) throw new Error("Membership checkout not found");

    // The browser's return query is not provider authority and may contain the
    // merchant reference (`mem_<intent>`) rather than the subscription id.
    // Checkout persisted the recurring-billing id before redirecting, so use
    // only that server-held identifier for the provider verification request.
    const recurringId = intent.recurring_billing_id ?? intent.provider_ref;
    if (!recurringId) throw new Error("Membership checkout is still syncing");
    // FR-019-13: verify against the environment the intent was created in.
    const recordMode = storedHitpayMode((intent as any).payment_mode);
    const billing = await fetchHitPayRecurringBilling(recurringId, recordMode);
    const billingStatus = String(billing?.status ?? "").toLowerCase();
    const billingReference = String(billing?.reference ?? "");
    const expectedReference = `mem_${intent.id}`;
    if (billingReference !== expectedReference) {
      throw new Error("Membership checkout reference mismatch");
    }
    if (billingStatus !== "active" && billingStatus !== "completed") {
      throw new Error("Membership checkout is still syncing");
    }
    // Fail closed on positive evidence of wrong money: when the provider
    // response carries a readable amount AND the intent carries an expected
    // total, they must agree. Absent evidence does not refuse (see
    // verifyMembershipReturnAmount) — the raw figure is snapshotted below.
    const amountVerdict = verifyMembershipReturnAmount(billing, {
      amount_cents: intent.amount_cents,
      currency: intent.currency,
    });
    if (amountVerdict.state === "mismatch") {
      throw new Error(`Membership checkout amount mismatch: ${amountVerdict.detail}`);
    }

    // The success webhook and authenticated return page can both observe the
    // same initial activation. Share one idempotency key for that event; a
    // renewal remains keyed to its provider delivery.
    const eventId = `hitpay:membership-initial:${intent.id}`;
    const { data: rpcResult, error: rErr } = await supabaseAdmin.rpc("apply_membership_event", {
      _event_id: eventId,
      _event_type: "return_verified",
      _user_id: intent.user_id,
      _tier: intent.tier as MembershipTier,
      _cycle: intent.cycle,
      _status: "active",
      _provider: "hitpay",
      _provider_ref: recurringId,
      _recurring_id: recurringId,
      _payload: {
        source: "hitpay_return_verified",
        status: normalizedStatus,
        reference: data.reference ?? null,
        hitpay_status: billingStatus,
        total_charge: billing?.total_charge ?? null,
        payment_provider_charge_method: billing?.payment_provider_charge_method ?? null,
        amount_check: amountVerdict.state,
        amount_check_detail:
          amountVerdict.state === "match"
            ? `match ${amountVerdict.currency} ${(amountVerdict.amountCents / 100).toFixed(2)}`
            : amountVerdict.detail,
      },
    });
    if (rErr || !rpcResult || (rpcResult as any).ok !== true) {
      throw new Error(`membership return RPC failed: ${rErr?.message ?? "no successful result"}`);
    }
    // MEM-01: `skipped` (e.g. 'superseded') means the paid charge did NOT
    // grant entitlement. A duplicate (webhook got there first) is success
    // only when the entitlement is actually live. Otherwise: no completion,
    // no receipt, and a non-success answer so the page never says "active".
    const skipped = (rpcResult as any).skipped;
    let notApplied = !!skipped;
    if (!notApplied && (rpcResult as any).duplicate === true) {
      const { data: live, error: liveError } = await supabaseAdmin
        .from("memberships")
        .select("status, period_end")
        .eq("user_id", intent.user_id)
        .eq("tier", intent.tier)
        .maybeSingle();
      if (liveError) throw new Error("Membership checkout is still syncing");
      notApplied = !(live && live.status === "active" && live.period_end &&
        Date.parse(String(live.period_end)) > Date.now());
    }
    if (notApplied) {
      const { reportServerError } = await import("@/lib/error-reporter.server");
      await reportServerError({
        source: "membership.return",
        message: `membership return not applied (${skipped ? `skipped:${String(skipped)}` : "duplicate_without_live_entitlement"})`,
        context: { intent_id: intent.id, tier: intent.tier },
      });
      return { ok: false as const, tier: null, reason: "not_applied" as const };
    }

    const { data: intentUpdate, error: intentUpdateError } = await supabaseAdmin
      .from("membership_billing_intents")
      .update({
        status: "completed",
        provider_ref: recurringId,
        recurring_billing_id: recurringId,
      })
      .eq("id", intent.id)
      .select("id")
      .maybeSingle();
    if (intentUpdateError || !intentUpdate) {
      throw new Error(`membership intent completion update failed: ${intentUpdateError?.message ?? "no intent row"}`);
    }

    // Adopt the canonical binding only when the row has none (first
    // activation wins — Issue #5). Never overwrite: a later return must not
    // float the binding to a different subscription.
    if (recurringId) {
      const { error: membershipUpdateError } = await supabaseAdmin
        .from("memberships")
        .update({ recurring_billing_id: recurringId })
        .eq("user_id", intent.user_id)
        .eq("tier", intent.tier)
        .is("recurring_billing_id", null);
      if (membershipUpdateError) {
        throw new Error(`membership recurring id adopt failed: ${membershipUpdateError.message}`);
      }
    }

    // Carry the intent's environment onto the membership so a later
    // cancel/renewal reads the record's own mode (FR-019-13).
    await stampMembershipPaymentMode(supabaseAdmin, intent.user_id, intent.tier as string, recordMode, recurringId);

    try {
      const { sendMembershipReceipt } = await import("@/lib/membership-emails.server");
      await sendMembershipReceipt({
        userId: intent.user_id,
        tier: intent.tier as string,
        eventId,
        isRenewal: false,
      });
    } catch (e) {
      console.warn("[mem-receipt] return send failed", (e as Error)?.message);
    }

    return { ok: true, tier: intent.tier as MembershipTier };
  });

/**
 * Cancel a HitPay recurring subscription on the provider side. Called by
 * `cancelMyAutoRenew` after the DB flip so the customer is not charged
 * again. Idempotent — missing/unknown subscription is treated as success.
 */
/**
 * Resolve the environment a subscription was created in from the membership
 * row itself. Used when a caller holds only the recurring id (the admin and
 * lifecycle cancel paths), so EVERY cancel is bound to the record's mode even
 * though those call sites are not mode-aware. A missing row or a NULL mode is
 * mode_unknown — never the ambient HITPAY_MODE.
 */
export async function lookupMembershipPaymentMode(recurringBillingId: string): Promise<"sandbox" | "live"> {
  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const recorded = (raw: unknown): "sandbox" | "live" | null => {
      const m = String(raw ?? "").trim().toLowerCase();
      return m === "live" || m === "sandbox" ? m : null;
    };
    // 1. The membership row (stamped by the return page and the webhook).
    const { data: mem } = await supabaseAdmin
      .from("memberships")
      .select("payment_mode, user_id, tier")
      .eq("recurring_billing_id", recurringBillingId)
      .limit(1)
      .maybeSingle();
    const fromMembership = recorded((mem as any)?.payment_mode);
    if (fromMembership) return fromMembership;
    // 2. The intent that created this exact subscription. A webhook-only
    //    activation (customer never reached the return page) used to leave
    //    memberships.payment_mode NULL, and cancel then failed mode_unknown.
    const { data: intentRows } = await supabaseAdmin
      .from("membership_billing_intents")
      .select("payment_mode")
      .eq("recurring_billing_id", recurringBillingId)
      .order("created_at", { ascending: false })
      .limit(1);
    const fromIntent = recorded(((intentRows ?? []) as any[])[0]?.payment_mode);
    if (fromIntent) return fromIntent;
    // 3. The provider-subscription ledger names the intent that created it.
    const { data: ledger } = await supabaseAdmin
      .from("membership_provider_subscriptions")
      .select("intent_id, user_id, tier")
      .eq("recurring_billing_id", recurringBillingId)
      .limit(1)
      .maybeSingle();
    const ledgerIntentId = (ledger as any)?.intent_id;
    if (ledgerIntentId) {
      const { data: ledgerIntent } = await supabaseAdmin
        .from("membership_billing_intents")
        .select("payment_mode")
        .eq("id", ledgerIntentId)
        .maybeSingle();
      const fromLedger = recorded((ledgerIntent as any)?.payment_mode);
      if (fromLedger) return fromLedger;
    }
    // 4. Newest intent for the same user+tier that is bound to THIS id via
    //    provider_ref (older rows stored the subscription id there).
    const userId = (mem as any)?.user_id ?? (ledger as any)?.user_id;
    const tier = (mem as any)?.tier ?? (ledger as any)?.tier;
    if (userId && tier) {
      const { data: byUser } = await supabaseAdmin
        .from("membership_billing_intents")
        .select("payment_mode")
        .eq("user_id", userId)
        .eq("tier", tier)
        .eq("provider_ref", recurringBillingId)
        .order("created_at", { ascending: false })
        .limit(1);
      const fromUser = recorded(((byUser ?? []) as any[])[0]?.payment_mode);
      if (fromUser) return fromUser;
    }
    return requireStoredHitpayMode(null);
  } catch (e) {
    if (e instanceof Error && e.message.startsWith("mode_unknown")) throw e;
    throw new Error(
      "mode_unknown: could not read this subscription's payment environment; refusing to cancel against the ambient mode.",
    );
  }
}

export async function hitpayCancelRecurring(
  recurringBillingId: string,
  storedMode?: "sandbox" | "live" | null,
): Promise<boolean> {
  // This used to `return false` when HitPay was not configured, and all three
  // callers discarded the return value and answered {ok:true}. So a customer
  // who cancelled auto-renew was told it was done, the DB flipped, HitPay was
  // never told, and the charges continued. Missing configuration is not a
  // quiet "no" — it is the one case where the caller most needs to hear that
  // nothing was cancelled.
  //
  // FR-019-13: the subscription lives in the environment it was created in.
  // Callers that hold the record pass its payment_mode; a NULL is
  // mode_unknown (never the ambient value). A caller that holds only the
  // recurring id (the admin/lifecycle paths) gets the mode read from the
  // membership row — still never the ambient one.
  const mode = storedMode === undefined
    ? await lookupMembershipPaymentMode(recurringBillingId)
    : requireStoredHitpayMode(storedMode);
  const { apiKey } = await resolveHitpayRuntime({ mode });
  const res = await fetch(`${hitpayHost(mode)}/v1/recurring-billing/${recurringBillingId}`, {
    method: "DELETE",
    headers: {
      "X-BUSINESS-API-KEY": apiKey,
      "X-Requested-With": "XMLHttpRequest",
    },
  });
  if (res.ok) return true;
  if (res.status === 404) {
    // "Already gone" is proof only when we asked the environment the
    // subscription was created in — and we always do: `mode` is the record's
    // own stored mode (never the ambient one), and the host and key above are
    // both derived from it. So a 404 here comes from the subscription's own
    // environment and means it no longer exists there, even if the app has
    // since been switched to the other mode.
    return true;
  }
  return false;
}
