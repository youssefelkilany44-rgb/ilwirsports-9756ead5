import { createFileRoute } from "@tanstack/react-router";

// Whop -> ILWIR membership webhook.
//
// Whop sells the membership; this route is the only thing that turns a Whop
// payment into access inside the app. Rules it holds to:
//   * verify the signature (and the timestamp) on the raw body before parsing,
//   * the tier always comes from the plan id, never from client metadata,
//   * idempotent on the Whop membership id and on the Whop event id,
//   * never writes over a membership row that belongs to another provider,
//   * answers 5xx when a write fails, so Whop retries instead of losing the sale.
//
// See docs/agentic/WHOP_INTEGRATION.md and WHOP_GO_LIVE_RUNBOOK.md.

type WhopEvent = {
  id: string;
  type: string;
  api_version_date?: string;
  timestamp?: string;
  account_id?: string;
  data?: Record<string, unknown>;
};

type Tier = "plus" | "pro" | "elite";

const MAX_BODY_BYTES = 256 * 1024;

function json(status: number, body: Record<string, unknown>): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function readMetadata(data: Record<string, unknown> | undefined): Record<string, string> {
  const raw = (data?.metadata ?? {}) as Record<string, unknown>;
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(raw)) {
    if (typeof v === "string") out[k] = v;
    else if (v != null) out[k] = String(v);
  }
  return out;
}

function isoOrNull(value: unknown): string | null {
  if (typeof value !== "string" || value.length === 0) return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

/** Later of two ISO instants, so a replayed or out-of-order event cannot shorten access. */
function laterIso(a: string | null, b: string | null): string | null {
  if (!a) return b;
  if (!b) return a;
  return new Date(a).getTime() >= new Date(b).getTime() ? a : b;
}

export const Route = createFileRoute("/api/public/whop-webhook")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const declared = Number(request.headers.get("content-length") ?? "0");
        if (Number.isFinite(declared) && declared > MAX_BODY_BYTES) {
          return json(413, { error: "payload_too_large" });
        }

        const raw = await request.text();
        if (Buffer.byteLength(raw, "utf8") > MAX_BODY_BYTES) {
          return json(413, { error: "payload_too_large" });
        }

        const { verifyWhopSignature, whopTierForPlan } = await import("@/lib/whop.server");

        const signature = verifyWhopSignature(
          raw,
          {
            id: request.headers.get("webhook-id"),
            timestamp: request.headers.get("webhook-timestamp"),
            signature: request.headers.get("webhook-signature"),
          },
          process.env.WHOP_WEBHOOK_SECRET,
        );
        if (!signature.ok) {
          // Reason stays in the server log; the caller learns nothing.
          console.warn("[whop-webhook] rejected signature", signature.reason);
          return json(401, { error: "invalid_signature" });
        }

        let event: WhopEvent;
        try {
          event = JSON.parse(raw) as WhopEvent;
        } catch {
          return json(400, { error: "bad_payload" });
        }
        if (!event?.id || !event?.type) return json(400, { error: "bad_payload" });

        // Only our own business may move memberships here.
        const expectedAccount = process.env.WHOP_ACCOUNT_ID;
        if (expectedAccount && event.account_id && event.account_id !== expectedAccount) {
          return json(401, { error: "wrong_account" });
        }

        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const data = (event.data ?? {}) as Record<string, unknown>;
        const meta = readMetadata(data);
        const userId = meta.supabase_user_id ?? null;

        // Record the delivery once. A duplicate inserts nothing and the writes
        // below stay idempotent.
        const recorded = await supabaseAdmin.from("membership_billing_events").upsert(
          {
            provider: "whop",
            event_id: event.id,
            event_type: event.type,
            provider_ref:
              (typeof data.id === "string" ? data.id : null) ??
              (typeof data.membership_id === "string" ? data.membership_id : null),
            user_id: userId,
            payload: event as unknown as Record<string, unknown>,
          },
          { onConflict: "provider,event_id", ignoreDuplicates: true },
        );
        if (recorded.error) {
          return json(500, { error: "event_write_failed", detail: recorded.error.message });
        }

        const membershipId =
          (typeof data.membership_id === "string" ? data.membership_id : null) ??
          (event.type.startsWith("membership.") && typeof data.id === "string" ? data.id : null);
        const paymentId =
          event.type.startsWith("payment.") && typeof data.id === "string" ? data.id : null;
        const planId =
          (typeof data.plan_id === "string" ? data.plan_id : null) ??
          (typeof (data.plan as Record<string, unknown> | undefined)?.id === "string"
            ? ((data.plan as Record<string, unknown>).id as string)
            : null);
        const periodEnd =
          isoOrNull(data.renewal_period_end) ??
          isoOrNull(data.expires_at) ??
          isoOrNull(data.valid_until);

        // The tier is the plan, full stop. Metadata may only agree with it.
        const tier: Tier | null = whopTierForPlan(planId);
        const metaTier = meta.tier;
        if (planId && !tier) {
          return json(400, { error: "unknown_plan", plan_id: planId });
        }
        if (tier && metaTier && metaTier !== tier) {
          return json(400, { error: "tier_mismatch", plan_tier: tier, metadata_tier: metaTier });
        }

        if (event.type === "membership.activated" || event.type === "membership.updated") {
          if (!membershipId) return json(400, { error: "missing_membership_id" });
          if (!tier) return json(400, { error: "missing_plan" });
          // Not one of ours (no user metadata): recorded above, nothing to grant.
          if (!userId) return json(200, { ok: true, ignored: "no_user_metadata" });

          const status = typeof data.status === "string" ? data.status : "active";
          const active = status === "active" || status === "completed" || status === "trialing";
          const cancelAtPeriodEnd = data.cancel_at_period_end === true;

          const linkRow: Record<string, unknown> = {
            user_id: userId,
            tier,
            whop_membership_id: membershipId,
            // Never overwrite a payment we already recorded with a null: membership
            // events carry no payment id, renewals do.
            ...(paymentId ? { whop_payment_id: paymentId } : {}),
              whop_plan_id: planId,
              whop_user_id: typeof data.user_id === "string" ? data.user_id : null,
            status: active ? "active" : "inactive",
            current_period_end: periodEnd,
            cancel_at_period_end: cancelAtPeriodEnd,
            raw: data,
            updated_at: new Date().toISOString(),
          };
          const linkWrite = await supabaseAdmin.from("membership_whop_links").upsert(
            linkRow,
            // One link row per user and tier: a resubscribe replaces the row rather
            // than leaving a stale membership id a renewal could attach to.
            { onConflict: "user_id,tier" },
          );
          if (linkWrite.error) {
            return json(500, { error: "link_write_failed", detail: linkWrite.error.message });
          }

          const now = new Date().toISOString();
          const existing = await supabaseAdmin
            .from("memberships")
            .select("id, provider, period_end, status")
            .eq("user_id", userId)
            .eq("tier", tier)
            .maybeSingle();
          if (existing.error) {
            return json(500, { error: "membership_read_failed", detail: existing.error.message });
          }

          if (!existing.data) {
            const inserted = await supabaseAdmin.from("memberships").insert({
              user_id: userId,
              tier,
              status: active ? "active" : "cancelled",
              period_start: now,
              period_end: periodEnd,
              provider: "whop",
              provider_ref: membershipId,
              updated_at: now,
            });
            if (inserted.error && inserted.error.code !== "23505") {
              return json(500, { error: "membership_insert_failed", detail: inserted.error.message });
            }
            if (inserted.error?.code === "23505") {
              // A concurrent delivery inserted first: take the update path below.
              const reread = await supabaseAdmin
                .from("memberships")
                .select("id, provider, period_end")
                .eq("user_id", userId)
                .eq("tier", tier)
                .maybeSingle();
              if (reread.error) {
                return json(500, { error: "membership_read_failed", detail: reread.error.message });
              }
              if (reread.data?.provider !== "whop") {
                console.error("[whop-webhook] tier held elsewhere after race", { userId, tier });
                return json(409, {
                  error: "tier_held_by_other_provider",
                  provider: reread.data?.provider ?? "unknown",
                });
              }
              if (reread.data) {
                await supabaseAdmin
                  .from("memberships")
                  .update({
                    status: active ? "active" : "cancelled",
                    period_end: laterIso(reread.data.period_end ?? null, periodEnd),
                    provider_ref: membershipId,
                    updated_at: now,
                  })
                  .eq("id", reread.data.id)
                  .eq("provider", "whop");
              }
            }
          } else if (existing.data.provider !== "whop") {
            // The live table is UNIQUE (user_id, tier), so a second row for the same
            // tier cannot exist. Refuse rather than convert another provider's row.
            // Money has been taken and no access is granted. A 4xx is not retried,
            // so this needs a human: refund in the Whop dashboard, or migrate the
            // row deliberately. See the runbook, section 8.
            console.error("[whop-webhook] ALERT tier held by another provider", {
              userId,
              tier,
              provider: existing.data.provider,
              membershipId,
            });
            return json(409, {
              error: "tier_held_by_other_provider",
              provider: existing.data.provider,
            });
          } else {
            const updated = await supabaseAdmin
              .from("memberships")
              .update({
                status: active ? "active" : "cancelled",
                period_end: laterIso(existing.data.period_end ?? null, periodEnd),
                provider_ref: membershipId,
                updated_at: now,
              })
              .eq("id", existing.data.id)
              .eq("provider", "whop");
            if (updated.error) {
              return json(500, { error: "membership_update_failed", detail: updated.error.message });
            }
          }
          return json(200, { ok: true });
        }

        if (event.type === "membership.deactivated") {
          if (!membershipId) return json(400, { error: "missing_membership_id" });
          const now = new Date().toISOString();
          const linkOff = await supabaseAdmin
            .from("membership_whop_links")
            .update({ status: "inactive", updated_at: now })
            .eq("whop_membership_id", membershipId)
            .select("id");
          if (linkOff.error) {
            return json(500, { error: "link_write_failed", detail: linkOff.error.message });
          }
          // Zero rows means this membership id is no longer the current link: the
          // member resubscribed and the row now points at the new subscription.
          // A late or replayed deactivation must not cancel the paid one.
          if (!linkOff.data || linkOff.data.length === 0) {
            return json(200, { ok: true, ignored: "not_current_membership" });
          }
          if (userId && tier) {
            const off = await supabaseAdmin
              .from("memberships")
              .update({ status: "cancelled", updated_at: now })
              .eq("user_id", userId)
              .eq("tier", tier)
              .eq("provider", "whop")
              .eq("provider_ref", membershipId);
            if (off.error) {
              return json(500, { error: "membership_update_failed", detail: off.error.message });
            }
          }
          return json(200, { ok: true });
        }

        if (event.type === "payment.succeeded") {
          if (!paymentId) return json(400, { error: "missing_payment_id" });

          // A payment we cannot attribute is refused, never retried forever: a bare
          // `ch_` link carries no user, and an empty uuid comparison would 500 on
          // every delivery. 400 is recorded in the event row for reconciliation.
          if (!membershipId && (!userId || !tier)) {
            console.warn("[whop-webhook] payment without attribution", { paymentId });
            return json(400, { error: "payment_unattributed", payment_id: paymentId });
          }

          const linkQuery = supabaseAdmin
            .from("membership_whop_links")
            .select("id, user_id, tier, whop_membership_id, current_period_end");
          const byMembership = membershipId
            ? await supabaseAdmin
                .from("membership_whop_links")
                .select("id, user_id, tier, whop_membership_id, current_period_end")
                .eq("whop_membership_id", membershipId)
                .maybeSingle()
            : null;
          if (byMembership?.error) {
            return json(500, { error: "link_read_failed", detail: byMembership.error.message });
          }
          // Fall back to the buyer and tier: after a resubscribe, or when an
          // activation was refused, the membership id on the payment is not the
          // id the link row holds.
          const byBuyer =
            byMembership?.data || !userId || !tier
              ? null
              : await linkQuery
                  .eq("user_id", userId)
                  .eq("tier", tier)
                  .order("updated_at", { ascending: false })
                  .limit(1)
                  .maybeSingle();
          if (byBuyer?.error) {
            return json(500, { error: "link_read_failed", detail: byBuyer.error.message });
          }
          const link = byMembership?.data ?? byBuyer?.data ?? null;
          if (!link) {
            // Attributed to a buyer we know, but no link row exists: a real gap worth
            // a retry, because the activation may still be in flight.
            return json(500, { error: "payment_unmatched", payment_id: paymentId });
          }

          const now = new Date().toISOString();
          const linked = await supabaseAdmin
            .from("membership_whop_links")
            .update({
              whop_payment_id: paymentId,
              current_period_end: laterIso(link.current_period_end ?? null, periodEnd),
              updated_at: now,
            })
            .eq("id", link.id)
            .neq("whop_payment_id", paymentId)
            .select("id");
          if (linked.error) {
            return json(500, { error: "link_write_failed", detail: linked.error.message });
          }
          // Zero rows means this payment was already recorded: idempotent, fine.
          // It never means the payment is lost, because the row is the anchor.

          const current = await supabaseAdmin
            .from("memberships")
            .select("id, period_end")
            .eq("user_id", link.user_id)
            .eq("tier", link.tier)
            .eq("provider", "whop")
            .maybeSingle();
          if (current.error) {
            return json(500, { error: "membership_read_failed", detail: current.error.message });
          }
          if (current.data && periodEnd) {
            const extended = await supabaseAdmin
              .from("memberships")
              .update({
                period_end: laterIso(current.data.period_end ?? null, periodEnd),
                status: "active",
                updated_at: now,
              })
              .eq("id", current.data.id)
              .eq("provider", "whop");
            if (extended.error) {
              return json(500, { error: "membership_update_failed", detail: extended.error.message });
            }
          }
          return json(200, { ok: true });
        }

        // payment.failed and anything else: recorded above, no state change.
        return json(200, { ok: true, ignored: event.type });
      },
    },
  },
});
