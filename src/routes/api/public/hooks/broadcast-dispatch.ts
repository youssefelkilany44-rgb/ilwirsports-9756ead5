/**
 * Broadcast dispatcher.
 *
 * Triggered every 5 min by pg_cron. Finds notification_campaigns whose
 * scheduled_for is in the past and status='queued', then dispatches each.
 * Per-row dispatchCampaign() atomically claims it (status -> 'sending')
 * before fanning out, so two overlapping cron ticks won't double-send.
 *
 * Auth: this is a /api/public/* route. We additionally require the
 * Supabase anon `apikey` header so we don't accept totally unauthenticated
 * POSTs.
 */
import { createFileRoute } from "@tanstack/react-router";
import { requireCronAuth } from "@/lib/cron-auth.server";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { dispatchCampaign } from "@/lib/broadcasts.functions";

export const Route = createFileRoute("/api/public/hooks/broadcast-dispatch")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const gate = await requireCronAuth(request);
        if (gate) return gate;

        const nowIso = new Date().toISOString();
        const { data: due, error } = await supabaseAdmin
          .from("notification_campaigns")
          .select("id")
          .eq("status", "queued")
          .neq("campaign_type","marketing_email")
          .neq("category","promos")
          .lte("scheduled_for", nowIso)
          .order("scheduled_for", { ascending: true })
          .limit(20);
        if (error) {
          return Response.json({ error: error.message }, { status: 500 });
        }

        const results: Array<{ id: string; sent: number; skipped: number; status: string }> = [];
        for (const row of due ?? []) {
          const r = await dispatchCampaign(row.id);
          results.push({ id: row.id, ...r });
        }
        // Marketing is a separate typed channel of the same scheduler. Never
        // convert an approved email into an admin announcement.
        const emailResults: Array<{id:string;state:string}>=[];
        if(process.env.ILWIR_OMNI_EMAIL_CAMPAIGNS_ENABLED==="1"){
          const {promotionRpc,emailDueSchema}=await import("@/lib/email/forward-promotion-db.server");
          const {data:emailDue,error:emailErr}=await promotionRpc("omni_marketing_email_due_campaigns",{p_limit:3});
          const parsedDue=emailDueSchema.safeParse(emailDue);
          if(emailErr||!parsedDue.success)return Response.json({processed:results.length,results,email_state:"query_failed"},{status:503});
          const {dispatchMarketingCampaign}=await import("@/lib/email/marketing-campaign-worker.server");
          for(const id of parsedDue.data){
            try{const r=await dispatchMarketingCampaign(id);emailResults.push({id,state:r.state});}
            catch{emailResults.push({id,state:"receipt_unavailable"});}
          }
        }
        // Existing five-minute cron is the bounded recovery path for lost
        // event notifications, expired leases and pre-start retries.
        const wishlistResult=process.env.ILWIR_OMNI_WISHLIST_ALERTS_ENABLED==="1"
          ? await (await import("@/lib/wishlist-alerts.server")).drainWishlistAlerts(1)
          : {state:"disabled"};
        return Response.json({ processed: results.length, results, emailResults, wishlistResult });
      },
    },
  },
});
