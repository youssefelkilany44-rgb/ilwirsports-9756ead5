import { pgrstQuote } from "@/lib/postgrest-quote";
/**
 * Admin · AI Confirm Calls — audit log reader + dry-run simulator.
 *
 * Two server fns, both admin-gated:
 *  - listAiCallAudits: filterable/searchable/sortable feed of admin_audit_log
 *    rows whose action starts with "ai_call." (placed/skipped/webhook/trigger).
 *  - simulateAiConfirm: pure dry-run — never calls Bland, never inserts into
 *    session_call_attempts. Given a list of synthetic players (phone + state),
 *    returns the exact decision the real pipeline would take, so admins can
 *    sanity-check the gating before flipping a session live.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { normalizeToE164, describeNormalizeError } from "@/lib/phone-e164";
import { MAX_TRIES_PER_PLAYER, MAX_CALLS_PER_SESSION } from "@/lib/bland-calls.functions";

const AuditFilterSchema = z.object({
  q: z.string().trim().max(200).optional(),
  session_id: z.string().uuid().optional(),
  user_id: z.string().uuid().optional(),
  actor_id: z.string().uuid().optional(),
  action: z
    .enum([
      "ai_call.trigger.manual",
      "ai_call.trigger.auto",
      "ai_call.placed",
      "ai_call.skipped",
      "ai_call.webhook",
      "ai_call.toggle",
    ])
    .optional(),
  webhook_status: z.string().trim().max(40).optional(),
  bland_call_id: z.string().trim().max(80).optional(),
  from_iso: z.string().datetime().optional(),
  to_iso: z.string().datetime().optional(),
  sort: z.enum(["newest", "oldest"]).default("newest"),
  limit: z.number().int().min(1).max(1000).default(50),
  offset: z.number().int().min(0).default(0),
});

export const listAiCallAudits = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => AuditFilterSchema.parse(d ?? {}))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as { supabase: any; userId: string };
    const { data: isAdmin } = await supabase.rpc("has_role", {
      _user_id: userId,
      _role: "admin",
    });
    if (!isAdmin) throw new Error("Forbidden: admin role required");

    let q = supabase
      .from("admin_audit_log")
      .select("id,created_at,actor_id,actor_email,action,resource_type,resource_id,metadata", {
        count: "exact",
      })
      .like("action", "ai_call.%")
      .order("created_at", { ascending: data.sort === "oldest" })
      .range(data.offset, data.offset + data.limit - 1);

    if (data.action) q = q.eq("action", data.action);
    if (data.actor_id) q = q.eq("actor_id", data.actor_id);
    if (data.from_iso) q = q.gte("created_at", data.from_iso);
    if (data.to_iso) q = q.lte("created_at", data.to_iso);

    // session_id is stored in metadata.session_id and also resource_id when
    // it's a session-level event; user_id only lives in metadata.user_id.
    if (data.session_id) {
      q = q.or(`resource_id.eq.${pgrstQuote(data.session_id)},metadata->>session_id.eq.${pgrstQuote(data.session_id)}`);
    }
    if (data.user_id) q = q.eq("metadata->>user_id", data.user_id);
    if (data.webhook_status) q = q.eq("metadata->>status", data.webhook_status);
    if (data.bland_call_id) q = q.eq("metadata->>bland_call_id", data.bland_call_id);
    if (data.q) {
      const needle = pgrstQuote(`%${data.q.replace(/[%_\\]/g, "\\$&")}%`);
      q = q.or(
        [
          `actor_email.ilike.${needle}`,
          `resource_id.ilike.${needle}`,
          `metadata->>session_id.ilike.${needle}`,
          `metadata->>user_id.ilike.${needle}`,
          `metadata->>bland_call_id.ilike.${needle}`,
        ].join(","),
      );
    }

    const { data: rows, count, error } = await q;
    if (error) throw new Error(error.message);

    // Hydrate actor display names.
    const actorIds = Array.from(new Set((rows ?? []).map((r: any) => r.actor_id).filter(Boolean)));
    let actorMap = new Map<string, any>();
    if (actorIds.length) {
      const { data: profs } = await supabase
        .from("profiles")
        .select("id,display_name,username")
        .in("id", actorIds);
      actorMap = new Map((profs ?? []).map((p: any) => [p.id, p]));
    }

    return {
      rows: (rows ?? []).map((r: any) => ({
        ...r,
        actor: actorMap.get(r.actor_id) ?? null,
      })),
      total: count ?? rows?.length ?? 0,
    };
  });

/* ───────────────────────── Dry-run simulator ───────────────────────── */

const SimPlayer = z.object({
  display_name: z.string().trim().min(1).max(80),
  phone: z.string().trim().max(40).nullable().optional(),
  rsvp_status: z.enum(["pending", "in", "late", "out"]).default("pending"),
  reconfirmed: z.boolean().default(false),
  allow_ai_calls: z.boolean().default(true),
  prior_tries: z.number().int().min(0).max(10).default(0),
});

const SimInput = z.object({
  players: z.array(SimPlayer).min(1).max(20),
  already_placed_in_session: z.number().int().min(0).max(50).default(0),
  host_has_pro: z.boolean().default(true),
});

type SimDecision =
  | { action: "call"; phone_e164: string; try_number: number }
  | { action: "skip"; reason: string; detail?: string };

export const simulateAiConfirm = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => SimInput.parse(d ?? {}))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as { supabase: any; userId: string };
    const { data: isAdmin } = await supabase.rpc("has_role", {
      _user_id: userId,
      _role: "admin",
    });
    if (!isAdmin) throw new Error("Forbidden: admin role required");

    let sessionUsed = data.already_placed_in_session;
    const decisions: Array<{ player: string; decision: SimDecision; projected_rsvp: string }> = [];

    for (const p of data.players) {
      let decision: SimDecision;

      if (sessionUsed >= MAX_CALLS_PER_SESSION) {
        decision = {
          action: "skip",
          reason: "cap_session",
          detail: `Session cap (${MAX_CALLS_PER_SESSION}) reached`,
        };
      } else if (p.prior_tries >= MAX_TRIES_PER_PLAYER) {
        decision = {
          action: "skip",
          reason: "cap_player",
          detail: `Max ${MAX_TRIES_PER_PLAYER} tries used`,
        };
      } else if (p.allow_ai_calls === false) {
        decision = { action: "skip", reason: "opted_out" };
      } else if (!data.host_has_pro) {
        decision = { action: "skip", reason: "perk_required", detail: "Host needs Pro+ or trial" };
      } else if ((p.rsvp_status === "in" || p.rsvp_status === "late") && p.reconfirmed) {
        decision = { action: "skip", reason: "already_confirmed" };
      } else if (!p.phone) {
        decision = { action: "skip", reason: "no_phone" };
      } else {
        const norm = normalizeToE164(p.phone);
        if (!norm.ok) {
          decision = { action: "skip", reason: "bad_phone", detail: describeNormalizeError(norm) };
        } else {
          decision = { action: "call", phone_e164: norm.e164, try_number: p.prior_tries + 1 };
          sessionUsed += 1;
        }
      }

      // Projected RSVP shift after webhook (best-case: answer=yes → "in" reconfirmed).
      const projected = decision.action === "call" ? "in (after answered + yes)" : p.rsvp_status;

      decisions.push({ player: p.display_name, decision, projected_rsvp: projected });
    }

    const willCall = decisions.filter((d) => d.decision.action === "call").length;
    const willSkip = decisions.length - willCall;
    return {
      decisions,
      summary: {
        total: decisions.length,
        will_call: willCall,
        will_skip: willSkip,
        session_used_after: sessionUsed,
        session_cap: MAX_CALLS_PER_SESSION,
        per_player_cap: MAX_TRIES_PER_PLAYER,
      },
    };
  });
