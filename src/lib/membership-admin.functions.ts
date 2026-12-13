/**
 * MEM-4 — Admin console server fns for memberships.
 * All operations re-validate admin role server-side via has_role().
 * All writes are routed through SECURITY DEFINER RPCs (audited).
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { projectMembershipKpis } from "@/lib/membership-finance-read";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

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
  const { data, error } = await supabase.rpc("has_role", {
    _user_id: userId,
    _role: "admin",
  });
  if (error || data !== true) throw new Error("Forbidden");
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
    const { data, error, count } = await supabaseAdmin
      .from("membership_billing_intents")
      .select("id,user_id,tier,cycle,provider,amount_cents,currency,payment_mode,status,provider_ref,created_at", { count: "exact" })
      .eq("status", "pending")
      .eq("provider", "manual")
      .order("created_at", { ascending: false })
      .limit(100);
    if (error) throw new Error(error.message);
    if (!Array.isArray(data) || !Number.isSafeInteger(count) || count !== data.length) {
      throw new Error("Pending membership billing intents unavailable: incomplete read");
    }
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
    const {supabaseAdmin}=await import("@/integrations/supabase/client.server");
    const {readMembershipChargeFinance}=await import("./membership-charge-finance.server");
    return {...projectMembershipKpis(data),charge_receipts:await readMembershipChargeFinance(supabaseAdmin)};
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
    // R191: the member is told. Never the staff note.
    const { sendMembershipGiftNotice } = await import("./membership-emails.server");
    await sendMembershipGiftNotice({
      userId: data.user_id,
      tier: data.tier,
      kind: data.kind,
      expiresAt,
      grantedBy: userId,
    });
    return { ok: true, expires_at: expiresAt };
  });

// Provider-first admin path. The SQL revoke/reset guard repeats the ledger
// check under the same actor lock to close races with a new checkout.
async function cancelActiveProviderForAdmin(userId:string,tier?:"plus"|"pro"|"elite",chosenRecurringId?:string){
  const {supabaseAdmin}=await import("@/integrations/supabase/client.server");
  const db=supabaseAdmin as any;
  let query=db.from("membership_provider_subscriptions").select("user_id,tier,recurring_billing_id,status").eq("user_id",userId).eq("status","active");
  if(tier)query=query.eq("tier",tier);
  const {data:rows,error}=await query;
  // R192: an admin may name the exact subscription to cancel when the ledger is ambiguous.
  // That is the only way the ambiguity is ever resolved from the console; nothing here
  // picks a row on the admin's behalf, and an id that is not an active row for this member
  // is refused rather than ignored.
  if(chosenRecurringId){
    if(error||!Array.isArray(rows))throw Error("membership_admin_provider_unverified");
    const chosen=(rows as any[]).filter((r)=>r.recurring_billing_id===chosenRecurringId&&r.user_id===userId);
    if(chosen.length!==1)throw Error("membership_admin_provider_unverified");
    const {cancelMembershipAtPeriodEnd}=await import("./membership-cancel.server");
    await cancelMembershipAtPeriodEnd(userId,chosen[0].tier,{recurringId:chosen[0].recurring_billing_id});
    return;
  }
  if(error||!Array.isArray(rows)||rows.length>1)throw Error("membership_admin_provider_unverified");
  for(const row of rows){
    if(row.user_id!==userId||row.status!=="active"||!["plus","pro","elite"].includes(row.tier)||typeof row.recurring_billing_id!=="string"||(tier&&row.tier!==tier))throw Error("membership_admin_provider_unverified");
    const {cancelMembershipAtPeriodEnd}=await import("./membership-cancel.server");
    await cancelMembershipAtPeriodEnd(userId,row.tier,{recurringId:row.recurring_billing_id});
  }
}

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
          // R192: set only after the admin has resolved an ambiguous provider ledger in
          // the conflict panel. Omitted means "use the single active subscription", which
          // is exactly today's behaviour.
          provider_recurring_id: z.string().min(1).max(200).optional(),
        }),
        d,
      ),
  )
  .handler(async ({ data, context }) => {
    await assertAdmin(context);
    const { supabase, userId } = context as any;
    const before = await snapshotMembership(data.user_id, data.tier);
    await cancelActiveProviderForAdmin(data.user_id,data.tier,data.provider_recurring_id);
    const { error } = await supabase.rpc("admin_revoke_membership", {
      _user_id: data.user_id,
      _tier: data.tier,
      _hard: data.hard ?? false,
      _note: data.note ?? null,
    });
    if (error) throw new Error(error.message);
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
    await cancelActiveProviderForAdmin(data.user_id);
    const { error } = await supabase.rpc("admin_reset_test_membership", {
      _user_id: data.user_id,
      _note: data.note ?? null,
    });
    if (error) throw new Error(error.message);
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
    const { cancelMembershipAtPeriodEnd } = await import("./membership-cancel.server");
    return cancelMembershipAtPeriodEnd((context as any).userId, data.tier);
  });

/**
 * R192 — provider ledger conflict surface.
 *
 * `adminRevokeMembership` and `adminResetTestMembership` both refuse with
 * `membership_admin_provider_unverified` when the provider ledger cannot be resolved: more than
 * one active provider subscription for the tier, or a row whose `recurring_billing_id` is not a
 * usable string. That refusal is correct - the alternative is cancelling a subscription nobody
 * chose - but until now it was also a dead end, because the console showed the error and nothing
 * else, and the only repair was a database job.
 *
 * These two functions close that dead end without ever choosing a row on the admin's behalf.
 * `adminListProviderSubscriptions` shows every row with its tier, its reference and what is wrong
 * with it. `adminCancelProviderSubscription` cancels exactly the row the admin named, through the
 * same provider-first bound-cancel path the automatic case uses.
 */
export const adminListProviderSubscriptions = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    parseOrFriendly(
      "adminListProviderSubscriptions",
      z.object({ user_id: z.string().uuid(), tier: TIER.optional() }),
      d,
    ),
  )
  .handler(async ({ data, context }) => {
    await assertAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const db = supabaseAdmin as any;
    let query = db
      .from("membership_provider_subscriptions")
      .select("id,user_id,tier,status,recurring_billing_id,created_at,updated_at")
      .eq("user_id", data.user_id)
      .order("created_at", { ascending: false });
    if (data.tier) query = query.eq("tier", data.tier);
    const { data: rows, error } = await query;
    if (error) throw new Error(error.message);
    const all = (rows ?? []) as any[];
    const active = all.filter((r) => r.status === "active");
    const hasUsableReference = (r: any) =>
      typeof r.recurring_billing_id === "string" && r.recurring_billing_id.trim().length > 0;
    return {
      rows: all.map((r) => ({
        ...r,
        problem:
          r.status !== "active"
            ? null
            : !hasUsableReference(r)
              ? "no_provider_reference"
              : active.length > 1
                ? "duplicate_active_for_tier"
                : null,
      })),
      active_count: active.length,
      // The revoke stays blocked until this is false, which is the whole point: the admin
      // resolves the ledger deliberately, then retries the revoke.
      blocked: active.length > 1 || active.some((r) => !hasUsableReference(r)),
    };
  });

export const adminCancelProviderSubscription = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    parseOrFriendly(
      "adminCancelProviderSubscription",
      z.object({
        user_id: z.string().uuid(),
        recurring_billing_id: z.string().min(1).max(200),
        note: z.string().max(300).optional(),
      }),
      d,
    ),
  )
  .handler(async ({ data, context }) => {
    await assertAdmin(context);
    const { userId } = context as any;
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const db = supabaseAdmin as any;
    const { data: row, error } = await db
      .from("membership_provider_subscriptions")
      .select("user_id,tier,recurring_billing_id,status")
      .eq("user_id", data.user_id)
      .eq("recurring_billing_id", data.recurring_billing_id)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!row) throw new Error("No provider subscription matches that reference for this member.");
    if (row.status !== "active") throw new Error("That subscription is already cancelled.");
    const { cancelMembershipAtPeriodEnd } = await import("./membership-cancel.server");
    // Same path the automatic case uses: snapshot with the expected subscription, cancel at the
    // provider, then finalize. The expected-subscription argument is what makes this the row the
    // admin chose rather than whichever row the database happened to return.
    await cancelMembershipAtPeriodEnd(data.user_id, row.tier, { recurringId: row.recurring_billing_id });
    await auditSafe({
      actorUserId: userId,
      action: "membership.provider_subscription_cancelled",
      targetTable: "membership_provider_subscriptions",
      targetId: data.user_id,
      before: { tier: row.tier, recurring_billing_id: row.recurring_billing_id, status: row.status },
      after: { tier: row.tier, recurring_billing_id: row.recurring_billing_id, status: "cancel_requested" },
      metadata: {
        tier: row.tier,
        recurring_billing_id: row.recurring_billing_id,
        note: data.note ?? null,
        reason: "admin_resolved_provider_conflict",
      },
    });
    return { ok: true, tier: row.tier };
  });
export const getMyMembershipDetail = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context as any;
    const { resolveHitpayCurrentMode } = await import("./hitpay-runtime.server");
    const { mode } = await resolveHitpayCurrentMode();
    const { data, error } = await supabase
      .from("memberships")
      .select("id,tier,status,period_start,period_end,provider,payment_mode,recurring_billing_id,cancel_at_period_end,updated_at")
      .eq("user_id", userId)
      .order("updated_at", { ascending: false })
      .limit(10);
    if (error) throw new Error(error.message);
    const rows = (data ?? []) as any[];
    // R165b + R166: Align with _internal_membership_tier so stale/expired or wrong-mode rows
    // never contradict a Free or Live status on /membership/billing.
    const nowMs = Date.now();
    const matching = rows.find(
      (r) =>
        r.status === "active" &&
        (!r.period_end || new Date(r.period_end).getTime() > nowMs) &&
        (r.payment_mode === mode || r.payment_mode == null || r.provider !== "hitpay"),
    );
    return matching ?? null;
  });

// ───────── R191: gifted memberships ─────────

export const adminListMembershipGrants = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { include_ended?: boolean; limit?: number; offset?: number } | undefined) =>
    parseOrFriendly(
      "adminListMembershipGrants",
      z.object({
        include_ended: z.boolean().optional(),
        limit: z.number().int().min(1).max(500).optional(),
        offset: z.number().int().min(0).optional(),
      }),
      d ?? {},
    ),
  )
  .handler(async ({ data, context }) => {
    await assertAdmin(context);
    const { supabase } = context as any;
    const { data: rows, error } = await supabase.rpc("admin_list_membership_grants" as never, {
      p_include_ended: data.include_ended ?? false,
      p_limit: data.limit ?? 100,
      p_offset: data.offset ?? 0,
    } as never);
    if (error) throw new Error(error.message);
    return (rows ?? []) as Array<{
      grant_id: string;
      user_id: string;
      username: string | null;
      display_name: string | null;
      tier: string;
      kind: string;
      gifter_username: string | null;
      gifter_display_name: string | null;
      granted_at: string;
      starts_at: string;
      expires_at: string;
      revoked_at: string | null;
      revoke_reason: string | null;
      note_internal: string | null;
      is_active: boolean;
    }>;
  });

export const adminEndGift = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { user_id: string; tier: "plus" | "pro" | "elite"; reason?: string }) =>
    parseOrFriendly(
      "adminEndGift",
      z.object({
        user_id: z.string().uuid(),
        tier: TIER,
        reason: z.string().max(500).optional(),
      }),
      d,
    ),
  )
  .handler(async ({ data, context }) => {
    await assertAdmin(context);
    const { supabase, userId } = context as any;
    const before = await snapshotMembership(data.user_id, data.tier);
    const { data: result, error } = await supabase.rpc("admin_end_gift_v2" as never, {
      p_user_id: data.user_id,
      p_tier: data.tier,
      p_reason: data.reason ?? "Ended by admin",
    } as never);
    if (error) throw new Error(error.message);
    const after = await snapshotMembership(data.user_id, data.tier);
    await auditSafe({
      actorUserId: userId,
      action: "membership.gift_end",
      targetTable: "membership_grants",
      targetId: (result as any)?.grant_id ?? data.user_id,
      before,
      after,
      metadata: { tier: data.tier, reason: data.reason ?? "Ended by admin" },
    });
    return (result as any) ?? { ok: true };
  });

export const getMyMembershipGift = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase } = context as any;
    const { data, error } = await supabase.rpc("my_membership_gift" as never);
    if (error) throw new Error(error.message);
    const row = Array.isArray(data) ? data[0] : data;
    return (row ?? null) as {
      tier: string;
      kind: string;
      gifter_display: string | null;
      starts_at: string;
      expires_at: string;
      revoked_at: string | null;
    } | null;
  });
