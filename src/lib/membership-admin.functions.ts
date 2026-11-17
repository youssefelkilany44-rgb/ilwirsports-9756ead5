/**
 * MEM-4 — Admin console server fns for memberships.
 * All operations re-validate admin role server-side via has_role().
 * All writes are routed through SECURITY DEFINER RPCs (audited).
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { reportNonFatalPaymentStep } from "@/lib/payment-audit.server";

/**
 * Parse `input` against `schema`. On failure, log a structured line and throw
 * a friendly Error so the client gets a toast instead of a blank screen from
 * the raw ZodError bubbling through the TanStack server-fn boundary.
 */
function parseOrFriendly<T>(action: string, schema: z.ZodType<T>, input: unknown): T {
  const res = schema.safeParse(input);
  if (res.success) return res.data;
  const issues = res.error.issues.map((i) => ({
    path: i.path.join("."),
    code: i.code,
    message: i.message,
  }));
  // Structured log for diagnosis without reproducing manually.

  console.warn(
    "[membership-admin.validation]",
    JSON.stringify({ action, issues, at: new Date().toISOString() }),
  );
  const first = issues[0];
  const friendly =
    first?.path === "user_id"
      ? "Invalid user_id: expected a UUID."
      : `Invalid ${first?.path || "input"}: ${first?.message ?? "validation failed"}`;
  throw new Error(friendly);
}

async function auditSafe(args: {
  actorUserId: string;
  action: string;
  targetTable: string;
  targetId?: string | null;
  before?: unknown;
  after?: unknown;
  metadata?: Record<string, unknown>;
}) {
  try {
    const { writeAdminAudit } = await import("@/lib/admin-audit.server");
    await writeAdminAudit(args);
  } catch (e) {
    console.warn("[membership-admin.audit] failed", e);
  }
}

async function snapshotMembership(userId: string, tier: string) {
  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data } = await supabaseAdmin
      .from("memberships")
      .select("*")
      .eq("user_id", userId)
      .eq("tier", tier as any)
      .maybeSingle();
    return data;
  } catch {
    return null;
  }
}

const TIER = z.enum(["plus", "pro", "elite"]);
const ALL_TIER = z.enum(["free", "plus", "pro", "elite"]);
const STATUS = z.enum(["active", "past_due", "cancelled", "expired"]);

async function assertAdmin(context: any) {
  const { supabase, userId } = context;
  const { data } = await supabase.rpc("has_role", {
    _user_id: userId,
    _role: "admin",
  });
  if (!data) throw new Error("Forbidden");
}

export const adminListMemberships = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    (
      d:
        | { tier?: string; status?: string; q?: string; limit?: number; offset?: number }
        | undefined,
    ) =>
      parseOrFriendly(
        "adminListMemberships",
        z.object({
          tier: ALL_TIER.optional(),
          status: STATUS.optional(),
          q: z.string().max(120).optional(),
          limit: z.number().int().min(1).max(500).optional(),
          offset: z.number().int().min(0).optional(),
        }),
        d ?? {},
      ),
  )
  .handler(async ({ data, context }) => {
    await assertAdmin(context);
    const { supabase } = context as any;
    const { data: rows, error } = await supabase.rpc("admin_list_memberships", {
      _tier: data.tier ?? null,
      _status: data.status ?? null,
      _q: data.q ?? null,
      _limit: data.limit ?? 100,
      _offset: data.offset ?? 0,
    });
    if (error) throw new Error(error.message);
    return rows ?? [];
  });

export const adminListPendingIntents = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data, error } = await supabaseAdmin
      .from("membership_billing_intents")
      .select("id,user_id,tier,cycle,provider,amount_cents,currency,status,provider_ref,created_at")
      .eq("status", "pending")
      .eq("provider", "manual")
      .order("created_at", { ascending: false })
      .limit(100);
    if (error) throw new Error(error.message);
    // hydrate username for display
    const ids = Array.from(new Set((data ?? []).map((r) => r.user_id)));
    const profileMap: Record<
      string,
      { username: string | null; display_name: string | null; avatar_url: string | null }
    > = {};
    if (ids.length) {
      const { data: profs } = await supabaseAdmin
        .from("profiles")
        .select("id,username,display_name,avatar_url")
        .in("id", ids);
      for (const p of profs ?? []) profileMap[p.id] = p as any;
    }
    return (data ?? []).map((r) => ({ ...r, profile: profileMap[r.user_id] ?? null }));
  });

export const adminMembershipKpis = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertAdmin(context);
    const { supabase } = context as any;
    const { data, error } = await supabase.rpc("admin_membership_kpis");
    if (error) throw new Error(error.message);
    return data as Record<string, number | string>;
  });

/** Resolve an exact, stable player handle for admin membership grants.
 * Staff never pass a display name or fuzzy search result into a payment-affecting RPC.
 * The UUID remains the immutable authority; the human-friendly username is a lookup only.
 */
export const adminResolveMembershipTarget = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { identifier: string }) =>
    parseOrFriendly("adminResolveMembershipTarget", z.object({
      identifier: z.string().trim().min(2).max(80),
    }), d),
  )
  .handler(async ({ data, context }) => {
    await assertAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const input = data.identifier.trim().replace(/^@/, "");
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(input);
    if (!isUuid && !/^[a-z0-9_-]{2,60}$/i.test(input)) {
      throw new Error("Enter an exact @username or valid user UUID; display names are not unique.");
    }
    const { data: direct, error } = await supabaseAdmin
      .from("profiles")
      .select("id,username,display_name")
      .eq(isUuid ? "id" : "username", isUuid ? input : input.toLowerCase())
      .maybeSingle();
    if (error) throw new Error("Membership user lookup unavailable.");
    let user = direct;
    if (!user && !isUuid) {
      // Existing share links and exact old handles must remain resolvable
      // after the verified missing-initial repair. Never fuzzy-search names.
      const { data: aliasId, error: aliasError } = await (supabaseAdmin as any)
        .rpc("resolve_profile_username_alias", { p_alias: input.toLowerCase() });
      if (aliasError) throw new Error("Membership user lookup unavailable.");
      if (typeof aliasId === "string") {
        const byId = await supabaseAdmin.from("profiles")
          .select("id,username,display_name")
          .eq("id", aliasId)
          .maybeSingle();
        if (byId.error) throw new Error("Membership user lookup unavailable.");
        user = byId.data;
      }
    }
    if (!user) throw new Error("No account matches this exact ID or @username.");
    return {
      id: user.id,
      username: user.username,
      display_name: user.display_name,
    };
  });

export const adminGrantMembership = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    (d: {
      user_id: string;
      tier: "plus" | "pro" | "elite";
      cycle?: "monthly" | "yearly";
      note?: string;
    }) =>
      parseOrFriendly(
        "adminGrantMembership",
        z.object({
          user_id: z.string().uuid(),
          tier: TIER,
          cycle: z.enum(["monthly", "yearly"]).optional(),
          note: z.string().max(500).optional(),
        }),
        d,
      ),
  )
  .handler(async ({ data, context }) => {
    await assertAdmin(context);
    const { supabase, userId } = context as any;
    const before = await snapshotMembership(data.user_id, data.tier);
    // Legacy MCP monthly/yearly grants now share the safe, non-renewing
    // duration engine. Never replace an active HitPay recurring agreement.
    const { error } = await supabase.rpc("admin_grant_timed_membership" as never, {
      p_user_id: data.user_id,
      p_tier: data.tier,
      p_kind: "gift",
      p_unit: "months",
      p_quantity: data.cycle === "yearly" ? 12 : 1,
      p_request_id: crypto.randomUUID(),
      p_note: data.note ?? null,
    } as never);
    if (error) throw new Error(error.message);
    const after = await snapshotMembership(data.user_id, data.tier);
    await auditSafe({
      actorUserId: userId,
      action: before ? "membership.tier_change" : "membership.grant",
      targetTable: "memberships",
      targetId: data.user_id,
      before,
      after,
      metadata: { tier: data.tier, cycle: data.cycle ?? "monthly", note: data.note ?? null },
    });
    return { ok: true };
  });

/** R190: non-renewing, precisely dated admin gifts and trials.
 * This is a separate RPC from legacy monthly/yearly MCP grants so existing
 * connectors remain backward-compatible. It never starts a payment.
 */
export const adminGrantTimedMembership = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: {
    user_id: string;
    tier: "plus" | "pro" | "elite";
    kind: "gift" | "trial";
    unit: "days" | "months";
    quantity: number;
    request_id: string;
    note?: string;
  }) => parseOrFriendly(
    "adminGrantTimedMembership",
    z.object({
      user_id: z.string().uuid(),
      tier: TIER,
      kind: z.enum(["gift", "trial"]),
      unit: z.enum(["days", "months"]),
      quantity: z.number().int().min(1).max(366),
      request_id: z.string().uuid(),
      note: z.string().max(500).optional(),
    }).superRefine((value, ctx) => {
      if (value.unit === "months" && value.quantity > 12) {
        ctx.addIssue({ code: "custom", path: ["quantity"], message: "Limit month grants to 12." });
      }
      if (value.kind === "trial" && (value.unit !== "days" || value.quantity > 30)) {
        ctx.addIssue({ code: "custom", path: ["quantity"], message: "Trials must be 1–30 days." });
      }
    }), d,
  ))
  .handler(async ({ data, context }) => {
    await assertAdmin(context);
    const { supabase, userId } = context as any;
    const before = await snapshotMembership(data.user_id, data.tier);
    const { data: expiresAt, error } = await supabase.rpc("admin_grant_timed_membership" as never, {
      p_user_id: data.user_id,
      p_tier: data.tier,
      p_kind: data.kind,
      p_unit: data.unit,
      p_quantity: data.quantity,
      p_request_id: data.request_id,
      p_note: data.note ?? null,
    } as never);
    if (error) throw new Error(error.message);
    if (typeof expiresAt !== "string" || !Number.isFinite(Date.parse(expiresAt))) {
      throw new Error("Membership grant receipt is unavailable. Check the user before retrying.");
    }
    const after = await snapshotMembership(data.user_id, data.tier);
    await auditSafe({
      actorUserId: userId,
      action: data.kind === "trial" ? "membership.trial" : "membership.grant",
      targetTable: "memberships",
      targetId: data.user_id,
      before,
      after,
      metadata: { tier: data.tier, duration: data.quantity, unit: data.unit,
        kind: data.kind, request_id: data.request_id, note: data.note ?? null },
    });
    return { ok: true, expires_at: expiresAt };
  });

export const adminRevokeMembership = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    (d: { user_id: string; tier: "plus" | "pro" | "elite"; hard?: boolean; note?: string }) =>
      parseOrFriendly(
        "adminRevokeMembership",
        z.object({
          user_id: z.string().uuid(),
          tier: TIER,
          hard: z.boolean().optional(),
          note: z.string().max(500).optional(),
        }),
        d,
      ),
  )
  .handler(async ({ data, context }) => {
    await assertAdmin(context);
    const { supabase, userId } = context as any;
    const before = await snapshotMembership(data.user_id, data.tier);
    const { error } = await supabase.rpc("admin_revoke_membership", {
      _user_id: data.user_id,
      _tier: data.tier,
      _hard: data.hard ?? false,
      _note: data.note ?? null,
    });
    if (error) throw new Error(error.message);
    // Cancel any HitPay recurring billing so no further charges occur.
    try {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const { data: mem } = await supabaseAdmin
        .from("memberships")
        .select("recurring_billing_id, provider")
        .eq("user_id", data.user_id)
        .eq("tier", data.tier)
        .maybeSingle();
      if (mem?.provider === "hitpay" && mem.recurring_billing_id) {
        const { hitpayCancelRecurring } = await import("@/lib/membership-billing.functions");
        const cancelled = await hitpayCancelRecurring(mem.recurring_billing_id);
        if (!cancelled) throw new Error("HitPay did not confirm the subscription was cancelled");
      }
    } catch (e) {
      // The membership flip stays authoritative — that part was right. But a
      // provider cancel that did not happen means the customer is still being
      // charged, and a console line is not somewhere anyone looks.
      await reportNonFatalPaymentStep(
        "membership_cancel_recurring", `user ${data.user_id} tier ${data.tier}`, e, userId,
      );
    }
    const after = await snapshotMembership(data.user_id, data.tier);
    await auditSafe({
      actorUserId: userId,
      action: data.hard ? "membership.cancel" : "membership.revoke",
      targetTable: "memberships",
      targetId: data.user_id,
      before,
      after,
      metadata: { tier: data.tier, hard: data.hard ?? false, note: data.note ?? null },
    });
    return { ok: true };
  });

/**
 * Admin-only "Reset to Free" — hard-cancels every membership tier for a user.
 * Thin wrapper around admin_reset_test_membership; for testing flows.
 */
export const adminResetTestMembership = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { user_id: string; note?: string }) =>
    parseOrFriendly(
      "adminResetTestMembership",
      z.object({ user_id: z.string().uuid(), note: z.string().max(500).optional() }),
      d,
    ),
  )
  .handler(async ({ data, context }) => {
    await assertAdmin(context);
    const { supabase, userId } = context as any;
    let before: unknown = null;
    try {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const { data: rows } = await supabaseAdmin
        .from("memberships")
        .select("*")
        .eq("user_id", data.user_id);
      before = rows;
    } catch {}
    const { error } = await supabase.rpc("admin_reset_test_membership", {
      _user_id: data.user_id,
      _note: data.note ?? null,
    });
    if (error) throw new Error(error.message);
    // Cancel every HitPay recurring billing this user had so no future charge fires.
    try {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const { data: rows } = await supabaseAdmin
        .from("memberships")
        .select("recurring_billing_id, provider")
        .eq("user_id", data.user_id);
      const { hitpayCancelRecurring } = await import("@/lib/membership-billing.functions");
      for (const r of rows ?? []) {
        if (r?.provider === "hitpay" && r.recurring_billing_id) {
          try {
            const cancelled = await hitpayCancelRecurring(r.recurring_billing_id);
            if (!cancelled) throw new Error("HitPay did not confirm the subscription was cancelled");
          } catch (e) {
            await reportNonFatalPaymentStep(
              "membership_reset_cancel_recurring", `subscription ${r.recurring_billing_id}`, e, userId,
            );
          }
        }
      }
    } catch (e) {
      console.warn("[membership-admin] reset hitpay cancel failed", (e as Error).message);
    }
    await auditSafe({
      actorUserId: userId,
      action: "membership.reset",
      targetTable: "memberships",
      targetId: data.user_id,
      before,
      after: null,
      metadata: { note: data.note ?? null },
    });
    return { ok: true };
  });

// ───────── Self-serve (used by /membership/billing) ─────────

export const getMyBillingHistory = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase } = context as any;
    const { data, error } = await supabase.rpc("my_billing_history", { _limit: 50 });
    if (error) throw new Error(error.message);
    return (data ?? []) as Array<{
      id: string;
      source: string;
      tier: string;
      cycle: string;
      amount_cents: number;
      currency: string;
      status: string;
      provider: string;
      reference: string | null;
      occurred_at: string;
    }>;
  });

export const cancelMyAutoRenew = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { tier: "plus" | "pro" | "elite" }) =>
    parseOrFriendly("cancelMyAutoRenew", z.object({ tier: TIER }), d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as any;
    // 1. Flip cancel_at_period_end on the DB (perks remain until period_end).
    const { error } = await supabase.rpc("cancel_membership_autorenew", { _tier: data.tier });
    if (error) throw new Error(error.message);

    // 2. Tell HitPay to stop the recurring subscription so no more charges
    //    happen. Look up the recurring_billing_id via the admin client so
    //    RLS can't hide it.
    let providerCancel: "ok" | "skipped" | "failed" = "skipped";
    try {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const { data: mem } = await supabaseAdmin
        .from("memberships")
        .select("recurring_billing_id, provider")
        .eq("user_id", userId)
        .eq("tier", data.tier)
        .maybeSingle();
      if (mem?.provider === "hitpay" && mem.recurring_billing_id) {
        const { hitpayCancelRecurring } = await import("@/lib/membership-billing.functions");
        const cancelled = await hitpayCancelRecurring(mem.recurring_billing_id);
        if (!cancelled) throw new Error("HitPay did not confirm the subscription was cancelled");
        providerCancel = "ok";
      }
    } catch (e) {
      // This is the customer's own "turn off auto-renew". The DB flip (step 1)
      // already succeeded, so access correctly ends at period_end — but if
      // HitPay was never told, the charges continue. Never answer a bare
      // {ok:true} here: surface providerCancel:"failed" so the UI warns the
      // user to contact support, and leave the durable audit row.
      providerCancel = "failed";
      await reportNonFatalPaymentStep(
        "member_self_cancel_recurring", `user ${userId} tier ${data.tier}`, e, userId,
      );
    }
    return { ok: true, providerCancel };
  });

export const getMyMembershipDetail = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context as any;
    const { data, error } = await supabase
      .from("memberships")
      .select("id,tier,status,period_start,period_end,provider,cancel_at_period_end,updated_at")
      .eq("user_id", userId)
      .order("updated_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (error) throw new Error(error.message);
    return data;
  });
