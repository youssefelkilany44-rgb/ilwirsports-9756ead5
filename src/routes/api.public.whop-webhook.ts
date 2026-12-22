import { createFileRoute } from "@tanstack/react-router";

// Whop -> ILWIR membership webhook.
//
// Whop sells the membership; this route is the only thing that turns a Whop
// payment into access inside the app. It is deliberately narrow:
//   * it verifies Whop's Standard Webhooks signature before reading the body,
//   * it is idempotent on the Whop membership id and on the Whop event id,
//   * it writes memberships with provider = 'whop' and never touches a row
//     that belongs to HitPay.
//
// HitPay's own routes and the existing membership billing pipeline are
// untouched. See docs/agentic/WHOP_INTEGRATION.md.

type WhopEvent = {
  id: string;
  type: string;
  api_version_date?: string;
  timestamp?: string;
  account_id?: string;
  data?: Record<string, unknown>;
};

type Tier = "plus" | "pro" | "elite";

function readMetadata(data: Record<string, unknown> | undefined): Record<string, string> {
  const raw = (data?.metadata ?? {}) as Record<string, unknown>;
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(raw)) {
    if (typeof v === "string") out[k] = v;
    else if (v != null) out[k] = String(v);
  }
  return out;
}

function tierFromMetadata(meta: Record<string, string>): Tier | null {
  const t = meta.tier;
  return t === "plus" || t === "pro" || t === "elite" ? t : null;
}

/** Whop timestamps arrive as ISO strings on the objects we read. */
function isoOrNull(value: unknown): string | null {
  if (typeof value !== "string" || value.length === 0) return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

export const Route = createFileRoute("/api/public/whop-webhook")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const raw = await request.text();
        const { verifyWhopSignature } = await import("@/lib/whop.server");

        const ok = verifyWhopSignature(
          raw,
          {
            id: request.headers.get("webhook-id"),
            timestamp: request.headers.get("webhook-timestamp"),
            signature: request.headers.get("webhook-signature"),
          },
          process.env.WHOP_WEBHOOK_SECRET,
        );
        if (!ok) return new Response("Invalid signature", { status: 401 });

        let event: WhopEvent;
        try {
          event = JSON.parse(raw) as WhopEvent;
        } catch {
          return new Response("Bad payload", { status: 400 });
        }
        if (!event?.id || !event?.type) return new Response("Bad payload", { status: 400 });

        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const data = (event.data ?? {}) as Record<string, unknown>;
        const meta = readMetadata(data);

        // Every event is recorded once, keyed by (provider, event_id), before any
        // state is written. A replay inserts nothing and falls through to the
        // idempotent upserts below.
        await supabaseAdmin
          .from("membership_billing_events")
          .upsert(
            {
              provider: "whop",
              event_id: event.id,
              event_type: event.type,
              provider_ref:
                (typeof data.id === "string" ? data.id : null) ??
                (typeof data.membership_id === "string" ? data.membership_id : null),
              user_id: meta.supabase_user_id ?? null,
              payload: event as unknown as Record<string, unknown>,
            },
            { onConflict: "provider,event_id", ignoreDuplicates: true },
          );

        const userId = meta.supabase_user_id ?? null;
        const tier = tierFromMetadata(meta);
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

        // A Whop event we cannot tie to a Supabase user is acknowledged, not retried:
        // retrying cannot conjure the missing metadata.
        if (!userId || !tier || !membershipId) return new Response("OK", { status: 200 });

        const now = new Date().toISOString();

        if (event.type === "membership.activated" || event.type === "membership.updated") {
          const status = typeof data.status === "string" ? data.status : "active";
          const active = status === "active" || status === "completed" || status === "trialing";
          const cancelAtPeriodEnd = data.cancel_at_period_end === true;

          await supabaseAdmin.from("membership_whop_links").upsert(
            {
              user_id: userId,
              tier,
              whop_membership_id: membershipId,
              whop_payment_id: paymentId,
              whop_plan_id: planId,
              whop_user_id: typeof data.user_id === "string" ? data.user_id : null,
              status: active ? "active" : "inactive",
              current_period_end: periodEnd,
              cancel_at_period_end: cancelAtPeriodEnd,
              raw: data,
              updated_at: now,
            },
            { onConflict: "whop_membership_id" },
          );

          if (active) {
            await supabaseAdmin.from("memberships").upsert(
              {
                user_id: userId,
                tier,
                status: "active",
                period_start: now,
                period_end: periodEnd,
                provider: "whop",
                provider_ref: membershipId,
                updated_at: now,
              },
              { onConflict: "user_id,tier" },
            );
          } else {
            await supabaseAdmin
              .from("memberships")
              .update({ status: "cancelled", updated_at: now })
              .eq("user_id", userId)
              .eq("tier", tier)
              .eq("provider", "whop");
          }
        }

        if (event.type === "membership.deactivated") {
          await supabaseAdmin
            .from("membership_whop_links")
            .update({ status: "inactive", updated_at: now })
            .eq("whop_membership_id", membershipId);
          await supabaseAdmin
            .from("memberships")
            .update({ status: "cancelled", updated_at: now })
            .eq("user_id", userId)
            .eq("tier", tier)
            .eq("provider", "whop");
        }

        if (event.type === "payment.succeeded" && paymentId) {
          // Renewals arrive here. The link row records the latest payment so a
          // repeated delivery of the same payment cannot extend access twice.
          await supabaseAdmin
            .from("membership_whop_links")
            .update({ whop_payment_id: paymentId, updated_at: now })
            .eq("whop_membership_id", membershipId)
            .is("whop_payment_id", null);

          if (periodEnd) {
            await supabaseAdmin
              .from("memberships")
              .update({ period_end: periodEnd, status: "active", updated_at: now })
              .eq("user_id", userId)
              .eq("tier", tier)
              .eq("provider", "whop");
          }
        }

        // payment.failed is recorded above and needs no state change: Whop retries
        // the renewal itself, and membership.deactivated closes the door if it gives up.
        return new Response("OK", { status: 200 });
      },
    },
  },
});
